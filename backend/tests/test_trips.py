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
