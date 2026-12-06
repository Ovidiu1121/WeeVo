"""From a TikTok link in the chat to a clip in the trip's feed (brief §10 technical flow, §11).

ingest: link → video id (short links resolved) → oEmbed check → feed_items row → live `feed_item_added`.
        The same video twice in one trip gives no duplicate: the message is linked to the existing item.
enrich: AI extraction from the message text → geocoding → row updated → live `feed_item_updated`.
        When the text names no place but another group (or the seed) already placed the same video, that
        place is reused.

The chat runs this in a background task (app/feed_ingest.py) with its own database sessions, so a message is
saved and broadcast at once. With settings.network_enabled off (tests) nothing leaves the machine: full links
still give the video id, short links are dropped (unless resolved beforehand, as the seed does from
seed/vienna_clips.json) and the AI uses its rules.
"""

import asyncio
import logging
from collections import defaultdict
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from decimal import Decimal
from typing import Any

import httpx
from fastapi import FastAPI
from sqlalchemy import Select, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from . import feed_extraction as ai
from .config import Settings
from .destinations import destination_key
from .geocode import Geocoder
from .models import FeedItem
from .tiktok import (
    TikTokVideo,
    canonical_url,
    find_tiktok_urls,
    is_short_link,
    resolve_short_link,
    text_without_links,
    video_exists,
    video_from_url,
)

log = logging.getLogger(__name__)

Broadcast = Callable[[int, dict[str, Any]], Awaitable[None]]

CONFIRMED = 1.0  # confidence set by a member's confirmation; the AI never overwrites it
MAX_LINKS_PER_MESSAGE = 5
HTTP_TIMEOUT = httpx.Timeout(8.0)


@dataclass(frozen=True)
class FeedTarget:
    """Where a clip goes: a trip's feed, or only the collective feed of a destination (trip_id None)."""

    trip_id: int | None
    destination: str

    @property
    def destination_key(self) -> str:
        return destination_key(self.destination)


@dataclass(frozen=True)
class Ingested:
    item_id: int
    created: bool
    video: TikTokVideo


async def _no_broadcast(trip_id: int, event: dict[str, Any]) -> None:
    return None


def same_video(trip_id: int | None, key: str, video_id: str) -> Select[tuple[FeedItem]]:
    query = select(FeedItem).where(FeedItem.video_id == video_id)
    if trip_id is None:
        query = query.where(FeedItem.trip_id.is_(None), FeedItem.destination_key == key)
    else:
        query = query.where(FeedItem.trip_id == trip_id)
    return query.order_by(FeedItem.id).limit(1)


class FeedService:
    def __init__(
        self,
        settings: Settings,
        sessionmaker: async_sessionmaker[AsyncSession],
        broadcast: Broadcast | None = None,
        *,
        network_enabled: bool | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
        llm: ai.LlmCall | None = None,
        geocode_interval: float = 1.0,
    ) -> None:
        self.settings = settings
        self.sessionmaker = sessionmaker
        self.broadcast = broadcast or _no_broadcast
        self.network_enabled = settings.network_enabled if network_enabled is None else network_enabled
        self.transport = transport  # tests pass an httpx.MockTransport
        self.llm = llm if llm is not None else (ai.default_llm(settings) if self.network_enabled else None)
        self.geocoder = Geocoder(
            user_agent=settings.nominatim_user_agent,
            network_enabled=self.network_enabled,
            transport=transport,
            min_interval=geocode_interval,
        )
        # Short link → video, so a chat message with a short link finds its feed item later.
        self.resolved: dict[str, TikTokVideo] = {}
        # One ingest at a time per (trip, destination, video): no duplicate when two people share it at once.
        self._locks: defaultdict[tuple[int | None, str, str], asyncio.Lock] = defaultdict(asyncio.Lock)

    async def announce(self, target: FeedTarget, event_type: str, item_id: int) -> None:
        """Live event to the trip's phones (none for collective-only clips). Only ids: phones refetch the feed."""
        if target.trip_id is not None:
            await self.broadcast(target.trip_id, {"type": event_type, "trip_id": target.trip_id, "feed_item_id": item_id})

    def _http(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(
            transport=self.transport,
            timeout=HTTP_TIMEOUT,
            headers={"User-Agent": self.settings.nominatim_user_agent},
        )

    def known_video(self, url: str) -> TikTokVideo | None:
        """The video behind a link, without any network call (None for a short link not resolved yet)."""
        return video_from_url(url) or self.resolved.get(url)

    async def video_for(self, url: str) -> TikTokVideo | None:
        video = self.known_video(url)
        if video is not None or not is_short_link(url) or not self.network_enabled:
            return video
        async with self._http() as http:
            video = await resolve_short_link(http, url)
        if video is not None:
            self.resolved[url] = video
        return video

    async def ingest(self, target: FeedTarget, url: str, caption: str | None, added_by: int | None) -> Ingested | None:
        """Creates the feed item for a link, or finds the one already there. None when the link isn't a usable video."""
        video = await self.video_for(url)
        if video is None:
            return None
        if self.network_enabled:
            async with self._http() as http:
                if not await video_exists(http, canonical_url(video)):
                    log.info("TikTok doesn't know %s as a video; skipped", url)
                    return None

        key = target.destination_key
        async with self._locks[(target.trip_id, key, video.video_id)]:
            async with self.sessionmaker() as session:
                existing = await session.scalar(same_video(target.trip_id, key, video.video_id))
                if existing is not None:
                    if (caption and not existing.caption) or (video.author and not existing.author):
                        existing.caption = existing.caption or caption
                        existing.author = existing.author or video.author
                        await session.commit()
                    return Ingested(existing.id, created=False, video=video)
                item = FeedItem(
                    trip_id=target.trip_id,
                    destination_key=key,
                    url=url,
                    platform="tiktok",
                    video_id=video.video_id,
                    author=video.author,
                    caption=caption or None,
                    added_by=added_by,
                )
                session.add(item)
                await session.commit()
                ingested = Ingested(item.id, created=True, video=video)
        await self.announce(target, "feed_item_added", ingested.item_id)
        return ingested

    async def enrich(
        self,
        target: FeedTarget,
        item_id: int,
        caption: str | None,
        author: str | None,
        *,
        only_if_better: bool = False,
        known: ai.Extraction | None = None,
        coordinates: tuple[float, float] | None = None,
    ) -> bool:
        """AI extraction + geocoding (or `known`, an extraction already at hand, and `coordinates` already looked
        up: then no network is needed). Returns whether the item changed. Never overwrites a member's confirmation."""
        extraction = known or await ai.extract(
            text=caption or "",
            author=author,
            destination=target.destination,
            destination_key=target.destination_key,
            eur_to_ron=self.settings.eur_to_ron,
            llm=self.llm,
        )
        if extraction.place_name is None:
            extraction = await self.known_elsewhere(item_id) or extraction
        coordinates = coordinates or await self.geocoder.geocode(
            extraction.place_name,
            city=extraction.city or target.destination,
            destination_key=target.destination_key,
        )
        async with self.sessionmaker() as session:
            item = await session.get(FeedItem, item_id, with_for_update=True)
            if item is None or (item.confidence is not None and item.confidence >= CONFIRMED):
                return False
            if only_if_better and item.confidence is not None and extraction.confidence <= item.confidence:
                return False
            price = extraction.price_estimate_ron
            item.place_name = extraction.place_name
            item.category = extraction.category
            if price is not None:
                item.price_estimate = Decimal(str(price))
            elif not only_if_better:
                item.price_estimate = None
            item.confidence = extraction.confidence
            item.lat, item.lng = coordinates if coordinates else (None, None)
            await session.commit()
        await self.announce(target, "feed_item_updated", item_id)
        return True

    async def known_elsewhere(self, item_id: int) -> ai.Extraction | None:
        """The place another copy of the same video already has (another group's clip, or the seed), if any.
        Only the place travels, never the text or who shared it; a confirmation elsewhere counts as a strong guess."""
        async with self.sessionmaker() as session:
            item = await session.get(FeedItem, item_id)
            if item is None:
                return None
            other = await session.scalar(
                select(FeedItem)
                .where(
                    FeedItem.video_id == item.video_id,
                    FeedItem.destination_key == item.destination_key,
                    FeedItem.id != item_id,
                    FeedItem.place_name.is_not(None),
                )
                .order_by(FeedItem.confidence.desc().nulls_last(), FeedItem.id)
                .limit(1)
            )
            if other is None:
                return None
            return ai.Extraction(
                place_name=other.place_name,
                city=None,
                category=other.category or "other",
                price_estimate_ron=float(other.price_estimate) if other.price_estimate is not None else None,
                confidence=other.confidence or 0.0,
            )

    async def add_link(self, target: FeedTarget, url: str, caption: str | None, added_by: int | None) -> Ingested | None:
        """The whole pipeline for one link. None when the link was skipped (not a usable TikTok video)."""
        ingested = await self.ingest(target, url, caption, added_by)
        if ingested is None:
            return None
        if ingested.created:
            await self.enrich(target, ingested.item_id, caption, ingested.video.author)
            return ingested
        # Already in the feed: a later message with a better description may improve an unconfirmed item.
        if caption:
            await self.enrich(target, ingested.item_id, caption, ingested.video.author, only_if_better=True)
        return ingested

    async def process_message(self, target: FeedTarget, text: str, added_by: int | None) -> list[int]:
        """Every TikTok link of a chat message to the feed; returns the ids of the clips it created.
        A video already in the feed adds nothing. One bad link never stops the others."""
        links = find_tiktok_urls(text)[:MAX_LINKS_PER_MESSAGE]
        caption = text_without_links(text, links) or None
        created: list[int] = []
        for url in links:
            try:
                ingested = await self.add_link(target, url, caption, added_by)
            except Exception:  # noqa: BLE001 - runs in the background: log and go on with the next link
                log.exception("Could not add %s to the feed of trip %s", url, target.trip_id)
                continue
            if ingested is not None and ingested.created and ingested.item_id not in created:
                created.append(ingested.item_id)
        return created

    async def regeocode(self, target: FeedTarget, item_id: int, place_name: str | None) -> None:
        """After a member corrects the place (PATCH /feed/{id})."""
        coordinates = await self.geocoder.geocode(place_name, city=target.destination, destination_key=target.destination_key)
        if coordinates is None:
            return
        async with self.sessionmaker() as session:
            item = await session.get(FeedItem, item_id, with_for_update=True)
            if item is None or item.place_name != place_name:  # corrected again meanwhile
                return
            item.lat, item.lng = coordinates
            await session.commit()
        await self.announce(target, "feed_item_updated", item_id)


def get_feed_service(app: FastAPI) -> FeedService:
    """One service per app, created on first use (after startup opened the database and the live hub)."""
    service: FeedService | None = getattr(app.state, "feed_service", None)
    if service is None:
        service = FeedService(app.state.settings, app.state.sessionmaker, app.state.hub.broadcast)
        app.state.feed_service = service
    return service
