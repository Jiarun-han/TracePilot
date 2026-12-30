import { useState, type KeyboardEvent } from "react";
import { BarChart3, ChartLine, Zap } from "lucide-react";
import { fmt, inWindow, rel, type Slot } from "./ui";

// An absent minute breaks the line rather than implying a value of zero.
export function seriesPath(values: (number | undefined)[], max: number) {
  return values
    .map((value, i) =>
      value === undefined
        ? ""
        : (values[i - 1] === undefined ? "M" : "L") +
          (i + 0.5) +
          " " +
          (100 - (100 * value) / max),
    )
    .join(" ");
}

function scaleStep(peak: number) {
  const step = peak / 4;
  const unit = 10 ** Math.floor(Math.log10(step));
  return (Math.ceil((step / unit) * 4) * unit) / 4;
}

type Props = {
  slots: Slot[];
  horizon: number;
  minute: number;
  choose: (minute: number) => void;
};

export function Timeline({ slots, horizon, minute, choose }: Props) {
  const [latency, setLatency] = useState(false);
  const [hover, setHover] = useState<number>();
  const rounded = scaleStep(
    Math.max(1, ...slots.map((f) => (latency ? f?.p95 : f?.calls) ?? 0)),
  );
  const step = latency ? rounded : Math.ceil(rounded);
  const height = (value: number) => (value * 25) / step + "%";
  const tip = hover === undefined ? undefined : slots[hover + 12];
  const unknown = slots.some((f) => f && f.known < f.calls);

  function navigate(event: KeyboardEvent<HTMLButtonElement>, m: number) {
    const target = new Map([
      ["ArrowLeft", m - 1],
      ["ArrowRight", m + 1],
      ["Home", -12],
      ["End", 11],
    ]).get(event.key);
    if (target === undefined) return;
    event.preventDefault();
    if (target < -12 || target > 11) return;
    choose(target);
    event.currentTarget.parentElement
      ?.querySelector<HTMLButtonElement>('[data-minute="' + target + '"]')
      ?.focus({ preventScroll: true });
  }
  return (
    <div className="plot">
      <div className="chart-head row">
        <div
          className="segments modes"
          role="group"
          aria-label="Timeline metric"
        >
          <button aria-pressed={!latency} onClick={() => setLatency(false)}>
            <BarChart3 /> Calls
          </button>
          <button aria-pressed={latency} onClick={() => setLatency(true)}>
            <ChartLine /> p95 latency
          </button>
        </div>
        <div className="legend">
          {latency ? (
            <span>p95 (ms)</span>
          ) : (
            <>
              <span>Success</span>
              <span>Failed</span>
              {unknown && <span>Unknown</span>}
            </>
          )}
        </div>
      </div>
      <div
        className={"graph" + (horizon < 12 ? " focused" : "")}
        role="group"
        aria-label="Minute timeline. Use left and right arrows to inspect each minute."
      >
        {[0, 1, 2, 3, 4].map((tick) => (
          <div
            className="gridline"
            key={tick}
            style={{ bottom: tick * 25 + "%" }}
          >
            <span>
              {tick * step >= 1000
                ? (tick * step) / 1000 + "k"
                : fmt(tick * step)}
            </span>
          </div>
        ))}
        <div
          className="window"
          style={{ insetInline: ((12 - horizon) / 24) * 100 + "%" }}
        />
        <div className="marker">
          <span>
            <Zap />
            Fault injected
          </span>
        </div>
        {latency && (
          <svg
            className="latency-line"
            viewBox="0 0 24 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d={seriesPath(
                slots.map((f) => f?.p95),
                step * 4,
              )}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        )}
        {slots.map((f, i) => {
          const m = i - 12;
          const selected = minute === m;
          return (
            <button
              key={m}
              className={"col" + (inWindow(m, horizon) ? "" : " dim")}
              aria-pressed={selected}
              aria-label={
                rel(m) +
                (f
                  ? ", " +
                    f.failed +
                    " failed, " +
                    f.known +
                    " known statuses, " +
                    f.calls +
                    " calls, p95 " +
                    f.p95.toFixed(2) +
                    " milliseconds"
                  : ", no calls recorded")
              }
              tabIndex={selected ? 0 : -1}
              data-minute={m}
              onKeyDown={(e) => navigate(e, m)}
              onClick={() => {
                choose(m);
                setHover(undefined);
              }}
              onMouseEnter={() => setHover(m)}
              onMouseLeave={() => setHover(undefined)}
              onFocus={(e) => {
                if (e.currentTarget.matches(":focus-visible")) setHover(m);
              }}
              onBlur={() => setHover(undefined)}
            >
              {f &&
                (latency ? (
                  <i className="point" style={{ bottom: height(f.p95) }} />
                ) : (
                  <span className="stack" style={{ height: height(f.calls) }}>
                    <i
                      className="ok"
                      style={{ flexGrow: f.known - f.failed }}
                    />
                    <i className="bad" style={{ flexGrow: f.failed }} />
                    <i
                      className="unknown"
                      style={{ flexGrow: f.calls - f.known }}
                    />
                  </span>
                ))}
              {!f && <i className="absent" />}
            </button>
          );
        })}
        <div className="axis" aria-hidden="true">
          {[-12, -8, -4, 0, 4, 8, 12].map((i) => (
            <span key={i}>{rel(i)}</span>
          ))}
        </div>
        {hover !== undefined && (
          <div
            className="tip"
            aria-hidden="true"
            style={{
              left:
                "clamp(77px, " +
                ((hover + 12.5) / 24) * 100 +
                "%, 100% - 77px)",
            }}
          >
            <b>
              {rel(hover)} → {rel(hover + 1)}
            </b>
            {tip ? (
              <>
                <span>
                  {tip.failed} / {tip.known} failed
                </span>
                <span>p95 {tip.p95.toFixed(2)} ms</span>
                {tip.calls > tip.known && (
                  <span>{tip.calls - tip.known} unknown</span>
                )}
              </>
            ) : (
              <span>No calls recorded</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
