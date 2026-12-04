# Vivoki Sandbox: Cybersecurity & Compliance

[![CI](https://github.com/vaibhavporwal01/vivoki-cyber-sandbox/actions/workflows/ci.yml/badge.svg)](https://github.com/vaibhavporwal01/vivoki-cyber-sandbox/actions/workflows/ci.yml)
![Next.js](https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688?logo=fastapi&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-compose-2496ED?logo=docker&logoColor=white)

**Live demo:** [vivoki-cyber-sandbox.vercel.app](https://vivoki-cyber-sandbox.vercel.app) · **API docs:** [vivoki-sandbox-api.onrender.com/docs](https://vivoki-sandbox-api.onrender.com/docs)

> The API runs on Render's free tier and sleeps after 15 minutes idle, so the first load can take about 50 seconds.


An interactive skills-assessment sandbox for Vivoki's **Cybersecurity & Compliance** pillar. The candidate works a live incident inside a SOC-style workspace instead of answering a quiz. Every action is stored, and three skills are scored with a transparent, rule-based rubric.

**Scenario:** *INC-2047, Shadow AI Data Exposure at Finvera Payments* (fictional). A finance analyst uploaded a 12,480-row customer KYC export to a public AI chatbot, and a sideloaded browser extension quietly sent data to an unknown domain. The alert queue also contains two convincing false positives. The candidate has 45 minutes.

| Skill | What it measures | How it's captured |
|---|---|---|
| **1. Evidence Analysis & Incident Triage** | Separates signal from noise, backs decisions with evidence, contains without destroying evidence | Files opened, log lines flagged, alert classification + severity, evidence links, containment plan |
| **2. Compliance & Regulatory Judgment** | Applies data classification, internal policy and CERT-In / RBI / DPDP obligations to the facts | 7 structured decisions in the Compliance tab |
| **3. Stakeholder Communication** | Writes the right message, at the right level of detail, for each audience | Replies and routing for 4 inbound messages (CISO, involved employee, support lead, journalist) |

![Evidence Vault](docs/screenshots/02-evidence-vault.png)

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/01-landing.png" alt="Landing page"><br><sub><b>Landing</b> · briefing, skills and start form</sub></td>
    <td width="50%"><img src="docs/screenshots/03-triage-alerts.png" alt="Alert queue"><br><sub><b>Triage: alert queue</b> · classify, size, link evidence</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/04-containment.png" alt="Containment plan"><br><sub><b>Triage: containment</b> · 14 actions, 6 harmful</sub></td>
    <td><img src="docs/screenshots/05-compliance.png" alt="Compliance decisions"><br><sub><b>Triage: compliance</b> · policy and regulator calls</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/06-stakeholder-inbox.png" alt="Stakeholder inbox"><br><sub><b>Stakeholder Inbox</b> · reply or route, paste disabled</sub></td>
    <td><img src="docs/screenshots/07-summary.png" alt="Project summary"><br><sub><b>Project Summary</b> · per-skill scores and feedback</sub></td>
  </tr>
</table>

---

## Workspace

| Module | What the candidate does |
|---|---|
| **Evidence Vault** | Opens 9 case files (DLP alert, proxy logs, EDR inventory, auth logs, HR travel roster, policy, data preview, vendor terms, change calendar). Clicks line numbers to flag key indicators. |
| **Interactive Triage Workspace** | *Alert queue:* classifies 5 alerts (TP / FP / investigate), sets severity, links supporting evidence. *Containment plan:* picks from 14 actions, 6 of them harmful. *Compliance decisions:* 7 policy and regulatory calls. |
| **Stakeholder Inbox** | Messages arrive over time (0, 1, 3, 5 min). Reply or forward each one; sends are final. Paste is blocked. |
| **Project Summary** | Overall score and level, per-skill scores with expandable point-by-point reasons, strengths, weaknesses, prioritised recommendations, integrity signals. |

Integrity controls follow Vivoki's assessments: paste is disabled in reply boxes, and tab switches and paste attempts are logged and reported (not scored). A countdown timer auto-submits at 45:00. Progress is saved on every change, so a refresh resumes the attempt.

---

## Architecture

```mermaid
flowchart LR
    subgraph FE["Frontend · Next.js 15 (TypeScript, Tailwind)"]
        L["Landing<br/>/"]
        W["Workspace<br/>/sandbox/[id]"]
        S["Summary<br/>/sandbox/[id]/summary"]
        R["Rubric<br/>/rubric"]
        T["Telemetry<br/>batched events"]
    end

    subgraph BE["Backend · FastAPI"]
        RT["Routers<br/>scenario · attempts"]
        V["Pydantic schemas<br/>validation"]
        SV["Services<br/>business rules"]
        SE["Scoring engine<br/>rule-based"]
        LLM["LLM assist<br/>optional, capped 30%"]
        SC[("scenario.json<br/>rubric.json")]
    end

    DB[("SQLite / PostgreSQL<br/>via SQLAlchemy")]

    L & W & S & R -->|REST / JSON| RT
    T -->|POST /events| RT
    RT --> V --> SV
    SV --> DB
    SV -->|on submit| SE
    SE --> SC
    SE -.->|if GROQ_API_KEY| LLM
```

**Request flow for one candidate action** (for example, classifying an alert):

```mermaid
sequenceDiagram
    participant U as Candidate
    participant UI as Next.js workspace
    participant API as FastAPI
    participant DB as Database
    U->>UI: Marks F1 as True positive / Critical
    UI->>UI: Optimistic update (instant feedback)
    UI->>API: PUT /api/attempts/{id}/triage/F1
    API->>API: Pydantic + scenario validation
    API->>DB: Upsert triage_decisions row
    API->>DB: Append to actions log
    API-->>UI: 200 OK, "Saved"
    Note over U,DB: On Submit, the engine reads all state tables,<br/>scores 3 skills and stores results + skill_scores
```

| Layer | Folder | Responsibility |
|---|---|---|
| UI | `frontend/app`, `frontend/components` | Pages and the four workspace modules |
| API client | `frontend/lib/api.ts`, `telemetry.ts` | Typed fetch calls; batched event logging |
| Routes | `backend/app/routers` | HTTP endpoints only, no logic |
| Validation | `backend/app/schemas.py` | Types, lengths, enums, e-mail format |
| Business rules | `backend/app/services.py` | ID checks against the scenario, upserts, action log, submit |
| Scoring | `backend/app/scoring` | Pure rule engine, phrase matching, optional LLM |
| Content | `backend/app/scenario` | Scenario and answer key as JSON, validated at startup |
| Data | `backend/app/models.py` | SQLAlchemy ORM models |

### Design decisions

- **Content as data.** The scenario and the rubric are JSON files. A new scenario for another pillar means new JSON, not new code. `loader.py` fails fast if the rubric references a line, finding or option that doesn't exist.
- **Answer key never reaches the browser.** `/api/scenario` serves content only. `/api/rubric` serves components and weights with the answers removed. A test enforces both.
- **State tables plus an event log.** Current answers live in typed state tables, which the scorer reads. Every interaction is also appended to `actions` for audit, replay and integrity signals.
- **Pure scoring engine.** `score_attempt(snapshot)` takes a plain dataclass, so the full rubric is unit-tested without a database.
- **AI is optional and bounded.** With `GROQ_API_KEY` set, an LLM rates each written-reply criterion from 0 to 1, and that rating counts for 30% of the criterion's points. The rules still supply the other 70%, and every penalty stays rule-based. If the call fails, times out or returns malformed output, scoring falls back to 100% rules.

---

## Setup

### Option A: Docker (one command, uses PostgreSQL)

```bash
docker compose up --build
```

Open http://localhost:3000. The API runs on http://localhost:8000 (docs at `/docs`), backed by PostgreSQL 16 in a container.

### Option B: Run locally (SQLite, no Docker)

Requirements: Python 3.11+, Node 20+.

```bash
# 1. Backend
cd backend
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                                    # optional: add GROQ_API_KEY
uvicorn app.main:app --reload --port 8000               # API docs: http://localhost:8000/docs

# 2. Frontend (new terminal)
cd frontend
npm install
cp .env.example .env.local                              # NEXT_PUBLIC_API_URL=http://localhost:8000
npm run dev                                             # http://localhost:3000
```

Tables are created automatically on first start (`vivoki_sandbox.db`). To use PostgreSQL instead, set `DATABASE_URL=postgresql://user:pass@host:5432/vivoki`; the `postgres://` URLs that hosting providers give out are converted for the psycopg driver automatically.

### Tests

```bash
cd backend && pytest -q                                                   # SQLite
TEST_DATABASE_URL=postgresql://user:pass@localhost:5432/test pytest -q   # PostgreSQL
```

CI (GitHub Actions) runs the suite against **both** SQLite and PostgreSQL, type-checks and builds the frontend, and builds both Docker images on every push.

The 13 tests cover a perfect run (scores 100), an empty run (scores 0), penalties for harmful containment and decoy flags, the tool-suggested-severity trap, journalist routing, blame and disclosure penalties, the 70/30 AI blend and its fallback, request validation, answer-key leakage, the full API flow with persistence, double-submit protection and timezone-aware timestamps.

---

## API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Status and whether AI assist is on |
| GET | `/api/scenario` | Scenario content (no answers) |
| GET | `/api/rubric` | Public rubric: components, weights, levels |
| POST | `/api/attempts` | Start an attempt `{name, email}` |
| GET | `/api/attempts/{id}` | Full saved state (resume) |
| POST | `/api/attempts/{id}/events` | Batched telemetry (open file, panel switch, tab hidden, paste blocked...) |
| PUT | `/api/attempts/{id}/flags` | Flag or unflag an evidence line |
| PUT | `/api/attempts/{id}/triage/{finding_id}` | Classification, severity, linked evidence, note |
| PUT | `/api/attempts/{id}/containment` | Set selected containment actions |
| PUT | `/api/attempts/{id}/compliance/{question_id}` | Answer a compliance question |
| POST | `/api/attempts/{id}/messages/{message_id}/respond` | Reply or forward (once, final) |
| POST | `/api/attempts/{id}/submit` | Lock the attempt and score it |
| GET | `/api/attempts/{id}/result` | Stored result |
| GET | `/api/attempts/{id}/actions` | Full audit trail |

Writes return `409` after submission, and `422` for any id or option that is not in the scenario.

---

## Deployment

| Piece | Host | Config |
|---|---|---|
| API (FastAPI) | Render web service, free tier | [`render.yaml`](render.yaml) (Blueprint) |
| Database | Render PostgreSQL, free tier | same Blueprint; `DATABASE_URL` is injected automatically |
| Web (Next.js) | Vercel | root directory `frontend`, env `NEXT_PUBLIC_API_URL` |
| CI | GitHub Actions | [`.github/workflows/ci.yml`](.github/workflows/ci.yml) |

```mermaid
flowchart LR
    Dev["git push"] --> GH["GitHub"]
    GH --> CI["GitHub Actions<br/>tests · build · docker"]
    GH -->|auto-deploy| V["Vercel<br/>Next.js frontend"]
    GH -->|auto-deploy| R["Render<br/>FastAPI API"]
    R --> PG[("Render<br/>PostgreSQL")]
    U["Candidate browser"] --> V
    U -->|REST, CORS| R
```

**Steps**
1. **Render:** New → Blueprint → select this repo. Render creates `vivoki-sandbox-api` and `vivoki-db` from `render.yaml`. Copy the service URL, e.g. `https://vivoki-sandbox-api.onrender.com`.
2. **Vercel:** Add New → Project → import this repo → set **Root Directory** to `frontend` → add env var `NEXT_PUBLIC_API_URL` = the Render URL → Deploy.
3. CORS already allows `*.vercel.app` (via `CORS_ORIGIN_REGEX`), so no backend change is needed. For a custom domain, add it to `CORS_ORIGINS` on Render.

Production notes:
- **Configuration through environment variables** only (12-factor); nothing host-specific is in the code.
- **Health check:** `/api/health` reports status, AI-assist mode and the database driver; Render uses it for zero-downtime deploys.
- **Containers** run as non-root users; the frontend uses Next.js `standalone` output, so the image ships only the files it needs.
- **Free-tier caveats:** the Render service sleeps after 15 minutes idle (the first request takes about 50 seconds), and Render's free PostgreSQL expires after 30 days.

## Docs

- [`docs/DATABASE_SCHEMA.md`](docs/DATABASE_SCHEMA.md): tables, columns, relations, ER diagram
- [`docs/SCORING.md`](docs/SCORING.md): the complete rubric, every point source and how feedback is generated

## Project structure

```
backend/
  app/
    main.py  config.py  database.py  models.py  schemas.py  services.py
    routers/      attempts.py  scenario.py
    scenario/     scenario.json  rubric.json  loader.py
    scoring/      engine.py  text_rules.py  llm.py
  tests/          conftest.py  test_scoring.py  test_api.py
frontend/
  app/            page.tsx  rubric/  sandbox/[attemptId]/  sandbox/[attemptId]/summary/
  components/     Workspace  EvidenceVault  TriageWorkspace  StakeholderInbox  ui
  lib/            api.ts  types.ts  telemetry.ts
docs/            DATABASE_SCHEMA.md  SCORING.md  screenshots/
docker-compose.yml   render.yaml   .github/workflows/ci.yml
```

The scenario, company, people and domains are fictional. The policy extract in the evidence summarises Indian notification obligations (CERT-In 6-hour reporting, DPDP Act breach intimation) for assessment purposes. It is not legal advice.
