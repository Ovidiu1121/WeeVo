from decimal import Decimal
from urllib.parse import parse_qs, urlparse

from app.suggestion_filter import mentions_amount

BUDGETS = (2000, 760, 1500)  # the cap is 760


def _set_budgets(client, trip_id, members, amounts):
    for headers, amount in zip(members, amounts):
        r = client.put(f"/trips/{trip_id}/budget", json={"max_amount": amount}, headers=headers)
        assert r.status_code == 200, r.text


def _offers(client, trip_id, headers):
    r = client.get(f"/trips/{trip_id}/offers", headers=headers)
    assert r.status_code == 200, r.text
    return r


def _by_kind(response):
    return {s["kind"]: s["offers"] for s in response.json()["sections"]}


def test_vienna_catalogue_before_budgets(client, make_group):
    trip, members = make_group("Ana", "Bogdan", "Cristi")
    r = _offers(client, trip["id"], members[0])
    data = r.json()
    assert data["ready"] is False and data["range_label"] is None
    assert [s["title"] for s in data["sections"]] == ["Hotels", "Activities", "Travel insurance"]
    kinds = _by_kind(r)
    assert 4 <= len(kinds["stay"]) <= 5 and 5 <= len(kinds["activity"]) <= 6
    for offers in kinds.values():
        for o in offers:
            assert o["partner_label"] == "Partner"
            assert o["fits_group"] is None and o["fits_you"] is None
    assert any(o["reservation_required"] for o in kinds["activity"])
    assert any(not o["reservation_required"] for o in kinds["activity"])
    hotel = kinds["stay"][0]
    assert hotel["partner"] == "Booking.com" and hotel["price_note"] == "estimate, per person, 3 nights"
    query = parse_qs(urlparse(hotel["url"]).query)
    assert query["checkin"] == ["2026-12-19"] and query["checkout"] == ["2026-12-22"]
    assert query["group_adults"] == ["3"] and "Vienna" in query["ss"][0]
    insurance = kinds["insurance"][0]
    assert insurance["partner"] == "Allianz-Tiriac" and insurance["url"] == "https://www.allianztiriac.ro"
    assert "4 days" in insurance["title"]
    assert [(o["title"].rsplit("(", 1)[1], o["price_ron"]) for o in kinds["insurance"]] == [("Classic)", 30), ("Plus)", 70)]


def test_fits_everyone_and_private_fits_you(client, make_group):
    trip, members = make_group("Ana", "Bogdan", "Cristi", "Dana")
    _set_budgets(client, trip["id"], members, BUDGETS)
    r_dana = _offers(client, trip["id"], members[3])  # no budget of her own
    data = r_dana.json()
    assert data["ready"] is True and data["range_label"] == "under 800 lei/person"
    for amount in BUDGETS:
        assert not mentions_amount(r_dana.text, Decimal(amount))
    kinds = _by_kind(r_dana)
    priced = kinds["stay"] + kinds["activity"]
    assert any(o["fits_group"] for o in priced) and any(o["fits_group"] is False for o in priced)
    for o in priced:
        assert o["fits_group"] == (o["price_ron"] < 760)
        assert o["fits_you"] is None
    assert all(o["fits_group"] is None for o in kinds["insurance"])
    # Bogdan's own budget (760) and Ana's (2000) give different private badges
    ana = _by_kind(_offers(client, trip["id"], members[0]))["stay"]
    bogdan = _by_kind(_offers(client, trip["id"], members[1]))["stay"]
    assert [o["fits_you"] for o in ana] == [o["price_ron"] <= 2000 for o in ana]
    assert [o["fits_you"] for o in bogdan] == [o["price_ron"] <= 760 for o in bogdan]
    assert ana != bogdan


def test_other_destination_has_search_links_without_prices(client, make_group):
    trip, members = make_group("Ana", "Bogdan", "Cristi", destination="Budapest")
    kinds = _by_kind(_offers(client, trip["id"], members[0]))
    assert [o["partner"] for o in kinds["stay"] + kinds["activity"]] == ["Booking.com", "GetYourGuide"]
    for o in kinds["stay"] + kinds["activity"]:
        assert o["price_ron"] is None and o["price_note"] is None and o["partner_label"] == "Partner"
        assert o["fits_group"] is None
    assert "Budapest" in kinds["stay"][0]["url"] and kinds["insurance"]


def test_requires_membership(client, make_group, make_guest):
    trip, _ = make_group("Ana", "Bogdan", "Cristi")
    outsider = make_guest("Eve")
    assert client.get(f"/trips/{trip['id']}/offers", headers=outsider).status_code in (403, 404)
    assert client.get(f"/trips/{trip['id']}/offers").status_code in (401, 403)
