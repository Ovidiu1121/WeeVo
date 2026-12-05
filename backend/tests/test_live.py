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


def test_send_to_users_reaches_only_those_users(client, make_guest, make_trip):
    ana, bogdan = make_guest("Ana"), make_guest("Bogdan")
    trip = make_trip(ana)
    client.post("/trips/join", json={"invite_code": trip["invite_code"]}, headers=bogdan)
    bogdan_id = client.get("/me", headers=bogdan).json()["id"]
    hub = client.app.state.hub

    with (
        client.websocket_connect(f"/trips/{trip['id']}/live?token={_token(ana)}") as ana_live,
        client.websocket_connect(f"/trips/{trip['id']}/live?token={_token(bogdan)}") as bogdan_live,
    ):
        client.portal.call(hub.send_to_users, trip["id"], [bogdan_id], {"type": "only_bogdan"})
        client.portal.call(hub.broadcast, trip["id"], {"type": "everyone"})
        assert bogdan_live.receive_json() == {"type": "only_bogdan"}
        assert bogdan_live.receive_json() == {"type": "everyone"}
        assert ana_live.receive_json() == {"type": "everyone"}  # Ana never got the private one


def test_live_connection_needs_a_member_token(client, make_guest, make_trip):
    trip = make_trip(make_guest("Ana"))
    outsider = make_guest("Bogdan")

    for query in ("", f"?token={_token(outsider)}", "?token=wrong"):
        with pytest.raises(WebSocketDisconnect):
            with client.websocket_connect(f"/trips/{trip['id']}/live{query}") as live:
                live.receive_json()
