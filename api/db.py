import hashlib
import json
import os
from pathlib import Path

import psycopg
from psycopg.types.json import Jsonb

ROOT = Path(__file__).resolve().parents[1]
DSN = os.getenv(
    "DATABASE_URL", "postgresql://tracepilot:dev-local-only@127.0.0.1:55436/tracepilot"
)
VERSION = "rpc-v1"


def migrate(conn):
    with conn.transaction():
        conn.execute("select pg_advisory_xact_lock(9308,0)")
        conn.execute(
            "create table if not exists migrations(name text primary key, digest text not null)"
        )
        for f in sorted((ROOT / "sql").glob("*.sql")):
            sql = f.read_text(encoding="utf-8")
            digest = hashlib.sha256(sql.encode()).hexdigest()
            old = conn.execute(
                "select digest from migrations where name=%s", (f.name,)
            ).fetchone()
            if old:
                if old[0] != digest:
                    raise RuntimeError(f"Applied migration changed: {f.name}")
                continue
            conn.execute(sql)
            conn.execute("insert into migrations values(%s,%s)", (f.name, digest))


def seed(conn):
    migrate(conn)
    with conn.transaction():
        conn.execute("select pg_advisory_xact_lock(9308,0)")
        model = json.loads((ROOT / "data/model.json").read_text())
        assert model["version"] == VERSION
        conn.execute(
            "insert into model values(%s,%s,%s) on conflict do nothing",
            (VERSION, model["bias"], model["weights"]),
        )
        stored = conn.execute(
            "select bias,weights from model where version=%s", (VERSION,)
        ).fetchone()
        if stored != (model["bias"], model["weights"]):
            raise ValueError("Changed weights require a new version")
        for path in sorted((ROOT / "data").glob("incident-*.json")):
            doc = json.loads(path.read_text())
            conn.execute("select ingest(%s,%s)", (doc["id"], Jsonb(doc)))


if __name__ == "__main__":
    with psycopg.connect(DSN) as conn:
        seed(conn)
