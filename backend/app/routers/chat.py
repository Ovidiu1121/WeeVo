"""Trip chat and the TikTok feed built from the links sent in it (brief §4 modules 2 and 11, §9, §10, §11).

Live events (no private data in any of them):
  message_created   {"message": MessageOut}
  feed_item_added   {"feed_item_id"}   a clip entered the trip's feed
  feed_item_updated {"feed_item_id"}   AI extraction, geocoding or a member's correction changed it
  feed_reacted      {"feed_item_id", "likes", "dislikes"}   totals only, never who
"""

from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, HTTPException, Query, Request, Response, status
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from ..chat_schemas import FeedItemOut, FeedItemPatch, FeedLinkIn, FeedScope, MessageIn, MessageOut, ReactIn, ReactOut
from ..db import SessionDep
from ..feed_queries import collective_feed, item_access, items_out, reaction_totals, trip_feed
from ..feed_service import FeedTarget, get_feed_service
from ..models import FeedItem, FeedReaction, Message, Trip, User
from ..security import UserDep
from ..tiktok import find_tiktok_url, find_tiktok_urls, text_without_links
from .trips import require_member

router = APIRouter(tags=["chat"])


async def _trip_target(session: AsyncSession, trip_id: int) -> FeedTarget:
    trip = await session.get(Trip, trip_id)
    assert trip is not None  # membership implies the trip exists
    return FeedTarget(trip_id=trip.id, destination=trip.destination)


# --- Chat ----------------------------------------------------------------------------------------------------


@router.get("/trips/{trip_id}/messages", response_model=list[MessageOut])
async def list_messages(
    trip_id: int,
    request: Request,
    session: SessionDep,
    user: UserDep,
    before_id: int | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> list[MessageOut]:
    """The latest `limit` messages (older than before_id, when given), newest last."""
    await require_member(session, trip_id, user.id)
    query = select(Message, User.name).join(User, User.id == Message.user_id).where(Message.trip_id == trip_id)
    if before_id is not None:
        query = query.where(Message.id < before_id)
    rows = list((await session.execute(query.order_by(Message.id.desc()).limit(limit))).all())
    rows.reverse()
    feed_ids = await get_feed_service(request.app).feed_ids_for_messages(
        session, trip_id, [(message.id, message.text) for message, _ in rows]
    )
    return [
        MessageOut(
            id=message.id,
            user_id=message.user_id,
            user_name=name,
            text=message.text,
            created_at=message.created_at,
            feed_item_ids=feed_ids.get(message.id, []),
        )
        for message, name in rows
    ]


@router.post("/trips/{trip_id}/messages", response_model=MessageOut, status_code=status.HTTP_201_CREATED)
async def send_message(
    trip_id: int, body: MessageIn, request: Request, background: BackgroundTasks, session: SessionDep, user: UserDep
) -> MessageOut:
    """Saves and broadcasts the message at once. Its TikTok links go to the trip's feed: in a background task
    (network, AI), or inline when the network is off."""
    user_id, user_name = user.id, user.name
    await require_member(session, trip_id, user_id)
    target = await _trip_target(session, trip_id)
    message = Message(trip_id=trip_id, user_id=user_id, text=body.text)
    session.add(message)
    await session.commit()

    service = get_feed_service(request.app)
    has_links = bool(find_tiktok_urls(body.text))
    if has_links and not service.network_enabled:
        await service.process_message(target, body.text, user_id)
    feed_ids = await service.feed_ids_for_messages(session, trip_id, [(message.id, message.text)])
    out = MessageOut(
        id=message.id,
        user_id=user_id,
        user_name=user_name,
        text=message.text,
        created_at=message.created_at,
        feed_item_ids=feed_ids.get(message.id, []),
    )
    await request.app.state.hub.broadcast(trip_id, {"type": "message_created", "message": out.model_dump(mode="json")})
    if has_links and service.network_enabled:
        background.add_task(service.process_message, target, body.text, user_id)
    return out


# --- Feed ----------------------------------------------------------------------------------------------------


@router.get("/trips/{trip_id}/feed", response_model=list[FeedItemOut])
async def read_feed(trip_id: int, session: SessionDep, user: UserDep, scope: FeedScope = "trip") -> list[FeedItemOut]:
    """scope=trip: the group's clips. scope=collective: the clips other groups (and the demo seed) shared for
    the same destination, one per video. Newest first."""
    await require_member(session, trip_id, user.id)
    if scope == "trip":
        return await trip_feed(session, trip_id, user.id)
    target = await _trip_target(session, trip_id)
    return await collective_feed(session, trip_id, target.destination, user.id)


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
    200 when the video was already in the feed. With the network on, the AI part finishes in the background."""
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
        if service.network_enabled:
            background.add_task(service.enrich, target, ingested.item_id, caption, ingested.video.author)
        else:
            await service.enrich(target, ingested.item_id, caption, ingested.video.author)
    else:
        response.status_code = status.HTTP_200_OK
    item = await session.get(FeedItem, ingested.item_id, populate_existing=True)
    assert item is not None
    return (await items_out(session, [item], viewer_id=user_id, trip_id=trip_id, scope="trip"))[0]


@router.post("/feed/{item_id}/react", response_model=ReactOut)
async def react(item_id: int, body: ReactIn, request: Request, session: SessionDep, user: UserDep) -> ReactOut:
    """Anonymous 👍/👎: value 1 or -1, 0 removes yours. Only totals come back and go out live."""
    user_id = user.id
    access = await item_access(session, item_id, user_id)
    if body.value == 0:
        await session.execute(
            delete(FeedReaction).where(FeedReaction.feed_item_id == item_id, FeedReaction.user_id == user_id)
        )
    else:
        await session.execute(
            insert(FeedReaction)
            .values(feed_item_id=item_id, user_id=user_id, value=body.value)
            .on_conflict_do_update(
                index_elements=[FeedReaction.feed_item_id, FeedReaction.user_id], set_={"value": body.value}
            )
        )
    await session.commit()

    members_of = access.item.trip_id if access.is_member else None
    likes, dislikes = (await reaction_totals(session, [item_id], members_of=members_of)).get(item_id, (0, 0))
    for trip_id in access.trip_ids:
        await request.app.state.hub.broadcast(
            trip_id, {"type": "feed_reacted", "feed_item_id": item_id, "likes": likes, "dislikes": dislikes}
        )
    return ReactOut(likes=likes, dislikes=dislikes, my_reaction=body.value)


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
    item.confidence = 1.0
    if place_changed:
        item.lat = item.lng = None
    place_name = item.place_name
    await session.commit()

    await request.app.state.hub.broadcast(trip_id, {"type": "feed_item_updated", "feed_item_id": item_id})
    if place_changed and place_name:
        target = await _trip_target(session, trip_id)
        background.add_task(get_feed_service(request.app).regeocode, target, item_id, place_name)
    return (await items_out(session, [item], viewer_id=user_id, trip_id=trip_id, scope="trip"))[0]
