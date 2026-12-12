"""Test setup: an isolated SQLite database and development settings, set before the app is imported."""

import os
import tempfile
from pathlib import Path

_tmp = Path(tempfile.mkdtemp(prefix="adaptifocus-tests-"))
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp / 'test.db'}"
os.environ["ENVIRONMENT"] = "test"
os.environ["DEV_MODE"] = "1"
os.environ.pop("ADMIN_KEY", None)
os.environ.pop("REDIS_URL", None)
os.environ.pop("SENTRY_DSN", None)
