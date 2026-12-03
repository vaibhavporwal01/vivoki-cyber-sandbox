"""Optional AI assist for written replies (Groq, OpenAI-compatible API).

The LLM only rates rubric criteria that the rules engine already defines, on a
0-1 scale. It cannot add criteria, remove penalties or exceed the criterion
weight. Any error, timeout or malformed output returns None and the engine
falls back to 100% rule-based scoring.
"""
import json
import logging

import httpx

from ..config import get_settings

log = logging.getLogger(__name__)

SYSTEM = (
    "You are a strict assessor for a cybersecurity incident-response simulation. "
    "Rate how well a candidate's written reply meets each rubric criterion, from 0.0 (not met) "
    "to 1.0 (fully met). Judge substance, accuracy and tone for the audience, not keywords. "
    "Reply with JSON only: {\"scores\": {\"<criterion_id>\": number}, \"comment\": \"<one sentence>\"}."
)


def rate_reply(*, audience: str, incoming: str, reply: str, criteria: list[dict]) -> dict | None:
    s = get_settings()
    if not s.llm_enabled or not reply.strip():
        return None
    payload = {
        "audience": audience,
        "incoming_message": incoming,
        "candidate_reply": reply[:4000],
        "criteria": [{"id": c["id"], "description": c["label"]} for c in criteria],
        "facts": ("12,480 customer KYC records (PAN, bank account, phone) uploaded to a public AI tool; "
                  "a sideloaded browser extension also exfiltrated data. CERT-In and RBI must be told within 6 hours; "
                  "Data Protection Board detailed report within 72 hours. Do not confirm details externally before Legal/DPO approve."),
    }
    try:
        r = httpx.post(
            "https://api.groq.com/openai/v1/chat/completions",
            headers={"Authorization": f"Bearer {s.groq_api_key}"},
            json={
                "model": s.groq_model,
                "temperature": 0,
                "response_format": {"type": "json_object"},
                "messages": [
                    {"role": "system", "content": SYSTEM},
                    {"role": "user", "content": json.dumps(payload)},
                ],
            },
            timeout=s.groq_timeout_sec,
        )
        r.raise_for_status()
        data = json.loads(r.json()["choices"][0]["message"]["content"])
        ids = {c["id"] for c in criteria}
        scores = {k: max(0.0, min(1.0, float(v))) for k, v in data.get("scores", {}).items() if k in ids}
        if not scores:
            return None
        return {"scores": scores, "comment": str(data.get("comment", ""))[:300]}
    except Exception as exc:  # network, quota, bad JSON: fall back to rules
        log.warning("LLM rating skipped: %s", exc)
        return None
