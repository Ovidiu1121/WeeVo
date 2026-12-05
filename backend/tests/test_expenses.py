from datetime import datetime

import pytest


@pytest.fixture(autouse=True)
def euro_rate(client, monkeypatch):
    """A fixed rate, whatever backend/.env says."""
    monkeypatch.setattr(client.app.state.settings, "eur_to_ron", 5.0)


def _token(headers: dict[str, str]) -> str:
    return headers["Authorization"].removeprefix("Bearer ")


def add(client, trip, headers, **body):
    response = client.post(f"/trips/{trip['id']}/expenses", json={"description": "Dinner"} | body, headers=headers)
    return response


def overview(client, trip, headers) -> dict:
    response = client.get(f"/trips/{trip['id']}/expenses", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


def shares(expense: dict) -> dict[str, float]:
    return {share["user"]["name"]: share["amount"] for share in expense["shares"]}


def test_equal_split_gives_the_leftover_bani_to_the_first(client, make_group, user_id):
    trip, (ana, bogdan, cristi) = make_group("Ana", "Bogdan", "Cristi")

    response = add(client, trip, ana, amount=100)

    assert response.status_code == 201, response.text
    expense = response.json()
    assert expense["paid_by"] == {"id": user_id(ana), "name": "Ana"}
    assert (expense["amount"], expense["currency"], expense["amount_ron"]) == (100, "RON", 100)
    assert (expense["description"], expense["split_type"], expense["trip_id"]) == ("Dinner", "equal", trip["id"])
    assert shares(expense) == {"Ana": 33.34, "Bogdan": 33.33, "Cristi": 33.33}


def test_equal_split_among_the_chosen_people(client, make_group, user_id):
    trip, (ana, bogdan, cristi) = make_group("Ana", "Bogdan", "Cristi")
    chosen = [user_id(cristi), user_id(bogdan), user_id(cristi)]  # duplicates count once

    expense = add(client, trip, ana, amount=45.5, participants=chosen).json()

    assert expense["paid_by"]["name"] == "Ana"  # paying for others is fine
    assert shares(expense) == {"Bogdan": 22.75, "Cristi": 22.75}


def test_custom_split_must_add_up_to_the_amount(client, make_group, user_id):
    trip, (ana, bogdan, cristi) = make_group("Ana", "Bogdan", "Cristi")
    a, b = user_id(ana), user_id(bogdan)

    short = add(client, trip, ana, amount=100, split_type="custom", shares=[{"user_id": a, "amount": 60}, {"user_id": b, "amount": 30}])
    assert short.status_code == 422
    assert short.json()["detail"] == "shares_must_sum_to_amount"

    ok = add(client, trip, ana, amount=100, split_type="custom", shares=[{"user_id": b, "amount": 70.5}, {"user_id": a, "amount": 29.5}])
    assert ok.status_code == 201, ok.text
    assert ok.json()["split_type"] == "custom"
    assert shares(ok.json()) == {"Ana": 29.5, "Bogdan": 70.5}

    no_shares = add(client, trip, ana, amount=100, split_type="custom")
    twice = add(client, trip, ana, amount=100, split_type="custom", shares=[{"user_id": a, "amount": 50}, {"user_id": a, "amount": 50}])
    assert (no_shares.status_code, twice.status_code) == (422, 422)


def test_payer_and_participants_must_be_members(client, make_group, make_guest, user_id):
    trip, (ana, bogdan) = make_group("Ana", "Bogdan")
    outsider = user_id(make_guest("Dan"))
    a = user_id(ana)

    attempts = [
        {"amount": 50, "paid_by": outsider},
        {"amount": 50, "participants": [a, outsider]},
        {"amount": 50, "split_type": "custom", "shares": [{"user_id": a, "amount": 25}, {"user_id": outsider, "amount": 25}]},
        {"amount": 50, "paid_by": 999_999},
    ]
    for body in attempts:
        response = add(client, trip, ana, **body)
        assert response.status_code == 422, body
        assert response.json()["detail"] == "not_a_member"
    assert overview(client, trip, ana)["expenses"] == []


def test_invalid_amounts_and_descriptions_are_rejected(client, make_group):
    trip, (ana,) = make_group("Ana")
    for body in (
        {"amount": 0},
        {"amount": -5},
        {"amount": 10.005},
        {"amount": 1_000_000.01},
        {"amount": 10, "currency": "USD"},
        {"amount": 10, "description": "   "},
        {"amount": 10, "participants": []},
    ):
        assert add(client, trip, ana, **body).status_code == 422, body


def test_balances_add_up_to_zero_and_settle_in_the_fewest_transfers(client, make_group, user_id):
    trip, (ana, bogdan, cristi, dana) = make_group("Ana", "Bogdan", "Cristi", "Dana")
    add(client, trip, ana, amount=200, description="Cabin")
    add(client, trip, bogdan, amount=120, description="Dinner")

    data = overview(client, trip, dana)

    assert {b["user"]["name"]: b["net_ron"] for b in data["balances"]} == {"Ana": 120, "Bogdan": 40, "Cristi": -80, "Dana": -80}
    assert [b["user"]["name"] for b in data["balances"]] == ["Ana", "Bogdan", "Cristi", "Dana"]  # join order
    assert sum(b["net_ron"] for b in data["balances"]) == 0
    # The largest debtor pays the largest creditor: 3 transfers, the fewest possible here.
    assert [(s["from"]["name"], s["to"]["name"], s["amount_ron"]) for s in data["settlements"]] == [
        ("Cristi", "Ana", 80),
        ("Dana", "Ana", 40),
        ("Dana", "Bogdan", 40),
    ]
    assert data["settlements"][0]["from"] == {"id": user_id(cristi), "name": "Cristi"}
    assert (data["my_net_ron"], data["total_ron"]) == (-80, 320)
    assert overview(client, trip, ana)["my_net_ron"] == 120


def test_expenses_are_listed_newest_first(client, make_group):
    trip, (ana, bogdan) = make_group("Ana", "Bogdan")
    for description in ("Fuel", "Cabin", "Dinner"):
        assert add(client, trip, ana, amount=10, description=description).status_code == 201

    data = overview(client, trip, bogdan)

    assert [e["description"] for e in data["expenses"]] == ["Dinner", "Cabin", "Fuel"]
    assert datetime.fromisoformat(data["expenses"][0]["created_at"]).tzinfo is not None


def test_euro_expenses_count_in_lei(client, make_group, monkeypatch):
    trip, (ana, bogdan) = make_group("Ana", "Bogdan")

    expense = add(client, trip, bogdan, amount=20, currency="EUR", description="Museum tickets").json()

    assert (expense["amount"], expense["currency"], expense["amount_ron"]) == (20, "EUR", 100)
    assert shares(expense) == {"Ana": 10, "Bogdan": 10}  # shares stay in the expense's currency
    data = overview(client, trip, ana)
    assert data["my_net_ron"] == -50
    assert data["total_ron"] == 100
    assert [(s["from"]["name"], s["to"]["name"], s["amount_ron"]) for s in data["settlements"]] == [("Ana", "Bogdan", 50)]

    # A rate that splits a ban: 2.30 € = 11.43 lei; the shares in lei still add up to it exactly.
    monkeypatch.setattr(client.app.state.settings, "eur_to_ron", 4.97)
    add(client, trip, ana, amount=2.30, currency="EUR", description="Punch")
    data = overview(client, trip, ana)
    assert data["total_ron"] == 110.83  # 20 € and 2.30 € at the new rate: 99.40 + 11.43
    assert sum(round(b["net_ron"] * 100) for b in data["balances"]) == 0


def test_only_the_payer_or_the_organiser_can_delete(client, make_group, make_guest, user_id):
    trip, (ana, bogdan, cristi) = make_group("Ana", "Bogdan", "Cristi")  # Ana organises
    outsider = make_guest("Dan")
    by_bogdan = add(client, trip, bogdan, amount=90).json()["id"]
    entered_by_cristi = add(client, trip, cristi, amount=30, paid_by=user_id(bogdan)).json()["id"]

    forbidden = client.delete(f"/expenses/{by_bogdan}", headers=cristi)
    assert forbidden.status_code == 403
    assert forbidden.json()["detail"] == "not_allowed"
    # The payer counts, not whoever typed it in.
    assert client.delete(f"/expenses/{entered_by_cristi}", headers=cristi).status_code == 403
    hidden = client.delete(f"/expenses/{by_bogdan}", headers=outsider)
    assert hidden.status_code == 404
    assert hidden.json()["detail"] == "expense_not_found"

    assert client.delete(f"/expenses/{entered_by_cristi}", headers=bogdan).status_code == 204
    assert client.delete(f"/expenses/{by_bogdan}", headers=ana).status_code == 204
    gone = client.delete(f"/expenses/{by_bogdan}", headers=ana)
    assert (gone.status_code, gone.json()["detail"]) == (404, "expense_not_found")

    data = overview(client, trip, ana)
    assert data["expenses"] == [] and data["settlements"] == []
    assert {b["net_ron"] for b in data["balances"]} == {0}


def test_changes_are_broadcast_live(client, make_group):
    trip, (ana, bogdan) = make_group("Ana", "Bogdan")

    with client.websocket_connect(f"/trips/{trip['id']}/live?token={_token(ana)}") as live:
        expense_id = add(client, trip, bogdan, amount=40).json()["id"]
        assert live.receive_json() == {"type": "expenses_updated", "trip_id": trip["id"]}
        assert client.delete(f"/expenses/{expense_id}", headers=bogdan).status_code == 204
        assert live.receive_json() == {"type": "expenses_updated", "trip_id": trip["id"]}


def test_non_members_see_nothing(client, make_group, make_guest):
    trip, (ana,) = make_group("Ana")
    add(client, trip, ana, amount=40)
    outsider = make_guest("Dan")

    for response in (
        client.get(f"/trips/{trip['id']}/expenses", headers=outsider),
        add(client, trip, outsider, amount=40),
        client.get("/trips/999999/expenses", headers=ana),
    ):
        assert response.status_code == 404
        assert response.json()["detail"] == "trip_not_found"
    assert client.get(f"/trips/{trip['id']}/expenses").status_code == 401
