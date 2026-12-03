from fastapi import APIRouter

from ..scenario.loader import get_scenario, public_rubric

router = APIRouter(prefix="/api", tags=["scenario"])


@router.get("/scenario")
def read_scenario():
    """Scenario content for the sandbox UI. Contains no answer key."""
    return get_scenario().model_dump()


@router.get("/rubric")
def read_rubric():
    """Transparent scoring rubric: components, weights and levels, answers redacted."""
    return public_rubric()
