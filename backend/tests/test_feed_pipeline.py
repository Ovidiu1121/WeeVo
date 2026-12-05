"""The link → feed pipeline with the network on. TikTok, Nominatim and the LLM are fakes (httpx.MockTransport and
a fake LLM call): nothing leaves the machine. FastAPI's background tasks finish before TestClient returns."""

import asyncio
import json
import time
from pathlib import Path

import httpx
import pytest

from app.config import Settings
from app.feed_service import FeedService
from app.geocode import NOMINATIM_URL, Geocoder
from app.seed_feed import parse_lines, run, seed
from app.tiktok import parse_video_id

VIDEO_ID = "7408647659143073057"
FULL_LINK = f"https://www.tiktok.com/@ana.m/video/{VIDEO_ID}?_t=8abc&_r=1"
CAFE = '{"place_name": "Café Central", "city": "Vienna", "category": "food", "price_estimate_ron": 40, "confidence": 0.85}'


def _token(headers: dict[str, str]) -> str:
    return headers["Authorization"].removeprefix("Bearer ")


class FakeInternet:
    def __init__(self) -> None:
        self.redirects: dict[str, str] = {}
        self.oembed_status: dict[str, int] = {}
        self.places: dict[str, tuple[float, float]] = {}
        self.llm_replies: list[str | Exception] = []
        self.requests: list[httpx.Request] = []
        self.prompts: list[str] = []

    def handle(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        host, path = request.url.host, request.url.path
        if host == "nominatim.openstreetmap.org":
            hit = self.places.get(request.url.params["q"])
            return httpx.Response(200, json=[{"lat": str(hit[0]), "lon": str(hit[1])}] if hit else [])
        if host == "www.tiktok.com" and path == "/oembed":
            video_id = parse_video_id(request.url.params["url"])
            code = self.oembed_status.get(video_id or "", 200)
            if code != 200:
                return httpx.Response(code, json={"message": "Something went wrong", "code": code})
            return httpx.Response(200, json={"type": "video", "embed_product_id": video_id})
        if host in ("vm.tiktok.com", "vt.tiktok.com"):
            location = self.redirects.get(str(request.url), "https://www.tiktok.com/?_r=1")
            return httpx.Response(302, headers={"Location": location})
        raise AssertionError(f"Unexpected request to {request.url}")

    async def llm(self, prompt: str) -> dict:
        self.prompts.append(prompt)
        reply = self.llm_replies.pop(0) if self.llm_replies else '{"place_name": null, "confidence": 0.1}'
        if isinstance(reply, Exception):
            raise reply
        return json.loads(reply)

    def hosts(self) -> list[str]:
        return [request.url.host for request in self.requests]


@pytest.fixture
def internet(client) -> FakeInternet:
    fake = FakeInternet()
    client.app.state.feed_service = FeedService(
        client.app.state.settings,
        client.app.state.sessionmaker,
        client.app.state.hub.broadcast,
        network_enabled=True,
        transport=httpx.MockTransport(fake.handle),
        llm=fake.llm,
        geocode_interval=0,
    )
    return fake


@pytest.fixture
def trip(client, make_guest, make_trip) -> tuple[dict, dict[str, str], dict[str, str]]:
    ana, bogdan = make_guest("Ana"), make_guest("Bogdan")
    created = make_trip(ana)
    client.post("/trips/join", json={"invite_code": created["invite_code"]}, headers=bogdan)
    return created, ana, bogdan


def test_a_shared_short_link_is_resolved_and_enriched_in_the_background(client, internet, trip):
    created, ana, bogdan = trip
    short = "https://vm.tiktok.com/ZMshort1/"
    internet.redirects[short] = FULL_LINK
    internet.llm_replies.append(CAFE)
    internet.places["Café Central, Vienna"] = (48.2104, 16.3655)

    with client.websocket_connect(f"/trips/{created['id']}/live?token={_token(bogdan)}") as live:
        response = client.post(
            f"/trips/{created['id']}/messages", json={"text": f"{short} Café Central, 8€ cafeaua"}, headers=ana
        )
        events = [live.receive_json() for _ in range(3)]

    assert response.status_code == 201
    sent = response.json()
    item_id = events[1]["feed_item_id"]
    trip_id = created["id"]
    assert events == [  # the clip is made after the message is out
        {"type": "message_created", "trip_id": trip_id, "message": sent},
        {"type": "feed_item_added", "trip_id": trip_id, "feed_item_id": item_id},
        {"type": "feed_item_updated", "trip_id": trip_id, "feed_item_id": item_id},
    ]

    (item,) = client.get(f"/trips/{created['id']}/feed", headers=bogdan).json()
    assert item["id"] == item_id
    assert (item["video_id"], item["author"], item["url"]) == (VIDEO_ID, "@ana.m", short)
    assert (item["place_name"], item["category"], item["price_estimate"], item["confidence"]) == ("Café Central", "food", 40.0, 0.85)
    assert (item["lat"], item["lng"]) == (48.2104, 16.3655)
    assert item["caption"] == "Café Central, 8€ cafeaua"
    assert item["added_by_name"] == "Ana"

    # What went out: the short link (headers only), oEmbed on a clean link, one Nominatim search.
    assert internet.hosts() == ["vm.tiktok.com", "www.tiktok.com", "nominatim.openstreetmap.org"]
    oembed, nominatim = internet.requests[1], internet.requests[2]
    assert oembed.url.params["url"] == f"https://www.tiktok.com/@ana.m/video/{VIDEO_ID}"
    assert str(nominatim.url).startswith(NOMINATIM_URL)
    assert nominatim.headers["User-Agent"] == client.app.state.settings.nominatim_user_agent
    # The AI read the message without the link, plus the author and the destination; nothing else.
    assert "Café Central, 8€ cafeaua" in internet.prompts[0]
    assert short not in internet.prompts[0]
    assert "Clip author: @ana.m" in internet.prompts[0]
    assert "Trip destination: Vienna" in internet.prompts[0]


def test_a_video_tiktok_rejects_never_reaches_the_feed(client, internet, trip):
    created, ana, _ = trip
    internet.oembed_status[VIDEO_ID] = 400
    with client.websocket_connect(f"/trips/{created['id']}/live?token={_token(ana)}") as live:
        sent = client.post(f"/trips/{created['id']}/messages", json={"text": f"look {FULL_LINK}"}, headers=ana)
        assert live.receive_json()["type"] == "message_created"
        client.portal.call(client.app.state.hub.broadcast, created["id"], {"type": "probe"})
        assert live.receive_json() == {"type": "probe"}  # no feed event came before it
    assert sent.status_code == 201
    assert client.get(f"/trips/{created['id']}/feed", headers=ana).json() == []
    assert internet.prompts == []


def test_a_short_link_that_leads_nowhere_stays_a_plain_message(client, internet, trip):
    created, ana, _ = trip
    sent = client.post(f"/trips/{created['id']}/messages", json={"text": "https://vm.tiktok.com/ZMgone/"}, headers=ana)
    assert sent.status_code == 201
    assert client.get(f"/trips/{created['id']}/feed", headers=ana).json() == []
    assert internet.hosts() == ["vm.tiktok.com"]  # TikTok's home page was never fetched


def test_when_the_llm_fails_the_rules_still_find_the_place(client, internet, trip):
    created, ana, _ = trip
    internet.llm_replies.append(RuntimeError("quota exceeded"))
    client.post(f"/trips/{created['id']}/messages", json={"text": f"{FULL_LINK} Rathausplatz, 6 euro punch"}, headers=ana)
    (item,) = client.get(f"/trips/{created['id']}/feed", headers=ana).json()
    assert (item["place_name"], item["price_estimate"], item["confidence"]) == ("Christkindlmarkt am Rathausplatz", 30.0, 0.7)
    assert "nominatim.openstreetmap.org" not in internet.hosts()  # a known place needs no lookup


def test_another_short_link_to_the_same_video_links_to_the_existing_clip(client, internet, trip):
    created, ana, bogdan = trip
    first, second = "https://vm.tiktok.com/ZMfirst/", "https://vt.tiktok.com/ZSsecond/"
    internet.redirects[first] = FULL_LINK
    internet.redirects[second] = f"https://www.tiktok.com/@ana.m/video/{VIDEO_ID}?_r=1&lang=ro"
    internet.llm_replies.extend([CAFE, CAFE])

    client.post(f"/trips/{created['id']}/messages", json={"text": first}, headers=ana)
    with client.websocket_connect(f"/trips/{created['id']}/live?token={_token(ana)}") as live:
        client.post(f"/trips/{created['id']}/messages", json={"text": f"{second} Café Central"}, headers=bogdan)
        events = [live.receive_json() for _ in range(2)]

    (item,) = client.get(f"/trips/{created['id']}/feed", headers=ana).json()  # no duplicate
    assert events[1] == {"type": "feed_item_updated", "trip_id": created["id"], "feed_item_id": item["id"]}
    assert item["place_name"] == "Café Central"  # the second message described it better
    assert item["added_by_name"] == "Ana"  # the first to share it


def test_a_bare_link_answers_right_away_and_the_ai_finishes_in_the_background(client, internet, trip):
    created, ana, _ = trip
    internet.llm_replies.append(CAFE)
    internet.places["Café Central, Vienna"] = (48.2104, 16.3655)
    response = client.post(f"/trips/{created['id']}/feed", json={"url": FULL_LINK, "text": "Café Central"}, headers=ana)
    assert response.status_code == 201
    assert response.json()["confidence"] is None  # not analysed yet when the answer left
    (item,) = client.get(f"/trips/{created['id']}/feed", headers=ana).json()
    assert (item["place_name"], item["confidence"], item["lat"]) == ("Café Central", 0.85, 48.2104)


def test_a_corrected_place_is_geocoded_in_the_background(client, internet, trip):
    created, ana, _ = trip
    client.post(f"/trips/{created['id']}/messages", json={"text": FULL_LINK}, headers=ana)
    (item,) = client.get(f"/trips/{created['id']}/feed", headers=ana).json()
    internet.places["Café Sperl, Vienna"] = (48.1990, 16.3600)
    patched = client.patch(f"/feed/{item['id']}", json={"place_name": "Café Sperl"}, headers=ana).json()
    assert patched["lat"] is None
    (after,) = client.get(f"/trips/{created['id']}/feed", headers=ana).json()
    assert (after["place_name"], after["lat"], after["lng"], after["confidence"]) == ("Café Sperl", 48.1990, 16.3600, 1.0)


def test_the_seed_fills_the_collective_feed_through_the_same_pipeline(client, internet, make_guest, make_trip):
    internet.redirects["https://vm.tiktok.com/ZMseed/"] = FULL_LINK
    internet.llm_replies.extend([CAFE, '{"place_name": null, "confidence": 0.2}'])
    entries = parse_lines(
        """
        # a comment
        https://vm.tiktok.com/ZMseed/ | Café Central, 8€
        https://www.tiktok.com/@x/video/7048247216426945839
        https://example.com/not-tiktok | nope
        https://vm.tiktok.com/ZMgone/
        """
    )
    assert entries[0] == ("https://vm.tiktok.com/ZMseed/", "Café Central, 8€")
    assert entries[1] == ("https://www.tiktok.com/@x/video/7048247216426945839", None)

    service = client.app.state.feed_service
    report = client.portal.call(seed, service, entries, "Vienna")
    assert len(report.added) == 2
    assert report.skipped == ["https://example.com/not-tiktok", "https://vm.tiktok.com/ZMgone/"]
    again = client.portal.call(seed, service, entries, "Vienna")
    assert (len(again.added), len(again.already_there)) == (0, 2)

    ana = make_guest("Ana")
    vienna = make_trip(ana, destination="Wien")
    collective = client.get(f"/trips/{vienna['id']}/feed", params={"scope": "collective"}, headers=ana).json()
    assert {item["video_id"] for item in collective} == {VIDEO_ID, "7048247216426945839"}
    cafe = next(item for item in collective if item["video_id"] == VIDEO_ID)
    assert (cafe["place_name"], cafe["caption"], cafe["added_by_name"]) == ("Café Central", "Café Central, 8€", None)
    assert client.get(f"/trips/{vienna['id']}/feed", headers=ana).json() == []  # not in the group's own feed


def test_the_seed_command_runs_against_a_database(client, database_url, make_guest, make_trip, tmp_path: Path):
    links = tmp_path / "links.txt"
    links.write_text(f"{FULL_LINK} | Spittelberg, punch 5€\n", encoding="utf-8")
    settings = Settings(database_url=database_url, network_enabled=False, gemini_api_key=None, gemini_model=None)
    report = asyncio.run(run(links, "Vienna", settings))
    assert len(report.added) == 1

    ana = make_guest("Ana")
    vienna = make_trip(ana)
    (item,) = client.get(f"/trips/{vienna['id']}/feed", params={"scope": "collective"}, headers=ana).json()
    assert (item["place_name"], item["price_estimate"]) == ("Weihnachtsmarkt am Spittelberg", 25.0)


def test_nominatim_gets_at_most_one_request_per_second_and_answers_are_cached():
    times: list[float] = []

    def handler(request: httpx.Request) -> httpx.Response:
        times.append(time.monotonic())
        return httpx.Response(200, json=[{"lat": "1.5", "lon": "2.5"}])

    geocoder = Geocoder(user_agent="Test/1", network_enabled=True, transport=httpx.MockTransport(handler), min_interval=0.3)

    async def lookups() -> list[tuple[float, float] | None]:
        return [
            await geocoder.geocode("Café Sperl", city="Vienna", destination_key="vienna"),
            await geocoder.geocode("Café Landtmann", city="Vienna", destination_key="vienna"),
            await geocoder.geocode("café sperl", city="vienna", destination_key="vienna"),  # cached
            await geocoder.geocode("Spittelberg", city="Vienna", destination_key="vienna"),  # known place
            await geocoder.geocode(None, city="Vienna", destination_key="vienna"),
        ]

    results = asyncio.run(lookups())
    assert results == [(1.5, 2.5), (1.5, 2.5), (1.5, 2.5), (48.2026, 16.3546), None]
    assert len(times) == 2
    assert times[1] - times[0] >= 0.29


def test_without_network_nothing_is_geocoded_but_known_places():
    def handler(request: httpx.Request) -> httpx.Response:
        raise AssertionError("no request may leave with the network off")

    geocoder = Geocoder(user_agent="Test/1", network_enabled=False, transport=httpx.MockTransport(handler))
    assert asyncio.run(geocoder.geocode("Café Sperl", city="Vienna", destination_key="vienna")) is None
    assert asyncio.run(geocoder.geocode("Am Hof", city="Vienna", destination_key="vienna")) == (48.2110, 16.3679)


def test_a_collective_clip_brought_into_the_trip_keeps_its_place_right_away(client, internet, trip):
    created, ana, _ = trip
    service = client.app.state.feed_service
    internet.llm_replies.append(CAFE)
    client.portal.call(seed, service, [(FULL_LINK, "Café Central, 8€")], "Vienna")
    (public,) = client.get(f"/trips/{created['id']}/feed", params={"scope": "collective"}, headers=ana).json()

    response = client.post(f"/trips/{created['id']}/feed", json={"url": public["url"]}, headers=ana)
    assert response.status_code == 201, response.text
    item = response.json()
    assert item["trip_id"] == created["id"] and item["id"] != public["id"]
    assert (item["place_name"], item["price_estimate"], item["confidence"]) == ("Café Central", 40.0, 0.85)
    assert item["caption"] is None  # the other copy's text never travels
    assert len(internet.prompts) == 1  # only the seed asked the AI
