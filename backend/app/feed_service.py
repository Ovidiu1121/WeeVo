"""From a TikTok link in the chat to a clip in the trip's feed (brief §10 technical flow, §11).

ingest: link → video id (short links resolved) → oEmbed check → feed_items row → live `feed_item_added`.
        The same video twice in one trip gives no duplicate: the message is linked to the existing item.
enrich: AI extraction from the message text → geocoding → row updated → live `feed_item_updated`.

Requests run this in a background task with its own database sessions, so a chat message is saved and
broadcast at once. With settings.network_enabled off (tests) nothing leaves the machine: full links still
give the video id, short links are dropped, and the routers run the work inline, so tests are deterministic.
"""

import asyncio
import logging
from collections import defaultdict
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass
from decimal import Decimal
from typing import Any

import httpx
from fastapi import FastAPI
from sqlalchemy import Select, or_, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from . import ai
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
        self.llm = llm if llm is not None else ai.default_llm(settings, self.network_enabled)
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
        if target.trip_id is not None:
            await self.broadcast(target.trip_id, {"type": "feed_item_added", "feed_item_id": ingested.item_id})
        return ingested

    async def enrich(
        self,
        target: FeedTarget,
        item_id: int,
        caption: str | None,
        author: str | None,
        *,
        only_if_better: bool = False,
    ) -> bool:
        """AI extraction + geocoding. Returns whether the item changed. Never overwrites a member's confirmation."""
        extraction = await ai.extract(
            text=caption or "",
            author=author,
            destination=target.destination,
            destination_key=target.destination_key,
            eur_to_ron=self.settings.eur_to_ron,
            llm=self.llm,
        )
        coordinates = await self.geocoder.geocode(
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
        if target.trip_id is not None:
            await self.broadcast(target.trip_id, {"type": "feed_item_updated", "feed_item_id": item_id})
        return True

    async def add_link(self, target: FeedTarget, url: str, caption: str | None, added_by: int | None) -> int | None:
        """The whole pipeline for one link. Returns the feed item id, or None when the link was skipped."""
        ingested = await self.ingest(target, url, caption, added_by)
        if ingested is None:
            return None
        if ingested.created:
            await self.enrich(target, ingested.item_id, caption, ingested.video.author)
            return ingested.item_id
        # Already in the feed: a later message with a better description may improve an unconfirmed item.
        improved = bool(caption) and await self.enrich(
            target, ingested.item_id, caption, ingested.video.author, only_if_better=True
        )
        if not improved and target.trip_id is not None:
            # Nothing changed, but a new message points to the item now: chats refresh their „în feed" chips.
            await self.broadcast(target.trip_id, {"type": "feed_item_updated", "feed_item_id": ingested.item_id})
        return ingested.item_id

    async def process_message(self, target: FeedTarget, text: str, added_by: int | None) -> list[int]:
        """Every TikTok link of a chat message to the feed. One bad link never stops the others."""
        links = find_tiktok_urls(text)[:MAX_LINKS_PER_MESSAGE]
        caption = text_without_links(text, links) or None
        item_ids: list[int] = []
        for url in links:
            try:
                item_id = await self.add_link(target, url, caption, added_by)
            except Exception:  # noqa: BLE001 - runs in the background: log and go on with the next link
                log.exception("Could not add %s to the feed of trip %s", url, target.trip_id)
                continue
            if item_id is not None and item_id not in item_ids:
                item_ids.append(item_id)
        return item_ids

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
        if target.trip_id is not None:
            await self.broadcast(target.trip_id, {"type": "feed_item_updated", "feed_item_id": item_id})

    async def feed_ids_for_messages(
        self, session: AsyncSession, trip_id: int, messages: Sequence[tuple[int, str]]
    ) -> dict[int, list[int]]:
        """message id → this trip's feed items made from its TikTok links (by video id, or by the exact link)."""
        links = {message_id: find_tiktok_urls(text) for message_id, text in messages}
        all_links = {link for message_links in links.values() for link in message_links}
        if not all_links:
            return {}
        video_ids = {video.video_id for link in all_links if (video := self.known_video(link))}
        rows = (
            await session.execute(
                select(FeedItem.id, FeedItem.video_id, FeedItem.url)
                .where(
                    FeedItem.trip_id == trip_id,
                    or_(FeedItem.url.in_(sorted(all_links)), FeedItem.video_id.in_(sorted(video_ids))),
                )
                .order_by(FeedItem.id)
            )
        ).all()
        by_url: dict[str, int] = {}
        by_video: dict[str, int] = {}
        for row in rows:
            by_url.setdefault(row.url, row.id)
            by_video.setdefault(row.video_id, row.id)

        result: dict[int, list[int]] = {}
        for message_id, message_links in links.items():
            item_ids: list[int] = []
            for link in message_links:
                video = self.known_video(link)
                item_id = (by_video.get(video.video_id) if video else None) or by_url.get(link)
                if item_id is not None and item_id not in item_ids:
                    item_ids.append(item_id)
            result[message_id] = item_ids
        return result


def get_feed_service(app: FastAPI) -> FeedService:
    """One service per app, created on first use (after startup opened the database and the live hub)."""
    service: FeedService | None = getattr(app.state, "feed_service", None)
    if service is None:
        service = FeedService(app.state.settings, app.state.sessionmaker, app.state.hub.broadcast)
        app.state.feed_service = service
    return service
