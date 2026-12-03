# Vivoki Sandbox: Cybersecurity & Compliance

An interactive skills-assessment sandbox for Vivoki's **Cybersecurity & Compliance** pillar. The candidate works a live incident inside a SOC-style workspace instead of answering a quiz. Every action is stored, and three skills are scored with a transparent, rule-based rubric.

**Scenario:** *INC-2047, Shadow AI Data Exposure at Finvera Payments* (fictional). A finance analyst uploaded a 12,480-row customer KYC export to a public AI chatbot, and a sideloaded browser extension quietly sent data to an unknown domain. The alert queue also contains two convincing false positives. The candidate has 45 minutes.

| Skill | What it measures | How it's captured |
|---|---|---|
| **1. Evidence Analysis & Incident Triage** | Separates signal from noise, backs decisions with evidence, contains without destroying evidence | Files opened, log lines flagged, alert classification + severity, evidence links, containment plan |
| **2. Compliance & Regulatory Judgment** | Applies data classification, internal policy and CERT-In / RBI / DPDP obligations to the facts | 7 structured decisions in the Compliance tab |
| **3. Stakeholder Communication** | Writes the right message, at the right level of detail, for each audience | Replies and routing for 4 inbound messages (CISO, involved employee, support lead, journalist) |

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

```
┌──────────────────────── Next.js 15 (App Router, TypeScript, Tailwind v4) ───────────────────────┐
│  /                    landing + start form                                                       │
│  /sandbox/[id]        Workspace ─┬─ EvidenceVault ─ TriageWorkspace ─ StakeholderInbox ─ Submit  │
│                                  └─ Telemetry (batched events, visibility tracking)              │
│  /sandbox/[id]/summary  results     /rubric  public scoring rubric                               │
└───────────────────────────────────────────┬──────────────────────────────────────────────────────┘
                                            │ JSON / REST (optimistic UI, every change persisted)
┌───────────────────────────────────────────▼──────────────────────────────────────────────────────┐
│ FastAPI                                                                                          │
│  routers/  scenario.py (content, public rubric) · attempts.py (state, actions, submit, result)   │
│  schemas.py  Pydantic validation (types, lengths, enums, e-mail)                                 │
│  services.py business rules + validation against scenario ids, append-only action log            │
│  scenario/  scenario.json (content, safe for client) · rubric.json (answer key, server only)     │
│             loader.py validates both files and cross-checks them at startup                      │
│  scoring/   engine.py (pure, rule-based) · text_rules.py (phrase-group matching) · llm.py (opt.)  │
│  models.py  SQLAlchemy 2.0 ORM ── SQLite (default) or PostgreSQL via DATABASE_URL                │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
```

Design decisions:

- **Content as data.** The scenario and the rubric are JSON files. A new scenario for another pillar means new JSON, not new code. `loader.py` fails fast if the rubric references a line, finding or option that doesn't exist.
- **Answer key never reaches the browser.** `/api/scenario` serves content only. `/api/rubric` serves components and weights with the answers removed. A test enforces both.
- **State tables plus an event log.** Current answers live in typed state tables, which the scorer reads. Every interaction is also appended to `actions` for audit, replay and integrity signals.
- **Pure scoring engine.** `score_attempt(snapshot)` takes a plain dataclass, so the full rubric is unit-tested without a database.
- **AI is optional and bounded.** With `GROQ_API_KEY` set, an LLM rates each written-reply criterion from 0 to 1, and that rating counts for 30% of the criterion's points. The rules still supply the other 70%, and every penalty stays rule-based. If the call fails, times out or returns malformed output, scoring falls back to 100% rules.

---

## Setup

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

Tables are created automatically on first start (`vivoki_sandbox.db`). For PostgreSQL, set `DATABASE_URL=postgresql+psycopg://user:pass@host:5432/vivoki` and `pip install "psycopg[binary]"`.

### Tests

```bash
cd backend && pytest -q
```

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
docs/
```

The scenario, company, people and domains are fictional. The policy extract in the evidence summarises Indian notification obligations (CERT-In 6-hour reporting, DPDP Act breach intimation) for assessment purposes. It is not legal advice.
