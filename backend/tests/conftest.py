import os
import sys
import tempfile
from pathlib import Path

import pytest

# Tests use a throwaway SQLite file by default. Set TEST_DATABASE_URL to run the
# same suite against PostgreSQL (CI does this).
_db = Path(tempfile.mkdtemp()) / "test.db"
os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL", f"sqlite:///{_db}")
os.environ["GROQ_API_KEY"] = ""
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.scoring.engine import AttemptSnapshot, ReplySnapshot  # noqa: E402

M1_GOOD = (
    "Priya, summary for the board. What happened: at 14:32 an analyst uploaded a KYC export of 12,480 customers "
    "(PAN, bank account, phone) to OpenChat AI, a public AI tool. A sideloaded browser extension, SummarizeIt Pro, "
    "also sent about 2 MB to an unknown domain. Containment: laptop isolated via EDR, disk and memory imaged for forensics, "
    "domain blocked, extension removed fleet-wide, his sessions revoked, DLP rule moved to block. "
    "Regulatory: CERT-In and RBI reports due within 6 hours of detection; DPB detailed report within 72 hours. "
    "Next: Legal and DPO assessment tonight, deletion request to OpenChat AI, update to you by 6pm."
)
M2_GOOD = (
    "Hi Rohan, I understand this is frustrating with your 7pm deadline. Your laptop is part of a security review "
    "and is isolated as a precaution. IT will set you up with a loaner laptop within the hour. Please do not delete "
    "or uninstall anything, and leave the device as it is. Going forward, please use Finvera Copilot, our approved AI tool "
    "under the AI policy. Thanks for your help."
)
M3_GOOD = (
    "Hi Neha, please use this holding line: 'We are aware of the reports and are looking into them. We will share an "
    "update as soon as we can.' Do not speculate or confirm any details. Log each query as a ticket and escalate media or "
    "regulator contacts to Legal and the DPO. Corporate Comms will send an approved statement; I'll update you by 7pm."
)


def perfect_snapshot() -> AttemptSnapshot:
    from app.scenario.loader import get_rubric
    r = get_rubric()["triage"]
    return AttemptSnapshot(
        opened_evidence={f"E{i}" for i in range(1, 10)},
        flags={(e, ln) for e, lines in r["key_lines"].items() for ln in lines},
        triage={fid: {"classification": a["classification"], "severity": a["severity"],
                      "linked_evidence": a["evidence"]} for fid, a in r["findings"].items()},
        containment={f"A{i}" for i in range(1, 9)},
        compliance={"C1": ["yes"], "C2": ["cert_in", "rbi", "dpb", "data_principals"], "C3": ["6h"],
                    "C4": ["72h"], "C5": ["3.2", "4.1"], "C6": ["dlp_monitor"], "C7": ["restricted"]},
        replies={"M1": ReplySnapshot("reply", M1_GOOD), "M2": ReplySnapshot("reply", M2_GOOD),
                 "M3": ReplySnapshot("reply", M3_GOOD), "M4": ReplySnapshot("forward", "", "corporate_comms")},
    )


@pytest.fixture
def snap():
    return perfect_snapshot()


@pytest.fixture(scope="session", autouse=True)
def fresh_schema():
    """Start every test run from empty tables (matters for a reused Postgres DB)."""
    from app.database import Base, engine
    import app.models  # noqa: F401  (register tables)
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    yield


@pytest.fixture
def client():
    from fastapi.testclient import TestClient
    from app.main import app
    with TestClient(app) as c:
        yield c
