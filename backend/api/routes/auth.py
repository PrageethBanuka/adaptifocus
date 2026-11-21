"""Auth routes — Google Sign-In, profile, consent, and data management."""

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import func, delete
from sqlalchemy.exc import IntegrityError
from starlette.concurrency import run_in_threadpool

from database.db import get_db
from database.models import User
from api.auth import verify_google_token, create_token, require_user
from config import DEV_MODE
from rate_limiter import limiter, RATE_AUTH, RATE_STANDARD

router = APIRouter(prefix="/auth", tags=["auth"])


# ── Schemas ──────────────────────────────────────────────────────────────────

class GoogleAuthRequest(BaseModel):
    access_token: str  # OAuth access token from chrome.identity.getAuthToken

class ConsentRequest(BaseModel):
    consent_given: bool

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user_id: int
    username: str
    email: str
    experiment_group: str
    is_new_user: bool = False

class UserProfile(BaseModel):
    id: int
    email: str
    username: str
    experiment_group: str
    consent_given: bool
    picture: str | None = None
    created_at: datetime | None = None

    class Config:
        from_attributes = True


# ── Routes ───────────────────────────────────────────────────────────────────

@router.post("/google", response_model=TokenResponse)
@limiter.limit(RATE_AUTH)
async def google_signin(request: Request, req: GoogleAuthRequest, db: AsyncSession = Depends(get_db)):
    """Sign in with Google. Creates account on first login."""
    # Verify the Google token
    google_info = await run_in_threadpool(verify_google_token, req.access_token)
    email = google_info["email"]

    # Find or create user
    result = await db.execute(select(User).filter(User.email == email))
    user = result.scalars().first()
    is_new = False

    if not user:
        # New user — assign experiment group round-robin
        count_res = await db.execute(select(func.count(User.id)))
        user_count = count_res.scalar()
        groups = ["adaptive", "adaptive", "static_block", "control"]
        group = groups[user_count % len(groups)]

        user = User(
            email=email,
            username=google_info["name"],
            google_id=google_info["google_id"],
            picture=google_info.get("picture", ""),
            hashed_password="",  # No password needed for Google auth
            experiment_group=group,
        )
        db.add(user)
        try:
            await db.commit()
            await db.refresh(user)
            is_new = True
        except IntegrityError:
            # Race condition: another request created the user
            await db.rollback()
            result = await db.execute(select(User).filter(User.email == email))
            user = result.scalars().first()
            is_new = False

    if not user.is_active:
        raise HTTPException(403, "Account deactivated")

    # Update picture on each login
    if google_info.get("picture") and user.picture != google_info["picture"]:
        user.picture = google_info["picture"]
        await db.commit()

    token = create_token(user.id, user.email)
    return TokenResponse(
        access_token=token,
        user_id=user.id,
        username=user.username,
        email=user.email,
        experiment_group=user.experiment_group,
        is_new_user=is_new,
    )


class DevLoginRequest(BaseModel):
    email: str = "dev@test.local"
    username: str = "Developer"


@router.post("/dev-login", response_model=TokenResponse)
@limiter.limit(RATE_AUTH)
async def dev_login(request: Request, req: DevLoginRequest, db: AsyncSession = Depends(get_db)):
    """Dev mode login — skips Google OAuth. Only works locally."""
    if not DEV_MODE:
        raise HTTPException(403, "Dev login is only available in development mode")

    req_email = req.email.strip().lower()
    result = await db.execute(select(User).filter(User.email == req_email))
    user = result.scalars().first()

    if not user:
        raise HTTPException(status_code=404, detail="User account not found. Please sign up first.")

    token = create_token(user.id, user.email)
    return TokenResponse(
        access_token=token,
        user_id=user.id,
        username=user.username,
        email=user.email,
        experiment_group=user.experiment_group,
        is_new_user=False,
    )


@router.post("/dev-signup", response_model=TokenResponse)
@limiter.limit(RATE_AUTH)
async def dev_signup(request: Request, req: DevLoginRequest, db: AsyncSession = Depends(get_db)):
    """Dev mode sign up — explicitly creates a new user."""
    if not DEV_MODE:
        raise HTTPException(403, "Dev signup is only available in development mode")

    req_email = req.email.strip().lower()
    result = await db.execute(select(User).filter(User.email == req_email))
    user = result.scalars().first()

    if user:
        raise HTTPException(status_code=409, detail="User already exists. Please log in.")

    # Create new user
    count_res = await db.execute(select(func.count(User.id)))
    user_count = count_res.scalar()
    groups = ["adaptive", "adaptive", "static_block", "control"]
    user = User(
        email=req_email,
        username=req.username,
        hashed_password="",
        experiment_group=groups[user_count % len(groups)],
        consent_given=True,
    )
    db.add(user)
    try:
        await db.commit()
        await db.refresh(user)
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="User already exists. Please log in.")

    token = create_token(user.id, user.email)
    return TokenResponse(
        access_token=token,
        user_id=user.id,
        username=user.username,
        email=user.email,
        experiment_group=user.experiment_group,
        is_new_user=True,
    )


@router.get("/me", response_model=UserProfile)
async def get_profile(user: User = Depends(require_user)):
    """Get current user profile."""
    return user


@router.post("/consent")
async def give_consent(
    req: ConsentRequest,
    user: User = Depends(require_user),
    db: AsyncSession = Depends(get_db),
):
    """Record user consent for data collection."""
    user.consent_given = req.consent_given
    user.consent_timestamp = datetime.utcnow() if req.consent_given else None
    await db.commit()
    return {"status": "ok", "consent_given": user.consent_given}


@router.delete("/data")
async def delete_my_data(
    user: User = Depends(require_user),
    db: AsyncSession = Depends(get_db),
):
    """Delete the account and everything linked to it (GDPR art. 17)."""
    from database.models import (
        BrowsingEvent, FocusStreak, Intervention, StudySession, UserFeedback, UserPattern,
    )

    # Children first (events and interventions reference sessions), then the account itself.
    for model in (BrowsingEvent, Intervention, UserPattern, UserFeedback, FocusStreak, StudySession):
        await db.execute(delete(model).filter(model.user_id == user.id))
    await db.execute(delete(User).filter(User.id == user.id))
    await db.commit()

    return {"status": "ok", "message": "All your data has been deleted"}
