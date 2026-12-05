# SYNAPSE

SYNAPSE is a synthetic-data B2B identity and customer intelligence prototype. It links fragmented company records to explainable entity matches, customer profiles, purchase patterns, territory signals, and ranked prospect accounts.

> **Demo-data notice:** All company names, GSTIN-like identifiers, locations, orders, activity, match candidates, leads, and recommendations are generated synthetic data. No government, registry, or commercial data source is connected.

## What is implemented

- Overview with live PostgreSQL-backed counts, industry segments, order-value trend, and recent interaction activity.
- Mobile-first Field account brief with account search, identity status and confidence disclosure, contacts with tap-to-call/email, locations, recent purchases/interactions, predicted product interests, suggested follow-up, and expandable source evidence. Missing information is labelled Unknown.
- Customer search across company name, GSTIN, email, and phone; city/industry filters, pagination, source-backed profiles, orders, people, evidence, and recommendations.
- Interactive company/person/location/order/product graph with node-type filters, pan/zoom, selectable nodes and relationships, source records, and confidence metadata.
- Territory filters for city, district, PIN code, and industry, with account activity and a disclosed 8%-of-synthetic-revenue estimate.
- Explainable prospect rankings with reference accounts, score components, source-record identifiers, supporting fields, and a clear heuristic-not-probability disclosure.
- A deterministic Apex Robotics judge-demo scenario with fragmented records, explicit identifier conflicts, a similar but distinct business, a matching prospect, synthetic orders, evidence, and browsing signals.
- Next-need affinity rankings using synthetic purchase and browsing signals; recommendations are explicitly predictions, not confirmed customer needs.
- Data centre with paginated imported source records, candidate generation, conflict-aware human review, and an append-only decision audit.
- Entity matching with valid GSTIN checks, normalized business names, non-generic email/domain, phone, address, PIN, industry, and related-contact signals. Conflicting GSTINs block automatic acceptance; shared address and generic email alone do not form candidates.
- PostgreSQL SQLAlchemy models, an idempotent additive seed process, deterministic labelled-pair evaluator, API/resolver tests, and an audit report.

## Requirements

- Python 3.11+
- Node.js 20+
- PostgreSQL 16+, either installed locally or provided by Docker Desktop

The backend uses PostgreSQL explicitly. It does not silently fall back to SQLite or an in-memory database. `pgvector` is not required by the current MVP; the model and ingestion boundaries can be extended when vector retrieval is introduced.

## Run locally on Windows

### 1. Start PostgreSQL

With Docker Desktop installed and running, from the project root:

```powershell
docker compose up -d db
```

This starts the compose PostgreSQL service on `localhost:5432` with the local development database and credentials from `docker-compose.yml`.

If PostgreSQL is already installed locally, confirm its service and configured port before starting the Docker service; do not start a second server on an occupied port:

```powershell
Get-Service *postgres*
Test-NetConnection 127.0.0.1 -Port 5432
```

For Docker or another PostgreSQL service, create `backend\.env` from the example only when it does not already exist, then set `DATABASE_URL` to that server.

### 2. Configure and seed the API

In PowerShell, from the project root:

```powershell
if (-not (Test-Path backend\.env)) { Copy-Item backend\.env.example backend\.env }
Set-Location C:\Users\Kshitiz\SYNAPSE\backend
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m app.seed
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

The seed command creates the schema and adds missing synthetic records without replacing existing company, order, or review data. The seeded dataset contains 124 company records (including 16 prospects), 12 products, 343 orders, 124 synthetic contacts, 125 browsing signals, 124 raw imported company records, and 20 baseline match reviews. The first resolution scan adds the Apex Robotics candidate if it has not already been generated; it never merges records automatically. API documentation is at `http://127.0.0.1:8000/docs`; health check is `http://127.0.0.1:8000/api/health`.

Backend settings always load `backend\.env` relative to the application, even if Uvicorn is launched from a different working directory. The seed uses additive `Base.metadata.create_all()` initialization and is safe to rerun; it does not drop existing tables or reset review decisions.

The example connection is `postgresql+psycopg://synapse:synapse@localhost:5432/synapse`; set `DATABASE_URL` in `backend\.env` for your PostgreSQL server. `/api/health` verifies connectivity and all model tables. A missing schema returns an actionable 503; other database failures are logged with credentials redacted and reported distinctly from connection failures.

### 3. Start the dashboard

In a second PowerShell window, from the project root:

```powershell
Set-Location C:\Users\Kshitiz\SYNAPSE\frontend
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

Open `http://127.0.0.1:5173`. Set `VITE_API_URL` in `frontend\.env` when the API runs at a different origin. These commands run in separate PowerShell windows.

## Tests and production build

Run backend API and resolver tests from `backend` after PostgreSQL is running:

```powershell
python -m pytest
python -m app.evaluate_resolution
```

Build and type-check the frontend from `frontend`:

```powershell
npm run build
```

The labeled-pair evaluation is deliberately small synthetic data and is not evidence of production accuracy. Its metrics and limitations are recorded in [AUDIT.md](./AUDIT.md).

## Data architecture notes

The seed script is a synthetic source adapter, not a live ingestion integration. Company `source`, source-record identifiers, observation timestamps, confidence, and contradictions are retained alongside evidence. Future permitted source adapters should map source observations into these records and preserve provenance rather than overwrite conflicting observations. Before production use, configure managed PostgreSQL credentials, authentication/authorization, Alembic migrations, retention rules, and jurisdiction-appropriate personal/business data handling. `Base.metadata.create_all()` is currently used for MVP schema creation; it is not a production migration strategy.

## Five-minute demonstration

1. Open Overview and follow the **Apex Robotics** Demo Dataset journey card.
2. Open **Field account brief** to review Apex’s identity state, contacts, purchase and interaction history, predicted product affinity, follow-up prompt, and source evidence in one view. Search by company name, GSTIN, email, or phone; unavailable fields are labelled Unknown.
3. In Customer intelligence, compare the prefilled Apex Robotics records with Apex Robotics Components; inspect the different GSTINs, phones, source rows, and timestamps.
4. In Data & resolution, run the scan if needed. Inspect the Apex pair's matched name/domain/location signals and conflicting GSTIN/phone evidence. Reject to keep separate, or explicitly acknowledge the conflicts to approve; the decision is audited and source records remain intact.
5. Return to the Apex profile: after approval it aggregates both source records, orders, locations, evidence, and history. Open Knowledge graph to inspect the resolved-record, order, product, location, and contact relationships.
6. In Lead discovery, use the preselected Apex reference account and expand Apex Industrial Automation to see its matching evidence. In Next-need prediction, inspect the Logistics affinity and supporting synthetic browse/order records. State clearly that rankings are heuristics, not probabilities or confirmed intent.
