"""The TikTok feed (brief §9, §10): scopes, anonymous reactions, corrections. Network off (tests/conftest.py)."""

from collections.abc import Callable

import pytest

from app.feed_service import FeedTarget, get_feed_service
from app.tiktok import find_tiktok_url, parse_video_id

VIDEO_A = "https://www.tiktok.com/@vienna.guide/video/7408647659143073057"
VIDEO_B = "https://www.tiktok.com/@cassandrazc/video/7048247216426945839"
VIDEO_C = "https://www.tiktok.com/@scout2015/video/6718335390845095173"


def _token(headers: dict[str, str]) -> str:
    return headers["Authorization"].removeprefix("Bearer ")


@pytest.fixture
def group(make_group) -> Callable[..., tuple[dict, list[dict[str, str]]]]:
    return make_group


@pytest.fixture
def share(client) -> Callable[[dict, dict[str, str], str], int]:
    """Sends a message in the trip chat (main's chat.py hands it to app/feed_ingest.py in the background;
    TestClient waits for background tasks) and returns the id of the trip's clip for its link."""

    def send(trip: dict, headers: dict[str, str], text: str) -> int:
        response = client.post(f"/trips/{trip['id']}/messages", json={"text": text}, headers=headers)
        assert response.status_code == 201, response.text
        video_id = parse_video_id(find_tiktok_url(text) or "")
        items = client.get(f"/trips/{trip['id']}/feed", headers=headers).json()
        (item_id,) = [item["id"] for item in items if item["video_id"] == video_id]
        return item_id

    return send


@pytest.fixture
def seed(client) -> Callable[[str, str], int]:
    """Puts a clip only in the collective feed of a destination, like `python -m app.seed_feed`."""

    def add(url: str, text: str, destination: str = "Vienna") -> int:
        service = get_feed_service(client.app)
        ingested = client.portal.call(service.add_link, FeedTarget(None, destination), url, text, None)
        assert ingested is not None
        return ingested.item_id

    return add


def feed(client, trip: dict, headers: dict[str, str], scope: str = "trip") -> list[dict]:
    response = client.get(f"/trips/{trip['id']}/feed", params={"scope": scope}, headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


def test_the_group_feed_lists_the_trips_clips_newest_first(client, group, share):
    trip, (ana, bogdan) = group("Ana", "Bogdan")
    first = share(trip, ana, f"{VIDEO_A} Spittelberg")
    second = share(trip, bogdan, f"{VIDEO_B} langos 8€")
    items = feed(client, trip, ana)
    assert [item["id"] for item in items] == [second, first]
    assert set(items[0]) == {
        "id", "trip_id", "video_id", "url", "author", "caption", "place_name", "category", "price_estimate", "confidence",
        "lat", "lng", "likes", "dislikes", "my_reaction", "added_by_name", "in_this_trip", "created_at",
    }
    assert items[0]["added_by_name"] == "Bogdan"
    assert items[0]["price_estimate"] == 40.0
    assert items[0]["category"] == "food"
    assert all(item["in_this_trip"] for item in items)


def test_only_members_read_a_trips_feed(client, group, make_guest):
    trip, (ana,) = group("Ana")
    outsider = make_guest("Mallory")
    for scope in ("trip", "collective"):
        response = client.get(f"/trips/{trip['id']}/feed", params={"scope": scope}, headers=outsider)
        assert (response.status_code, response.json()["detail"]) == (404, "trip_not_found")
    assert client.get(f"/trips/{trip['id']}/feed", params={"scope": "everyone"}, headers=ana).status_code == 422


def test_the_collective_feed_shows_other_groups_and_the_seed_without_private_details(client, group, share, seed):
    ours, (ana,) = group("Ana")
    theirs, (bogdan,) = group("Bogdan", name="Another crew", destination="Wien, Austria")
    budapest, (cora,) = group("Cora", name="Budapesta", destination="Budapesta")

    share(ours, ana, f"{VIDEO_A} al nostru")
    their_a = share(theirs, bogdan, f"{VIDEO_A}?_r=1&share_app_id=1233 Bogdan says: Ana has no money for this")
    their_b = share(theirs, bogdan, f"{VIDEO_B} Bogdan's secret plan, 15€")
    seeded_b = seed(VIDEO_B, "Langos at Rathausplatz")
    seeded_c = seed(VIDEO_C, "Karlsplatz Art Advent")
    share(budapest, cora, f"{VIDEO_C} not Vienna")

    items = {item["video_id"]: item for item in feed(client, ours, ana, "collective")}
    assert set(items) == {"7408647659143073057", "7048247216426945839", "6718335390845095173"}

    other_group = items["7408647659143073057"]
    assert other_group["id"] == their_a
    assert other_group["in_this_trip"] is True  # we shared the same video
    assert other_group["added_by_name"] is None  # never who, from another group
    assert other_group["trip_id"] is None  # nor which trip it came from
    assert other_group["caption"] is None  # their chat text stays theirs
    assert other_group["url"] == VIDEO_A  # clean link, without their share parameters
    assert other_group["place_name"] is None

    # One per video: the seeded (public) copy wins over the other group's copy.
    assert items["7048247216426945839"]["id"] == seeded_b != their_b
    assert items["7048247216426945839"]["caption"] == "Langos at Rathausplatz"
    assert items["7048247216426945839"]["in_this_trip"] is False
    assert items["6718335390845095173"]["id"] == seeded_c

    # Budapest's group sees neither Vienna's clips nor the Vienna seed.
    assert [item["video_id"] for item in feed(client, budapest, cora, "collective")] == []


def test_reactions_are_anonymous_totals(client, group, share):
    trip, (ana, bogdan, cora) = group("Ana", "Bogdan", "Cora")
    item_id = share(trip, ana, VIDEO_A)

    def react(headers: dict[str, str], value: int) -> dict:
        response = client.post(f"/feed/{item_id}/react", json={"value": value}, headers=headers)
        assert response.status_code == 200, response.text
        return response.json()

    def totals(likes: int, dislikes: int, mine: int) -> dict:
        return {"feed_item_id": item_id, "likes": likes, "dislikes": dislikes, "my_reaction": mine}

    assert react(ana, 1) == totals(1, 0, 1)
    assert react(bogdan, 1) == totals(2, 0, 1)
    with client.websocket_connect(f"/trips/{trip['id']}/live?token={_token(ana)}") as live:
        assert react(cora, -1) == totals(2, 1, -1)
        assert live.receive_json() == {
            "type": "feed_reacted", "trip_id": trip["id"], "feed_item_id": item_id, "likes": 2, "dislikes": 1
        }
    assert react(bogdan, -1) == totals(1, 2, -1)  # changing your mind
    assert react(bogdan, 0) == totals(1, 1, 0)  # 0 removes it

    seen_by_cora = feed(client, trip, cora)[0]
    assert (seen_by_cora["likes"], seen_by_cora["dislikes"], seen_by_cora["my_reaction"]) == (1, 1, -1)
    assert feed(client, trip, bogdan)[0]["my_reaction"] == 0
    assert "user" not in str(seen_by_cora).lower()  # no voter list anywhere

    assert client.post(f"/feed/{item_id}/react", json={"value": 2}, headers=ana).status_code == 422


def test_members_react_to_the_collective_feed_of_their_destination_only(client, group, share, seed):
    ours, (ana, dan) = group("Ana", "Dan")
    theirs, (bogdan,) = group("Bogdan", destination="Vienna")
    bran, (cora,) = group("Cora", destination="Bran")
    their_item = share(theirs, bogdan, VIDEO_A)
    seeded = seed(VIDEO_B, "Spittelberg")

    with client.websocket_connect(f"/trips/{ours['id']}/live?token={_token(dan)}") as live:
        response = client.post(f"/feed/{their_item}/react", json={"value": 1}, headers=ana)
        assert response.json() == {"feed_item_id": their_item, "likes": 1, "dislikes": 0, "my_reaction": 1}
        assert live.receive_json() == {
            "type": "feed_reacted", "trip_id": ours["id"], "feed_item_id": their_item, "likes": 1, "dislikes": 0
        }
    assert client.post(f"/feed/{seeded}/react", json={"value": -1}, headers=ana).status_code == 200

    collective = {item["id"]: item for item in feed(client, ours, ana, "collective")}
    assert (collective[their_item]["likes"], collective[their_item]["my_reaction"]) == (1, 1)
    assert collective[seeded]["dislikes"] == 1

    # In their own group feed, the numbers stay their group's.
    assert feed(client, theirs, bogdan)[0]["likes"] == 0

    for item_id in (their_item, seeded):
        refused = client.post(f"/feed/{item_id}/react", json={"value": 1}, headers=cora)
        assert refused.status_code == 404
        assert refused.json()["detail"] == "feed_item_not_found"
    assert client.post("/feed/999999/react", json={"value": 1}, headers=ana).status_code == 404


def test_a_member_confirms_or_corrects_what_the_ai_found(client, group, share):
    trip, (ana, bogdan) = group("Ana", "Bogdan")
    item_id = share(trip, ana, f"{VIDEO_A} looks great")
    before = feed(client, trip, ana)[0]
    assert before["place_name"] is None and before["confidence"] <= 0.4

    with client.websocket_connect(f"/trips/{trip['id']}/live?token={_token(ana)}") as live:
        corrected = client.patch(f"/feed/{item_id}", json={"place_name": "Spittelberg", "price_estimate": 25}, headers=bogdan)
        events = [live.receive_json() for _ in range(2)]
    assert corrected.status_code == 200, corrected.text
    body = corrected.json()
    assert (body["place_name"], body["price_estimate"], body["confidence"]) == ("Spittelberg", 25.0, 1.0)
    assert body["category"] == before["category"]  # not sent, not changed
    # The new place was geocoded again (a known place: no network needed), then announced again.
    assert events == [{"type": "feed_item_updated", "trip_id": trip["id"], "feed_item_id": item_id}] * 2
    after = feed(client, trip, ana)[0]
    assert after["lat"] == pytest.approx(48.2026) and after["lng"] == pytest.approx(16.3546)

    # Confirming with one tap: the same place, confidence 1.0.
    confirmed = client.patch(f"/feed/{item_id}", json={"place_name": "Spittelberg"}, headers=ana).json()
    assert confirmed["confidence"] == 1.0 and confirmed["lat"] == pytest.approx(48.2026)
    cleared = client.patch(f"/feed/{item_id}", json={"price_estimate": None, "category": "food"}, headers=ana).json()
    assert (cleared["price_estimate"], cleared["category"], cleared["place_name"]) == (None, "food", "Spittelberg")


def test_a_confirmed_clip_is_never_overwritten_by_the_ai(client, group, share):
    trip, (ana,) = group("Ana")
    item_id = share(trip, ana, VIDEO_A)
    client.patch(f"/feed/{item_id}", json={"place_name": "Café Central"}, headers=ana)
    share(trip, ana, f"{VIDEO_A} Rathausplatz")  # a later message about the same video
    assert feed(client, trip, ana)[0]["place_name"] == "Café Central"


def test_only_the_clips_own_group_corrects_it(client, group, share, seed):
    ours, (ana,) = group("Ana")
    theirs, (bogdan,) = group("Bogdan")
    their_item = share(theirs, bogdan, VIDEO_A)
    seeded = seed(VIDEO_B, "")
    for item_id in (their_item, seeded):
        response = client.patch(f"/feed/{item_id}", json={"place_name": "Hacked"}, headers=ana)
        assert response.status_code == 404
        assert response.json()["detail"] == "feed_item_not_found"
    assert client.patch(f"/feed/{their_item}", json={"category": "bogus"}, headers=bogdan).status_code == 422
    assert client.patch(f"/feed/{their_item}", json={"price_estimate": -1}, headers=bogdan).status_code == 422


def test_a_bare_link_goes_to_the_feed_through_the_same_pipeline(client, group):
    trip, (ana, bogdan) = group("Ana", "Bogdan")
    created = client.post(f"/trips/{trip['id']}/feed", json={"url": VIDEO_A, "text": "Belvedere, 20 euro"}, headers=ana)
    assert created.status_code == 201, created.text
    item = created.json()
    assert (item["place_name"], item["price_estimate"], item["added_by_name"]) == ("Weihnachtsdorf Schloss Belvedere", 100.0, "Ana")

    again = client.post(f"/trips/{trip['id']}/feed", json={"url": f"look {VIDEO_A}"}, headers=bogdan)
    assert again.status_code == 200
    assert again.json()["id"] == item["id"]

    not_tiktok = client.post(f"/trips/{trip['id']}/feed", json={"url": "https://youtube.com/shorts/x"}, headers=ana)
    assert (not_tiktok.status_code, not_tiktok.json()["detail"]) == (422, "not_a_tiktok_link")
    short = client.post(f"/trips/{trip['id']}/feed", json={"url": "https://vm.tiktok.com/ZMabc/"}, headers=ana)
    assert (short.status_code, short.json()["detail"]) == (422, "tiktok_video_unavailable")  # no network to resolve it
