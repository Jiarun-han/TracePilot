"""Download public RE3-OB parquet only. No raw telemetry is published."""

import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pandas as pd
import requests

root = Path(".raw")
root.mkdir(exist_ok=True)
url = "https://huggingface.co/datasets/phamquiluan/RCAEval/resolve/main/"


def fetch(pair):
    case, file = pair
    path = root / f"{case}-{file}.parquet"
    if path.exists():
        return
    for attempt in range(4):
        try:
            r = requests.get(f"{url}{case}/{file}.parquet", timeout=60)
            r.raise_for_status()
            if r.content[:4] != b"PAR1" or r.content[-4:] != b"PAR1":
                raise ValueError("Not Parquet")
            path.write_bytes(r.content)
            return
        except (requests.RequestException, ValueError):
            if attempt == 3:
                raise
            time.sleep(2**attempt)


if __name__ == "__main__":
    if not (root / "index.csv").exists():
        pd.read_parquet(url + "cases.parquet").to_csv(root / "index.csv", index=False)
    cases = pd.read_csv(root / "index.csv").query("dataset=='RE3-OB'")
    with ThreadPoolExecutor(4) as pool:
        list(
            pool.map(
                fetch,
                [(c, f) for c in cases.case for f in ("traces", "logs", "metrics")],
            )
        )
