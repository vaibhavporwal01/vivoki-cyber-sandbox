"""Business logic between routers and the database."""
from collections import Counter
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from . import models as m
from . import schemas as sc
from .scenario.loader import get_scenario
from .scoring.engine import AttemptSnapshot, ReplySnapshot, score_attempt
from .scoring.text_rules import word_count


# ---------------- helpers ----------------
def get_attempt(db: Session, attempt_id: str, *, editable: bool = False) -> m.Attempt:
    a = db.get(m.Attempt, attempt_id)
    if not a:
        raise HTTPException(404, "Attempt not found")
    if editable and a.status != "in_progress":
        raise HTTPException(409, "Attempt already submitted")
    return a


def log_action(db: Session, attempt_id: str, type_: str, target: str | None = None,
               payload: dict | None = None, client_ts: datetime | None = None) -> None:
    db.add(m.Action(attempt_id=attempt_id, type=type_, target=target,
                    payload=payload or {}, client_ts=client_ts))


def _bad(msg: str):
    raise HTTPException(422, msg)


# ---------------- attempts ----------------
def start_attempt(db: Session, data: sc.StartAttemptIn) -> m.Attempt:
    s = get_scenario()
    cand = db.scalar(select(m.Candidate).where(m.Candidate.email == data.email.lower()))
    if not cand:
        cand = m.Candidate(name=data.name, email=data.email.lower())
        db.add(cand)
        db.flush()
    a = m.Attempt(candidate_id=cand.id, scenario_id=s.id, scenario_version=s.version)
    db.add(a)
    db.flush()
    log_action(db, a.id, "attempt_started")
    db.commit()
    return a


def attempt_out(a: m.Attempt) -> dict:
    return {"id": a.id, "scenario_id": a.scenario_id, "scenario_version": a.scenario_version,
            "status": a.status, "started_at": a.started_at, "submitted_at": a.submitted_at,
            "candidate_name": a.candidate.name}


def attempt_state(a: m.Attempt) -> dict:
    opened = sorted({x.target for x in a.actions if x.type == "open_evidence" and x.target})
    return {
        **attempt_out(a),
        "opened_evidence": opened,
        "flags": [{"evidence_id": f.evidence_id, "line_no": f.line_no, "note": f.note} for f in a.flags],
        "triage": {t.finding_id: {"classification": t.classification, "severity": t.severity,
                                  "linked_evidence": t.linked_evidence, "rationale": t.rationale}
                   for t in a.triage},
        "containment": sorted(c.action_id for c in a.containment),
        "compliance": {c.question_id: c.answer for c in a.compliance},
        "responses": {r.message_id: {"action": r.action, "body": r.body, "forward_to": r.forward_to,
                                     "sent_at": r.sent_at.isoformat()} for r in a.responses},
    }


# ---------------- events & state updates ----------------
def record_events(db: Session, a: m.Attempt, data: sc.EventsIn) -> int:
    ev_ids = set(get_scenario().evidence_by_id())
    for e in data.events:
        if e.type == "open_evidence" and e.target not in ev_ids:
            _bad(f"Unknown evidence {e.target}")
        log_action(db, a.id, e.type, e.target, e.payload, e.client_ts)
    db.commit()
    return len(data.events)


def set_flag(db: Session, a: m.Attempt, data: sc.FlagIn) -> None:
    ev = get_scenario().evidence_by_id().get(data.evidence_id)
    if not ev:
        _bad("Unknown evidence")
    if data.line_no > len(ev.lines):
        _bad("Line out of range")
    existing = db.scalar(select(m.EvidenceFlag).where(
        m.EvidenceFlag.attempt_id == a.id, m.EvidenceFlag.evidence_id == data.evidence_id,
        m.EvidenceFlag.line_no == data.line_no))
    if data.flagged and not existing:
        db.add(m.EvidenceFlag(attempt_id=a.id, evidence_id=data.evidence_id, line_no=data.line_no, note=data.note))
    elif data.flagged and existing:
        existing.note = data.note
    elif not data.flagged and existing:
        db.delete(existing)
    log_action(db, a.id, "flag_line" if data.flagged else "unflag_line", data.evidence_id,
               {"line_no": data.line_no})
    db.commit()


def set_triage(db: Session, a: m.Attempt, finding_id: str, data: sc.TriageIn) -> None:
    s = get_scenario()
    if finding_id not in s.finding_ids:
        _bad("Unknown finding")
    if data.classification and data.classification not in s.classification_ids:
        _bad("Invalid classification")
    if data.severity and data.severity not in s.severity_ids:
        _bad("Invalid severity")
    bad_ev = set(data.linked_evidence) - set(s.evidence_by_id())
    if bad_ev:
        _bad(f"Unknown evidence: {sorted(bad_ev)}")
    row = db.scalar(select(m.TriageDecision).where(
        m.TriageDecision.attempt_id == a.id, m.TriageDecision.finding_id == finding_id))
    if not row:
        row = m.TriageDecision(attempt_id=a.id, finding_id=finding_id)
        db.add(row)
    row.classification = data.classification
    row.severity = data.severity
    row.linked_evidence = sorted(set(data.linked_evidence))
    row.rationale = data.rationale
    log_action(db, a.id, "triage_update", finding_id, data.model_dump())
    db.commit()


def set_containment(db: Session, a: m.Attempt, data: sc.ContainmentIn) -> None:
    s = get_scenario()
    ids = set(data.action_ids)
    if ids - s.action_ids:
        _bad(f"Unknown actions: {sorted(ids - s.action_ids)}")
    current = {c.action_id for c in a.containment}
    db.execute(delete(m.ContainmentSelection).where(
        m.ContainmentSelection.attempt_id == a.id, m.ContainmentSelection.action_id.in_(current - ids)))
    for aid in sorted(ids - current):
        db.add(m.ContainmentSelection(attempt_id=a.id, action_id=aid))
    log_action(db, a.id, "containment_update", None,
               {"added": sorted(ids - current), "removed": sorted(current - ids)})
    db.commit()


def set_compliance(db: Session, a: m.Attempt, question_id: str, data: sc.ComplianceIn) -> None:
    q = get_scenario().question_by_id().get(question_id)
    if not q:
        _bad("Unknown question")
    valid = {o.id for o in q.options}
    ans = list(dict.fromkeys(data.answer))
    if set(ans) - valid:
        _bad("Invalid option")
    if q.type == "single" and len(ans) != 1:
        _bad("Single-choice question takes exactly one answer")
    row = db.scalar(select(m.ComplianceAnswer).where(
        m.ComplianceAnswer.attempt_id == a.id, m.ComplianceAnswer.question_id == question_id))
    if not row:
        row = m.ComplianceAnswer(attempt_id=a.id, question_id=question_id)
        db.add(row)
    row.answer = ans
    log_action(db, a.id, "compliance_answer", question_id, {"answer": ans})
    db.commit()


def respond_message(db: Session, a: m.Attempt, message_id: str, data: sc.MessageResponseIn) -> None:
    s = get_scenario()
    msg = s.message_by_id().get(message_id)
    if not msg:
        _bad("Unknown message")
    if data.action not in msg.allowed_actions:
        _bad("Action not allowed for this message")
    if data.action == "reply" and len(data.body) < 10:
        _bad("Reply is too short")
    if data.action == "forward" and data.forward_to not in s.forward_target_ids:
        _bad("Choose a valid forward target")
    if db.scalar(select(m.MessageResponse).where(
            m.MessageResponse.attempt_id == a.id, m.MessageResponse.message_id == message_id)):
        raise HTTPException(409, "You already responded to this message")
    db.add(m.MessageResponse(attempt_id=a.id, message_id=message_id, action=data.action,
                             forward_to=data.forward_to if data.action == "forward" else None,
                             body=data.body, word_count=word_count(data.body)))
    log_action(db, a.id, "message_" + data.action, message_id,
               {"forward_to": data.forward_to, "words": word_count(data.body)})
    db.commit()


# ---------------- submission & scoring ----------------
def snapshot(a: m.Attempt) -> AttemptSnapshot:
    counts = Counter(x.type for x in a.actions)
    return AttemptSnapshot(
        opened_evidence={x.target for x in a.actions if x.type == "open_evidence" and x.target},
        flags={(f.evidence_id, f.line_no) for f in a.flags},
        triage={t.finding_id: {"classification": t.classification, "severity": t.severity,
                               "linked_evidence": t.linked_evidence} for t in a.triage},
        containment={c.action_id for c in a.containment},
        compliance={c.question_id: c.answer for c in a.compliance},
        replies={r.message_id: ReplySnapshot(r.action, r.body, r.forward_to) for r in a.responses},
        integrity_events=dict(counts),
        duration_seconds=a.duration_seconds,
    )


def submit_attempt(db: Session, a: m.Attempt) -> m.Result:
    now = datetime.now(timezone.utc)
    started = a.started_at
    a.status = "submitted"
    a.submitted_at = now
    a.duration_seconds = int((now - started).total_seconds())
    log_action(db, a.id, "attempt_submitted")
    db.flush()
    db.refresh(a)

    out = score_attempt(snapshot(a))
    res = m.Result(attempt_id=a.id, overall_score=out["overall_score"], level=out["level"],
                   rubric_version=out["rubric_version"], llm_used=out["llm_used"],
                   strengths=out["strengths"], weaknesses=out["weaknesses"],
                   recommendations=out["recommendations"], integrity=out["integrity"])
    for sk in out["skills"]:
        res.skills.append(m.SkillScore(skill_id=sk["skill_id"], score=sk["score"], max_score=sk["max_score"],
                                       level=sk["level"], feedback=sk["feedback"], breakdown=sk["breakdown"]))
    db.add(res)
    db.commit()
    return res


def result_out(a: m.Attempt) -> dict:
    res = a.result
    if not res:
        raise HTTPException(404, "Result not available yet")
    names = {sk.id: sk.name for sk in get_scenario().skills}
    order = {sid: i for i, sid in enumerate(names)}
    return {
        "attempt_id": a.id, "candidate_name": a.candidate.name,
        "overall_score": res.overall_score, "level": res.level, "rubric_version": res.rubric_version,
        "llm_used": res.llm_used,
        "skills": [{"skill_id": s.skill_id, "name": names[s.skill_id], "score": s.score, "max_score": s.max_score,
                    "level": s.level, "feedback": s.feedback, "breakdown": s.breakdown}
                   for s in sorted(res.skills, key=lambda x: order[x.skill_id])],
        "strengths": res.strengths, "weaknesses": res.weaknesses,
        "recommendations": res.recommendations, "integrity": res.integrity, "created_at": res.created_at,
    }
