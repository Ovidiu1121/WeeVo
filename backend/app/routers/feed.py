"""The trip's TikTok feed and the collective feed per destination (brief §9, §10, §11). Step 5.

Clips arrive through the chat (app/feed_ingest.py) or as a bare link (POST /trips/{id}/feed).

Live events (ids and totals only, nothing private):
  feed_item_added   {"trip_id", "feed_item_id"}   a clip entered the trip's feed
  feed_item_updated {"trip_id", "feed_item_id"}   AI extraction, geocoding or a member's correction changed it
  feed_reacted      {"trip_id", "feed_item_id", "likes", "dislikes"}   totals only, never who
"""

from decimal import Decimal

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request, Response, status
from sqlalchemy import delete
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import SessionDep
from ..feed_queries import collective_feed, item_access, items_out, reaction_totals, trip_feed
from ..feed_schemas import FeedItemOut, FeedItemPatch, FeedLinkIn, FeedScope, ReactIn, ReactOut
from ..feed_service import CONFIRMED, FeedTarget, get_feed_service
from ..models import FeedItem, FeedReaction, Trip
from ..security import UserDep
from ..tiktok import find_tiktok_url, text_without_links
from .trips import require_member

router = APIRouter(tags=["feed"])


async def _trip_target(session: AsyncSession, trip_id: int) -> FeedTarget:
    trip = await session.get(Trip, trip_id)
    assert trip is not None  # membership implies the trip exists
    return FeedTarget(trip_id=trip.id, destination=trip.destination)


@router.get("/trips/{trip_id}/feed", response_model=list[FeedItemOut])
async def read_feed(trip_id: int, session: SessionDep, user: UserDep, scope: FeedScope = "trip") -> list[FeedItemOut]:
    """scope=trip: the group's clips. scope=collective: the clips other groups (and the demo seed) shared for
    the same destination, one per video. Newest first."""
    user_id = user.id
    await require_member(session, trip_id, user_id)
    if scope == "trip":
        return await trip_feed(session, trip_id, user_id)
    target = await _trip_target(session, trip_id)
    return await collective_feed(session, trip_id, target.destination, user_id)


@router.post("/trips/{trip_id}/feed", response_model=FeedItemOut, status_code=status.HTTP_201_CREATED)
async def add_to_feed(
    trip_id: int,
    body: FeedLinkIn,
    request: Request,
    response: Response,
    background: BackgroundTasks,
    session: SessionDep,
    user: UserDep,
) -> FeedItemOut:
    """A bare TikTok link to the trip's feed (the same pipeline as a link in the chat). 201 for a new clip,
    200 when the video was already in the feed. With the network on, the AI part finishes in the background
    (then `feed_item_updated`); with it off (tests), inline. The app also uses it to bring a clip from the
    collective feed into the trip before a poll or the itinerary."""
    user_id = user.id
    await require_member(session, trip_id, user_id)
    target = await _trip_target(session, trip_id)
    url = find_tiktok_url(body.url)
    if url is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "not_a_tiktok_link")
    caption = body.text or text_without_links(body.url, [url]) or None

    service = get_feed_service(request.app)
    ingested = await service.ingest(target, url, caption, user_id)
    if ingested is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "tiktok_video_unavailable")
    if ingested.created:
        # A video another group (or the seed) already placed keeps that place right away: the app may put it
        # in a poll or the itinerary as soon as this answer arrives („Toată lumea" → our trip).
        known = await service.known_elsewhere(ingested.item_id)
        if known is not None or not service.network_enabled:
            await service.enrich(target, ingested.item_id, caption, ingested.video.author, known=known)
        else:
            background.add_task(service.enrich, target, ingested.item_id, caption, ingested.video.author)
    else:
        response.status_code = status.HTTP_200_OK
    item = await session.get(FeedItem, ingested.item_id, populate_existing=True)
    assert item is not None
    return (await items_out(session, [item], viewer_id=user_id, trip_id=trip_id, scope="trip"))[0]


@router.post("/feed/{item_id}/react", response_model=ReactOut)
async def react(item_id: int, body: ReactIn, request: Request, session: SessionDep, user: UserDep) -> ReactOut:
    """Anonymous 👍/👎: value 1 or -1, 0 removes yours. Only totals come back and go out live.
    Members react to their trip's clips and to the collective feed of their trips' destinations."""
    user_id = user.id
    access = await item_access(session, item_id, user_id)
    if body.value == 0:
        await session.execute(
            delete(FeedReaction).where(FeedReaction.feed_item_id == item_id, FeedReaction.user_id == user_id)
        )
    else:
        upsert = insert(FeedReaction).values(feed_item_id=item_id, user_id=user_id, value=body.value)
        await session.execute(
            upsert.on_conflict_do_update(
                index_elements=[FeedReaction.feed_item_id, FeedReaction.user_id], set_={"value": body.value}
            )
        )
    members_of = access.item.trip_id if access.is_member else None
    trip_ids = access.trip_ids
    await session.commit()

    likes, dislikes = (await reaction_totals(session, [item_id], members_of=members_of)).get(item_id, (0, 0))
    for trip_id in trip_ids:
        await request.app.state.hub.broadcast(
            trip_id,
            {"type": "feed_reacted", "trip_id": trip_id, "feed_item_id": item_id, "likes": likes, "dislikes": dislikes},
        )
    return ReactOut(feed_item_id=item_id, likes=likes, dislikes=dislikes, my_reaction=body.value)


@router.patch("/feed/{item_id}", response_model=FeedItemOut)
async def correct_feed_item(
    item_id: int, body: FeedItemPatch, request: Request, background: BackgroundTasks, session: SessionDep, user: UserDep
) -> FeedItemOut:
    """A member confirms or corrects what the AI extracted (brief §11: the AI proposes, a person confirms).
    Sets confidence to 1.0; a new place is geocoded again. Only members of the clip's own trip."""
    user_id = user.id
    access = await item_access(session, item_id, user_id)
    if not access.is_member:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "feed_item_not_found")
    item = access.item
    trip_id = item.trip_id
    assert trip_id is not None  # only trip clips have members

    fields = body.model_fields_set
    place_changed = "place_name" in fields and (body.place_name or None) != item.place_name
    if "place_name" in fields:
        item.place_name = body.place_name or None
    if "category" in fields:
        item.category = body.category
    if "price_estimate" in fields:
        price = body.price_estimate
        item.price_estimate = Decimal(str(round(price, 2))) if price is not None else None
    item.confidence = CONFIRMED
    if place_changed:
        item.lat = item.lng = None
    place_name = item.place_name
    await session.commit()

    await request.app.state.hub.broadcast(
        trip_id, {"type": "feed_item_updated", "trip_id": trip_id, "feed_item_id": item_id}
    )
    if place_changed and place_name:
        target = await _trip_target(session, trip_id)
        background.add_task(get_feed_service(request.app).regeocode, target, item_id, place_name)
    return (await items_out(session, [item], viewer_id=user_id, trip_id=trip_id, scope="trip"))[0]
