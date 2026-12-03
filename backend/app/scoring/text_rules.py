"""Deterministic text checks for written replies.

A criterion is a list of *groups*; each group is a list of phrases where any
one phrase satisfies the group. Criterion coverage = matched groups / groups.
This keeps scoring explainable: every point maps to a phrase that was found.
"""
import re

_WS = re.compile(r"\s+")


def normalise(text: str) -> str:
    text = text.lower().replace("’", "'").replace("‘", "'")
    return _WS.sub(" ", text).strip()


def word_count(text: str) -> int:
    return len(re.findall(r"\b[\w'-]+\b", text))


def match_groups(text: str, groups: list[list[str]]) -> tuple[float, list[str]]:
    """Return (coverage 0-1, list of phrases that matched)."""
    t = normalise(text)
    hits: list[str] = []
    matched = 0
    for group in groups:
        found = next((p for p in group if p.lower() in t), None)
        if found:
            matched += 1
            hits.append(found)
    return (matched / len(groups) if groups else 0.0), hits


def find_any(text: str, patterns: list[str]) -> list[str]:
    t = normalise(text)
    return [p for p in patterns if p.lower() in t]
