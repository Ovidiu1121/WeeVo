import pytest
from starlette.websockets import WebSocketDisconnect


def _token(headers: dict[str, str]) -> str:
    return headers["Authorization"].removeprefix("Bearer ")


def test_members_get_a_live_event_when_someone_joins(client, make_guest, make_trip):
    ana = make_guest("Ana")
    trip = make_trip(ana)

    with client.websocket_connect(f"/trips/{trip['id']}/live?token={_token(ana)}") as live:
        client.post("/trips/join", json={"invite_code": trip["invite_code"]}, headers=make_guest("Bogdan"))
        event = live.receive_json()

    assert event == {"type": "member_joined", "trip_id": trip["id"], "member_count": 2, "name": "Bogdan"}


def test_live_connection_needs_a_member_token(client, make_guest, make_trip):
    trip = make_trip(make_guest("Ana"))
    outsider = make_guest("Bogdan")

    for query in ("", f"?token={_token(outsider)}", "?token=wrong"):
        with pytest.raises(WebSocketDisconnect):
            with client.websocket_connect(f"/trips/{trip['id']}/live{query}") as live:
                live.receive_json()
