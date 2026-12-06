"""Trip chat (contracts "Chat"): history, sending, the live event and the hook that feeds TikToks to the feed."""

from datetime import datetime, timedelta

import pytest

from app import feed_ingest
from app.models import Message


def _token(headers: dict[str, str]) -> str:
    return headers["Authorization"].removeprefix("Bearer ")


def _send(client, trip: dict, headers: dict[str, str], text: str) -> dict:
    response = client.post(f"/trips/{trip['id']}/messages", json={"text": text}, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


@pytest.fixture(autouse=True)
def ingest_calls(monkeypatch) -> list[dict]:
    """Replaces the feed hook (the feed feature's code) with a recorder: these tests only see the chat."""
    calls: list[dict] = []

    async def record(app, *, trip_id: int, user_id: int, text: str) -> list[int]:
        calls.append({"app": app, "trip_id": trip_id, "user_id": user_id, "text": text})
        return []

    monkeypatch.setattr(feed_ingest, "ingest_message_links", record)
    return calls


def test_members_send_and_read_messages(client, make_group, user_id):
    trip, (ana, bogdan) = make_group("Ana", "Bogdan")

    first = _send(client, trip, ana, "  Leaving early on the 19th?\n")
    second = _send(client, trip, bogdan, "Yes, at 7.")

    assert set(first) == {"id", "trip_id", "user", "text", "kind", "payload", "created_at"}
    assert first["trip_id"] == trip["id"]
    assert first["user"] == {"id": user_id(ana), "name": "Ana"}
    assert (first["kind"], first["payload"]) == ("user", None)
    assert first["text"] == "Leaving early on the 19th?"  # stripped
    assert datetime.fromisoformat(first["created_at"]).utcoffset() == timedelta(0)

    listed = client.get(f"/trips/{trip['id']}/messages", headers=bogdan)
    assert listed.status_code == 200
    assert listed.json() == [first, second]


def test_history_is_oldest_first_and_pages_back_with_before_id(client, make_group, user_id, run_db):
    trip, (ana,) = make_group("Ana")
    ana_id = user_id(ana)

    async def insert(session):
        for n in range(1, 61):  # one flush per message, so ids follow n
            session.add(Message(trip_id=trip["id"], user_id=ana_id, text=f"mesaj {n}"))
            await session.flush()
        await session.commit()

    run_db(insert)
    url = f"/trips/{trip['id']}/messages"

    def page(**params) -> list[dict]:
        response = client.get(url, params=params, headers=ana)
        assert response.status_code == 200, response.text
        return response.json()

    def texts(messages: list[dict]) -> list[str]:
        return [m["text"] for m in messages]

    latest = page()
    assert texts(latest) == [f"mesaj {n}" for n in range(11, 61)]  # default: the latest 50
    ids = {m["text"]: m["id"] for m in latest}

    assert texts(page(limit=2)) == ["mesaj 59", "mesaj 60"]
    assert texts(page(before_id=ids["mesaj 59"], limit=2)) == ["mesaj 57", "mesaj 58"]
    older = page(before_id=ids["mesaj 11"])
    assert texts(older) == [f"mesaj {n}" for n in range(1, 11)]
    assert page(before_id=older[0]["id"]) == []
    assert len(page(limit=100)) == 60

    for limit in (0, 101):
        assert client.get(url, params={"limit": limit}, headers=ana).status_code == 422


def test_message_text_must_be_1_to_2000_characters(client, make_group, ingest_calls):
    trip, (ana,) = make_group("Ana")
    url = f"/trips/{trip['id']}/messages"

    for body in ({"text": ""}, {"text": "  \n\t "}, {"text": "x" * 2001}, {"text": None}, {}):
        assert client.post(url, json=body, headers=ana).status_code == 422, body
    assert client.get(url, headers=ana).json() == []
    assert ingest_calls == []

    longest = _send(client, trip, ana, " " + "x" * 2000 + " ")
    assert longest["text"] == "x" * 2000


def test_only_members_can_read_or_send(client, make_group, make_guest, make_trip, ingest_calls):
    trip, (ana,) = make_group("Ana")
    _send(client, trip, ana, "Just for us")
    dan = make_guest("Dan")
    own_trip = make_trip(dan, name="Cabin", destination="Bran")
    _send(client, own_trip, dan, "Dan's message")

    for url in (f"/trips/{trip['id']}/messages", "/trips/999999/messages"):
        for response in (client.get(url, headers=dan), client.post(url, json={"text": "Hello"}, headers=dan)):
            assert response.status_code == 404
            assert response.json()["detail"] == "trip_not_found"
    assert client.get(f"/trips/{trip['id']}/messages").status_code == 401

    # Each trip sees only its own messages.
    assert [m["text"] for m in client.get(f"/trips/{trip['id']}/messages", headers=ana).json()] == ["Just for us"]
    assert [m["text"] for m in client.get(f"/trips/{own_trip['id']}/messages", headers=dan).json()] == [
        "Dan's message"
    ]
    assert [call["text"] for call in ingest_calls] == ["Just for us", "Dan's message"]


def test_sending_broadcasts_message_created(client, make_group):
    trip, (ana, bogdan) = make_group("Ana", "Bogdan")

    with client.websocket_connect(f"/trips/{trip['id']}/live?token={_token(bogdan)}") as live:
        sent = _send(client, trip, ana, "Look what market I found https://vm.tiktok.com/ZMabc123/")
        event = live.receive_json()

    assert event == {"type": "message_created", "trip_id": trip["id"], "message": sent}


def test_sending_schedules_the_feed_ingest_with_the_message(client, make_group, user_id, ingest_calls):
    trip, (ana, bogdan) = make_group("Ana", "Bogdan")
    text = "mulled wine 15 lei at Schönbrunn https://vm.tiktok.com/ZMabc123/"

    _send(client, trip, bogdan, f"  {text}\n")

    assert ingest_calls == [{"app": client.app, "trip_id": trip["id"], "user_id": user_id(bogdan), "text": text}]
