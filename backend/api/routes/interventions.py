"""API routes for intervention decisions."""

from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import func

from database.db import get_db
from database.models import BrowsingEvent, Intervention, StudySession
from api.models.schemas import InterventionRequest, InterventionResponse
from api.auth import require_consent, require_user
from api.routes.ws import manager as ws_manager
from database.models import User
from agents.coordinator import CoordinatorAgent

router = APIRouter(prefix="/interventions", tags=["interventions"])

_coordinator = CoordinatorAgent()


@router.post("/check", response_model=InterventionResponse)
async def check_intervention(
    request: InterventionRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_consent),
):
    """Check whether an intervention should be triggered for current browsing.

    Called periodically by the browser extension (e.g., every 10 seconds).
    """
    today_start = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)

    # Fetch today's events for pattern analysis for the CURRENT USER
    query = (
        select(BrowsingEvent)
        .filter(BrowsingEvent.user_id == user.id)
        .filter(BrowsingEvent.timestamp >= today_start)
        .order_by(BrowsingEvent.timestamp.asc())
    )
    result = await db.execute(query)
    historical = result.scalars().all()

    historical_dicts = [
        {
            "url": e.url,
            "domain": e.domain,
            "title": e.title,
            "duration_seconds": e.duration_seconds,
            "timestamp": e.timestamp.isoformat() if e.timestamp else None,
            "is_distraction": e.is_distraction,
            "category": e.category,
        }
        for e in historical
    ]

    # Recent domains for trajectory
    recent_domains = [e.domain for e in historical[-10:] if e.domain]

    # Total distraction today
    total_distraction_today = sum(
        e.duration_seconds for e in historical if e.is_distraction
    )

    # Interventions today for the CURRENT USER
    int_query = (
        select(func.count(Intervention.id))
        .filter(Intervention.user_id == user.id)
        .filter(Intervention.timestamp >= today_start)
    )
    res = await db.execute(int_query)
    interventions_today = res.scalar() or 0

    # Active study session
    # Only the caller's own active session counts; anything else is ignored.
    session_id = None
    session_active = False
    study_topic = None
    if request.session_id:
        session = await db.get(StudySession, request.session_id)
        if session and session.user_id == user.id and session.is_active:
            session_id = session.id
            session_active = True
            study_topic = session.study_topic

    # Compute adaptive escalation metrics
    all_interv_query = (
        select(Intervention)
        .filter(Intervention.user_id == user.id)
        .filter(Intervention.user_response != None)
        .order_by(Intervention.timestamp.desc())
        .limit(20)
    )
    interv_res = await db.execute(all_interv_query)
    recent_interventions = interv_res.scalars().all()

    complied_count = sum(1 for i in recent_interventions if i.was_effective)
    compliance_rate = complied_count / max(1, len(recent_interventions)) if recent_interventions else 0.5

    dismiss_streak = 0
    for i in recent_interventions:
        if i.user_response in ("dismissed", "overrode"):
            dismiss_streak += 1
        else:
            break

    # Run coordinator
    result = _coordinator.analyze({
        "current_url": request.current_url,
        "current_title": request.current_title,
        "current_domain": request.current_domain,
        "time_on_current_seconds": request.time_on_current_seconds,
        "study_topic": study_topic,
        "session_active": session_active,
        "session_id": session_id,
        "recent_domains": recent_domains,
        "historical_events": historical_dicts,
        "total_distraction_seconds_today": total_distraction_today,
        "interventions_today": interventions_today,
        "user_compliance_rate": compliance_rate,
        "recent_dismiss_streak": dismiss_streak,
    })

    decision = result["decision"]

    # Record intervention if triggered
    intervention_id = None
    if decision["should_intervene"]:
        intervention = Intervention(
            user_id=user.id,
            level=decision["level"],
            trigger_url=request.current_url,
            trigger_domain=request.current_domain,
            duration_on_distraction_seconds=request.time_on_current_seconds,
            session_id=session_id,
        )
        db.add(intervention)
        await db.commit()
        intervention_id = intervention.id

        # Push via WebSocket if extension is connected
        await ws_manager.send(user.id, {
            "type": "intervention",
            "data": {
                "intervention_id": intervention_id,
                "level": decision["level"],
                "message": decision["message"],
                "urgency": decision["urgency"],
                "cooldown_seconds": decision["cooldown_seconds"],
            },
        })

    return InterventionResponse(
        should_intervene=decision["should_intervene"],
        level=decision["level"],
        message=decision["message"],
        urgency=decision["urgency"],
        intervention_id=intervention_id,
        distraction_score=abs(result["context"].get("context_score", 0.0)),
        total_distraction_seconds=total_distraction_today,
    )


@router.post("/{intervention_id}/response")
async def record_response(
    intervention_id: int,
    response: Literal["dismissed", "complied", "overrode"],
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_user),
):
    """Record the user's response to an intervention."""
    query = (
        select(Intervention)
        .filter(Intervention.id == intervention_id, Intervention.user_id == user.id)
    )
    res = await db.execute(query)
    intervention = res.scalars().first()
    if not intervention:
        raise HTTPException(404, "Intervention not found")

    intervention.user_response = response
    intervention.was_effective = response == "complied"
    await db.commit()

    return {"status": "recorded", "was_effective": intervention.was_effective}
