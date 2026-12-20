"""Use an isolated seeded database. All mutation checks below roll back."""

import asyncio
from concurrent.futures import ThreadPoolExecutor

import psycopg
import pytest
from fastapi.testclient import TestClient

from api.db import DSN, ROOT, VERSION, Jsonb, json, seed
from api.main import app


@pytest.fixture(scope="module")
def client():
    with psycopg.connect(DSN) as conn:
        seed(conn)
        seed(conn)
    with TestClient(
        app, backend_options={"loop_factory": asyncio.SelectorEventLoop}
    ) as c:
        yield c


def test_seed_and_grain(client):
    assert len(client.get("/api/incidents").json()) == 10
    case = client.get("/api/incidents/1").json()
    assert "gold" not in case
    rows = [r for r in case["rows"] if r["op"] == "AddItem"]
    assert len(rows) == 24
    first = next(r for r in rows if r["minute"] == 0)
    assert (first["known"], first["failed"], first["errors"]) == (31, 28, 28)
    assert sum(r["failed"] for r in rows) == 394


def test_bounds(client):
    assert client.get("/api/incidents/404").status_code == 404
    assert (
        client.post("/api/incidents/404/runs", json={"horizon": 1}).status_code == 404
    )
    for body in [
        {"horizon": 2},
        {"horizon": -1},
        {"horizon": 6, "service": "cartservice"},
    ]:
        assert client.post("/api/incidents/1/runs", json=body).status_code == 422


def test_concurrent_runs(client):
    with ThreadPoolExecutor(6) as pool:
        results = list(
            pool.map(
                lambda _: client.post(
                    "/api/incidents/1/runs", json={"horizon": 12}
                ).json(),
                range(12),
            )
        )
    assert all(r == results[0] for r in results)
    top = results[0]["ranking"][0]
    assert (top["service"], top["failed"], top["total"]) == ("cartservice", 394, 397)
    with psycopg.connect(DSN) as db:
        assert db.execute(
            "select count(*) from investigation where incident_id=1 and horizon=12"
        ).fetchone() == (1,)


def test_atomic_replacement(client):
    doc = json.loads((ROOT / "data/incident-1.json").read_text())
    doc["rpc"][0]["failed"] = 9999999
    with psycopg.connect(DSN) as db:
        with pytest.raises(psycopg.errors.CheckViolation), db.transaction():
            db.execute("select ingest(1,%s)", (Jsonb(doc),))
        assert db.execute(
            "select count(*) from rpc where incident_id=1"
        ).fetchone() == (336,)


def test_label_independence_and_missing_data(client):
    with psycopg.connect(DSN) as db, db.transaction(force_rollback=True):
        db.execute("update incident set gold='other',source='masked' where id=1")
        assert db.execute(
            "select diagnose(1,12,%s)->0->>'service'", (VERSION,)
        ).fetchone() == ("cartservice",)
        db.execute("update rpc set known=0,failed=0 where minute>=0 and incident_id=1")
        assert db.execute("select diagnose(1,12,%s)", (VERSION,)).fetchone() == ([],)


@pytest.mark.parametrize("h", [1, 3, 6, 12])
def test_replay(client, h):
    scores = []
    for i in range(1, 11):
        resp = client.post(f"/api/incidents/{i}/runs", json={"horizon": h}).json()
        scores.append(resp["ranking"][0]["service"] == resp["gold"])
    assert sum(scores) == 10
