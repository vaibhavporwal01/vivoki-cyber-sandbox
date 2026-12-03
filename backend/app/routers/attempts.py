from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from .. import schemas as sc
from .. import services as svc
from ..database import get_db

router = APIRouter(prefix="/api/attempts", tags=["attempts"])


@router.post("", status_code=status.HTTP_201_CREATED, response_model=sc.AttemptOut)
def start(data: sc.StartAttemptIn, db: Session = Depends(get_db)):
    return svc.attempt_out(svc.start_attempt(db, data))


@router.get("/{attempt_id}", response_model=sc.AttemptStateOut)
def state(attempt_id: str, db: Session = Depends(get_db)):
    """Full saved state so the workspace can resume after a refresh."""
    return svc.attempt_state(svc.get_attempt(db, attempt_id))


@router.post("/{attempt_id}/events")
def events(attempt_id: str, data: sc.EventsIn, db: Session = Depends(get_db)):
    n = svc.record_events(db, svc.get_attempt(db, attempt_id, editable=True), data)
    return {"recorded": n}


@router.put("/{attempt_id}/flags")
def flag(attempt_id: str, data: sc.FlagIn, db: Session = Depends(get_db)):
    svc.set_flag(db, svc.get_attempt(db, attempt_id, editable=True), data)
    return {"ok": True}


@router.put("/{attempt_id}/triage/{finding_id}")
def triage(attempt_id: str, finding_id: str, data: sc.TriageIn, db: Session = Depends(get_db)):
    svc.set_triage(db, svc.get_attempt(db, attempt_id, editable=True), finding_id, data)
    return {"ok": True}


@router.put("/{attempt_id}/containment")
def containment(attempt_id: str, data: sc.ContainmentIn, db: Session = Depends(get_db)):
    svc.set_containment(db, svc.get_attempt(db, attempt_id, editable=True), data)
    return {"ok": True}


@router.put("/{attempt_id}/compliance/{question_id}")
def compliance(attempt_id: str, question_id: str, data: sc.ComplianceIn, db: Session = Depends(get_db)):
    svc.set_compliance(db, svc.get_attempt(db, attempt_id, editable=True), question_id, data)
    return {"ok": True}


@router.post("/{attempt_id}/messages/{message_id}/respond", status_code=status.HTTP_201_CREATED)
def respond(attempt_id: str, message_id: str, data: sc.MessageResponseIn, db: Session = Depends(get_db)):
    svc.respond_message(db, svc.get_attempt(db, attempt_id, editable=True), message_id, data)
    return {"ok": True}


@router.post("/{attempt_id}/submit", response_model=sc.ResultOut)
def submit(attempt_id: str, db: Session = Depends(get_db)):
    a = svc.get_attempt(db, attempt_id, editable=True)
    svc.submit_attempt(db, a)
    db.refresh(a)
    return svc.result_out(a)


@router.get("/{attempt_id}/result", response_model=sc.ResultOut)
def result(attempt_id: str, db: Session = Depends(get_db)):
    return svc.result_out(svc.get_attempt(db, attempt_id))


@router.get("/{attempt_id}/actions")
def actions(attempt_id: str, db: Session = Depends(get_db)):
    """Audit trail of every interaction, for reviewers."""
    a = svc.get_attempt(db, attempt_id)
    return [{"id": x.id, "type": x.type, "target": x.target, "payload": x.payload,
             "created_at": x.created_at} for x in a.actions]
