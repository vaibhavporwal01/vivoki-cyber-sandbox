"""Loads scenario content and rubric, validates them, and exposes lookups.

scenario.json is safe to send to the browser. rubric.json holds the answer
key and is never serialised to clients except as the redacted
`public_rubric()` view (criteria and weights, no answers).
"""
import json
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import BaseModel

HERE = Path(__file__).parent


class Option(BaseModel):
    id: str
    label: str


class Evidence(BaseModel):
    id: str
    name: str
    type: str
    source: str
    summary: str
    lines: list[str]


class Finding(BaseModel):
    id: str
    title: str
    source: str
    entity: str
    time: str
    detail: str


class ComplianceQuestion(BaseModel):
    id: str
    type: Literal["single", "multi"]
    prompt: str
    options: list[Option]


class Message(BaseModel):
    id: str
    from_name: str
    from_role: str
    from_email: str
    subject: str
    arrive_after_sec: int
    priority: str
    body: str
    allowed_actions: list[Literal["reply", "forward"]]


class Skill(BaseModel):
    id: str
    name: str
    description: str


class Scenario(BaseModel):
    id: str
    version: str
    pillar: str
    title: str
    incident_id: str
    role: str
    time_limit_minutes: int
    company: dict
    briefing: list[str]
    skills: list[Skill]
    evidence: list[Evidence]
    findings: list[Finding]
    classification_options: list[Option]
    severity_options: list[Option]
    containment_actions: list[Option]
    compliance_questions: list[ComplianceQuestion]
    messages: list[Message]
    forward_targets: list[Option]

    # ---- lookups used for request validation ----
    def evidence_by_id(self) -> dict[str, Evidence]:
        return {e.id: e for e in self.evidence}

    def question_by_id(self) -> dict[str, ComplianceQuestion]:
        return {q.id: q for q in self.compliance_questions}

    def message_by_id(self) -> dict[str, Message]:
        return {m.id: m for m in self.messages}

    @property
    def finding_ids(self) -> set[str]:
        return {f.id for f in self.findings}

    @property
    def action_ids(self) -> set[str]:
        return {a.id for a in self.containment_actions}

    @property
    def classification_ids(self) -> set[str]:
        return {o.id for o in self.classification_options}

    @property
    def severity_ids(self) -> list[str]:
        return [o.id for o in self.severity_options]

    @property
    def forward_target_ids(self) -> set[str]:
        return {o.id for o in self.forward_targets}


@lru_cache
def get_scenario() -> Scenario:
    return Scenario.model_validate(json.loads((HERE / "scenario.json").read_text()))


@lru_cache
def get_rubric() -> dict:
    rubric = json.loads((HERE / "rubric.json").read_text())
    _check_rubric(get_scenario(), rubric)
    return rubric


def _check_rubric(s: Scenario, r: dict) -> None:
    """Fail fast at startup if content and answer key drift apart."""
    assert r["scenario_id"] == s.id, "rubric does not match scenario"
    ev = s.evidence_by_id()
    for group in ("key_lines", "decoy_lines"):
        for eid, lines in r["triage"][group].items():
            assert eid in ev, f"{group}: unknown evidence {eid}"
            for ln in lines:
                assert 1 <= ln <= len(ev[eid].lines), f"{group}: {eid} line {ln} out of range"
    assert set(r["triage"]["findings"]) == s.finding_ids
    assert set(r["triage"]["containment_points"]) == s.action_ids
    assert set(r["compliance"]["components"]) == set(s.question_by_id())
    assert set(r["communication"]["messages"]) == set(s.message_by_id())
    for sk in s.skills:
        assert sk.id in r, f"rubric missing skill {sk.id}"


def public_rubric() -> dict:
    """Transparent view of how scoring works, with the answer key removed."""
    r = get_rubric()
    s = get_scenario()
    return {
        "rubric_version": r["rubric_version"],
        "levels": r["levels"],
        "skill_weights": r["skill_weights"],
        "skills": [
            {
                "id": "triage",
                "name": next(x.name for x in s.skills if x.id == "triage"),
                "components": [{"id": k, "label": v["label"], "max": v["max"]}
                               for k, v in r["triage"]["components"].items()],
            },
            {
                "id": "compliance",
                "name": next(x.name for x in s.skills if x.id == "compliance"),
                "components": [{"id": k, "label": v["label"], "max": v["max"]}
                               for k, v in r["compliance"]["components"].items()],
            },
            {
                "id": "communication",
                "name": next(x.name for x in s.skills if x.id == "communication"),
                "components": [
                    {"id": mid, "label": f"{mid}: {m['audience']}", "max": m["max"],
                     "criteria": [{"label": c["label"], "weight": c["weight"]} for c in m.get("criteria", [])]}
                    for mid, m in r["communication"]["messages"].items()
                ],
            },
        ],
        "ai_assist": {
            "applies_to": r["llm"]["applies_to"],
            "blend_weight": r["llm"]["blend_weight"],
            "note": "When enabled, an LLM rates each written-reply criterion 0-1. Final criterion points = 70% rules + 30% LLM. Penalties stay rule-based. Without an API key, scoring is 100% rule-based.",
        },
    }
