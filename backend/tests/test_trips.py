import re

INVITE_CODE = re.compile(r"^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$")


def test_creating_a_trip_makes_you_its_owner(client, make_guest, make_trip):
    trip = make_trip(make_guest("Ana"))
    assert trip["name"] == "Vienna at Christmas"
    assert trip["currency"] == "RON"
    assert trip["role"] == "owner"
    assert trip["member_count"] == 1
    assert [m["name"] for m in trip["members"]] == ["Ana"]
    assert INVITE_CODE.match(trip["invite_code"])
    assert trip["invite_url"] == f"https://trip.example/j/{trip['invite_code']}"


def test_end_date_before_start_date_is_rejected(client, make_guest):
    body = {"name": "x", "destination": "Vienna", "start_date": "2026-12-22", "end_date": "2026-12-19"}
    assert client.post("/trips", json=body, headers=make_guest("Ana")).status_code == 422


def test_joining_with_the_code_adds_you_once(client, make_guest, make_trip):
    trip = make_trip(make_guest("Ana"))
    bogdan = make_guest("Bogdan")
    typed = " " + trip["invite_code"].lower() + " "

    joined = client.post("/trips/join", json={"invite_code": typed}, headers=bogdan)
    assert joined.status_code == 200
    assert joined.json()["role"] == "member"
    assert joined.json()["member_count"] == 2

    again = client.post("/trips/join", json={"invite_code": trip["invite_code"]}, headers=bogdan)
    assert again.status_code == 200
    assert again.json()["member_count"] == 2


def test_a_wrong_code_is_rejected(client, make_guest):
    response = client.post("/trips/join", json={"invite_code": "ZZZZZZ"}, headers=make_guest("Ana"))
    assert response.status_code == 404
    assert response.json()["detail"] == "invite_code_not_found"


def test_you_only_see_your_own_trips(client, make_guest, make_trip):
    ana, bogdan = make_guest("Ana"), make_guest("Bogdan")
    vienna = make_trip(ana)
    make_trip(bogdan, name="Cabin", destination="Bran")

    listed = client.get("/trips", headers=ana).json()
    assert [t["id"] for t in listed] == [vienna["id"]]
    assert listed[0]["member_count"] == 1

    assert client.get(f"/trips/{vienna['id']}", headers=bogdan).status_code == 404
    assert client.get(f"/trips/{vienna['id']}", headers=ana).status_code == 200


def test_invite_page_opens_the_app_and_shows_the_code(client, make_guest, make_trip):
    trip = make_trip(make_guest("Ana"), name="<script>alert(1)</script>")
    page = client.get(f"/j/{trip['invite_code'].lower()}")
    assert page.status_code == 200
    assert f'href="grouptrip://join/{trip["invite_code"]}"' in page.text
    assert trip["invite_code"] in page.text
    assert "<script>alert(1)</script>" not in page.text

    assert client.get("/j/ZZZZZZ").status_code == 404


def test_leave_a_trip(client, make_group):
    trip, (ana, bogdan, cristi) = make_group("Ana", "Bogdan", "Cristi")
    client.put(f"/trips/{trip['id']}/budget", json={"max_amount": 900}, headers=bogdan)
    token = ana["Authorization"].removeprefix("Bearer ")
    with client.websocket_connect(f"/trips/{trip['id']}/live?token={token}") as live:
        assert client.post(f"/trips/{trip['id']}/leave", headers=bogdan).status_code == 204
        event = live.receive_json()
    assert event == {"type": "member_left", "trip_id": trip["id"], "member_count": 2}
    assert client.get(f"/trips/{trip['id']}", headers=bogdan).status_code == 404
    assert [t["id"] for t in client.get("/trips", headers=bogdan).json()] == []
    detail = client.get(f"/trips/{trip['id']}", headers=ana).json()
    assert [m["name"] for m in detail["members"]] == ["Ana", "Cristi"]
    # Their private budget left with them; they can come back with the code.
    assert client.get(f"/trips/{trip['id']}/budget/status", headers=ana).json()["set_count"] == 0
    assert client.post("/trips/join", json={"invite_code": trip["invite_code"]}, headers=bogdan).status_code == 200


def test_the_owner_leaving_hands_the_trip_to_the_next_member(client, make_group):
    trip, (ana, bogdan, cristi) = make_group("Ana", "Bogdan", "Cristi")
    assert client.post(f"/trips/{trip['id']}/leave", headers=ana).status_code == 204
    roles = {m["name"]: m["role"] for m in client.get(f"/trips/{trip['id']}", headers=cristi).json()["members"]}
    assert roles == {"Bogdan": "owner", "Cristi": "member"}


def test_leaving_needs_settled_expenses_and_membership(client, make_group, make_guest, user_id):
    trip, (ana, bogdan) = make_group("Ana", "Bogdan")
    response = client.post(
        f"/trips/{trip['id']}/expenses",
        json={"description": "Dinner", "amount": 100, "currency": "RON", "paid_by": user_id(ana)},
        headers=ana,
    )
    assert response.status_code == 201, response.text
    for headers in (ana, bogdan):
        response = client.post(f"/trips/{trip['id']}/leave", headers=headers)
        assert (response.status_code, response.json()["detail"]) == (409, "settle_expenses_first")
    assert client.post(f"/trips/{trip['id']}/leave", headers=make_guest("Eve")).status_code == 404
    assert client.post(f"/trips/{trip['id']}/leave").status_code == 401
