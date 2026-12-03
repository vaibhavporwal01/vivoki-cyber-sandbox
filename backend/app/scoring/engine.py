"""Rule-based scoring engine.

Input is a plain `AttemptSnapshot` (no ORM objects) so the engine is pure and
unit-testable. Every component returns points, max and human-readable notes
explaining exactly why points were given or lost.
"""
from collections.abc import Callable
from dataclasses import dataclass, field

from ..scenario.loader import Scenario, get_rubric, get_scenario
from . import llm as llm_mod
from .text_rules import find_any, match_groups, word_count


@dataclass
class ReplySnapshot:
    action: str                 # reply | forward
    body: str = ""
    forward_to: str | None = None


@dataclass
class AttemptSnapshot:
    opened_evidence: set[str] = field(default_factory=set)
    flags: set[tuple[str, int]] = field(default_factory=set)
    triage: dict[str, dict] = field(default_factory=dict)     # finding_id -> {classification, severity, linked_evidence}
    containment: set[str] = field(default_factory=set)
    compliance: dict[str, list[str]] = field(default_factory=dict)
    replies: dict[str, ReplySnapshot] = field(default_factory=dict)
    integrity_events: dict[str, int] = field(default_factory=dict)
    duration_seconds: int | None = None


def _component(cid: str, label: str, points: float, max_: float, notes: list[str]) -> dict:
    points = round(max(0.0, min(max_, points)), 2)
    return {"id": cid, "label": label, "points": points, "max": max_,
            "pct": round(100 * points / max_, 1) if max_ else 0, "notes": notes}


def level_for(score: float, levels: list[dict]) -> str:
    for lv in sorted(levels, key=lambda x: -x["min"]):
        if score >= lv["min"]:
            return lv["label"]
    return levels[-1]["label"]


# --------------------------------------------------------------------------
# Skill 1: Evidence Analysis & Incident Triage
# --------------------------------------------------------------------------
def score_triage(snap: AttemptSnapshot, s: Scenario, r: dict) -> list[dict]:
    t = r["triage"]
    comp = t["components"]
    out = []

    # 1. Evidence coverage: weighted share of evidence files opened
    weights = t["evidence_weights"]
    opened_w = sum(w for eid, w in weights.items() if eid in snap.opened_evidence)
    total_w = sum(weights.values())
    unopened_key = [eid for eid, w in weights.items() if w >= 1.5 and eid not in snap.opened_evidence]
    notes = [f"Opened {len(snap.opened_evidence & set(weights))} of {len(weights)} evidence files."]
    if unopened_key:
        names = s.evidence_by_id()
        notes.append("Never opened key files: " + ", ".join(names[e].name for e in unopened_key) + ".")
    out.append(_component("evidence_coverage", comp["evidence_coverage"]["label"],
                          comp["evidence_coverage"]["max"] * opened_w / total_w,
                          comp["evidence_coverage"]["max"], notes))

    # 2. Key indicator identification: flagged key lines minus decoy flags
    key = {(e, ln) for e, lines in t["key_lines"].items() for ln in lines}
    decoys = {(e, ln) for e, lines in t["decoy_lines"].items() for ln in lines}
    hits = snap.flags & key
    false_flags = snap.flags & decoys
    mx = comp["indicator_identification"]["max"]
    pts = mx * len(hits) / len(key) - t["decoy_penalty"] * len(false_flags)
    notes = [f"Flagged {len(hits)} of {len(key)} key indicator lines."]
    if false_flags:
        notes.append(f"{len(false_flags)} flagged line(s) were benign activity (-{t['decoy_penalty']} each): "
                     + ", ".join(f"{e} line {ln}" for e, ln in sorted(false_flags)) + ".")
    missed_files = sorted({e for e, _ in key - hits})
    if missed_files:
        notes.append("Missed indicators in: " + ", ".join(missed_files) + ".")
    out.append(_component("indicator_identification", comp["indicator_identification"]["label"], pts, mx, notes))

    # 3. Finding classification + severity
    fp = t["finding_points"]
    sev_order = s.severity_ids
    pts, notes = 0.0, []
    for fid, key_ans in t["findings"].items():
        d = snap.triage.get(fid) or {}
        cls, sev = d.get("classification"), d.get("severity")
        if not cls:
            notes.append(f"{fid}: not triaged.")
            continue
        if cls == key_ans["classification"]:
            pts += fp["classification"]
        elif cls == "needs_investigation":
            pts += fp["needs_investigation_partial"]
            notes.append(f"{fid}: left as 'needs investigation' when the evidence was enough to decide.")
        else:
            notes.append(f"{fid}: classified as {cls.replace('_', ' ')}, expected {key_ans['classification'].replace('_', ' ')}.")
        if sev:
            gap = abs(sev_order.index(sev) - sev_order.index(key_ans["severity"]))
            if gap == 0:
                pts += fp["severity_exact"]
            elif gap == 1:
                pts += fp["severity_adjacent"]
                notes.append(f"{fid}: severity {sev} is one step off ({key_ans['severity']}).")
            else:
                notes.append(f"{fid}: severity {sev} is well off ({key_ans['severity']}).")
        else:
            notes.append(f"{fid}: no severity set.")
    mx = comp["finding_classification"]["max"]
    if not notes:
        notes.append("All five alerts classified and sized correctly.")
    out.append(_component("finding_classification", comp["finding_classification"]["label"], pts, mx, notes))

    # 4. Evidence linkage
    mx = comp["evidence_linkage"]["max"]
    per = mx / len(t["findings"])
    pts, notes = 0.0, []
    for fid, key_ans in t["findings"].items():
        linked = set((snap.triage.get(fid) or {}).get("linked_evidence") or [])
        exp = set(key_ans["evidence"])
        share = len(linked & exp) / len(exp)
        pts += per * share
        if share < 1:
            missing = ", ".join(sorted(exp - linked))
            notes.append(f"{fid}: supporting evidence not linked ({missing}).")
    if not notes:
        notes.append("Every decision cites the right evidence.")
    out.append(_component("evidence_linkage", comp["evidence_linkage"]["label"], pts, mx, notes))

    # 5. Containment
    cp = t["containment_points"]
    labels = {a.id: a.label for a in s.containment_actions}
    pts = sum(cp[a] for a in snap.containment if a in cp)
    notes = []
    for a in sorted(snap.containment):
        if cp.get(a, 0) < 0:
            notes.append(f"Harmful: {labels[a]} ({cp[a]}). {t['containment_feedback'][a]}")
    missed = [a for a, v in cp.items() if v > 0 and a not in snap.containment]
    if missed:
        notes.append("Missed: " + "; ".join(labels[a] for a in missed) + ".")
    if "A1" in snap.containment and "H1" not in snap.containment:
        notes.append("Good: evidence preserved before remediation.")
    out.append(_component("containment", comp["containment"]["label"], pts, comp["containment"]["max"], notes))
    return out


# --------------------------------------------------------------------------
# Skill 2: Compliance & Regulatory Judgment
# --------------------------------------------------------------------------
def score_compliance(snap: AttemptSnapshot, s: Scenario, r: dict) -> list[dict]:
    out = []
    qs = s.question_by_id()
    for qid, spec in r["compliance"]["components"].items():
        ans = snap.compliance.get(qid) or []
        label_of = {o.id: o.label for o in qs[qid].options}
        notes: list[str] = []
        if not ans:
            out.append(_component(qid, spec["label"], 0, spec["max"], ["Not answered. " + spec["explain"]]))
            continue
        if isinstance(spec["answer"], list):
            correct = set(spec["answer"])
            chosen = set(ans)
            pts = spec["per_correct"] * len(chosen & correct) - spec["per_wrong"] * len(chosen - correct)
            if chosen - correct:
                notes.append("Incorrect picks: " + ", ".join(label_of[x] for x in sorted(chosen - correct)) + ".")
            if correct - chosen:
                notes.append("Missed: " + ", ".join(label_of[x] for x in sorted(correct - chosen)) + ".")
        else:
            pts = spec["max"] if ans[0] == spec["answer"] else 0
            if pts == 0:
                notes.append(f"Chose '{label_of[ans[0]]}'.")
        if pts < spec["max"]:
            notes.append(spec["explain"])
        else:
            notes.append("Correct.")
        out.append(_component(qid, spec["label"], pts, spec["max"], notes))
    return out


# --------------------------------------------------------------------------
# Skill 3: Stakeholder Communication
# --------------------------------------------------------------------------
LlmFn = Callable[..., dict | None]


def score_communication(snap: AttemptSnapshot, s: Scenario, r: dict,
                        llm_fn: LlmFn | None = None) -> tuple[list[dict], bool]:
    c = r["communication"]
    blend = r["llm"]["blend_weight"]
    msgs = s.message_by_id()
    targets = {o.id: o.label for o in s.forward_targets}
    llm_used = False
    out = []
    for mid, spec in c["messages"].items():
        rep = snap.replies.get(mid)
        label = f"{msgs[mid].from_name} ({msgs[mid].from_role})"
        if rep is None:
            out.append(_component(mid, label, 0, spec["max"], ["No response sent."]))
            continue

        # --- routing-type message (journalist) ---
        if spec["expected_action"] == "forward":
            notes = []
            if rep.action == "forward":
                pts = spec["forward_scores"].get(rep.forward_to or "", 0)
                notes.append(f"Forwarded to {targets.get(rep.forward_to or '', 'unknown')}.")
                if pts < spec["max"]:
                    notes.append("Best route: Corporate Communications.")
            else:
                bad = find_any(rep.body, [p for f in spec["forbidden"] for p in f["patterns"]])
                if bad:
                    pts = 0
                    notes.append(spec["forbidden"][0]["feedback"])
                elif find_any(rep.body, spec["reply_safe_patterns"]):
                    pts = spec["reply_safe_score"]
                    notes.append("Replied directly with a safe holding line; forwarding to Corporate Communications was expected.")
                else:
                    pts = 0
                    notes.append("Replied directly to a journalist instead of routing to Corporate Communications.")
            out.append(_component(mid, label, pts, spec["max"], notes))
            continue

        # --- written-reply message ---
        if rep.action != "reply" or not rep.body.strip():
            out.append(_component(mid, label, 0, spec["max"],
                                  [f"Forwarded instead of replying; {msgs[mid].from_name} needed a direct answer."]))
            continue

        ai = None
        if llm_fn and mid in r["llm"]["applies_to"]:
            ai = llm_fn(audience=spec["audience"], incoming=msgs[mid].body,
                        reply=rep.body, criteria=spec["criteria"])
            llm_used = llm_used or ai is not None

        pts, notes = 0.0, []
        for crit in spec["criteria"]:
            cov, hits = match_groups(rep.body, crit["groups"])
            frac = cov
            if ai and crit["id"] in ai["scores"]:
                frac = (1 - blend) * cov + blend * ai["scores"][crit["id"]]
            pts += crit["weight"] * frac
            if cov < 1:
                notes.append(f"Partly or not covered: {crit['label'].lower()}.")
        wc = word_count(rep.body)
        lo, hi = spec["word_range"]
        if wc < lo or wc > hi:
            pts -= spec["word_penalty"]
            notes.append(f"Length {wc} words; aim for {lo}-{hi} for this audience (-{spec['word_penalty']}).")
        for f in spec.get("forbidden", []):
            if find_any(rep.body, f["patterns"]):
                pts -= f["points"]
                notes.append(f"{f['feedback']} (-{f['points']})")
        blame = c["penalties"]["blame"]
        if find_any(rep.body, blame["patterns"]):
            pts -= blame["points"]
            notes.append(f"{blame['feedback']} (-{blame['points']})")
        if ai and ai.get("comment"):
            notes.append(f"AI reviewer: {ai['comment']}")
        if not notes:
            notes.append("Covers everything this audience needs.")
        out.append(_component(mid, label, pts, spec["max"], notes))
    return out, llm_used


# --------------------------------------------------------------------------
# Aggregation
# --------------------------------------------------------------------------
def _skill_summary(comps: list[dict], levels: list[dict]) -> dict:
    score = round(sum(c["points"] for c in comps), 1)
    best = max(comps, key=lambda c: c["pct"])
    worst = min(comps, key=lambda c: c["pct"])
    lvl = level_for(score, levels)
    fb = f"{lvl} ({score}/100). Strongest area: {best['label']} ({best['pct']:.0f}%)."
    if worst["pct"] < 100:
        fb += f" Biggest gap: {worst['label']} ({worst['pct']:.0f}%)."
    return {"score": score, "level": lvl, "feedback": fb}


def score_attempt(snap: AttemptSnapshot, use_llm: bool = True) -> dict:
    s, r = get_scenario(), get_rubric()
    levels = r["levels"]
    names = {sk.id: sk.name for sk in s.skills}

    triage = score_triage(snap, s, r)
    compliance = score_compliance(snap, s, r)
    comms, llm_used = score_communication(snap, s, r, llm_mod.rate_reply if use_llm else None)

    skills = []
    for sid, comps in (("triage", triage), ("compliance", compliance), ("communication", comms)):
        summ = _skill_summary(comps, levels)
        skills.append({"skill_id": sid, "name": names[sid], "max_score": 100, "breakdown": comps, **summ})

    w = r["skill_weights"]
    overall = round(sum(sk["score"] * w[sk["skill_id"]] for sk in skills) / sum(w.values()), 1)

    strengths, weaknesses, recs = [], [], []
    tc = r["triage"]["components"]
    for sk in skills:
        for c in sk["breakdown"]:
            if sk["skill_id"] == "triage":
                good, bad, rec = tc[c["id"]]["strength"], tc[c["id"]]["weakness"], tc[c["id"]]["recommendation"]
            elif sk["skill_id"] == "compliance":
                good = f"{c['label']}: {r['compliance']['strength']}"
                bad = f"{c['label']}: {c['notes'][0]}"
                rec = r["compliance"]["recommendation_by_component"][c["id"]]
            else:
                good = f"Reply to {c['label']}: {r['communication']['strength']}"
                bad = f"Reply to {c['label']} fell short: {c['notes'][0]}"
                rec = r["communication"]["recommendations"][c["id"]]
            if c["pct"] >= 80:
                strengths.append({"skill": sk["name"], "text": good, "pct": c["pct"]})
            elif c["pct"] <= 50:
                weaknesses.append({"skill": sk["name"], "text": bad, "pct": c["pct"]})
                recs.append({"skill": sk["name"], "text": rec, "impact": round(c["max"] - c["points"], 1)})

    strengths.sort(key=lambda x: -x["pct"])
    weaknesses.sort(key=lambda x: x["pct"])
    recs.sort(key=lambda x: -x["impact"])

    ev = snap.integrity_events
    integrity = {
        "tab_switches": ev.get("tab_hidden", 0),
        "paste_attempts": ev.get("paste_blocked", 0),
        "duration_seconds": snap.duration_seconds,
        "over_time": bool(snap.duration_seconds and snap.duration_seconds > s.time_limit_minutes * 60),
        "note": "Integrity signals are reported for reviewers and do not change the score.",
    }

    return {
        "overall_score": overall,
        "level": level_for(overall, levels),
        "rubric_version": r["rubric_version"],
        "llm_used": llm_used,
        "skills": skills,
        "strengths": strengths[:5],
        "weaknesses": weaknesses[:5],
        "recommendations": recs[:5],
        "integrity": integrity,
    }
