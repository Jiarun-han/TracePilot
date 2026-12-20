import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  BookOpen,
  ChartNoAxesCombined,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Database,
  Download,
  FlaskConical,
  History,
  Layers,
  LoaderCircle,
  Play,
  ScanLine,
  X,
} from "lucide-react";
import {
  api,
  ids,
  inspect,
  run,
  weights,
  type Case,
  type Result,
  type Fact,
} from "./store";
import "@fontsource-variable/inter";
import "@fontsource/ibm-plex-mono/400.css";
import "./style.css";

const repo = "https://github.com/Jiarun-han/TracePilot";
const dataset = "https://huggingface.co/datasets/phamquiluan/RCAEval";
const fmt = (n: number) => n.toLocaleString("en-US");
const pad = (n: number) => String(n).padStart(2, "0");
const clock = (s: number) => new Date(s * 1000).toISOString().slice(11, 19);
const name = (s: string) =>
  s.replace("service", "").replace("productcatalog", "product catalog");
const pct = (n: number, d: number) =>
  d ? ((n * 100) / d).toFixed(1) + "%" : "—";
const rel = (n: number) => (n > 0 ? "+" : "") + n + "m";
const windows = [1, 3, 6, 12];
type Entry = { id: number; h: number; service: string; at: number };
function readHistory(): Entry[] {
  try {
    return JSON.parse(localStorage.getItem("tp-v1") || "[]");
  } catch {
    return [];
  }
}
function save(e: Entry) {
  const history = [e, ...readHistory()].slice(0, 30);
  try {
    localStorage.setItem("tp-v1", JSON.stringify(history));
  } catch {
    /* storage disabled */
  }
}
function download(data: object) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "tracepilot-report.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function Timeline({
  facts,
  h,
  minute,
  choose,
}: {
  facts: Fact[];
  h: number;
  minute: number;
  choose: (n: number) => void;
}) {
  const [hover, setHover] = useState<number>();
  const slots = Array.from({ length: 24 }, (_, i) =>
    facts.find((r) => r.minute === i - 12),
  );
  const top = Math.max(1, ...facts.map((r) => r.calls));
  const tick = Math.max(1, Math.ceil(top / 4));
  return (
    <div className="plot">
      <div className="ticks">
        {[4, 3, 2, 1, 0].map((n) => (
          <span key={n}>{tick * n}</span>
        ))}
      </div>
      <div className="graph">
        <div
          className="shading"
          style={{
            left: ((12 - h) / 24) * 100 + "%",
            width: (h / 12) * 100 + "%",
          }}
        />
        <div className="injection">
          <span>Fault injected</span>
        </div>
        {slots.map((f, i) => {
          const m = i - 12;
          return (
            <button
              key={i}
              disabled={!f}
              className={
                "col " +
                (minute === m ? "active " : "") +
                (m < -h || m >= h ? "dim" : "")
              }
              aria-label={
                rel(m) +
                " " +
                (f ? f.failed + " failed, " + f.calls + " calls" : "no calls")
              }
              onClick={() => choose(m)}
              onMouseEnter={() => setHover(m)}
              onMouseLeave={() => setHover(undefined)}
              onFocus={() => setHover(m)}
              onBlur={() => setHover(undefined)}
            >
              {f && (
                <>
                  <i
                    className="ok"
                    style={{ height: ((f.known - f.failed) * 25) / tick + "%" }}
                  />
                  <i
                    className="bad"
                    style={{ height: (f.failed * 25) / tick + "%" }}
                  />
                  <i
                    className="unknown"
                    style={{ height: ((f.calls - f.known) * 25) / tick + "%" }}
                  />
                </>
              )}
              {hover === m && f && (
                <span className={"tip " + (m > 5 ? "left" : "")}>
                  {rel(m)} · {f.failed}/{f.known} failed
                  <br />
                  p95 {f.p95.toFixed(2)} ms
                </span>
              )}
            </button>
          );
        })}
        <div className="axis">
          {[-12, -8, -4, 0, 4, 8, 12].map((i) => (
            <span key={i}>{rel(i)}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
function Evidence({ f }: { f: Fact }) {
  const sample = f.sample;
  return (
    <section className="evidence panel">
      <div className="spread">
        <h2>
          <ScanLine /> Minute inspector
        </h2>
        <code>
          {rel(f.minute)} → {rel(f.minute + 1)}
        </code>
      </div>
      <div className="facts">
        {[
          ["Calls", fmt(f.calls)],
          ["Failures", fmt(f.failed)],
          ["p95 latency", f.p95.toFixed(2) + " ms"],
          ["CPU signal", f.cpu?.toFixed(2) ?? "—"],
          ["Error logs", fmt(f.errors)],
        ].map(([l, v]) => (
          <div key={l}>
            <small>{l}</small>
            <b>{v}</b>
          </div>
        ))}
      </div>
      <div className="log">
        <p>
          <em>TRACE</em> {clock(sample.at)} UTC &nbsp; {sample.caller} →{" "}
          {f.service} / {f.op} &nbsp; status {sample.code ?? "unknown"} ·{" "}
          {sample.us} µs
        </p>
        <p>
          <em>ID</em> {sample.trace}
        </p>
        <p>
          <em>LOG</em>{" "}
          {f.signature ?? "No matching error signature in this minute"}
        </p>
      </div>
      <small>
        One sampled client span. Log counts and CPU readings cover the whole
        service in this minute.
      </small>
    </section>
  );
}
function Workbench({
  data,
  res,
  h,
  again,
}: {
  data: Case;
  res: Result;
  h: number;
  again: () => void;
}) {
  const [choice, select] = useState(0),
    [gold, reveal] = useState(false);
  const r = res.ranking[choice],
    lead = res.ranking[0];
  const facts = data.rows.filter(
    (f) => f.service === r.service && f.op === r.op,
  );
  const [m, setM] = useState(0);
  const focus =
    facts.find((f) => f.minute === m) ??
    facts.find((f) => f.minute >= 0) ??
    facts[0];
  const contributions = [r.rise, r.volume, r.delay, r.exceptions].map(
    (x, i) => x * weights.weights[i],
  );
  return (
    <div className="workspace">
      <div className="leftcol">
        <section className="panel timeline">
          <div className="spread">
            <h2>
              <Activity /> Call activity
            </h2>
            <div className="key">
              <span>Success</span>
              <span>Failed</span>
              {facts.some((f) => f.known < f.calls) && <span>Unknown</span>}
            </div>
          </div>
          <div className="route">
            {r.service} <span>/</span> {r.op}
          </div>
          <div className="numbers">
            <div>
              <small>Failure rate</small>
              <strong className={r.failed ? "orange" : ""}>
                {pct(r.failed, r.total)}
              </strong>
            </div>
            <div>
              <small>Failed calls</small>
              <strong>
                {fmt(r.failed)} <i>/ {fmt(r.total)}</i>
              </strong>
            </div>
            <div>
              <small>Before injection</small>
              <strong>{pct(r.previous_failed, r.previous)}</strong>
            </div>
          </div>
          <Timeline facts={facts} h={h} minute={focus.minute} choose={setM} />
          <div className="caption">
            Select a bar to inspect its trace · {h} min before vs. {h} min after
          </div>
        </section>
        <Evidence f={focus} />
      </div>
      <aside>
        <section className="diagnosis">
          <div className="spread">
            <span className="over">
              <Layers /> Model diagnosis
            </span>
            <code>{weights.version}</code>
          </div>
          <h1>
            {name(lead.service)}
            <span> service</span>
          </h1>
          <p>
            {lead.op} failed on {fmt(lead.failed)} of {fmt(lead.total)} calls
            after injection, compared with {fmt(lead.previous_failed)} of{" "}
            {fmt(lead.previous)} before.
          </p>
          <div className="spread rankhead">
            <span>Service ranking</span>
            <span>Score</span>
          </div>
          {res.ranking.map((a, i) => (
            <button
              className={"rank " + (choice === i ? "sel" : "")}
              key={a.service}
              onClick={() => {
                select(i);
                setM(0);
              }}
            >
              <code>{pad(i + 1)}</code>
              <span>{name(a.service)}</span>
              <code>{a.score.toFixed(2)}</code>
              <ChevronRight />
            </button>
          ))}
          <button className="reveal" onClick={() => reveal(!gold)}>
            {gold ? (
              <>
                <Check /> Label · {res.gold}{" "}
                {res.gold === lead.service ? "(match)" : "(miss)"}
              </>
            ) : (
              <>
                <FlaskConical /> Check against ground truth
              </>
            )}
          </button>
          {gold && (
            <a
              className="source"
              href={dataset + "/tree/main/" + res.source}
              target="_blank"
              rel="noreferrer"
            >
              {res.source} ↗
            </a>
          )}
        </section>
        <section className="panel weights">
          <h2>
            <ChartNoAxesCombined /> Why this score?
          </h2>
          <p>{r.op} · contribution to log odds</p>
          {[
            "Failure rate change",
            "Excess failures",
            "Latency shift",
            "Log anomalies",
          ].map((l, i) => (
            <div className="contrib" key={l}>
              <span>{l}</span>
              <div>
                <i
                  style={{
                    width:
                      (Math.abs(contributions[i]) /
                        Math.max(1, ...contributions.map(Math.abs))) *
                        100 +
                      "%",
                    background: contributions[i] < 0 ? "#d97146" : "",
                  }}
                />
              </div>
              <code>{contributions[i].toFixed(2)}</code>
            </div>
          ))}
          <small>
            Includes a {weights.bias.toFixed(2)} intercept. Scores rank
            hypotheses and do not establish causality.
          </small>
        </section>
        <div className="tools">
          <button
            onClick={() =>
              download({
                incident: data.id,
                epoch: data.epoch,
                horizon: h,
                model: weights,
                ...res,
                evidence: facts,
              })
            }
          >
            <Download /> Export report
          </button>
          <button onClick={again}>
            <Play /> Run again
          </button>
        </div>
      </aside>
    </div>
  );
}

function App() {
  const [id, pick] = useState(1),
    [h, period] = useState(12),
    [seq, retry] = useState(0);
  const [state, set] = useState<{ data: Case; res: Result }>(),
    [error, fail] = useState(false);
  const [modal, open] = useState("");
  function change(i: number, w: number) {
    pick(i);
    period(w);
    retry((x) => x + 1);
    open("");
  }
  useEffect(() => {
    let active = true;
    set(undefined);
    fail(false);
    inspect(id)
      .then(async (data) => ({ data, res: await run(id, h) }))
      .then((x) => {
        if (active) {
          if (!x.res.ranking.length) throw Error("Empty window");
          set(x);
          save({ id, h, service: x.res.ranking[0].service, at: Date.now() });
        }
      })
      .catch((e) => {
        console.error(e);
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [id, h, seq]);
  useEffect(() => {
    window.onkeydown = (e) => {
      if (e.key === "Escape") open("");
    };
    return () => {
      window.onkeydown = null;
    };
  }, []);
  return (
    <>
      <header>
        <nav>
          <div className="brand">
            <Activity /> TracePilot
          </div>
          <div className="links">
            <button onClick={() => open("Run history")}>
              <History /> <span>History</span>
            </button>
            <button onClick={() => open("Method")}>
              <BookOpen /> <span>Method</span>
            </button>
            <a href={repo} target="_blank" rel="noreferrer">
              GitHub <ArrowUpRight />
            </a>
          </div>
        </nav>
      </header>
      <main>
        <div className="toolbar">
          <div>
            <div className="over">
              Online Boutique <b>/</b> RCAEval · RE3-OB
            </div>
            <div className="chooser">
              <button
                aria-label="Previous incident"
                onClick={() => change(id === 1 ? 10 : id - 1, h)}
              >
                <ChevronLeft />
              </button>
              <label>
                Incident {pad(id)} <ChevronDown />
                <select
                  aria-label="Select incident"
                  value={id}
                  onChange={(e) => change(+e.target.value, h)}
                >
                  {ids.map((i) => (
                    <option key={i} value={i}>
                      Incident {pad(i)}
                    </option>
                  ))}
                </select>
              </label>
              <button
                aria-label="Next incident"
                onClick={() => change(id === 10 ? 1 : id + 1, h)}
              >
                <ChevronRight />
              </button>
            </div>
          </div>
          <div className="horizon">
            <small>Analysis window</small>
            <div>
              {windows.map((w) => (
                <button
                  key={w}
                  aria-pressed={h === w}
                  onClick={() => change(id, w)}
                >
                  {w}m
                </button>
              ))}
            </div>
          </div>
        </div>
        {state ? (
          <>
            <div className="meta">
              <span>
                {new Date(state.data.epoch * 1000).toISOString().slice(0, 10)} ·{" "}
                {clock(state.data.epoch)} UTC
              </span>
              <span>{fmt(state.data.spans)} source spans</span>
              <span>{fmt(state.data.logs)} logs</span>
              <span>
                <Database />{" "}
                {api ? "FastAPI · PostgreSQL" : "In-browser PostgreSQL"}
              </span>
            </div>
            <Workbench
              key={seq}
              data={state.data}
              res={state.res}
              h={h}
              again={() => change(id, h)}
            />
          </>
        ) : (
          <section className="panel loading" role="status">
            {error ? (
              <>
                <p>
                  Unable to load this replay. Check your connection and
                  WebAssembly support.
                </p>
                <button onClick={() => location.reload()}>Reload</button>
              </>
            ) : (
              <>
                <LoaderCircle /> Preparing the incident in PostgreSQL…
              </>
            )}
          </section>
        )}
        <footer>
          <a href="https://jiarunhan.com">Jiarun Han ↗</a>
          <a href={dataset}>Data · RCAEval ↗</a>
        </footer>
      </main>
      {modal && (
        <div className="overlay" onClick={() => open("")}>
          <section
            className="panel modal"
            role="dialog"
            aria-modal="true"
            aria-label={modal}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="spread">
              <h2>{modal}</h2>
              <button autoFocus aria-label="Close" onClick={() => open("")}>
                <X />
              </button>
            </div>
            {modal === "Method" ? (
              <>
                <h3>How the replay works</h3>
                <p>
                  Each incident is a controlled fault in Online Boutique. Select
                  a time window to compare equal intervals before and after the
                  known injection time. Counts use client RPCs with a recorded
                  status. A nonzero code counts as a failure.
                </p>
                <h3>Ranking services</h3>
                <p>
                  PostgreSQL computes four features per operation. A logistic
                  regression trained on 20 runs scores each operation. Each
                  service takes its highest score. Logs are service-wide error
                  signatures. A sampled trace and a log in the same minute may
                  be unrelated.
                </p>
                <h3>10 / 10 first-ranked matches</h3>
                <p>
                  Replay set only, at 1, 3, 6 and 12 minutes. Repetition 1 of
                  each scenario was reserved for evaluation. Repetitions 2 and 3
                  include the same fault families. These results do not measure
                  performance on new systems or unseen failures.
                </p>
                <p>
                  {api
                    ? "FastAPI queries the PostgreSQL server."
                    : "This demo runs the same SQL functions locally with PGlite. The repository includes a separate FastAPI and PostgreSQL stack."}{" "}
                  History is local to this browser.
                </p>
                <a href={repo + "#method"}>Read the implementation ↗</a>
              </>
            ) : (
              <>
                <p>Recent runs in this browser</p>
                {readHistory().map((e, i) => (
                  <button
                    className="entry"
                    key={i}
                    onClick={() => change(e.id, e.h)}
                  >
                    <b>Incident {pad(e.id)}</b> {e.h}m · {name(e.service)}{" "}
                    <small>{new Date(e.at).toLocaleTimeString()}</small>
                    <ChevronRight />
                  </button>
                ))}
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
