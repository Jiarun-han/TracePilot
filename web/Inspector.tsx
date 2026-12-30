import { useState } from "react";
import { Check, Copy, ScanLine } from "lucide-react";
import { clock, fmt, inWindow, rel, Stepper, type Slot } from "./ui";

function TraceId({ id }: { id: string }) {
  const [message, setMessage] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(id);
      setMessage("Copied");
    } catch {
      setMessage("Select ID to copy");
    }
  }
  return (
    <div className="trace-id">
      <code>{id}</code>
      <button className="copy" aria-label="Copy trace ID" onClick={copy}>
        {message === "Copied" ? <Check /> : <Copy />}
      </button>
      <span role="status">{message}</span>
    </div>
  );
}

function Details({ fact: f }: { fact: NonNullable<Slot> }) {
  const sample = f.sample;
  return (
    <>
      <dl className="facts">
        {[
          ["Calls", fmt(f.calls)],
          ["Failures", fmt(f.failed)],
          ["p95 latency", f.p95.toFixed(2) + " ms"],
          ["CPU signal", f.cpu?.toFixed(2) ?? "—"],
          ["Error logs", fmt(f.errors)],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {f.known < f.calls && (
        <p className="footnote">
          {fmt(f.calls - f.known)} calls had no status and are excluded from the
          failure rate.
        </p>
      )}
      <dl className="sample">
        <div>
          <dt>Client span</dt>
          <dd>
            <code>
              {sample.caller} → {f.service} / {f.op}
            </code>
          </dd>
        </div>
        <div>
          <dt>Sample</dt>
          <dd>
            <code>
              {clock(sample.at)} UTC · {fmt(sample.us)} µs ·{" "}
              <span className={sample.code ? "error-text" : ""}>
                status {sample.code ?? "unknown"}
              </span>
            </code>
          </dd>
        </div>
        <div>
          <dt>Trace ID</dt>
          <dd>
            <TraceId key={sample.trace} id={sample.trace} />
          </dd>
        </div>
        <div>
          <dt>Service log</dt>
          <dd>
            <code>{f.signature ?? "No matching error signature"}</code>
          </dd>
        </div>
      </dl>
      <p className="footnote">
        CPU and logs cover the entire service in this minute. A log entry may be
        unrelated to the sampled span.
      </p>
    </>
  );
}

export function Inspector({
  epoch,
  minute,
  horizon,
  fact,
  choose,
}: {
  epoch: number;
  minute: number;
  horizon: number;
  fact: Slot;
  choose: (m: number) => void;
}) {
  return (
    <section className="panel inspector">
      <div className="row inspect-head">
        <h2>
          <ScanLine />
          Minute inspector
        </h2>
        <div className="minute-nav">
          <code>
            {rel(minute)} → {rel(minute + 1)}
          </code>
          <Stepper
            unit="minute"
            previous={minute > -12 ? () => choose(minute - 1) : undefined}
            next={minute < 11 ? () => choose(minute + 1) : undefined}
          />
        </div>
      </div>
      <div className="range" aria-live="polite" aria-atomic="true">
        {clock(epoch + minute * 60)} – {clock(epoch + (minute + 1) * 60)} UTC
        {!inWindow(minute, horizon) && <b>Outside analysis window</b>}
      </div>
      {fact ? (
        <Details fact={fact} />
      ) : (
        <p className="empty">
          No calls recorded for this operation in the selected minute.
        </p>
      )}
    </section>
  );
}
