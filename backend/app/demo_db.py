"""Database side of the demo CLI (app/demo.py): what can't be done over HTTP.

- mark_away: a real member "hasn't opened the app for N days", so „Ce ai ratat" shows on their phone (brief §12 step 6).
- reset_and_seed: wipes the database (as `app.manage reset`) and loads the collective feed (as `app.seed_feed`).
"""

import asyncio
import unicodedata
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, TypeVar

from sqlalchemy import select, update
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession

from . import seed_feed
from .config import Settings
from .db import make_engine, make_sessionmaker
from .demo_api import DemoError
from .manage import ensure_database, reset_schema
from .models import Trip, TripMember, User

T = TypeVar("T")
# run_db(fn): awaits fn(session) and returns its result (tests pass conftest's run_db).
DbRunner = Callable[[Callable[[AsyncSession], Awaitable[Any]]], Any]

# Joins pushed back this much before the "last visit", so they aren't news in the summary.
JOIN_MARGIN = timedelta(hours=1)


def name_key(name: str) -> str:
    """„Dănuț " and "danut" are the same person for the CLI: no diacritics, no case, no outer spaces."""
    decomposed = unicodedata.normalize("NFKD", name.strip().casefold())
    return "".join(char for char in decomposed if not unicodedata.combining(char))


@dataclass(frozen=True)
class AwayResult:
    user_id: int
    name: str
    last_seen_at: datetime
    joins_moved: int


async def mark_away(
    session: AsyncSession, trip_id: int, name: str, days: float, now: datetime | None = None
) -> AwayResult:
    """Sets the member's trip_members.last_seen_at to `days` ago, so everything since counts as missed.

    Members who joined (and the trip, if created) after that moment are moved to just before it: the person
    was already in the trip when they "stopped opening the app", so the summary doesn't list everyone as new.
    Everyone else is marked as seen now: with their join moved back, they'd get a summary of their own.
    Commits."""
    if days <= 0:
        raise DemoError("--days trebuie să fie pozitiv [--days must be positive]")
    now = now or datetime.now(UTC)
    rows = (
        await session.execute(
            select(User.id, User.name)
            .join(TripMember, TripMember.user_id == User.id)
            .where(TripMember.trip_id == trip_id)
            .order_by(TripMember.created_at, User.id)
        )
    ).all()
    if not rows:
        raise DemoError(f"Excursia {trip_id} nu există sau nu are membri [trip {trip_id} not found]")
    matches = [row for row in rows if name_key(row.name) == name_key(name)]
    names = ", ".join(row.name for row in rows)
    if not matches:
        raise DemoError(f"Niciun membru „{name}” în excursia {trip_id}. Membri: {names} [no such member]")
    if len(matches) > 1:
        raise DemoError(f"Mai mulți membri se numesc „{name}” în excursia {trip_id} [name is ambiguous]")
    user_id, user_name = matches[0]

    since = now - timedelta(days=days)
    shift = timedelta(days=days) + JOIN_MARGIN
    joins = await session.execute(
        update(TripMember)
        .where(TripMember.trip_id == trip_id, TripMember.created_at > since)
        .values(created_at=TripMember.created_at - shift)
    )
    await session.execute(
        update(Trip).where(Trip.id == trip_id, Trip.created_at > since).values(created_at=Trip.created_at - shift)
    )
    await session.execute(
        update(TripMember)
        .where(TripMember.trip_id == trip_id, TripMember.user_id == user_id)
        .values(last_seen_at=since)
    )
    await session.execute(
        update(TripMember)
        .where(TripMember.trip_id == trip_id, TripMember.user_id != user_id)
        .values(last_seen_at=now)
    )
    await session.commit()
    return AwayResult(user_id=user_id, name=user_name, last_seen_at=since, joins_moved=joins.rowcount or 0)


def database_runner(database_url: str) -> DbRunner:
    """run_db for the CLI: a fresh engine on the database the backend uses."""

    def run(fn: Callable[[AsyncSession], Awaitable[T]]) -> T:
        async def call() -> T:
            engine = make_engine(database_url)
            try:
                async with make_sessionmaker(engine)() as session:
                    return await fn(session)
            finally:
                await engine.dispose()

        return asyncio.run(call())

    return run


async def reset_and_seed(settings: Settings, links: Path, destination: str) -> seed_feed.SeedReport:
    """`app.manage reset` (every table recreated, all data lost) + `app.seed_feed <links> --destination ...`."""
    await ensure_database(settings.database_url)
    await reset_schema(settings.database_url)
    return await seed_feed.run(links, destination, settings)


def database_name(url: str) -> str:
    return make_url(url).database or "?"
