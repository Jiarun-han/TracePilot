"""Reduce RE3-OB client calls, error signatures and CPU samples to minutes."""

import json
import re
from pathlib import Path

import pandas as pd

RAW = Path(".raw")
SIG = re.compile(
    r"\b(?:[A-Za-z]+\.)*[A-Za-z]+(?:Exception|Error)\b|\b(?:SEVERE|ERROR|FATAL)\b"
)


def parse(c):
    def read(name):
        return pd.read_parquet(RAW / f"{c.case}-{name}.parquet")

    t, l, m = map(read, ["traces", "logs", "metrics"])
    if len(t) != c.n_traces or len(l) != c.n_logs:
        raise ValueError(f"Incomplete download {c.case}")
    x = t.operationName.str.extract(r"^hipstershop\.(\w+)/(\w+)$")
    t["service"] = x[0].str.lower()
    t["op"] = x[1]
    # One side of each call only. Avoid counting server spans and grpc wrappers.
    r = t.loc[t.service.notna() & t.service.ne(t.serviceName)].copy()
    r["minute"] = (r.startTime // 1_000_000 - c.inject_time) // 60
    r = r.loc[r.minute.between(-12, 11)]
    if r.duplicated(["traceID", "spanID"]).any():
        raise ValueError("duplicate client span")
    r["failed"] = r.statusCode.ne(0)
    rows = []
    for (service, op, minute), g in r.groupby(["service", "op", "minute"], sort=True):
        errors = g.loc[g.failed.fillna(False)]
        sample = errors.iloc[0] if len(errors) else g.iloc[0]
        rows.append(
            {
                "service": service,
                "op": op,
                "minute": int(minute),
                "calls": len(g),
                "known": int(g.statusCode.count()),
                "failed": len(errors),
                "p95": round(float(g.duration.quantile(0.95)) / 1000, 3),
                "sample": {
                    "trace": sample.traceID,
                    "caller": sample.serviceName,
                    "code": None
                    if pd.isna(sample.statusCode)
                    else int(sample.statusCode),
                    "us": int(sample.duration),
                    "at": int(sample.startTime // 1_000_000),
                },
            }
        )
    l["minute"] = (l.timestamp - c.inject_time) // 60
    l["signature"] = l.message.str.extract("(" + SIG.pattern + ")", expand=False)
    m["minute"] = (m.time - c.inject_time) // 60
    logs = {}
    for key, g in l.groupby(["container_name", "minute"]):
        sig = g.signature.dropna()
        logs[key] = (len(sig), None if sig.empty else sig.value_counts().index[0])
    cpu = m.groupby("minute").mean(numeric_only=True)
    signals = []
    for service in sorted(r.service.unique()):
        for minute in range(-12, 12):
            n, label = logs.get((service, minute), (0, None))
            v = cpu.get(service + "_cpu", pd.Series(dtype=float)).get(minute)
            signals.append(
                {
                    "service": service,
                    "minute": minute,
                    "errors": n,
                    "signature": label,
                    "cpu": None if pd.isna(v) else round(float(v), 3),
                }
            )
    return {
        "source": c.case,
        "gold": c.root_cause_service,
        "epoch": int(c.inject_time),
        "spans": len(t),
        "logs": len(l),
        "rpc": rows,
        "signals": signals,
    }


if __name__ == "__main__":
    cases = (
        pd.read_csv(RAW / "index.csv").query("dataset=='RE3-OB'").sort_values("case")
    )
    for row in cases.itertuples():
        path = RAW / (row.case + ".json")
        print(row.case, flush=True)
        path.write_text(json.dumps(parse(row), allow_nan=False, separators=(",", ":")))
