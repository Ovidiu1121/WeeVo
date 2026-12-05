"""Day-by-day itinerary, filled from votes and the feed (brief §4 module 4, §9). Step 6.

Winning votes arrive through itinerary_hooks.add_poll_winner (called by the poll closer), clips through
POST /feed/{id}/to-itinerary, and anything else is added by hand. Every change is broadcast as
`itinerary_updated`.
"""

import re
from datetime import date, datetime, time, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Request, Response, status
from pydantic import AfterValidator, BaseModel, BeforeValidator, Field, StringConstraints, model_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import SessionDep
from ..models import FeedItem, ItineraryItem, Trip, TripMember
from ..security import UserDep
from .trips import require_member

router = APIRouter(tags=["itinerary"])

CENT = Decimal("0.01")
HH_MM = re.compile(r"([01]\d|2[0-3]):[0-5]\d")
CLIP_TITLE_MAX = 60


def clip_title(clip: FeedItem) -> str:
    """Title for a clip added to the itinerary: its place, else its caption (trimmed), else "TikTok by @author".
    The title column is required, so a clip with none of them gets the plain "TikTok clip"."""
    if clip.place_name:
        return clip.place_name
    caption = " ".join((clip.caption or "").split())
    if caption:
        return caption if len(caption) <= CLIP_TITLE_MAX else caption[: CLIP_TITLE_MAX - 1].rstrip() + "…"
    author = (clip.author or "").strip().lstrip("@")
    return f"TikTok by @{author}" if author else "TikTok clip"


def _clock(value: object) -> time:
    """Times travel as "HH:MM": a plan has no seconds."""
    if not isinstance(value, str) or not HH_MM.fullmatch(value):
        raise ValueError("expected a time as HH:MM")
    return time.fromisoformat(value)


def _blank_to_none(value: str) -> str | None:
    return value or None


def _to_bani(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
PlaceName = Annotated[str, StringConstraints(strip_whitespace=True, max_length=160), AfterValidator(_blank_to_none)]
Clock = Annotated[time, BeforeValidator(_clock)]
Latitude = Annotated[float, Field(ge=-90, le=90)]
Longitude = Annotated[float, Field(ge=-180, le=180)]
Lei = Annotated[Decimal, Field(ge=0, le=1_000_000), AfterValidator(_to_bani)]


class _ItemFields(BaseModel):
    day: date | None = None
    start_time: Clock | None = None
    place_name: PlaceName | None = None
    lat: Latitude | None = None
    lng: Longitude | None = None
    cost_estimate: Lei | None = None


class ItineraryItemIn(_ItemFields):
    title: Title


class ItineraryItemPatch(_ItemFields):
    """Only the fields sent change; null clears one (a null day moves the item back to "To schedule")."""

    title: Title | None = None

    @model_validator(mode="after")
    def title_stays(self) -> "ItineraryItemPatch":
        if "title" in self.model_fields_set and self.title is None:
            raise ValueError("title can't be cleared")
        return self


class ToItineraryIn(BaseModel):
    day: date | None = None
    start_time: Clock | None = None


class ItineraryItemOut(BaseModel):
    id: int
    trip_id: int
    day: date | None
    start_time: str | None
    title: str
    place_name: str | None
    lat: float | None
    lng: float | None
    cost_estimate: float | None
    source: Literal["poll", "feed", "manual"]
    created_at: datetime


class ItineraryDay(BaseModel):
    day: date
    items: list[ItineraryItemOut]


class ItineraryOut(BaseModel):
    days: list[ItineraryDay]
    unscheduled: list[ItineraryItemOut]


def item_out(item: ItineraryItem) -> ItineraryItemOut:
    return ItineraryItemOut(
        id=item.id,
        trip_id=item.trip_id,
        day=item.day,
        start_time=item.start_time.strftime("%H:%M") if item.start_time is not None else None,
        title=item.title,
        place_name=item.place_name,
        lat=item.lat,
        lng=item.lng,
        cost_estimate=float(item.cost_estimate) if item.cost_estimate is not None else None,
        source=item.source,
        created_at=item.created_at,
    )


async def _member_item(session: AsyncSession, item_id: int, user_id: int) -> ItineraryItem:
    """The item, when the caller is in its trip. Otherwise 404, so item ids reveal nothing."""
    item = await session.get(ItineraryItem, item_id)
    if item is None or await session.get(TripMember, (item.trip_id, user_id)) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "itinerary_item_not_found")
    return item


async def _check_day(session: AsyncSession, trip_id: int, day: date | None) -> None:
    if day is None:
        return
    trip = await session.get(Trip, trip_id)
    assert trip is not None  # callers checked membership, which implies the trip exists
    if not trip.start_date <= day <= trip.end_date:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "day_outside_trip")


async def _saved(request: Request, session: AsyncSession, trip_id: int) -> None:
    """Commits, then tells every open phone of the trip to refetch the itinerary."""
    await session.commit()
    await request.app.state.hub.broadcast(trip_id, {"type": "itinerary_updated", "trip_id": trip_id})


@router.get("/trips/{trip_id}/itinerary", response_model=ItineraryOut)
async def read_itinerary(trip_id: int, session: SessionDep, user: UserDep) -> ItineraryOut:
    await require_member(session, trip_id, user.id)
    trip = await session.get(Trip, trip_id)
    assert trip is not None  # membership implies the trip exists
    items = await session.scalars(
        select(ItineraryItem)
        .where(ItineraryItem.trip_id == trip_id)
        .order_by(ItineraryItem.day, ItineraryItem.start_time.nulls_last(), ItineraryItem.created_at, ItineraryItem.id)
    )
    trip_length = (trip.end_date - trip.start_date).days + 1
    days: dict[date, list[ItineraryItemOut]] = {trip.start_date + timedelta(days=n): [] for n in range(trip_length)}
    unscheduled: list[ItineraryItemOut] = []
    for item in items:
        if item.day is not None and item.day in days:
            days[item.day].append(item_out(item))
        else:  # no day yet, or (should the trip's dates ever change) a day outside them
            unscheduled.append(item_out(item))
    return ItineraryOut(
        days=[ItineraryDay(day=day, items=day_items) for day, day_items in days.items()],
        unscheduled=unscheduled,
    )


@router.post("/trips/{trip_id}/itinerary", response_model=ItineraryItemOut, status_code=status.HTTP_201_CREATED)
async def add_item(
    trip_id: int, body: ItineraryItemIn, request: Request, session: SessionDep, user: UserDep
) -> ItineraryItemOut:
    await require_member(session, trip_id, user.id)
    await _check_day(session, trip_id, body.day)
    item = ItineraryItem(trip_id=trip_id, source="manual", **body.model_dump())
    session.add(item)
    await _saved(request, session, trip_id)
    return item_out(item)


@router.patch("/itinerary/{item_id}", response_model=ItineraryItemOut)
async def update_item(
    item_id: int, body: ItineraryItemPatch, request: Request, session: SessionDep, user: UserDep
) -> ItineraryItemOut:
    item = await _member_item(session, item_id, user.id)
    changes = body.model_dump(exclude_unset=True)
    await _check_day(session, item.trip_id, changes.get("day"))
    for field, value in changes.items():
        setattr(item, field, value)
    await _saved(request, session, item.trip_id)
    return item_out(item)


@router.delete("/itinerary/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_item(item_id: int, request: Request, session: SessionDep, user: UserDep) -> Response:
    item = await _member_item(session, item_id, user.id)
    await session.delete(item)
    await _saved(request, session, item.trip_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/feed/{feed_item_id}/to-itinerary", response_model=ItineraryItemOut, status_code=status.HTTP_201_CREATED)
async def add_clip(
    feed_item_id: int,
    request: Request,
    session: SessionDep,
    user: UserDep,
    body: ToItineraryIn | None = None,
) -> ItineraryItemOut:
    """"Add to itinerary" on a clip of the trip's feed: unscheduled unless the body names a day."""
    clip = await session.get(FeedItem, feed_item_id)
    # Collective-only clips (no trip) and other trips' clips answer like missing ones.
    if clip is None or clip.trip_id is None or await session.get(TripMember, (clip.trip_id, user.id)) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "feed_item_not_found")
    body = body or ToItineraryIn()
    await _check_day(session, clip.trip_id, body.day)
    item = ItineraryItem(
        trip_id=clip.trip_id,
        day=body.day,
        start_time=body.start_time,
        title=clip_title(clip),
        place_name=clip.place_name,
        lat=clip.lat,
        lng=clip.lng,
        cost_estimate=clip.price_estimate,
        source="feed",
    )
    session.add(item)
    await _saved(request, session, clip.trip_id)
    return item_out(item)
