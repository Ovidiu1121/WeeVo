"""Reading the TikTok feed (brief §9, §10) under the anonymity rules (§8): reactions leave the server only as
totals, never who; another group's clips carry neither the name of who shared them nor their chat text."""

from collections.abc import Sequence
from dataclasses import dataclass

from fastapi import HTTPException, status
from sqlalchemy import and_, func, or_, select
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.ext.asyncio import AsyncSession

from .feed_schemas import FeedItemOut, FeedScope
from .destinations import destination_key
from .models import FeedItem, FeedReaction, Trip, TripMember, User
from .tiktok import TikTokVideo, canonical_url

FEED_LIMIT = 200


@dataclass(frozen=True)
class ItemAccess:
    item: FeedItem
    is_member: bool  # the viewer is in the item's own trip
    trip_ids: list[int]  # the viewer's trips whose feeds show this item (its trip, or the trips to its destination)


async def item_access(session: AsyncSession, item_id: int, user_id: int) -> ItemAccess:
    """Members see their trip's clips and the collective feed of their trips' destinations. Others get 404."""
    item = await session.get(FeedItem, item_id)
    if item is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "feed_item_not_found")
    if item.trip_id is not None and await session.get(TripMember, (item.trip_id, user_id)) is not None:
        return ItemAccess(item, is_member=True, trip_ids=[item.trip_id])
    trips = (
        await session.execute(
            select(Trip.id, Trip.destination)
            .join(TripMember, TripMember.trip_id == Trip.id)
            .where(TripMember.user_id == user_id)
            .order_by(Trip.id)
        )
    ).all()
    trip_ids = [trip.id for trip in trips if destination_key(trip.destination) == item.destination_key]
    if not trip_ids:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "feed_item_not_found")
    return ItemAccess(item, is_member=False, trip_ids=trip_ids)


async def reaction_totals(
    session: AsyncSession, item_ids: Sequence[int], *, members_of: int | None
) -> dict[int, tuple[int, int]]:
    """item id → (likes, dislikes). With members_of, only that trip's members count: in the group's own feed
    the numbers are the group's, even when people from other trips reacted through the collective feed."""
    if not item_ids:
        return {}
    query = select(
        FeedReaction.feed_item_id,
        func.count().filter(FeedReaction.value == 1),
        func.count().filter(FeedReaction.value == -1),
    ).where(FeedReaction.feed_item_id.in_(list(item_ids)))
    if members_of is not None:
        query = query.join(
            TripMember, and_(TripMember.trip_id == members_of, TripMember.user_id == FeedReaction.user_id)
        )
    rows = (await session.execute(query.group_by(FeedReaction.feed_item_id))).all()
    return {item_id: (likes, dislikes) for item_id, likes, dislikes in rows}


async def items_out(
    session: AsyncSession, items: Sequence[FeedItem], *, viewer_id: int, trip_id: int, scope: FeedScope
) -> list[FeedItemOut]:
    ids = [item.id for item in items]
    own = scope == "trip"
    totals = await reaction_totals(session, ids, members_of=trip_id if own else None)
    mine: dict[int, int] = {}
    names: dict[int, str] = {}
    in_trip: set[str] = set()
    if ids:
        mine = {
            row.feed_item_id: row.value
            for row in await session.execute(
                select(FeedReaction.feed_item_id, FeedReaction.value).where(
                    FeedReaction.user_id == viewer_id, FeedReaction.feed_item_id.in_(ids)
                )
            )
        }
    if own:
        user_ids = sorted({item.added_by for item in items if item.added_by is not None})
        if user_ids:
            names = {row.id: row.name for row in await session.execute(select(User.id, User.name).where(User.id.in_(user_ids)))}
    elif ids:
        video_ids = sorted({item.video_id for item in items})
        in_trip = set(
            await session.scalars(
                select(FeedItem.video_id).where(FeedItem.trip_id == trip_id, FeedItem.video_id.in_(video_ids))
            )
        )

    return [
        FeedItemOut(
            id=item.id,
            trip_id=item.trip_id if own else None,  # another group's trip id is none of this group's business
            video_id=item.video_id,
            # Another group's link may be a personal share link with tracking: show a clean one.
            url=item.url if own else canonical_url(TikTokVideo(item.video_id, item.author)),
            author=item.author,
            # The caption is chat text: only the group that wrote it sees it (seeded clips are public).
            caption=item.caption if own or item.trip_id is None else None,
            place_name=item.place_name,
            category=item.category,  # type: ignore[arg-type] - the table's check constraint keeps it valid
            price_estimate=float(item.price_estimate) if item.price_estimate is not None else None,
            confidence=item.confidence,
            lat=item.lat,
            lng=item.lng,
            likes=totals.get(item.id, (0, 0))[0],
            dislikes=totals.get(item.id, (0, 0))[1],
            my_reaction=mine.get(item.id, 0),  # type: ignore[arg-type] - the table allows only -1 and 1
            added_by_name=names.get(item.added_by) if own and item.added_by is not None else None,
            in_this_trip=own or item.video_id in in_trip,
            created_at=item.created_at,
        )
        for item in items
    ]


async def trip_feed(session: AsyncSession, trip_id: int, viewer_id: int) -> list[FeedItemOut]:
    items = await session.scalars(
        select(FeedItem).where(FeedItem.trip_id == trip_id).order_by(FeedItem.id.desc()).limit(FEED_LIMIT)
    )
    return await items_out(session, list(items), viewer_id=viewer_id, trip_id=trip_id, scope="trip")


async def collective_feed(session: AsyncSession, trip_id: int, destination: str, viewer_id: int) -> list[FeedItemOut]:
    """The clips other groups (and the demo seed) shared for the same destination, one per video."""
    representatives = (
        select(FeedItem.id)
        .where(
            FeedItem.destination_key == destination_key(destination),
            or_(FeedItem.trip_id.is_(None), FeedItem.trip_id != trip_id),
        )
        .ext(distinct_on(FeedItem.video_id))
        # Per video: the public (seeded) copy first, then the best AI extraction, then the first one shared.
        .order_by(FeedItem.video_id, FeedItem.trip_id.is_(None).desc(), FeedItem.confidence.desc().nulls_last(), FeedItem.id)
    )
    items = await session.scalars(
        select(FeedItem).where(FeedItem.id.in_(representatives)).order_by(FeedItem.id.desc()).limit(FEED_LIMIT)
    )
    return await items_out(session, list(items), viewer_id=viewer_id, trip_id=trip_id, scope="collective")
