"""Fit on repetitions 2 & 3. Only repetition 1 is shipped to the app."""

import json
from pathlib import Path

import numpy as np
from sklearn.linear_model import LogisticRegression

from api.db import DSN, ROOT, VERSION, Jsonb, migrate, psycopg

data = ROOT / "data"
X, y = [], []
files = sorted(Path(".raw").glob("re3ob_*.json"))
assert len(files) == 30
with psycopg.connect(DSN) as db:
    # Fit inside a temporary schema. No application data is touched.
    db.execute("create schema training_scratch")
    db.execute("set local search_path to training_scratch")
    migrate(db)
    test = []
    for key, path in enumerate(files, 1):
        d = json.loads(path.read_text())
        if path.stem.endswith("_1"):
            test.append(d)
            continue
        db.execute("select ingest(%s,%s)", (key, Jsonb(d)))
        for h in (1, 3, 6, 12):
            for row in db.execute(
                "select * from features(%s,%s) order by service,op", (key, h)
            ):
                X.append(row[6:])
                y.append(int(row[0] == d["gold"]))
    classifier = LogisticRegression(class_weight="balanced", max_iter=1000).fit(
        np.array(X), y
    )
    model = {
        "version": VERSION,
        "bias": float(classifier.intercept_[0]),
        "weights": classifier.coef_[0].tolist(),
        "examples": len(y),
    }
    print(model)
    (data / "model.json").write_text(json.dumps(model, indent=2) + "\n")
    for key, d in enumerate(
        sorted(test, key=lambda d: (d["gold"] != "cartservice", d["source"])), 1
    ):
        d["id"] = key
        (data / f"incident-{key}.json").write_text(
            json.dumps(d, separators=(",", ":")) + "\n"
        )
    db.rollback()
