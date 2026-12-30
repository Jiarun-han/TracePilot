# TracePilot

[Launch the incident lab](https://jiarun-han.github.io/TracePilot/) · [Portfolio](https://jiarunhan.com/#projects) · [SQL](sql/001_core.sql) · [API](api/main.py)

Find the failing service in a recorded microservice incident. Choose a window, compare calls before and after the fault, inspect sampled spans, and check a model's ranking against the injected service.

## Try the cart incident

1. Open Incident 01 and select 1m. The minute before injection has 0 failed AddItem calls out of 43. The following minute has 28 failures out of 31.
2. Select the first coral bar. A sample shows status 9. The service logs include System.OverflowException. These signals share a time window but lack a common correlation ID.
3. Switch to 12m. After the fault, 394 of 397 calls fail (99.2%). Choose another service in the ranking (Services on small screens). Check ground truth to compare the top prediction with the injected fault. Export the JSON report to review the selected operation alongside the ranking.

Select Calls or p95 latency to change metrics without moving the cursor. Use the arrow buttons in Minute inspector or focus the selected chart minute and use Left, Right, Home or End. Minutes outside the comparison window remain available for inspection. See [DESIGN.md](DESIGN.md) for the interface decisions.

## Architecture

```text
RCAEval Parquet → Python extraction → minute facts + trace samples
                                        ↓
                      PostgreSQL functions + model weights
                         ↙                            ↘
            FastAPI / psycopg pool               PGlite / WASM
                     ↓                                 ↓
             React in Docker                    React on Pages
```

The public demo downloads compact data per case and runs PostgreSQL in the browser. History is local to the device. The Docker app uses the same SQL on PostgreSQL 17 through an asynchronous FastAPI service. Both modes compute results on demand. No API keys or uploaded telemetry are required.

### Server edition

Run `docker compose up --build --wait` and open [the app](http://127.0.0.1:8086/) or [OpenAPI](http://127.0.0.1:8086/docs). The database stays on the Compose network. Local credentials and a read-only public dataset make this a demo configuration. Do not expose it as a multi-tenant service. Run `docker compose down` to stop it.

| Endpoint | Function |
| --- | --- |
| GET /api/health | Database connectivity, corpus size and model version |
| GET /api/incidents | Case metadata without labels |
| GET /api/incidents/1 | RPC timeline and service signals |
| POST /api/incidents/1/runs | Send `{"horizon": 12}` for a ranked list and the reference label |

### Database design

- A signal has one row per incident, service and minute. RPC facts add the operation to that key. The foreign key prevents orphaned telemetry. Both sides are aggregated before joining, so 28 failed spans and 28 matching log entries cannot turn into 784 failures.
- SQL migrations carry checksums. Replacing an incident locks its key, validates the replacement and clears derived results in a single transaction. On failure the previous case stays intact. The demo reloads its fixtures at server startup.
- A unique incident/window/model key and transaction-scoped advisory locks coalesce concurrent analysis requests. Changes to model weights require a version bump. The time index supports bounded lookups. Inspect plans with `EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM features(1, 3);`. Small datasets may favor sequential scans.
- The API uses a bounded async connection pool, parameterized queries, a statement timeout and validated analysis windows. Its integration tests exercise real PostgreSQL, including rollback, concurrent duplicate requests and missing samples.

## Method

The [RCAEval dataset](https://huggingface.co/datasets/phamquiluan/RCAEval) contains controlled incidents. This project uses the 30 RE3-OB runs. It assumes the injection time is known. Each run covers up to 12 minutes on either side. The ten demo cases were reduced from 1,581,966 source spans and 695,283 log entries to 3,305 operation-minute records plus service signals.

The extractor keeps client-side hipstershop calls with a different caller and destination, counts nonzero statuses as failures and excludes missing statuses from the denominator. It retains one sample per bucket, preferring errors. Durations are converted from microseconds to milliseconds. The log regex counts selected error signatures and can miss unstructured messages. CPU values keep their source scale.

[Training](tools/train.py) uses a class-balanced logistic regression on 1,104 operation-window rows from repetitions 2 and 3. The four SQL features are failure-rate change, log-scaled excess failures per minute, log ratio of mean minute p95 latencies with a 1 ms offset, and log-scaled excess service error logs per minute. Windows without known calls on both sides are excluded. The maximum operation logit ranks each service. The UI shows signed contributions and the intercept. A score is a relative ranking, not a calibrated probability.

| Evaluation | 1 min | 3 min | 6 min | 12 min |
| --- | ---: | ---: | ---: | ---: |
| Top service matches, repetition 1 | 10/10 | 10/10 | 10/10 | 10/10 |

The same ten replays are reused across windows. Training and evaluation share fault families, service names are absent from the model inputs, and the split contains only four distinct affected services. The cart example informed initial data inspection. This is a small replay check. It cannot establish generalization to new systems or root causes.

## Development

Use Node 24, Python 3.12 and an isolated PostgreSQL 17 database. Set DATABASE_URL for the test database. Tests reseed its demo records. The default local port for direct database connections is 55436.

```sh
npm ci
npm run build
npx playwright install chromium
python -m http.server 4318 --bind 127.0.0.1 --directory dist
# In another terminal
node tests/browser.mjs
pip install -r requirements.txt
python -m pytest -q
```

To rebuild the fixtures use a clean checkout, the test database and `pip install -r requirements-data.txt`. Run `python -m tools.fetch`, `python -m tools.prepare`, then `python -m tools.train`. Training creates a scratch schema inside a rolled-back transaction. Only the derived test fixtures and model coefficients ship. CI verifies the API and browser flow before deploying the Pages build.

## Attribution

Independent portfolio rebuild of the evidence review workflow explored in [the earlier triage prototype](https://github.com/Jiarun-han/langgraph-triage-system). This implementation uses only public benchmark data. It does not contain institutional records or production telemetry.

RCAEval by Luan Pham and collaborators, [benchmark paper](https://arxiv.org/abs/2412.17015), [upstream code](https://github.com/phamquiluan/RCAEval). See [data notice](data/NOTICE.txt) for the upstream MIT license.
