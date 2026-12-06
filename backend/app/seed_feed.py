"""Loads TikTok links into the collective feed of a destination (brief §10: the demo feed is filled by hand).

    uv run python -m app.seed_feed seed/vienna_links.txt --destination Vienna

One link per line, optionally followed by " | " and a description for the AI: `<link> | <text>`.
Empty lines and lines starting with # are skipped. Each link goes through the same pipeline as a link sent
in the chat (short link resolved, oEmbed check, AI extraction, geocoding), with an empty trip_id: the clips
appear only in the collective feed ("Everyone") of every trip going there. Running it again only adds
the links that aren't there yet.

Short links already resolved by hand are read from a JSON file next to the links (`vienna_links.txt` →
`vienna_clips.json`, or --clips): a list of {"short", "url", ...}. With it the seed works without network;
photo slideshows (/photo/ links) can't be embedded and are skipped. An entry may also carry what the team read
in the clip's caption: "summary" (English, shown in the app), "place_name", "category", "price_ron" (per person,
only when the caption states it), "lat", "lng". Such clips skip the AI and the geocoder: the demo feed is the
same on every run, with or without network and Gemini quota.
"""

import argparse
import asyncio
import json
import sys
from dataclasses import dataclass, field
from pathlib import Path

from sqlalchemy.engine import make_url

from .config import Settings, get_settings
from .db import make_engine, make_sessionmaker
from .feed_extraction import Extraction
from .feed_service import FeedService, FeedTarget
from .tiktok import find_tiktok_url


@dataclass
class SeedReport:
    added: list[str] = field(default_factory=list)
    already_there: list[str] = field(default_factory=list)
    skipped: list[str] = field(default_factory=list)


def load_resolved(path: Path | None) -> dict[str, str]:
    """short link → full link, from a JSON list of {"short": ..., "url": ...}. Empty when there is no file."""
    if path is None or not path.is_file():
        return {}
    entries = json.loads(path.read_text(encoding="utf-8"))
    return {entry["short"]: entry["url"] for entry in entries if entry.get("short") and entry.get("url")}


@dataclass(frozen=True)
class Curated:
    """A clip's details read by the team from its TikTok caption (see the module docstring)."""

    summary: str | None
    extraction: Extraction
    coordinates: tuple[float, float] | None


CURATED_CONFIDENCE = 0.9  # read by a person from the caption: sure, but not a group's confirmation (1.0)


def load_curated(path: Path | None) -> dict[str, Curated]:
    """full link → Curated, for the entries of the clips file that carry a "summary"."""
    if path is None or not path.is_file():
        return {}
    curated: dict[str, Curated] = {}
    for entry in json.loads(path.read_text(encoding="utf-8")):
        if not entry.get("url") or "summary" not in entry:
            continue
        lat, lng = entry.get("lat"), entry.get("lng")
        curated[entry["url"]] = Curated(
            summary=entry.get("summary"),
            extraction=Extraction(
                place_name=entry.get("place_name"),
                category=entry.get("category") or "other",
                price_estimate_ron=entry.get("price_ron"),
                confidence=CURATED_CONFIDENCE if entry.get("place_name") else 0.0,
            ),
            coordinates=(lat, lng) if lat is not None and lng is not None else None,
        )
    return curated


def default_clips_path(links: Path) -> Path:
    return links.with_name(links.stem.replace("_links", "_clips") + ".json")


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


async def seed(
    service: FeedService,
    entries: list[tuple[str, str | None]],
    destination: str,
    resolved: dict[str, str] | None = None,
    curated: dict[str, Curated] | None = None,
) -> SeedReport:
    target = FeedTarget(trip_id=None, destination=destination)
    report = SeedReport()
    for link, text in entries:
        url = find_tiktok_url(link)
        if url is not None and resolved:
            url = resolved.get(url, url)  # the full link: no network needed for its video id
        known = (curated or {}).get(url) if url else None
        if known is not None:
            text = text or known.summary
        ingested = await service.ingest(target, url, text, None) if url else None
        if ingested is None:
            report.skipped.append(link)
        elif not ingested.created:
            report.already_there.append(link)
        else:
            if known is not None:
                await service.enrich(
                    target,
                    ingested.item_id,
                    text,
                    ingested.video.author,
                    known=known.extraction,
                    coordinates=known.coordinates,
                )
            else:
                await service.enrich(target, ingested.item_id, text, ingested.video.author)
            report.added.append(link)
    return report


async def run(path: Path, destination: str, settings: Settings, clips: Path | None = None) -> SeedReport:
    clips_path = clips or default_clips_path(path)
    resolved, curated = load_resolved(clips_path), load_curated(clips_path)
    engine = make_engine(settings.database_url)
    try:
        service = FeedService(settings, make_sessionmaker(engine))
        return await seed(service, parse_lines(path.read_text(encoding="utf-8")), destination, resolved, curated)
    finally:
        await engine.dispose()


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Load TikTok links into the collective feed of a destination.")
    parser.add_argument("file", type=Path, help="one link per line, optionally '<link> | <text>'")
    parser.add_argument("--destination", required=True, help="the destination as trips write it, e.g. Vienna")
    parser.add_argument("--clips", type=Path, help="JSON with short links resolved by hand (default: <name>_clips.json)")
    args = parser.parse_args(argv)

    settings = get_settings()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(errors="replace")  # place names with diacritics on any console
    report = asyncio.run(run(args.file, args.destination, settings, args.clips))
    database = make_url(settings.database_url).database
    print(f"Database {database!r}, destination {args.destination!r}:")
    print(f"  added {len(report.added)}, already there {len(report.already_there)}, skipped {len(report.skipped)}")
    for link in report.skipped:
        print(f"  skipped (photo slideshow or not a usable TikTok video): {link}")
    if not settings.network_enabled:
        print("  NETWORK_ENABLED is off: unresolved short links were skipped and the AI used its simple rules.")


if __name__ == "__main__":
    main()
