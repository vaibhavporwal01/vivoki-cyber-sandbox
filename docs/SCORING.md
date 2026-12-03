# Scoring logic

Source: `backend/app/scoring/engine.py`, with the answer key and weights in `backend/app/scenario/rubric.json` (v1.0.0).

Each skill is scored out of **100**. The overall score is a weighted average (triage 34%, compliance 33%, communication 33%).

| Level | Score |
|---|---|
| Expert | 85+ |
| Proficient | 70–84.9 |
| Developing | 50–69.9 |
| Foundational | < 50 |

Every component is clamped to `[0, max]`, so a penalty can't push a component below zero or let it borrow points from another. Each component returns plain-language notes explaining the points it gave or took away; these appear in the summary's expandable breakdown.

---

## Skill 1: Evidence Analysis & Incident Triage (100)

| Component | Max | Rule |
|---|---|---|
| Evidence coverage | 10 | Weighted share of the 9 files opened (an `open_evidence` event). Core files (DLP alert, proxy log, EDR inventory) weigh 2, the policy 1.5, the others 0.5. |
| Key indicator identification | 30 | `30 × flagged key lines / 14`, minus 2 per flagged **decoy** line (benign traffic such as the backup job, approved extensions, normal logins). Flags on other lines are neutral. |
| Alert classification & severity | 30 | 6 per alert: classification correct +4 (*needs investigation* earns +1); severity exact +2, one step off +1. |
| Evidence-backed decisions | 10 | 2 per alert × (expected evidence linked / expected evidence). |
| Containment actions | 20 | Sum of selected action values, clamped. |

**Answer key highlights.**
- F1 DLP upload: TP, **critical**. The DLP tool suggests *medium*: accepting tool severity without judgment costs points.
- F2 extension exfiltration: TP, high.
- F5 KYC export download: TP, high.
- F3 foreign MFA login: **FP**, explained by the HR travel roster and a successful TOTP check.
- F4 port scan: **FP**, explained by change ticket CHG-5521.

**Containment values.** Preserve evidence +4, isolate host +3, remove extension fleet-wide +3, block domain +3, revoke sessions +2, switch DLP to block +2, vendor deletion request +2, DPO/Legal assessment +1 (total 20). Harmful choices: reimage now −5 (destroys evidence), disable the false-positive user −3, terminate the employee −3, email all customers now −3, cut a department's internet −2, close the DLP alert after fixing the rule −2. Options are listed alphabetically, so their position gives nothing away.

## Skill 2: Compliance & Regulatory Judgment (100)

| Question | Max | Rule |
|---|---|---|
| C1 Is it a notifiable personal data breach? | 10 | Exact: *yes* |
| C2 Who must be notified? (multi) | 25 | +6.25 per correct (CERT-In, RBI, Data Protection Board, affected Data Principals), −6.25 per wrong pick (SEBI, press, other vendor users) |
| C3 CERT-In / RBI first-report deadline | 15 | Exact: 6 hours |
| C4 Data Protection Board detailed report | 10 | Exact: 72 hours |
| C5 Policy clauses breached (multi) | 20 | +10 per correct (3.2, 4.1), −5 per wrong |
| C6 Control gap | 10 | Exact: DLP in monitor-only mode |
| C7 Data classification | 10 | Exact: Restricted |

Every answer can be derived from the evidence: the policy extract (E6), the DLP alert (E1) and the data preview (E7). The skill measures applying rules to facts, not recall.

## Skill 3: Stakeholder Communication (100)

| Message | Max | Expected | Scoring |
|---|---|---|---|
| M1 CISO, board summary | 35 | Reply | Criteria: scope 8, cause 7, containment 8, regulatory clocks 7, next steps 5. Length 60–220 words (−5 outside). |
| M2 Involved employee | 25 | Reply | Empathy 5, reason without oversharing 5, alternative device 5, "don't delete/uninstall" 5, approved-tool reminder 5. 40–180 words (−3). Confirming the breach to him: −3. |
| M3 Head of Support | 25 | Reply | Holding line 8, route to Legal/DPO/Comms 7, handling guidance 5, update commitment 5. 40–200 words (−3). Confirming details customers would hear: −8. |
| M4 Journalist | 15 | Forward | Corporate Comms 15, Legal & DPO 10, CISO 8, IT Helpdesk 0. A direct reply with a safe holding line earns 4; a reply that confirms details earns 0. |

A blame penalty (−5) applies to any reply that uses blaming language ("careless", "negligent", "fired"...). Forwarding a message that needed a reply scores 0 for that message.

### How a text criterion is checked

Each criterion is a list of **phrase groups**. A group is satisfied when any one of its phrases appears in the normalised reply (lower-cased, curly quotes and whitespace normalised). Coverage = satisfied groups / groups. For example, *regulatory clocks* = `[[cert-in, rbi, data protection board, ...], [6 hour, 6h, 72, ...]]`: naming a regulator **and** a deadline earns the full 7 points; naming only one earns 3.5. Phrase lists live in `rubric.json`, so reviewers can audit and tune them without touching code.

### Optional AI assist (bounded)

When `GROQ_API_KEY` is set, `llm.py` sends the incoming message, the reply, the case facts and the **same criteria** to the model, which returns a 0–1 score per criterion:

```
criterion points = weight × (0.7 × rule_coverage + 0.3 × llm_score)
```

- The LLM cannot add criteria, remove penalties or exceed a criterion's weight.
- A hostile or broken LLM can remove at most 30% of a criterion's points (tested).
- Timeouts, quota errors and malformed JSON return `None`, and that message is scored by rules only.
- `results.llm_used` and the summary badge show which mode was used; the model's one-line comment is added to the notes.

---

## Feedback generation

- **Skill feedback:** `"{level} ({score}/100). Strongest area: X (n%). Biggest gap: Y (m%)."`
- **Strengths:** components at 80% or above, using the rubric's strength text.
- **Weaknesses:** components at 50% or below, using the first explanatory note (what was actually missed).
- **Recommendations:** one per weak component, from `rubric.json`, ranked by the points it would recover (`impact`); top 5 shown.
- **Integrity:** tab switches, blocked paste attempts, duration and an over-time flag. These are reported for reviewers and **never change the score**.

## Calibration (test fixtures)

| Run | Triage | Compliance | Communication | Overall |
|---|---|---|---|---|
| Ideal answers (`tests/conftest.py`) | 100 | 100 | 100 | 100 Expert |
| Nothing done | 0 | 0 | 0 | 0 Foundational |
| Ideal, but reimage + disable FP user | 92 | 100 | 100 | 97.3 Expert |
| Ideal, but F1 left at tool-suggested *medium* | 98 | 100 | 100 | 99.3 Expert |
