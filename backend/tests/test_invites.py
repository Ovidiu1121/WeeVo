"""Accounts with a phone number and invites by phone (brief §16.1)."""

import pytest

from app import push
from app.phone import normalize_phone


def guest(client, name, phone=None):
    body = {"name": name} | ({"phone": phone} if phone else {})
    response = client.post("/auth/guest", json=body)
    assert response.status_code == 201, response.text
    return {"Authorization": f"Bearer {response.json()['token']}"}, response.json()["user"]


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("0722 123 456", "+40722123456"),
        ("+40 722-123.456", "+40722123456"),
        ("0040 (722) 123 456", "+40722123456"),
        ("+49 151 23456789", "+4915123456789"),
        ("12345", None),
        ("+0722123456", None),
        ("abc", None),
        ("+4072212345678901234", None),
        ("", None),
    ],
)
def test_normalize_phone(raw, expected):
    assert normalize_phone(raw) == expected


def test_account_with_phone(client):
    headers, user = guest(client, "Ana", "0722 123 456")
    assert user["phone"] == "+40722123456"
    me = client.get("/me", headers=headers).json()
    assert me == user
    # Without a phone: still works, phone is null.
    old_headers, old_user = guest(client, "Old")
    assert old_user["phone"] is None
    # A phone can be added later with PATCH, and the name stays.
    patched = client.patch("/me", json={"phone": "0733 000 111"}, headers=old_headers).json()
    assert patched == {"id": old_user["id"], "name": "Old", "phone": "+40733000111"}
    assert client.patch("/me", json={"name": "Older"}, headers=old_headers).json()["phone"] == "+40733000111"


def test_invalid_and_taken_phone(client):
    r = client.post("/auth/guest", json={"name": "Ana", "phone": "12345"})
    assert (r.status_code, r.json()["detail"]) == (422, "invalid_phone")
    guest(client, "Ana", "0722123456")
    r = client.post("/auth/guest", json={"name": "Bob", "phone": "+40 722 123 456"})
    assert (r.status_code, r.json()["detail"]) == (409, "phone_taken")
    headers, _ = guest(client, "Cris")
    r = client.patch("/me", json={"phone": "0722123456"}, headers=headers)
    assert (r.status_code, r.json()["detail"]) == (409, "phone_taken")
    r = client.patch("/me", json={"phone": "nope"}, headers=headers)
    assert (r.status_code, r.json()["detail"]) == (422, "invalid_phone")
    # Re-saving your own number is fine.
    headers, _ = guest(client, "Dan", "0744555666")
    assert client.patch("/me", json={"phone": "0744 555 666"}, headers=headers).status_code == 200


def test_invite_registered_phone_accept_flow(client, make_trip):
    andrei, _ = guest(client, "Andrei", "0711000111")
    trip = make_trip(andrei, name="Trip to Wien Xmas Market")
    mara, mara_user = guest(client, "Mara", "0722 123 456")

    r = client.post(f"/trips/{trip['id']}/invites", json={"phone": "+40 722 123 456"}, headers=andrei)
    assert r.status_code == 201
    invite = r.json()
    assert invite["status"] == "pending" and invite["registered"] is True
    assert invite["invite_url"] == trip["invite_url"]

    again = client.post(f"/trips/{trip['id']}/invites", json={"phone": "0722123456"}, headers=andrei)
    assert again.status_code == 200 and again.json()["id"] == invite["id"]

    pending = client.get("/me/invites", headers=mara).json()
    assert len(pending) == 1
    assert pending[0]["id"] == invite["id"]
    assert pending[0]["trip"]["name"] == "Trip to Wien Xmas Market"
    assert pending[0]["trip"]["destination"] == "Vienna"
    assert pending[0]["invited_by"]["name"] == "Andrei"
    assert "phone" not in pending[0]["invited_by"]

    detail = client.post(f"/invites/{invite['id']}/accept", headers=mara)
    assert detail.status_code == 200
    assert {m["name"] for m in detail.json()["members"]} == {"Andrei", "Mara"}
    assert client.get("/me/invites", headers=mara).json() == []
    assert client.get(f"/trips/{trip['id']}", headers=mara).status_code == 200
    # Inviting a member now is a conflict.
    r = client.post(f"/trips/{trip['id']}/invites", json={"phone": "0722123456"}, headers=andrei)
    assert (r.status_code, r.json()["detail"]) == (409, "already_member")
    # Accepting twice changes nothing.
    assert client.post(f"/invites/{invite['id']}/accept", headers=mara).status_code == 200


def test_accept_broadcasts_member_joined(client, make_trip):
    andrei, _ = guest(client, "Andrei", "0711000111")
    trip = make_trip(andrei)
    mara, _ = guest(client, "Mara", "0722123456")
    invite = client.post(f"/trips/{trip['id']}/invites", json={"phone": "0722123456"}, headers=andrei).json()
    token = andrei["Authorization"].removeprefix("Bearer ")
    with client.websocket_connect(f"/trips/{trip['id']}/live?token={token}") as ws:
        client.post(f"/invites/{invite['id']}/accept", headers=mara)
        event = ws.receive_json()
    assert event["type"] == "member_joined" and event["name"] == "Mara" and event["member_count"] == 2


def test_invite_before_registration_waits_for_the_account(client, make_trip):
    andrei, _ = guest(client, "Andrei")
    trip = make_trip(andrei)
    r = client.post(f"/trips/{trip['id']}/invites", json={"phone": "0722 999 888"}, headers=andrei)
    assert r.status_code == 201 and r.json()["registered"] is False
    late, _ = guest(client, "Late", "+40722999888")
    assert [i["id"] for i in client.get("/me/invites", headers=late).json()] == [r.json()["id"]]


def test_phone_added_later_shows_waiting_invite(client, make_trip):
    andrei, _ = guest(client, "Andrei")
    trip = make_trip(andrei)
    client.post(f"/trips/{trip['id']}/invites", json={"phone": "0722999888"}, headers=andrei)
    old, _ = guest(client, "Old")
    assert client.get("/me/invites", headers=old).json() == []
    client.patch("/me", json={"phone": "0722999888"}, headers=old)
    assert len(client.get("/me/invites", headers=old).json()) == 1


def test_decline_and_reinvite(client, make_trip):
    andrei, _ = guest(client, "Andrei")
    trip = make_trip(andrei)
    mara, _ = guest(client, "Mara", "0722123456")
    invite = client.post(f"/trips/{trip['id']}/invites", json={"phone": "0722123456"}, headers=andrei).json()
    assert client.post(f"/invites/{invite['id']}/decline", headers=mara).status_code == 204
    assert client.get("/me/invites", headers=mara).json() == []
    assert client.post(f"/invites/{invite['id']}/accept", headers=mara).status_code == 404
    again = client.post(f"/trips/{trip['id']}/invites", json={"phone": "0722123456"}, headers=andrei)
    assert again.status_code == 200 and again.json()["status"] == "pending" and again.json()["id"] == invite["id"]
    assert len(client.get("/me/invites", headers=mara).json()) == 1


def test_only_the_invited_account_can_answer(client, make_trip):
    andrei, _ = guest(client, "Andrei")
    trip = make_trip(andrei)
    guest(client, "Mara", "0722123456")
    invite = client.post(f"/trips/{trip['id']}/invites", json={"phone": "0722123456"}, headers=andrei).json()
    eve, _ = guest(client, "Eve", "0799000000")
    nophone, _ = guest(client, "NoPhone")
    for who in (eve, nophone, andrei):
        assert client.post(f"/invites/{invite['id']}/accept", headers=who).status_code == 404
        assert client.post(f"/invites/{invite['id']}/decline", headers=who).status_code == 404
        assert client.get("/me/invites", headers=who).json() == []
    assert client.post("/invites/9999/accept", headers=eve).status_code == 404


def test_invite_errors(client, make_trip):
    andrei, _ = guest(client, "Andrei")
    outsider, _ = guest(client, "Out")
    trip = make_trip(andrei)
    r = client.post(f"/trips/{trip['id']}/invites", json={"phone": "123"}, headers=andrei)
    assert (r.status_code, r.json()["detail"]) == (422, "invalid_phone")
    assert client.post(f"/trips/{trip['id']}/invites", json={"phone": "0722123456"}, headers=outsider).status_code == 404
    assert client.post(f"/trips/{trip['id']}/invites", json={"phone": "0722123456"}).status_code == 401


def test_any_member_can_invite(client, make_trip):
    andrei, _ = guest(client, "Andrei")
    trip = make_trip(andrei)
    bob, _ = guest(client, "Bob")
    client.post("/trips/join", json={"invite_code": trip["invite_code"]}, headers=bob)
    assert client.post(f"/trips/{trip['id']}/invites", json={"phone": "0722123456"}, headers=bob).status_code == 201


def test_phone_never_leaks(client, make_trip):
    andrei, _ = guest(client, "Andrei", "0711000111")
    trip = make_trip(andrei)
    mara, _ = guest(client, "Mara", "0722123456")
    invite = client.post(f"/trips/{trip['id']}/invites", json={"phone": "0722123456"}, headers=andrei).json()
    client.post(f"/invites/{invite['id']}/accept", headers=mara)
    token = andrei["Authorization"].removeprefix("Bearer ")
    with client.websocket_connect(f"/trips/{trip['id']}/live?token={token}") as ws:
        guest_headers, _ = guest(client, "Zed")
        client.post("/trips/join", json={"invite_code": trip["invite_code"]}, headers=guest_headers)
        event = ws.receive_json()
    for text in (
        client.get(f"/trips/{trip['id']}", headers=mara).text,
        client.get(f"/trips/{trip['id']}", headers=andrei).text,
        client.get("/trips", headers=mara).text,
        str(event),
    ):
        assert "+40" not in text and "phone" not in text


def test_registered_invitee_gets_a_push(client, make_trip, monkeypatch):
    sent = []

    async def fake_send(settings, tokens, *, title, body, data):
        sent.append((tokens, title, body))

    monkeypatch.setattr("app.routers.invites.send_push", fake_send)
    andrei, _ = guest(client, "Andrei")
    trip = make_trip(andrei, name="Trip to Wien Xmas Market")
    mara, _ = guest(client, "Mara", "0722123456")
    client.put("/me/push-token", json={"push_token": "ExponentPushToken[abc]"}, headers=mara)
    client.post(f"/trips/{trip['id']}/invites", json={"phone": "0722123456"}, headers=andrei)
    assert sent == [(["ExponentPushToken[abc]"], "Trip invite", "Andrei invited you to Trip to Wien Xmas Market")]
    assert push.is_expo_token("ExponentPushToken[abc]")
    # No push token, no push.
    guest(client, "Zoe", "0733000000")
    client.post(f"/trips/{trip['id']}/invites", json={"phone": "0733000000"}, headers=andrei)
    assert len(sent) == 1
