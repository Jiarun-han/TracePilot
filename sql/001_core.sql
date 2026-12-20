-- Natural keys specify the grain of each fact. Never count sampled logs as failed calls.
create table incident (
 id int primary key check(id>0),
 source text unique not null,
 gold text not null,
 epoch bigint not null,
 spans int not null check(spans>=0),
 logs int not null check(logs>=0)
);
create table signal (
 incident_id int references incident on delete cascade,
 service text,
 minute int check(minute between -12 and 11),
 errors int not null check(errors>=0),
 signature text,
 cpu real,
 primary key(incident_id,service,minute)
);
create table rpc (
 incident_id int,
 service text,
 op text,
 minute int,
 calls int not null check(calls>0),
 known int not null check(known between 0 and calls),
 failed int not null check(failed between 0 and known),
 p95 numeric not null check(p95>=0),
 sample jsonb not null check(jsonb_typeof(sample)='object'),
 primary key(incident_id,service,op,minute),
 foreign key(incident_id,service,minute) references signal on delete cascade
);
create index rpc_by_window on rpc(incident_id,minute,service) include (op,known,failed);
create table model (
 version text primary key,
 bias float8 not null,
 weights float8[] not null check(cardinality(weights)=4)
);
create table investigation (
 incident_id int references incident on delete cascade,
 horizon int check(horizon in (1,3,6,12)),
 version text references model,
 created timestamptz not null default now(),
 result jsonb not null,
 primary key(incident_id,horizon,version)
);

create function ingest(k int, doc jsonb) returns void language plpgsql as $$
begin
 -- Serialize reimports in the same transaction, including replacement of cached diagnoses.
 perform pg_advisory_xact_lock(9308,k);
 delete from incident where id=k;
 insert into incident select k, source,gold,epoch,spans,logs from
 jsonb_to_record(doc) a(source text,gold text,epoch bigint,spans int,logs int);
 insert into signal select k,s.* from jsonb_to_recordset(doc->'signals')
 s(service text,minute int,errors int,signature text,cpu real);
 insert into rpc select k,r.* from jsonb_to_recordset(doc->'rpc')
 r(service text,op text,minute int,calls int,known int,failed int,p95 numeric,sample jsonb);
 if not found then raise exception 'missing RPC rows'; end if;
 if exists (select 1 from signal where incident_id=k group by service having count(*)<>24)
 then raise exception 'incomplete timeline'; end if;
end $$;

-- Relative windows are half-open. Positive labels and case identifiers never enter features.
create function features(k int,h int) returns table (
 service text, op text, previous int, previous_failed int, total int, failed int,
 rise float8, volume float8, delay float8, exceptions float8
) language sql stable as $$
 with metrics as (
  select r.service,r.op,
   sum(known) filter(where minute<0)::int n0,
   sum(failed) filter(where minute<0)::int e0,
   sum(known) filter(where minute>=0)::int n,
   sum(failed) filter(where minute>=0)::int e,
   avg(p95) filter(where minute<0) d0,avg(p95) filter(where minute>=0) d
  from rpc r where incident_id=k and minute>=-h and minute<h group by 1,2
 ), events as (
  select service, sum(case when minute>=0 then errors else -errors end) delta
  from signal where incident_id=k and minute>=-h and minute<h group by 1
 )
 select m.service,op,n0,e0,n,e,
   e::float8/n-e0::float8/n0,
   ln(1+greatest(0,e-e0)::float8/h),
   ln((1+d::float8)/(1+d0::float8)),
   ln(1+greatest(0,delta)::float8/h)
 from metrics m join events using(service) where n>0 and n0>0
$$;

create function diagnose(k int,h int,v text) returns jsonb language sql stable as $$
 with scored as (
   select f.*,round((bias+weights[1]*rise+weights[2]*volume+
      weights[3]*delay+weights[4]*exceptions)::numeric,6) score
   from features(k,h) f cross join model where version=v
 ), best as (
   select distinct on(service) * from scored order by service,score desc,failed desc,op
 )
 select coalesce(jsonb_agg(to_jsonb(best) order by score desc,failed desc,service),'[]'::jsonb) from best
$$;

create function investigate(k int,h int,v text) returns jsonb language plpgsql as $$
declare answer jsonb;
begin
 if h not in (1,3,6,12) then raise exception 'invalid window'; end if;
 perform pg_advisory_xact_lock(9308,k);
 select result into answer from investigation where incident_id=k and horizon=h and version=v;
 if found then return answer; end if;
 answer:=diagnose(k,h,v);
 insert into investigation(incident_id,horizon,version,result) values(k,h,v,answer);
 return answer;
end $$;

create function timeline(k int) returns jsonb language sql stable as $$
 select jsonb_agg(to_jsonb(detail)-'incident_id' order by r.service,r.op,r.minute)
 from rpc r join signal s using(incident_id,service,minute)
 cross join lateral (select r.*,s.errors,s.signature,s.cpu) detail
 where r.incident_id=k
$$;
