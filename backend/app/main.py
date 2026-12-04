from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .database import Base, engine
from .routers import attempts, scenario
from .scenario.loader import get_rubric


@asynccontextmanager
async def lifespan(_: FastAPI):
    get_rubric()                      # validates scenario <-> rubric consistency at boot
    Base.metadata.create_all(engine)  # idempotent; use Alembic for production migrations
    yield


app = FastAPI(
    title="Vivoki Cybersecurity & Compliance Sandbox API",
    version="1.0.0",
    description="Stores attempts, logs every candidate action and scores three skills with a rule-based rubric.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origin_list,
    allow_origin_regex=get_settings().cors_origin_regex or None,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(scenario.router)
app.include_router(attempts.router)


@app.get("/api/health")
def health():
    s = get_settings()
    return {"status": "ok", "ai_assist": s.llm_enabled, "database": s.sqlalchemy_url.split(":", 1)[0]}
