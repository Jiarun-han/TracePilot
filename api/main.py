from contextlib import asynccontextmanager
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Path, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool, PoolTimeout
from pydantic import BaseModel, ConfigDict

from .db import DSN, ROOT, VERSION


@asynccontextmanager
async def lifespan(app):
    async with AsyncConnectionPool(
        DSN,
        min_size=1,
        max_size=8,
        timeout=4,
        kwargs={"row_factory": dict_row, "options": "-c statement_timeout=8000"},
        open=False,
    ) as pool:
        app.state.pool = pool
        yield


app = FastAPI(title="TracePilot", version="1.0", lifespan=lifespan)
Key = Annotated[int, Path(ge=1, le=2147483647)]


class Run(BaseModel):
    model_config = ConfigDict(extra="forbid")
    horizon: Literal[1, 3, 6, 12]


@app.exception_handler(PoolTimeout)
async def unavailable(_: Request, __: PoolTimeout):
    return JSONResponse({"detail": "Database unavailable"}, status_code=503)


async def one(sql, args=()):
    async with app.state.pool.connection() as conn:
        row = await (await conn.execute(sql, args)).fetchone()
        if row is None:
            raise HTTPException(404, "Incident not found")
        return row


@app.get("/api/health")
async def health():
    return await one(
        "select count(*) as incidents, %s::text as version from incident", (VERSION,)
    )


@app.get("/api/incidents/{key}")
async def incident(key: Key):
    return await one(
        "select id,epoch,spans,logs,timeline(id) as rows from incident where id=%s",
        (key,),
    )


@app.post("/api/incidents/{key}/runs")
async def investigate(key: Key, run: Run):
    return await one(
        """select investigate(id,%s,%s) as ranking,gold,source
                       from incident where id=%s""",
        (run.horizon, VERSION, key),
    )


@app.get("/api/incidents")
async def catalog():
    async with app.state.pool.connection() as conn:
        return await (
            await conn.execute("select id,epoch,spans,logs from incident order by id")
        ).fetchall()


if (ROOT / "dist").is_dir():
    app.mount("/", StaticFiles(directory=ROOT / "dist", html=True))
