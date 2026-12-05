"""Loads TikTok links into the collective feed of a destination (brief §10: the demo feed is filled by hand).

    uv run python -m app.seed_feed seed/vienna_links.txt --destination Viena

One link per line, optionally followed by " | " and a description for the AI: `<link> | <text>`.
Empty lines and lines starting with # are skipped. Each link goes through the same pipeline as a link sent
in the chat (short link resolved, oEmbed check, AI extraction, geocoding), with an empty trip_id: the clips
appear only in the collective feed („Toată lumea") of every trip going there. Running it again only adds
the links that aren't there yet.
"""

import argparse
import asyncio
import sys
from dataclasses import dataclass, field
from pathlib import Path

from sqlalchemy.engine import make_url

from .config import Settings, get_settings
from .db import make_engine, make_sessionmaker
from .feed_service import FeedService, FeedTarget
from .tiktok import find_tiktok_url


@dataclass
class SeedReport:
    added: list[str] = field(default_factory=list)
    already_there: list[str] = field(default_factory=list)
    skipped: list[str] = field(default_factory=list)


def parse_lines(text: str) -> list[tuple[str, str | None]]:
    """`<link> | <text>` lines → (link, text or None). Comments (#) and empty lines are dropped."""
    entries: list[tuple[str, str | None]] = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        link, _, description = line.partition("|")
        entries.append((link.strip(), description.strip() or None))
    return entries


async def seed(service: FeedService, entries: list[tuple[str, str | None]], destination: str) -> SeedReport:
    target = FeedTarget(trip_id=None, destination=destination)
    report = SeedReport()
    for link, text in entries:
        url = find_tiktok_url(link)
        ingested = await service.ingest(target, url, text, None) if url else None
        if ingested is None:
            report.skipped.append(link)
        elif not ingested.created:
            report.already_there.append(link)
        else:
            await service.enrich(target, ingested.item_id, text, ingested.video.author)
            report.added.append(link)
    return report


async def run(path: Path, destination: str, settings: Settings) -> SeedReport:
    engine = make_engine(settings.database_url)
    try:
        service = FeedService(settings, make_sessionmaker(engine))
        return await seed(service, parse_lines(path.read_text(encoding="utf-8")), destination)
    finally:
        await engine.dispose()


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Load TikTok links into the collective feed of a destination.")
    parser.add_argument("file", type=Path, help="one link per line, optionally '<link> | <text>'")
    parser.add_argument("--destination", required=True, help="the destination as trips write it, e.g. Viena")
    args = parser.parse_args(argv)

    settings = get_settings()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(errors="replace")  # place names with diacritics on any console
    report = asyncio.run(run(args.file, args.destination, settings))
    database = make_url(settings.database_url).database
    print(f"Database {database!r}, destination {args.destination!r}:")
    print(f"  added {len(report.added)}, already there {len(report.already_there)}, skipped {len(report.skipped)}")
    for link in report.skipped:
        print(f"  skipped (not a usable TikTok video): {link}")
    if not settings.network_enabled:
        print("  NETWORK_ENABLED is off: short links were skipped and the AI used its simple rules.")


if __name__ == "__main__":
    main()
