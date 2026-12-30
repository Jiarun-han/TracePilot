import { useState } from "react";
import { ChevronDown, MousePointer2 } from "lucide-react";
import type { Case, Rank, Result } from "./store";
import { fmt, minuteSlots, Modal, percent, rel, serviceName } from "./ui";
import { Timeline } from "./Timeline";
import { Inspector } from "./Inspector";
import { Breakdown, Ranking } from "./Ranking";

function Metrics({ item, h }: { item: Rank; h: number }) {
  const intervals = [
    { label: "before", failed: item.previous_failed, total: item.previous },
    { label: "after", failed: item.failed, total: item.total },
  ];
  return (
    <dl
      className="metrics"
      aria-label="Failure rates before and after the fault"
    >
      {intervals.map(({ label, failed, total }) => (
        <div key={label} className={label}>
          <dt>
            {h} min {label} fault
          </dt>
          <dd>
            <strong className={failed ? "error-text" : ""}>
              {percent(failed, total)}
            </strong>
            <small>
              {fmt(failed)} / {fmt(total)} failed
            </small>
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function Workbench({
  data,
  res,
  h,
  selected,
  onSelect,
}: {
  data: Case;
  res: Result;
  h: number;
  selected?: string;
  onSelect: (service: string) => void;
}) {
  const [minute, choose] = useState(0);
  const [revealed, reveal] = useState(false);
  const [picker, open] = useState(false);
  const item =
    res.ranking.find((r) => r.service === selected) ?? res.ranking[0];
  const rank = res.ranking.indexOf(item) + 1;
  const slots = minuteSlots(data.rows, item);
  const ranking = (
    <Ranking
      rows={data.rows}
      res={res}
      selected={item}
      pick={(r) => {
        onSelect(r.service);
        open(false);
      }}
      revealed={revealed}
      toggle={() => reveal(!revealed)}
    />
  );

  return (
    <div className="workspace">
      <div className="analysis">
        <section className="panel timeline">
          <div className="service-head row">
            <div className="service-route">
              <h1 aria-live="polite">
                <span className="service-name">
                  {serviceName(item.service)}
                </span>{" "}
                service
              </h1>
              <code>{item.op}</code>
            </div>
            <span className="badge">
              Rank {rank} of {res.ranking.length}
            </span>
            <button
              className="pick"
              onClick={() => open(true)}
              aria-label={
                "Service ranking, selected rank " +
                rank +
                " of " +
                res.ranking.length
              }
              aria-haspopup="dialog"
              aria-expanded={picker}
            >
              Services · {rank}/{res.ranking.length}
              <ChevronDown />
            </button>
          </div>
          <Metrics item={item} h={h} />
          <Timeline slots={slots} horizon={h} minute={minute} choose={choose} />
          <div className="caption">
            <span>
              <MousePointer2 /> Select a minute to inspect
            </span>
            <span>
              Selected{" "}
              <code>
                {rel(minute)} → {rel(minute + 1)}
              </code>
            </span>
          </div>
        </section>
        <Inspector
          epoch={data.epoch}
          minute={minute}
          horizon={h}
          fact={slots[minute + 12]}
          choose={choose}
        />
      </div>
      <aside>
        <div className="desktop-ranks">{ranking}</div>
        <Breakdown r={item} />
      </aside>
      {picker && (
        <Modal title="Service ranking" close={() => open(false)}>
          {ranking}
        </Modal>
      )}
    </div>
  );
}
