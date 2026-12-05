import re
from decimal import Decimal

from sqlalchemy import func, select

from app.budget_rules import budget_range_label
from app.models import Budget


def _token(headers: dict[str, str]) -> str:
    return headers["Authorization"].removeprefix("Bearer ")


def _put(client, trip_id: int, headers: dict[str, str], amount):
    return client.put(f"/trips/{trip_id}/budget", json={"max_amount": amount}, headers=headers)


def _mentions(text: str, amount: str) -> bool:
    """Whether the amount's whole lei appear in the text as a number: 777, 777.0, "777.00", 1234.56, 2.500 ...
    Digits inside a word (an invite code like "A777BC") don't count."""
    whole = int(Decimal(amount))
    numbers = (str(whole), f"{whole:,}".replace(",", "."))
    return any(re.search(rf"(?<![\w.]){re.escape(number)}(?!\w)", text) for number in numbers)


def test_no_response_ever_carries_another_members_amount(client, make_group):
    trip, members = make_group("Ana", "Bogdan", "Cristi", "Dana")
    amounts = ["777", "1234.56", "2500", None]  # Dana sets none
    seen = ["" for _ in members]  # the JSON text of every response each member gets

    for i, (headers, amount) in enumerate(zip(members, amounts)):
        if amount is not None:
            saved = _put(client, trip["id"], headers, float(amount))
            assert saved.json() == {"max_amount": float(amount), "currency": "RON"}
            seen[i] += saved.text

    for i, headers in enumerate(members):
        own = client.get(f"/trips/{trip['id']}/budget", headers=headers)
        assert own.json() == {"max_amount": None if amounts[i] is None else float(amounts[i]), "currency": "RON"}
        for response in (
            own,
            client.get(f"/trips/{trip['id']}/budget/status", headers=headers),
            client.get(f"/trips/{trip['id']}", headers=headers),
            client.get("/trips", headers=headers),
        ):
            assert response.status_code == 200, response.text
            seen[i] += response.text

    for i, text in enumerate(seen):
        for j, amount in enumerate(amounts):
            if amount is not None:
                assert _mentions(text, amount) == (i == j), f"member {i} vs the amount of member {j}: {text}"


def test_range_appears_only_once_three_budgets_are_set(client, make_group):
    trip, (ana, bogdan, cristi, dana) = make_group("Ana", "Bogdan", "Cristi", "Dana")
    url = f"/trips/{trip['id']}/budget/status"
    assert client.get(url, headers=dana).json() == {
        "set_count": 0, "member_count": 4, "you_set": False, "min_group": 3, "range": None
    }

    _put(client, trip["id"], ana, 900)
    _put(client, trip["id"], bogdan, 760)
    two = client.get(url, headers=ana).json()
    assert (two["set_count"], two["you_set"], two["range"]) == (2, True, None)

    _put(client, trip["id"], cristi, 1500)
    upper, label = budget_range_label(Decimal("760"))
    assert label == "sub 800 lei/persoană"
    assert client.get(url, headers=dana).json() == {
        "set_count": 3, "member_count": 4, "you_set": False, "min_group": 3, "range": {"upper": upper, "label": label}
    }


def test_trip_needs_three_members_before_any_private_budget_is_saved(client, make_guest, make_trip):
    ana, bogdan, cristi = [make_guest(name) for name in ("Ana", "Bogdan", "Cristi")]
    trip = make_trip(ana)
    trip_id = trip["id"]
    url = f"/trips/{trip_id}/budget"
    invite = {"invite_code": trip["invite_code"]}

    with client.websocket_connect(f"/trips/{trip_id}/live?token={_token(ana)}") as live:
        for count, joining in ((1, bogdan), (2, cristi)):
            rejected = _put(client, trip_id, ana, 777)
            assert rejected.status_code == 409
            assert rejected.json()["detail"] == "budget_needs_three_members"
            assert client.get(url, headers=ana).json() == {"max_amount": None, "currency": "RON"}
            assert client.get(f"{url}/status", headers=ana).json() == {
                "member_count": count, "set_count": 0, "you_set": False, "min_group": 3, "range": None
            }
            assert client.post("/trips/join", json=invite, headers=joining).status_code == 200
            assert live.receive_json()["type"] == "member_joined"

        assert _put(client, trip_id, ana, 777).status_code == 200
        assert live.receive_json() == {"type": "budget_status", "trip_id": trip_id, "member_count": 3, "set_count": 1}
        assert client.get(url, headers=ana).json()["max_amount"] == 777
        assert client.get(url, headers=bogdan).json()["max_amount"] is None
        assert client.get(f"{url}/status", headers=cristi).json()["range"] is None


def test_budget_status_event_carries_only_counts(client, make_group):
    trip, (ana, bogdan, cristi) = make_group("Ana", "Bogdan", "Cristi")

    with client.websocket_connect(f"/trips/{trip['id']}/live?token={_token(ana)}") as live:
        for headers, amount, set_count in ((bogdan, 1234.56, 1), (cristi, 2500, 2), (ana, 777, 3), (bogdan, 800, 3)):
            _put(client, trip["id"], headers, amount)
            event = live.receive_json()
            # Even with a range to show (3 budgets) and after a change, the event has counts only.
            assert event == {"type": "budget_status", "trip_id": trip["id"], "set_count": set_count, "member_count": 3}


def test_non_members_get_404(client, make_group, make_guest):
    trip, (ana, *_) = make_group("Ana", "Bogdan", "Cristi")
    outsider = make_guest("Eve")
    budget_url = f"/trips/{trip['id']}/budget"

    for response in (
        client.put(budget_url, json={"max_amount": 500}, headers=outsider),
        client.get(budget_url, headers=outsider),
        client.get(f"{budget_url}/status", headers=outsider),
        client.get("/trips/999999/budget/status", headers=ana),
    ):
        assert response.status_code == 404
        assert response.json()["detail"] == "trip_not_found"

    assert client.get(f"{budget_url}/status", headers=ana).json()["set_count"] == 0


def test_invalid_amounts_are_rejected(client, make_group):
    trip, (ana, *_) = make_group("Ana", "Bogdan", "Cristi")

    for amount in (0, -5, 0.004, 1_000_000.01, 5_000_000, "abc", "900", True, None, [900]):
        response = _put(client, trip["id"], ana, amount)
        assert response.status_code == 422, (amount, response.text)

    assert client.get(f"/trips/{trip['id']}/budget", headers=ana).json()["max_amount"] is None


def test_amounts_are_kept_in_lei_with_two_decimals(client, make_group):
    trip, (ana, *_) = make_group("Ana", "Bogdan", "Cristi")
    assert _put(client, trip["id"], ana, 1234.567).json()["max_amount"] == 1234.57
    assert _put(client, trip["id"], ana, 1_000_000).json()["max_amount"] == 1_000_000


def test_updating_your_budget_replaces_it(client, make_group, run_db):
    trip, (ana, bogdan, _) = make_group("Ana", "Bogdan", "Cristi")
    _put(client, trip["id"], bogdan, 600)

    assert _put(client, trip["id"], ana, 900).status_code == 200
    assert _put(client, trip["id"], ana, 1250.5).json() == {"max_amount": 1250.5, "currency": "RON"}

    assert client.get(f"/trips/{trip['id']}/budget", headers=ana).json() == {"max_amount": 1250.5, "currency": "RON"}
    assert client.get(f"/trips/{trip['id']}/budget", headers=bogdan).json() == {"max_amount": 600.0, "currency": "RON"}
    assert client.get(f"/trips/{trip['id']}/budget/status", headers=ana).json()["set_count"] == 2
    rows = run_db(lambda s: s.scalar(select(func.count()).select_from(Budget).where(Budget.trip_id == trip["id"])))
    assert rows == 2
