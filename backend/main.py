"""AdaptiFocus Backend — FastAPI entry point."""

import os
import tomllib
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from starlette.requests import Request
from uvicorn.middleware.proxy_headers import ProxyHeadersMiddleware

from agents.context_agent import ContextAgent
from api.auth import require_consent
from api.models.schemas import ClassifyRequest
from api.routes import events, interventions, sessions, analytics, auth, admin, ml, streaks, reports, ws
from config import validate_settings
from database.db import init_db
from database.models import User
from rate_limiter import limiter, RATE_CLASSIFY

# Single source of truth for the API version: backend/pyproject.toml
VERSION = tomllib.loads((Path(__file__).parent / "pyproject.toml").read_text())["project"]["version"]


def _env_list(name: str) -> list[str]:
    return [item.strip() for item in os.getenv(name, "").split(",") if item.strip()]


# ── Sentry error monitoring (enabled when SENTRY_DSN is set) ─────────────────

def filter_sentry_events(event, hint):
    """Drop expected WebSocket disconnects (normal close, tab closed, network drop)."""
    if "exc_info" in hint:
        exc_type, exc_value, _ = hint["exc_info"]
        if exc_type.__name__ == "ConnectionClosedError" and getattr(exc_value, "code", None) in {1000, 1001, 1006, 1011}:
            return None
    return event


if os.getenv("SENTRY_DSN"):
    import sentry_sdk

    sentry_sdk.init(
        dsn=os.getenv("SENTRY_DSN"),
        traces_sample_rate=float(os.getenv("SENTRY_TRACES_SAMPLE_RATE", "0.1")),
        environment=os.getenv("ENVIRONMENT", "production"),
        release=f"adaptifocus@{VERSION}",
        before_send=filter_sentry_events,
    )


@asynccontextmanager
async def lifespan(_app: FastAPI):
    validate_settings()
    await init_db()
    yield


app = FastAPI(
    title="AdaptiFocus API",
    description=(
        "Adaptive attention management for study sessions: event ingestion, "
        "intervention decisions, study sessions and analytics."
    ),
    version=VERSION,
    lifespan=lifespan,
)

# Trust X-Forwarded-* only from the configured proxies (set "*" behind Render's load balancer).
app.add_middleware(ProxyHeadersMiddleware, trusted_hosts=_env_list("FORWARDED_ALLOW_IPS") or ["127.0.0.1"])

# Only the dashboard and our own extension IDs may call the API from a browser.
ALLOWED_ORIGINS = [
    "https://adaptifocus-dashboard.onrender.com",
    "http://localhost:5173",
    "http://localhost:3000",
    *_env_list("CORS_ORIGINS"),
    *(f"chrome-extension://{ext_id}" for ext_id in _env_list("EXTENSION_IDS")),
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

for router_module in (auth, events, interventions, sessions, analytics, admin, ml, streaks, reports, ws):
    app.include_router(router_module.router)

_context_agent = ContextAgent()


@app.get("/")
def root():
    return {"name": "AdaptiFocus API", "version": VERSION, "status": "running", "docs": "/docs"}


@app.post("/classify")
@limiter.limit(RATE_CLASSIFY)
def classify_page(request: Request, data: ClassifyRequest, _user: User = Depends(require_consent)):
    """Classify a page as study, distraction or neutral (signed-in users who consented only)."""
    return _context_agent.analyze({
        "current_url": data.url,
        "current_domain": data.domain,
        "current_title": data.title,
        "study_topic": data.study_topic,
        "session_active": data.session_active,
        "recent_domains": [],
    })


@app.get("/health")
def health():
    return {"status": "ok"}
