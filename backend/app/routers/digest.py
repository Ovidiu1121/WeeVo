""""What you missed": the personal summary since your last visit (brief §4 module 10, §9, §11). P1.

GET /trips/{id}/digest tells the caller what happened since trip_members.last_seen_at (or since they joined);
POST /trips/{id}/seen moves that moment to now. The app calls /seen only when the person taps "Got it",
never by itself, so the summary waits for them.
"""

from datetime import date, datetime

from fastapi import APIRouter, Query, Request, Response, status
from pydantic import BaseModel
from sqlalchemy import func, update

from ..db import SessionDep
from ..digest_data import Counts, Decision, MoneyOut, OpenPoll, Tomorrow, collect_facts, local_today
from ..digest_text import summary_lines
from ..models import Trip, TripMember
from ..security import UserDep
from .trips import require_member

router = APIRouter(tags=["digest"])


class DigestOut(BaseModel):
    since: datetime
    has_news: bool
    lines: list[str]
    generated_by: str  # "llm" | "rules"
    decisions: list[Decision]
    open_polls: list[OpenPoll]  # open polls you haven't voted in yet
    money: MoneyOut
    counts: Counts
    tomorrow: Tomorrow | None


@router.get("/trips/{trip_id}/digest", response_model=DigestOut)
async def read_digest(
    trip_id: int,
    request: Request,
    session: SessionDep,
    user: UserDep,
    today: date | None = Query(None, description="Defaults to today in the trip time zone; the demo can pretend another day."),
) -> DigestOut:
    user_id = user.id
    member = await require_member(session, trip_id, user_id)
    since = member.last_seen_at or member.created_at
    trip = await session.get(Trip, trip_id)
    assert trip is not None  # membership implies the trip exists
    settings = request.app.state.settings
    facts = await collect_facts(
        session,
        trip_id=trip_id,
        trip_name=trip.name,
        destination=trip.destination,
        user_id=user_id,
        since=since,
        today=today or local_today(),
        eur_to_ron=settings.eur_to_ron,
    )
    # The LLM call can take seconds: give the database connection back first.
    await session.close()
    lines, generated_by = await summary_lines(settings, facts)
    return DigestOut(
        since=facts.since,
        has_news=facts.has_news,
        lines=lines,
        generated_by=generated_by,
        decisions=facts.decisions,
        open_polls=facts.open_polls,
        money=facts.money,
        counts=facts.counts,
        tomorrow=facts.tomorrow,
    )


@router.post("/trips/{trip_id}/seen", status_code=status.HTTP_204_NO_CONTENT)
async def mark_seen(trip_id: int, session: SessionDep, user: UserDep) -> Response:
    """"Got it": everything until now stops being news for you."""
    user_id = user.id
    await require_member(session, trip_id, user_id)
    await session.execute(
        update(TripMember)
        .where(TripMember.trip_id == trip_id, TripMember.user_id == user_id)
        .values(last_seen_at=func.now())
    )
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
