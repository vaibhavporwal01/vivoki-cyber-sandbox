"""Request/response models. Field-level validation lives here; checks against
scenario content (does finding F9 exist?) live in services.validate_*."""
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

EVENT_TYPES = Literal[
    "open_evidence", "view_finding", "open_message", "switch_panel",
    "tab_hidden", "tab_visible", "paste_blocked", "copy_blocked", "draft_started",
]


class StartAttemptIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        v = " ".join(v.split())
        if len(v) < 2:
            raise ValueError("name too short")
        return v


class EventIn(BaseModel):
    type: EVENT_TYPES
    target: str | None = Field(default=None, max_length=64)
    payload: dict[str, Any] = Field(default_factory=dict)
    client_ts: datetime | None = None


class EventsIn(BaseModel):
    events: list[EventIn] = Field(min_length=1, max_length=50)


class FlagIn(BaseModel):
    evidence_id: str = Field(max_length=16)
    line_no: int = Field(ge=1, le=10_000)
    flagged: bool
    note: str | None = Field(default=None, max_length=300)


class TriageIn(BaseModel):
    classification: str | None = Field(default=None, max_length=32)
    severity: str | None = Field(default=None, max_length=16)
    linked_evidence: list[str] = Field(default_factory=list, max_length=20)
    rationale: str | None = Field(default=None, max_length=1000)


class ContainmentIn(BaseModel):
    action_ids: list[str] = Field(max_length=30)


class ComplianceIn(BaseModel):
    answer: list[str] = Field(min_length=1, max_length=10)


class MessageResponseIn(BaseModel):
    action: Literal["reply", "forward"]
    body: str = Field(default="", max_length=5000)
    forward_to: str | None = Field(default=None, max_length=32)

    @field_validator("body")
    @classmethod
    def trim(cls, v: str) -> str:
        return v.strip()


# ---------------- responses ----------------
class AttemptOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    scenario_id: str
    scenario_version: str
    status: str
    started_at: datetime
    submitted_at: datetime | None
    candidate_name: str


class AttemptStateOut(AttemptOut):
    opened_evidence: list[str]
    flags: list[dict]
    triage: dict[str, dict]
    containment: list[str]
    compliance: dict[str, list[str]]
    responses: dict[str, dict]


class ComponentOut(BaseModel):
    id: str
    label: str
    points: float
    max: float
    pct: float
    notes: list[str]


class SkillOut(BaseModel):
    skill_id: str
    name: str
    score: float
    max_score: float
    level: str
    feedback: str
    breakdown: list[ComponentOut]


class ResultOut(BaseModel):
    attempt_id: str
    candidate_name: str
    overall_score: float
    level: str
    rubric_version: str
    llm_used: bool
    skills: list[SkillOut]
    strengths: list[dict]
    weaknesses: list[dict]
    recommendations: list[dict]
    integrity: dict
    created_at: datetime
