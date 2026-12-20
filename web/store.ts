import weights from "../data/model.json";
import ddl from "../sql/001_core.sql?raw";
import type { PGlite } from "@electric-sql/pglite";

export type Fact = {
  service: string;
  op: string;
  minute: number;
  calls: number;
  known: number;
  failed: number;
  p95: number;
  errors: number;
  signature: string | null;
  cpu: number | null;
  sample: {
    caller: string;
    at: number;
    trace: string;
    us: number;
    code: number | null;
  };
};
export type Case = {
  id: number;
  epoch: number;
  spans: number;
  logs: number;
  rows: Fact[];
};
export type Rank = {
  op: string;
  service: string;
  score: number;
  total: number;
  failed: number;
  previous: number;
  previous_failed: number;
  rise: number;
  volume: number;
  exceptions: number;
  delay: number;
};
export type Result = { ranking: Rank[]; source: string; gold: string };
export const api = import.meta.env.VITE_USE_API === "true";
const docs = import.meta.glob("../data/incident-*.json", { import: "default" });
let ready: Promise<PGlite> | undefined;
const loaded = new Map<number, Promise<PGlite>>();
async function init() {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  await db.exec(ddl);
  await db.query("insert into model values ($1,$2,$3)", [
    weights.version,
    weights.bias,
    weights.weights,
  ]);
  return db;
}
function database(id: number) {
  if (!loaded.has(id))
    loaded.set(
      id,
      (async () => {
        const [db, doc] = await Promise.all([
          (ready ??= init()),
          docs["../data/incident-" + id + ".json"](),
        ]);
        await db.query("select ingest($1,$2)", [id, JSON.stringify(doc)]);
        return db;
      })(),
    );
  return loaded.get(id)!;
}
async function http<T>(path: string, body?: object): Promise<T> {
  const res = await fetch(
    "/api/incidents/" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (!res.ok) throw Error("HTTP " + res.status);
  return res.json();
}
export async function inspect(id: number): Promise<Case> {
  if (api) return http(String(id));
  const db = await database(id);
  return (
    await db.query<Case>(
      "select id,epoch::int,spans,logs,timeline(id) as rows from incident where id=$1",
      [id],
    )
  ).rows[0];
}
export async function run(id: number, h: number): Promise<Result> {
  if (api) return http(id + "/runs", { horizon: h });
  const db = await database(id);
  return (
    await db.query<Result>(
      "select investigate(id,$1,$2) as ranking,gold,source from incident where id=$3",
      [h, weights.version, id],
    )
  ).rows[0];
}
export const ids = Object.keys(docs)
  .map((s) => Number(s.match(/(\d+)\.json/)![1]))
  .sort((a, b) => a - b);
export { weights };
