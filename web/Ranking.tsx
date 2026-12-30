import { useState } from "react";
import {
  ArrowUpRight,
  ChartNoAxesColumn,
  Check,
  FlaskConical,
  ListOrdered,
  X,
} from "lucide-react";
import { weights, type Fact, type Rank, type Result } from "./store";
import { dataset, minuteSlots, pad, percent, serviceName } from "./ui";
import { seriesPath } from "./Timeline";

function Traffic({ rows, item }: { rows: Fact[]; item: Rank }) {
  const calls = minuteSlots(rows, item).map((f) => f?.calls);
  const max = Math.max(1, ...calls.map((n) => n ?? 0));
  return (
    <svg
      viewBox="0 -6 24 112"
      className="spark"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path d={seriesPath(calls, max)} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function Ranking({
  rows,
  res,
  selected,
  pick,
  revealed,
  toggle,
}: {
  rows: Fact[];
  res: Result;
  selected: Rank;
  pick: (r: Rank) => void;
  revealed: boolean;
  toggle: () => void;
}) {
  const leader = res.ranking[0];
  const match = leader.service === res.gold;
  return (
    <section className="ranking panel">
      <div className="row rank-title">
        <h2>
          <ListOrdered />
          Service ranking
        </h2>
        <code>{weights.version}</code>
      </div>
      <div className="rank-layout rank-label">
        <span>#</span>
        <span>Service</span>
        <span
          className="trend-label"
          title="Call volume over 24 minutes, scaled per operation"
        >
          Calls/min
        </span>
        <span title="Failure rate after injection for each service’s top operation">
          Failure rate
        </span>
        <span>Score</span>
      </div>
      {res.ranking.map((item, i) => (
        <button
          key={item.service}
          className="rank-layout rank"
          aria-pressed={item === selected}
          onClick={() => pick(item)}
          aria-label={
            "Rank " +
            (i + 1) +
            ", " +
            serviceName(item.service) +
            ", " +
            item.op +
            ", failure rate after fault " +
            percent(item.failed, item.total) +
            ", score " +
            item.score.toFixed(2)
          }
        >
          <span>{pad(i + 1)}</span>
          <span className="service-name">{serviceName(item.service)}</span>
          <Traffic rows={rows} item={item} />
          <span className={item.failed ? "error-text" : "rate"}>
            {percent(item.failed, item.total)}
          </span>
          <code>{item.score.toFixed(2)}</code>
        </button>
      ))}
      <div className="validation">
        <button className="reveal" aria-expanded={revealed} onClick={toggle}>
          <FlaskConical />{" "}
          {revealed ? "Hide ground truth" : "Check ground truth"}
        </button>
        {revealed && (
          <div className="verdict" role="status">
            <b>
              {match ? <Check /> : <X />}
              {match ? "Top prediction matches" : "Top prediction missed"}
            </b>
            <p>
              Predicted {leader.service}. The injected fault was in {res.gold}.
            </p>
            <a
              className="source"
              href={dataset + "/tree/main/" + res.source}
              target="_blank"
              rel="noreferrer"
            >
              {res.source} <ArrowUpRight />
            </a>
          </div>
        )}
      </div>
    </section>
  );
}

function signed(n: number) {
  if (n === 0) return "0.00";
  if (Math.abs(n) < 0.005) return n.toExponential(0);
  return (n > 0 ? "+" : "") + n.toFixed(2);
}

export function Breakdown({ r }: { r: Rank }) {
  const [detail, setDetail] = useState(false);
  const values = [r.rise, r.volume, r.delay, r.exceptions].map(
    (x, i) => x * weights.weights[i],
  );
  const scale = Math.max(1, ...values.map(Math.abs));
  const terms = [
    "Failure rate change",
    "Excess failures",
    "Latency shift",
    "Log anomalies",
  ];
  return (
    <section className="panel breakdown">
      <div className="row">
        <h2>
          <ChartNoAxesColumn />
          Score breakdown
        </h2>
        <code>{r.score.toFixed(2)}</code>
      </div>
      <p className="score-for">
        {r.service} / {r.op}
      </p>
      <p className="guide">
        Each contribution lowers (−) or raises (+) the model score in log odds.
      </p>
      {terms.map((label, i) => (
        <div className="term" key={label}>
          <span>{label}</span>
          <div className="track">
            <i
              className={values[i] < 0 ? "negative" : ""}
              style={{ width: (Math.abs(values[i]) / scale) * 50 + "%" }}
            />
          </div>
          <code>{signed(values[i])}</code>
        </div>
      ))}
      <p className="footnote">
        The model adds a {weights.bias.toFixed(2)} intercept. Higher scores rank
        first. They do not measure the probability of failure.
      </p>
      <button
        className="explain"
        aria-expanded={detail}
        onClick={() => setDetail(!detail)}
      >
        {detail ? "Hide calculation" : "How is this calculated?"}
      </button>
      {detail && (
        <p className="footnote">
          Each bar shows a feature multiplied by its model weight. Left lowers
          the score and right raises it. The model ranks each service by its
          highest-scoring operation. A negative weight can lower the score even
          when the measured value rises.
        </p>
      )}
    </section>
  );
}
