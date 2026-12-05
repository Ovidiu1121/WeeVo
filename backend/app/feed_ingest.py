"""Bridge between the chat and the TikTok feed (brief §10, technical flow steps 2-4).

The chat router schedules ingest_message_links as a background task after saving a message;
the feed feature implements it (the work itself is in app/feed_service.py).
"""

import logging

from fastapi import FastAPI

from .feed_service import FeedTarget, get_feed_service
from .models import Trip
from .tiktok import find_tiktok_urls

log = logging.getLogger(__name__)


async def ingest_message_links(app: FastAPI, *, trip_id: int, user_id: int, text: str) -> list[int]:
    """Creates a feed item for every TikTok link in a chat message and returns the new feed item ids.

    Opens its own database session (app.state.sessionmaker), broadcasts `feed_item_added` for each
    new item, and never raises: a bad link is logged and skipped.
    """
    if not find_tiktok_urls(text):
        return []  # most messages: no database work at all
    try:
        async with app.state.sessionmaker() as session:
            trip = await session.get(Trip, trip_id)
            destination = trip.destination if trip is not None else None
        if destination is None:
            return []
        target = FeedTarget(trip_id=trip_id, destination=destination)
        return await get_feed_service(app).process_message(target, text, user_id)
    except Exception:  # noqa: BLE001 - runs after the response: log, never raise
        log.exception("Could not read the TikTok links of a message in trip %s", trip_id)
        return []
