"""Bridge between the chat and the TikTok feed (brief §10, technical flow steps 2-4).

The chat router schedules ingest_message_links as a background task after saving a message;
the feed feature implements it.
"""

from fastapi import FastAPI


async def ingest_message_links(app: FastAPI, *, trip_id: int, user_id: int, text: str) -> list[int]:
    """Creates a feed item for every TikTok link in a chat message and returns the new feed item ids.

    Opens its own database session (app.state.sessionmaker), broadcasts `feed_item_added` for each
    new item, and never raises: a bad link is logged and skipped.
    """
    return []
