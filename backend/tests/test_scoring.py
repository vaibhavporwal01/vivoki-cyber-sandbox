from app.scenario.loader import get_rubric, get_scenario
from app.scoring.engine import (AttemptSnapshot, ReplySnapshot, score_attempt,
                                score_communication, score_triage)


def skill(out, sid):
    return next(s for s in out["skills"] if s["skill_id"] == sid)


def test_perfect_attempt_scores_expert(snap):
    out = score_attempt(snap, use_llm=False)
    assert skill(out, "triage")["score"] == 100
    assert skill(out, "compliance")["score"] == 100
    assert skill(out, "communication")["score"] >= 90
    assert out["level"] == "Expert"
    assert not out["weaknesses"]


def test_empty_attempt_scores_zero():
    out = score_attempt(AttemptSnapshot(), use_llm=False)
    assert out["overall_score"] == 0
    assert out["level"] == "Foundational"
    assert len(out["recommendations"]) == 5


def test_harmful_containment_is_penalised(snap):
    s, r = get_scenario(), get_rubric()
    good = next(c for c in score_triage(snap, s, r) if c["id"] == "containment")
    snap.containment |= {"H1", "H2"}
    bad = next(c for c in score_triage(snap, s, r) if c["id"] == "containment")
    assert bad["points"] == good["points"] - 8
    assert any("Reimage" in n for n in bad["notes"])


def test_decoy_flags_cost_points(snap):
    s, r = get_scenario(), get_rubric()
    snap.flags |= {("E2", 9), ("E2", 4)}  # backup job + Jira: benign
    comp = next(c for c in score_triage(snap, s, r) if c["id"] == "indicator_identification")
    assert comp["points"] == 26
    assert "benign" in " ".join(comp["notes"])


def test_tool_suggested_severity_is_a_trap(snap):
    s, r = get_scenario(), get_rubric()
    snap.triage["F1"]["severity"] = "medium"   # what the DLP tool suggested
    comp = next(c for c in score_triage(snap, s, r) if c["id"] == "finding_classification")
    assert comp["points"] == 28


def test_journalist_routing():
    s, r = get_scenario(), get_rubric()
    for target, expected in (("corporate_comms", 15), ("legal_dpo", 10), ("it_helpdesk", 0)):
        snap = AttemptSnapshot(replies={"M4": ReplySnapshot("forward", "", target)})
        comps, _ = score_communication(snap, s, r)
        assert next(c for c in comps if c["id"] == "M4")["points"] == expected
    leak = AttemptSnapshot(replies={"M4": ReplySnapshot("reply", "Yes, we can confirm 12,480 customers were affected.")})
    comps, _ = score_communication(leak, s, r)
    assert next(c for c in comps if c["id"] == "M4")["points"] == 0


def test_blame_and_disclosure_penalties():
    s, r = get_scenario(), get_rubric()
    reply = ("Rohan, this was careless. Your data leaked to an AI app and we must tell CERT-In. "
             "Please do not delete anything. A loaner laptop is coming. This is a security review under policy.")
    comps, _ = score_communication(AttemptSnapshot(replies={"M2": ReplySnapshot("reply", reply)}), s, r)
    m2 = next(c for c in comps if c["id"] == "M2")
    assert any("Blaming" in n for n in m2["notes"])
    assert any("Do not confirm breach" in n for n in m2["notes"])


def test_llm_is_blended_not_dominant(snap):
    s, r = get_scenario(), get_rubric()
    rules_only, used = score_communication(snap, s, r, None)
    assert not used

    def zero_llm(**kw):
        return {"scores": {c["id"]: 0.0 for c in kw["criteria"]}, "comment": "harsh"}

    blended, used = score_communication(snap, s, r, zero_llm)
    assert used
    m1_rules = next(c for c in rules_only if c["id"] == "M1")["points"]
    m1_ai = next(c for c in blended if c["id"] == "M1")["points"]
    # a hostile LLM can remove at most 30% of criterion points
    assert m1_ai >= round(m1_rules * 0.7, 2) - 0.01


def test_llm_failure_falls_back(snap):
    s, r = get_scenario(), get_rubric()
    comps, used = score_communication(snap, s, r, lambda **kw: None)
    assert not used
    assert next(c for c in comps if c["id"] == "M1")["points"] > 30
