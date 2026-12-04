"""SQLAlchemy ORM models.

Two kinds of tables:
- State tables (evidence_flags, triage_decisions, containment_selections,
  compliance_answers, message_responses) hold the candidate's *current* answer
  for each item. Upserted on every change, read by the scoring engine.
- The append-only `actions` table logs *every* interaction (open file, flag,
  change answer, tab switch, paste attempt...). It never feeds scores directly
  except for evidence coverage; it exists for audit, replay and integrity.
"""
import uuid
from datetime import datetime, timezone

from sqlalchemy import (JSON, Boolean, DateTime, Float, ForeignKey, Integer,
                        String, Text, UniqueConstraint)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import TypeDecorator

from .database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return uuid.uuid4().hex


class UTCDateTime(TypeDecorator):
    """Stores UTC and always returns timezone-aware UTC datetimes.

    SQLite drops tzinfo, so without this the API would emit naive timestamps
    that browsers parse as local time (breaking the timer outside UTC).
    """
    impl = DateTime(timezone=True)
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if value is not None and value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc) if value is not None else None

    def process_result_value(self, value, dialect):
        if value is None:
            return None
        if value.tzinfo is None:                 # SQLite: naive, stored as UTC
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)    # PostgreSQL: aware, in server TZ


class Candidate(Base):
    __tablename__ = "candidates"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(254), index=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)

    attempts: Mapped[list["Attempt"]] = relationship(back_populates="candidate")


class Attempt(Base):
    __tablename__ = "attempts"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    candidate_id: Mapped[str] = mapped_column(ForeignKey("candidates.id", ondelete="CASCADE"), index=True)
    scenario_id: Mapped[str] = mapped_column(String(64))
    scenario_version: Mapped[str] = mapped_column(String(16))
    status: Mapped[str] = mapped_column(String(16), default="in_progress")  # in_progress | submitted
    started_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)
    submitted_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)

    candidate: Mapped[Candidate] = relationship(back_populates="attempts")
    actions: Mapped[list["Action"]] = relationship(cascade="all, delete-orphan", order_by="Action.id")
    flags: Mapped[list["EvidenceFlag"]] = relationship(cascade="all, delete-orphan")
    triage: Mapped[list["TriageDecision"]] = relationship(cascade="all, delete-orphan")
    containment: Mapped[list["ContainmentSelection"]] = relationship(cascade="all, delete-orphan")
    compliance: Mapped[list["ComplianceAnswer"]] = relationship(cascade="all, delete-orphan")
    responses: Mapped[list["MessageResponse"]] = relationship(cascade="all, delete-orphan")
    result: Mapped["Result | None"] = relationship(cascade="all, delete-orphan", uselist=False)


class Action(Base):
    """Append-only interaction log."""
    __tablename__ = "actions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    attempt_id: Mapped[str] = mapped_column(ForeignKey("attempts.id", ondelete="CASCADE"), index=True)
    type: Mapped[str] = mapped_column(String(40), index=True)
    target: Mapped[str | None] = mapped_column(String(64), nullable=True)
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    client_ts: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)


class EvidenceFlag(Base):
    __tablename__ = "evidence_flags"
    __table_args__ = (UniqueConstraint("attempt_id", "evidence_id", "line_no"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    attempt_id: Mapped[str] = mapped_column(ForeignKey("attempts.id", ondelete="CASCADE"), index=True)
    evidence_id: Mapped[str] = mapped_column(String(16))
    line_no: Mapped[int] = mapped_column(Integer)
    note: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)


class TriageDecision(Base):
    __tablename__ = "triage_decisions"
    __table_args__ = (UniqueConstraint("attempt_id", "finding_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    attempt_id: Mapped[str] = mapped_column(ForeignKey("attempts.id", ondelete="CASCADE"), index=True)
    finding_id: Mapped[str] = mapped_column(String(16))
    classification: Mapped[str | None] = mapped_column(String(32), nullable=True)
    severity: Mapped[str | None] = mapped_column(String(16), nullable=True)
    linked_evidence: Mapped[list] = mapped_column(JSON, default=list)
    rationale: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow, onupdate=utcnow)


class ContainmentSelection(Base):
    __tablename__ = "containment_selections"
    __table_args__ = (UniqueConstraint("attempt_id", "action_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    attempt_id: Mapped[str] = mapped_column(ForeignKey("attempts.id", ondelete="CASCADE"), index=True)
    action_id: Mapped[str] = mapped_column(String(16))
    selected_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)


class ComplianceAnswer(Base):
    __tablename__ = "compliance_answers"
    __table_args__ = (UniqueConstraint("attempt_id", "question_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    attempt_id: Mapped[str] = mapped_column(ForeignKey("attempts.id", ondelete="CASCADE"), index=True)
    question_id: Mapped[str] = mapped_column(String(16))
    answer: Mapped[list] = mapped_column(JSON, default=list)  # always a list of option ids
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow, onupdate=utcnow)


class MessageResponse(Base):
    __tablename__ = "message_responses"
    __table_args__ = (UniqueConstraint("attempt_id", "message_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    attempt_id: Mapped[str] = mapped_column(ForeignKey("attempts.id", ondelete="CASCADE"), index=True)
    message_id: Mapped[str] = mapped_column(String(16))
    action: Mapped[str] = mapped_column(String(16))  # reply | forward
    forward_to: Mapped[str | None] = mapped_column(String(32), nullable=True)
    body: Mapped[str] = mapped_column(Text, default="")
    word_count: Mapped[int] = mapped_column(Integer, default=0)
    sent_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)


class Result(Base):
    __tablename__ = "results"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    attempt_id: Mapped[str] = mapped_column(ForeignKey("attempts.id", ondelete="CASCADE"), unique=True)
    overall_score: Mapped[float] = mapped_column(Float)
    level: Mapped[str] = mapped_column(String(32))
    rubric_version: Mapped[str] = mapped_column(String(16))
    llm_used: Mapped[bool] = mapped_column(Boolean, default=False)
    strengths: Mapped[list] = mapped_column(JSON, default=list)
    weaknesses: Mapped[list] = mapped_column(JSON, default=list)
    recommendations: Mapped[list] = mapped_column(JSON, default=list)
    integrity: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)

    skills: Mapped[list["SkillScore"]] = relationship(cascade="all, delete-orphan")


class SkillScore(Base):
    __tablename__ = "skill_scores"
    __table_args__ = (UniqueConstraint("result_id", "skill_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    result_id: Mapped[int] = mapped_column(ForeignKey("results.id", ondelete="CASCADE"), index=True)
    skill_id: Mapped[str] = mapped_column(String(32))
    score: Mapped[float] = mapped_column(Float)
    max_score: Mapped[float] = mapped_column(Float, default=100)
    level: Mapped[str] = mapped_column(String(32))
    feedback: Mapped[str] = mapped_column(Text)
    breakdown: Mapped[list] = mapped_column(JSON, default=list)  # per-component points + reasons
