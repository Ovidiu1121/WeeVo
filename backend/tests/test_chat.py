"""The trip chat: GET/POST /trips/{id}/messages (brief §9), with the network off (tests/conftest.py)."""

from collections.abc import Callable

import pytest

VIDEO = "https://www.tiktok.com/@vienna.guide/video/7408647659143073057"
OTHER_VIDEO = "https://www.tiktok.com/@cassandrazc/video/7048247216426945839"


def _token(headers: dict[str, str]) -> str:
    return headers["Authorization"].removeprefix("Bearer ")


@pytest.fixture
def group(client, make_guest, make_trip) -> Callable[..., tuple[dict, list[dict[str, str]]]]:
    """A Vienna trip with its owner first and the other members after; returns (trip, [headers...])."""

    def make(*names: str, **trip_fields: str) -> tuple[dict, list[dict[str, str]]]:
        members = [make_guest(name) for name in names]
        trip = make_trip(members[0], **trip_fields)
        for headers in members[1:]:
            assert client.post("/trips/join", json={"invite_code": trip["invite_code"]}, headers=headers).status_code == 200
        return trip, members

    return make


def test_messages_are_saved_and_listed_newest_last(client, group):
    trip, (ana, bogdan) = group("Ana", "Bogdan")
    first = client.post(f"/trips/{trip['id']}/messages", json={"text": "  Salut!  "}, headers=ana)
    assert first.status_code == 201
    body = first.json()
    assert body["text"] == "Salut!"
    assert body["user_name"] == "Ana"
    assert body["feed_item_ids"] == []
    assert body["created_at"]
    client.post(f"/trips/{trip['id']}/messages", json={"text": "Bună!"}, headers=bogdan)

    listed = client.get(f"/trips/{trip['id']}/messages", headers=bogdan).json()
    assert [(m["user_name"], m["text"]) for m in listed] == [("Ana", "Salut!"), ("Bogdan", "Bună!")]
    assert listed[0]["id"] < listed[1]["id"]


def test_message_text_must_be_1_to_2000_characters(client, group):
    trip, (ana,) = group("Ana")
    url = f"/trips/{trip['id']}/messages"
    assert client.post(url, json={"text": "   "}, headers=ana).status_code == 422
    assert client.post(url, json={"text": "x" * 2001}, headers=ana).status_code == 422
    assert client.post(url, json={"text": "x" * 2000}, headers=ana).status_code == 201


def test_only_members_read_or_write_the_chat(client, group, make_guest):
    trip, _ = group("Ana")
    outsider = make_guest("Mallory")
    for response in (
        client.get(f"/trips/{trip['id']}/messages", headers=outsider),
        client.post(f"/trips/{trip['id']}/messages", json={"text": "hi"}, headers=outsider),
    ):
        assert response.status_code == 404
        assert response.json()["detail"] == "trip_not_found"
    assert client.get(f"/trips/{trip['id']}/messages").status_code == 401


def test_history_pages_backwards_with_before_id(client, group):
    trip, (ana,) = group("Ana")
    for number in range(1, 8):
        client.post(f"/trips/{trip['id']}/messages", json={"text": f"m{number}"}, headers=ana)

    latest = client.get(f"/trips/{trip['id']}/messages", params={"limit": 3}, headers=ana).json()
    assert [m["text"] for m in latest] == ["m5", "m6", "m7"]
    older = client.get(f"/trips/{trip['id']}/messages", params={"limit": 3, "before_id": latest[0]["id"]}, headers=ana).json()
    assert [m["text"] for m in older] == ["m2", "m3", "m4"]
    assert client.get(f"/trips/{trip['id']}/messages", params={"limit": 0}, headers=ana).status_code == 422


def test_a_message_reaches_the_group_live(client, group):
    trip, (ana, bogdan) = group("Ana", "Bogdan")
    with client.websocket_connect(f"/trips/{trip['id']}/live?token={_token(bogdan)}") as live:
        sent = client.post(f"/trips/{trip['id']}/messages", json={"text": "Plecăm la 8?"}, headers=ana).json()
        event = live.receive_json()
    assert event == {"type": "message_created", "message": sent}


def test_a_tiktok_link_in_the_chat_puts_the_clip_in_the_feed(client, group):
    trip, (ana, bogdan) = group("Ana", "Bogdan")
    with client.websocket_connect(f"/trips/{trip['id']}/live?token={_token(bogdan)}") as live:
        sent = client.post(
            f"/trips/{trip['id']}/messages",
            json={"text": f"Uite târgul de la Rathausplatz {VIDEO} punch-ul e 6€"},
            headers=ana,
        ).json()
        events = [live.receive_json() for _ in range(3)]

    feed = client.get(f"/trips/{trip['id']}/feed", headers=bogdan).json()
    assert len(feed) == 1
    item = feed[0]
    assert sent["feed_item_ids"] == [item["id"]]
    assert item["video_id"] == "7408647659143073057"
    assert item["url"] == VIDEO
    assert item["author"] == "@vienna.guide"
    assert item["caption"] == "Uite târgul de la Rathausplatz punch-ul e 6€"
    assert item["added_by_name"] == "Ana"
    assert item["place_name"] == "Christkindlmarkt am Rathausplatz"
    assert item["price_estimate"] == 30.0
    assert item["confidence"] == 0.7
    assert item["category"] == "activity"
    assert (item["lat"], item["lng"]) != (None, None)  # a known place needs no geocoding request

    # Network off: the work ran inline, so the feed events come before the message event.
    assert events == [
        {"type": "feed_item_added", "feed_item_id": item["id"]},
        {"type": "feed_item_updated", "feed_item_id": item["id"]},
        {"type": "message_created", "message": sent},
    ]


def test_the_same_video_twice_gives_one_clip_linked_from_both_messages(client, group):
    trip, (ana, bogdan) = group("Ana", "Bogdan")
    first = client.post(f"/trips/{trip['id']}/messages", json={"text": VIDEO}, headers=ana).json()
    second = client.post(
        f"/trips/{trip['id']}/messages", json={"text": f"{VIDEO}?is_from_webapp=1 Spittelberg, super!"}, headers=bogdan
    ).json()

    feed = client.get(f"/trips/{trip['id']}/feed", headers=ana).json()
    assert len(feed) == 1
    assert first["feed_item_ids"] == second["feed_item_ids"] == [feed[0]["id"]]
    # The second message named a place: it improved the clip, which only had a bare link before.
    assert feed[0]["place_name"] == "Weihnachtsmarkt am Spittelberg"
    assert feed[0]["caption"] == "Spittelberg, super!"
    assert feed[0]["added_by_name"] == "Ana"

    listed = client.get(f"/trips/{trip['id']}/messages", headers=ana).json()
    assert [m["feed_item_ids"] for m in listed] == [[feed[0]["id"]], [feed[0]["id"]]]


def test_several_links_in_one_message_give_several_clips(client, group):
    trip, (ana,) = group("Ana")
    sent = client.post(f"/trips/{trip['id']}/messages", json={"text": f"{VIDEO} și {OTHER_VIDEO}"}, headers=ana).json()
    assert len(sent["feed_item_ids"]) == 2
    feed = client.get(f"/trips/{trip['id']}/feed", headers=ana).json()
    assert {item["id"] for item in feed} == set(sent["feed_item_ids"])


def test_without_network_short_links_and_other_sites_stay_plain_messages(client, group):
    trip, (ana,) = group("Ana")
    for text in ("https://vm.tiktok.com/ZMabc123/", "https://www.youtube.com/shorts/abc", "https://www.tiktok.com/@ana"):
        sent = client.post(f"/trips/{trip['id']}/messages", json={"text": text}, headers=ana)
        assert sent.status_code == 201
        assert sent.json()["feed_item_ids"] == []
    assert client.get(f"/trips/{trip['id']}/feed", headers=ana).json() == []


def test_each_trip_has_its_own_clip_for_the_same_video(client, group):
    vienna, (ana,) = group("Ana")
    other, (bogdan,) = group("Bogdan")
    ana_item = client.post(f"/trips/{vienna['id']}/messages", json={"text": VIDEO}, headers=ana).json()["feed_item_ids"]
    bogdan_item = client.post(f"/trips/{other['id']}/messages", json={"text": VIDEO}, headers=bogdan).json()["feed_item_ids"]
    assert ana_item != bogdan_item
    assert len(client.get(f"/trips/{vienna['id']}/feed", headers=ana).json()) == 1
