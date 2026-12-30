import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Clock3,
  Database,
  Download,
  History,
  LoaderCircle,
  RotateCw,
  SquareStack,
} from "lucide-react";
import {
  api,
  ids,
  inspect,
  run,
  weights,
  type Case,
  type Result,
} from "./store";
import {
  clock,
  dataset,
  fmt,
  Modal,
  pad,
  repo,
  serviceName,
  Stepper,
} from "./ui";
import { Workbench } from "./Workbench";
import "@fontsource-variable/inter";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "./style.css";

const horizons = [1, 3, 6, 12];
type Entry = { id: number; h: number; service: string; at: number };
type Replay = { data: Case; res: Result; h: number };

function readHistory(): Entry[] {
  try {
    const list: Entry[] = JSON.parse(localStorage.getItem("tp-v1") || "[]");
    return list
      .filter(
        (e) =>
          ids.includes(e?.id) &&
          horizons.includes(e.h) &&
          typeof e.service === "string" &&
          Number.isFinite(e.at),
      )
      .slice(0, 30);
  } catch {
    return [];
  }
}
function save(e: Entry) {
  try {
    localStorage.setItem(
      "tp-v1",
      JSON.stringify([e, ...readHistory()].slice(0, 30)),
    );
  } catch {
    // Replays still work with browser storage disabled.
  }
}
function download({ data, res, h }: Replay, selected?: string) {
  const item =
    res.ranking.find((r) => r.service === selected) ?? res.ranking[0];
  const report = {
    incident: data.id,
    epoch: data.epoch,
    horizon: h,
    model: weights,
    ...res,
    evidence: data.rows.filter(
      (f) => f.service === item.service && f.op === item.op,
    ),
  };
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "tracepilot-report.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function Method() {
  return (
    <div className="prose">
      <h3>How the replay works</h3>
      <p>
        Each incident is a controlled fault in Online Boutique. Choose a window
        to compare equal intervals before and after the injection. The timeline
        always shows all 24 minutes. The first minute after injection starts at
        0m.
      </p>
      <p>
        The failure rate counts client RPCs with a recorded status. Any nonzero
        status is a failure. The chart also shows calls with unknown statuses,
        which are excluded from the rate. A sample and a service log in the same
        minute may be unrelated.
      </p>
      <h3>Ranking services</h3>
      <p>
        PostgreSQL computes four features per operation. A logistic regression
        trained on 20 runs scores each operation. Each service takes its highest
        score. Each row shows the post-fault failure rate of that operation.
        Call trends use a separate scale per row. High scores are clues, not
        proof of causality.
      </p>
      <h3>10 / 10 first-ranked matches</h3>
      <p>
        These are the same ten replays at 1, 3, 6 and 12 minutes. Repetition 1
        was reserved for evaluation. Training repetitions 2 and 3 include the
        same fault families. Results do not measure performance on new systems
        or unseen failures.
      </p>
      <p>
        {api
          ? "FastAPI queries the PostgreSQL server."
          : "This demo runs the same SQL functions locally with PGlite. The repository includes a FastAPI and PostgreSQL stack."}{" "}
        History stays in this browser.
      </p>
      <a href={repo + "#method"} target="_blank" rel="noreferrer">
        Read the implementation <ArrowUpRight />
      </a>
    </div>
  );
}

function App() {
  const [id, pick] = useState(ids[0]);
  const [h, period] = useState(12);
  const [seq, retry] = useState(0);
  const [result, setResult] = useState<Replay>();
  const [error, fail] = useState(false);
  const [selected, select] = useState<string>();
  const [modal, open] = useState<"Method" | "Run history">();
  const history = modal === "Run history" ? readHistory() : [];
  const idx = ids.indexOf(id);
  const ready = result && result.data.id === id && result.h === h;

  function change(i: number, w: number) {
    if (i !== id || modal === "Run history") select(undefined);
    pick(i);
    period(w);
    retry((s) => s + 1);
    setResult(undefined);
    fail(false);
    open(undefined);
  }
  useEffect(() => {
    let active = true;
    async function load() {
      const data = await inspect(id);
      if (!active) return;
      const res = await run(id, h);
      if (!active) return;
      if (!res.ranking.length) throw Error("Empty window");
      setResult({ data, res, h });
      save({ id, h, service: res.ranking[0].service, at: Date.now() });
    }
    load().catch((e) => {
      if (active) {
        console.error(e);
        fail(true);
      }
    });
    return () => {
      active = false;
    };
  }, [id, h, seq]);
  return (
    <>
      <header>
        <nav className="shell">
          <div className="brand">
            <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
              <rect width="32" height="32" rx="9" fill="currentColor" />
              <path
                d="M5 17h5l4-10 4 18 4-11 2 3h3"
                stroke="white"
                fill="none"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            TracePilot
          </div>
          <span className="app-title">Incident replay</span>
          <div className="links">
            <button
              onClick={() => open("Run history")}
              aria-label="History"
              title="History"
            >
              <History />
              <span>History</span>
            </button>
            <button
              onClick={() => open("Method")}
              aria-label="Method"
              title="Method"
            >
              <BookOpen />
              <span>Method</span>
            </button>
            <a href={repo} target="_blank" rel="noreferrer">
              GitHub <ArrowUpRight />
            </a>
          </div>
        </nav>
      </header>
      <main className="shell">
        <div className="toolbar row">
          <div className="case">
            <div className="chooser">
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
              <Stepper
                unit="incident"
                previous={() =>
                  change(ids[(idx + ids.length - 1) % ids.length], h)
                }
                next={() => change(ids[(idx + 1) % ids.length], h)}
              />
            </div>
            <div className="meta">
              <span>
                <SquareStack /> Online Boutique
              </span>
              {ready && (
                <span>
                  <Clock3 />
                  {new Date(result.data.epoch * 1000).toLocaleDateString(
                    "en-GB",
                    {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                      timeZone: "UTC",
                    },
                  )}{" "}
                  · {clock(result.data.epoch)} UTC
                </span>
              )}
            </div>
          </div>
          <div className="window-tools">
            <span>Analysis window</span>
            <div className="segments" role="group" aria-label="Analysis window">
              {horizons.map((w) => (
                <button
                  key={w}
                  aria-pressed={h === w}
                  onClick={() => {
                    if (w !== h) change(id, w);
                  }}
                >
                  {w}m
                </button>
              ))}
            </div>
          </div>
          <div className="actions">
            <button
              className="icon-button"
              disabled={!ready}
              onClick={() => change(id, h)}
              aria-label="Run again"
              title="Run again"
            >
              <RotateCw />
            </button>
            <button
              className="export"
              disabled={!ready}
              onClick={() => result && download(result, selected)}
              aria-label="Export report"
              title="Export report as JSON"
            >
              <Download />
              <span>Export report</span>
            </button>
          </div>
        </div>
        {ready ? (
          <>
            <Workbench {...result} selected={selected} onSelect={select} />
            <footer className="row">
              <div>
                <span>
                  <Database />
                  {api ? "FastAPI · PostgreSQL" : "In-browser PostgreSQL"}
                </span>
                <span>{fmt(result.data.spans)} source spans</span>
                <span>{fmt(result.data.logs)} logs</span>
              </div>
              <div>
                <a href={dataset} target="_blank" rel="noreferrer">
                  RCAEval · RE3-OB <ArrowUpRight />
                </a>
                <a
                  href="https://jiarunhan.com"
                  target="_blank"
                  rel="noreferrer"
                >
                  Jiarun Han <ArrowUpRight />
                </a>
              </div>
            </footer>
          </>
        ) : (
          <section className="loading panel" role="status">
            {error ? (
              <>
                <p>
                  Couldn’t load the replay. Check your connection
                  {!api && " and WebAssembly support"}.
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
      </main>
      {modal && (
        <Modal title={modal} close={() => open(undefined)}>
          {modal === "Method" ? (
            <Method />
          ) : (
            <div className="history">
              <p>
                {history.length
                  ? "Recent runs in this browser"
                  : "No runs in this browser yet."}
              </p>
              {history.map((e, i) => (
                <button
                  className="entry"
                  key={i}
                  onClick={() => change(e.id, e.h)}
                >
                  <span>Incident {pad(e.id)}</span>
                  <span className="service-name">{serviceName(e.service)}</span>
                  <code>{e.h}m</code>
                  <small>{new Date(e.at).toLocaleTimeString("en-GB")}</small>
                  <ChevronRight />
                </button>
              ))}
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
