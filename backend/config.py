"""Application configuration."""

import os
from pathlib import Path
from dotenv import load_dotenv

# Load environment variables from .env if it exists
load_dotenv()

# Paths
BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
DB_PATH = DATA_DIR / "adaptifocus.db"

# Ensure data directory exists
DATA_DIR.mkdir(exist_ok=True)

# Database
DATABASE_URL = f"sqlite:///{DB_PATH}"

# API
API_HOST = "0.0.0.0"
API_PORT = 8000

# ── Authentication ───────────────────────────────────────────────────────────
ENVIRONMENT = os.getenv("ENVIRONMENT", "development").strip().lower()
DEV_MODE = os.getenv("DEV_MODE", "1" if ENVIRONMENT == "development" else "0") == "1"
JWT_SECRET = os.getenv("JWT_SECRET")
if not JWT_SECRET and ENVIRONMENT != "production":
    JWT_SECRET = "adaptifocus-local-development-secret"
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_HOURS = 72  # Token valid for 3 days
GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "")
ADMIN_KEY = os.getenv("ADMIN_KEY", "")  # Empty = admin routes disabled

# ── Redis Cache ──────────────────────────────────────────────────────────────
REDIS_URL = os.getenv("REDIS_URL")  # None = in-memory fallback

# ── Agent Thresholds ─────────────────────────────────────────────────────────
NUDGE_THRESHOLD_SECONDS = 30
WARN_THRESHOLD_SECONDS = 120
SOFT_BLOCK_THRESHOLD_SECONDS = 300
HARD_BLOCK_THRESHOLD_SECONDS = 600

# Intervention escalation levels
INTERVENTION_LEVELS = {
    "none": 0,
    "nudge": 1,
    "warn": 2,
    "soft_block": 3,
    "hard_block": 4,
}

# ── ML & Pattern Classification ──────────────────────────────────────────────
MIN_EVENTS_FOR_PATTERN = 50
PATTERN_UPDATE_INTERVAL = 300

# Study session defaults
DEFAULT_STUDY_DURATION_MINUTES = 45
DEFAULT_BREAK_DURATION_MINUTES = 10

# ── Beta Testing ─────────────────────────────────────────────────────────────
EXPERIMENT_GROUP_CONTROL = "control"        # Tracking only
EXPERIMENT_GROUP_STATIC = "static_block"    # Basic blocking
EXPERIMENT_GROUP_ADAPTIVE = "adaptive"      # Full AdaptiFocus


def validate_settings() -> None:
    """Fail fast when production authentication settings are unsafe."""
    if ENVIRONMENT != "production":
        return

    if not JWT_SECRET or len(JWT_SECRET) < 32:
        raise RuntimeError(
            "JWT_SECRET must be configured with at least 32 characters in production"
        )

    if DEV_MODE:
        raise RuntimeError("DEV_MODE must be disabled in production")

    if not GOOGLE_CLIENT_ID:
        raise RuntimeError("GOOGLE_CLIENT_ID must be configured in production")
