"""The chat → feed bridge (app/feed_ingest.py) and the Vienna demo seed, with the network off."""

import asyncio
import json
from pathlib import Path

from app.config import Settings
from app.feed_ingest import ingest_message_links
from app.seed_feed import run

SEED = Path(__file__).resolve().parents[1] / "seed"
VIDEO = "https://www.tiktok.com/@vienna.guide/video/7408647659143073057"
OTHER = "https://www.tiktok.com/@cassandrazc/video/7048247216426945839"
PHOTO = "https://www.tiktok.com/@bach.mrz/photo/7704012652204281121"


def _token(headers: dict[str, str]) -> str:
    return headers["Authorization"].removeprefix("Bearer ")


def _ingest(client, trip_id: int, user_id: int, text: str) -> list[int]:
    return client.portal.call(
        lambda: ingest_message_links(client.app, trip_id=trip_id, user_id=user_id, text=text)
    )


def test_ingest_returns_only_the_new_clips_and_skips_photos(client, make_group, user_id):
    trip, (ana, bogdan) = make_group("Ana", "Bogdan")
    ana_id = user_id(ana)
    with client.websocket_connect(f"/trips/{trip['id']}/live?token={_token(bogdan)}") as live:
        created = _ingest(client, trip["id"], ana_id, f"Spittelberg tonight! {VIDEO} and {PHOTO} and {OTHER}")
        events = [live.receive_json() for _ in range(4)]
    assert len(created) == 2
    added = [event["feed_item_id"] for event in events if event["type"] == "feed_item_added"]
    assert added == created
    assert all(event["trip_id"] == trip["id"] for event in events)

    # The same videos again: no duplicates, nothing new.
    assert _ingest(client, trip["id"], ana_id, f"{VIDEO} {OTHER}") == []
    items = client.get(f"/trips/{trip['id']}/feed", headers=bogdan).json()
    assert len(items) == 2
    spittelberg = next(item for item in items if item["video_id"] == "7408647659143073057")
    assert spittelberg["caption"] == "Spittelberg tonight! and and"
    assert spittelberg["place_name"] == "Weihnachtsmarkt am Spittelberg"
    assert spittelberg["added_by_name"] == "Ana"
    assert spittelberg["author"] == "@vienna.guide"


def test_ingest_never_raises(client, make_group, user_id):
    trip, (ana,) = make_group("Ana")
    assert _ingest(client, trip["id"], user_id(ana), "no links") == []
    assert _ingest(client, 999_999, user_id(ana), VIDEO) == []  # trip gone meanwhile
    assert _ingest(client, trip["id"], user_id(ana), "https://vm.tiktok.com/ZMnoNetwork/") == []


def test_a_message_without_a_place_reuses_the_place_the_seed_already_has(client, make_group, user_id, database_url, tmp_path):
    links = tmp_path / "links.txt"
    links.write_text(f"{VIDEO} | Christkindlmarkt at the Rathaus, punch 6€\n", encoding="utf-8")
    settings = Settings(database_url=database_url, network_enabled=False, gemini_api_key=None, gemini_model=None)
    asyncio.run(run(links, "Vienna", settings))

    trip, (ana,) = make_group("Ana")
    (item_id,) = _ingest(client, trip["id"], user_id(ana), f"look at this {VIDEO}")
    (item,) = client.get(f"/trips/{trip['id']}/feed", headers=ana).json()
    assert item["id"] == item_id
    assert (item["place_name"], item["price_estimate"]) == ("Christkindlmarkt am Rathausplatz", 30.0)
    assert item["caption"] == "look at this"  # our own text, never the other copy's
    assert item["lat"] is not None


def test_the_vienna_seed_loads_every_video_from_the_resolved_clips_without_network(client, make_trip, make_guest, database_url):
    clips = json.loads((SEED / "vienna_clips.json").read_text(encoding="utf-8"))
    videos = {clip["video_id"] for clip in clips if clip["kind"] == "video" and clip["embeddable"]}
    settings = Settings(database_url=database_url, network_enabled=False, gemini_api_key=None, gemini_model=None)

    report = asyncio.run(run(SEED / "vienna_links.txt", "Vienna", settings))
    assert len(report.added) == len(videos) == 38
    assert len(report.skipped) == 10  # photo slideshows
    again = asyncio.run(run(SEED / "vienna_links.txt", "Vienna", settings))
    assert (len(again.added), len(again.already_there)) == (0, 38)

    ana = make_guest("Ana")
    trip = make_trip(ana, destination="Wien")
    collective = client.get(f"/trips/{trip['id']}/feed", params={"scope": "collective"}, headers=ana).json()
    assert {item["video_id"] for item in collective} == videos
    assert all(item["trip_id"] is None and item["added_by_name"] is None for item in collective)
    assert all(item["author"] and item["url"].startswith("https://www.tiktok.com/@") for item in collective)
    assert client.get(f"/trips/{trip['id']}/feed", headers=ana).json() == []

    # What the team read in the captions arrives without network or AI: places with a map point, prices only
    # where a caption states one, and an English summary for every clip.
    placed = [item for item in collective if item["place_name"]]
    assert len(placed) == 25
    assert all(item["lat"] is not None and item["confidence"] == 0.9 for item in placed)
    assert sum(1 for item in collective if item["price_estimate"] is not None) == 6
    assert all(item["caption"] for item in collective)
    skating = [item for item in collective if item["place_name"] == "Wiener Eistraum ice rink, Rathausplatz"]
    assert skating and {item["category"] for item in skating} == {"activity"}
