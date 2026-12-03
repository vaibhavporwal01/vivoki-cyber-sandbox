# Database schema

SQLAlchemy 2.0 ORM (`backend/app/models.py`). The default is SQLite; PostgreSQL works unchanged through `DATABASE_URL`. All timestamps are stored and returned as UTC (`UTCDateTime` type decorator), and SQLite foreign keys are switched on with `PRAGMA foreign_keys=ON`.

## ER diagram

```mermaid
erDiagram
    candidates ||--o{ attempts : takes
    attempts ||--o{ actions : logs
    attempts ||--o{ evidence_flags : has
    attempts ||--o{ triage_decisions : has
    attempts ||--o{ containment_selections : has
    attempts ||--o{ compliance_answers : has
    attempts ||--o{ message_responses : has
    attempts ||--o| results : produces
    results ||--|{ skill_scores : contains

    candidates {
        string id PK
        string name
        string email
        datetime created_at
    }
    attempts {
        string id PK
        string candidate_id FK
        string scenario_id
        string scenario_version
        string status
        datetime started_at
        datetime submitted_at
        int duration_seconds
    }
    actions {
        int id PK
        string attempt_id FK
        string type
        string target
        json payload
        datetime client_ts
        datetime created_at
    }
    evidence_flags {
        int id PK
        string attempt_id FK
        string evidence_id
        int line_no
        string note
    }
    triage_decisions {
        int id PK
        string attempt_id FK
        string finding_id
        string classification
        string severity
        json linked_evidence
        text rationale
    }
    containment_selections {
        int id PK
        string attempt_id FK
        string action_id
        datetime selected_at
    }
    compliance_answers {
        int id PK
        string attempt_id FK
        string question_id
        json answer
    }
    message_responses {
        int id PK
        string attempt_id FK
        string message_id
        string action
        string forward_to
        text body
        int word_count
        datetime sent_at
    }
    results {
        int id PK
        string attempt_id FK
        float overall_score
        string level
        string rubric_version
        bool llm_used
        json strengths
        json weaknesses
        json recommendations
        json integrity
    }
    skill_scores {
        int id PK
        int result_id FK
        string skill_id
        float score
        float max_score
        string level
        text feedback
        json breakdown
    }
```

## Two kinds of table

| Kind | Tables | Written | Read by |
|---|---|---|---|
| **State** (current answer) | `evidence_flags`, `triage_decisions`, `containment_selections`, `compliance_answers`, `message_responses` | Upserted on every change; a unique constraint per `(attempt, item)` | Scoring engine; workspace resume |
| **Event log** (append-only) | `actions` | Every interaction, including state changes | Evidence coverage, integrity signals, audit trail (`GET /actions`) |
| **Output** | `results`, `skill_scores` | Once, at submit | Summary screen, reporting |

Keeping state and history apart means scoring reads one clean row per item, while reviewers can still replay how the candidate got there (for example, choosing *Reimage laptop* and then removing it).

## Tables

### candidates
| Column | Type | Notes |
|---|---|---|
| id | varchar(32) PK | uuid4 hex |
| name | varchar(120) | whitespace-normalised, min 2 chars |
| email | varchar(254), indexed | lower-cased; reused across attempts |
| created_at | timestamptz | |

### attempts
| Column | Type | Notes |
|---|---|---|
| id | varchar(32) PK | used in URLs |
| candidate_id | FK → candidates, cascade | |
| scenario_id, scenario_version | varchar | pins which content version was taken |
| status | varchar(16) | `in_progress` → `submitted`; writes return 409 after submit |
| started_at, submitted_at | timestamptz | drive the timer and duration |
| duration_seconds | int | set at submit |

### actions (append-only event log)
| Column | Type | Notes |
|---|---|---|
| id | int PK autoincrement | gives a total order |
| attempt_id | FK, indexed | |
| type | varchar(40), indexed | e.g. `attempt_started`, `open_evidence`, `flag_line`, `unflag_line`, `triage_update`, `containment_update`, `compliance_answer`, `message_reply`, `message_forward`, `switch_panel`, `view_finding`, `open_message`, `draft_started`, `tab_hidden`, `tab_visible`, `paste_blocked`, `attempt_submitted` |
| target | varchar(64) | evidence / finding / message / question id |
| payload | JSON | change details, e.g. `{"added": ["A1"], "removed": ["H1"]}` |
| client_ts | timestamptz | browser time, for latency analysis |
| created_at | timestamptz | server time |

Client-reported event types are restricted to an allow-list in `schemas.EVENT_TYPES`. State-change events are written by the server only.

### evidence_flags
Unique `(attempt_id, evidence_id, line_no)`. `line_no` is 1-based and checked against the file length.

### triage_decisions
Unique `(attempt_id, finding_id)`. `classification` ∈ `true_positive | false_positive | needs_investigation`; `severity` ∈ `low | medium | high | critical`; `linked_evidence` is a JSON list of evidence ids, checked against the scenario.

### containment_selections
Unique `(attempt_id, action_id)`. The PUT endpoint diffs the submitted set against the stored set and logs `added` / `removed`.

### compliance_answers
Unique `(attempt_id, question_id)`. `answer` is always a JSON list. Single-choice questions must hold exactly one id.

### message_responses
Unique `(attempt_id, message_id)`: one response per message, and it cannot be changed, as with real email. `action` ∈ `reply | forward`. Replies need at least 10 characters; forwards need a valid `forward_to`.

### results / skill_scores
One `results` row per attempt, with one `skill_scores` row per skill. `breakdown` stores every component's points, maximum, percentage and plain-language reasons, so the summary can be re-rendered without re-scoring and stays tied to `rubric_version`.

## Migrations

Tables are created on startup with `Base.metadata.create_all`, which is idempotent. For production, add Alembic (`alembic init`, then point `target_metadata` at `app.database.Base.metadata`).
