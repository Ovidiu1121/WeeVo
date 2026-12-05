"""Database commands. From backend/: `uv run python -m app.manage reset` recreates every table (data is lost)."""

import asyncio
import sys

from sqlalchemy import text
from sqlalchemy.engine import make_url

from . import models  # noqa: F401 - registers the tables on Base.metadata
from .config import get_settings
from .db import Base, make_engine


async def ensure_database(url: str) -> None:
    """Creates the database named in `url` if it doesn't exist yet."""
    target = make_url(url)
    admin_url = target.set(database="postgres").render_as_string(hide_password=False)
    admin = make_engine(admin_url, isolation_level="AUTOCOMMIT")
    try:
        async with admin.connect() as conn:
            exists = await conn.scalar(
                text("select 1 from pg_database where datname = :name"), {"name": target.database}
            )
            if not exists:
                await conn.execute(text(f'create database "{target.database}"'))
    finally:
        await admin.dispose()


async def reset_schema(url: str) -> None:
    engine = make_engine(url)
    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.drop_all)
            await conn.run_sync(Base.metadata.create_all)
    finally:
        await engine.dispose()


async def truncate_all(url: str) -> None:
    """Empties every table (faster than recreating them; used between tests)."""
    tables = ", ".join(f'"{table.name}"' for table in Base.metadata.sorted_tables)
    engine = make_engine(url)
    try:
        async with engine.begin() as conn:
            await conn.execute(text(f"truncate {tables} restart identity cascade"))
    finally:
        await engine.dispose()


async def _main(command: str) -> None:
    url = get_settings().database_url
    if command == "reset":
        await ensure_database(url)
        await reset_schema(url)
        print(f"Recreated all tables in database {make_url(url).database!r}.")
    else:
        raise SystemExit("Usage: python -m app.manage reset")


if __name__ == "__main__":
    asyncio.run(_main(sys.argv[1] if len(sys.argv) > 1 else ""))
