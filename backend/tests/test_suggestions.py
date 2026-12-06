import asyncio
import json
from decimal import Decimal
from types import SimpleNamespace

import pytest

from app import llm
from app.routers import suggestions as suggestions_router
from app.models import FeedItem, FeedReaction
from app.suggestion_data import VIENNA, curated_suggestions, nights_label
from app.suggestion_filter import MAX_SUGGESTIONS, Suggestion, fit_budget, mentions_amount

BUDGETS = (2000, 760, 1500)  # the cap is 760: "under 800 lei/person"
CAP = Decimal(760)


def _set_budgets(client, trip_id, members, amounts):
    for headers, amount in zip(members, amounts):
        response = client.put(f"/trips/{trip_id}/budget", json={"max_amount": amount}, headers=headers)
        assert response.status_code == 200, response.text


def _suggest(client, trip_id, headers, category="all"):
    response = client.post(f"/trips/{trip_id}/suggestions", json={"category": category}, headers=headers)
    assert response.status_code == 200, response.text
    return response


def _assert_private(response, amounts=BUDGETS):
    """No budget (the cap is one of them) appears anywhere in the response."""
    for amount in amounts:
        assert not mentions_amount(response.text, Decimal(amount)), f"{amount} leaked: {response.text}"


@pytest.fixture
def ready_trip(client, make_group):
    trip, members = make_group("Ana", "Bogdan", "Cristi", "Dana")
    _set_budgets(client, trip["id"], members, BUDGETS)
    return trip, members


def _use_llm(client, monkeypatch, answer):
    """Turns the LLM on for this app and fakes Gemini: `answer(prompt)` returns the JSON text it sends back."""
    client.app.state.settings = client.app.state.settings.model_copy(
        update={"network_enabled": True, "gemini_api_key": "key", "gemini_model": "model"}
    )
    prompts = []

    async def fake(_settings, prompt, config):
        prompts.append((prompt, config.get("system_instruction") or "", config))
        return SimpleNamespace(parsed=None, text=answer(prompt))

    monkeypatch.setattr(llm, "_generate", fake)
    return prompts


def test_nothing_until_three_budgets_are_set(client, make_group):
    trip, members = make_group("Ana", "Bogdan", "Cristi", "Dana")
    _set_budgets(client, trip["id"], members[:2], BUDGETS[:2])
    response = _suggest(client, trip["id"], members[3])
    assert response.json() == {
        "ready": False, "budgets_set": 2, "members": 4, "range_label": None, "generated_by": "none", "suggestions": []
    }


def test_curated_vienna_fits_the_cap_and_reveals_no_budget(client, ready_trip):
    trip, members = ready_trip
    response = _suggest(client, trip["id"], members[3])  # Dana set no budget; she still sees what fits
    data = response.json()
    assert (data["ready"], data["budgets_set"], data["members"]) == (True, 3, 4)
    assert data["range_label"] == "under 800 lei/person"
    assert data["generated_by"] == "curated"
    prices = [s["price_estimate_ron"] for s in data["suggestions"]]
    assert 0 < len(prices) <= MAX_SUGGESTIONS
    assert all(price < CAP for price in prices)
    assert prices == sorted(prices)
    assert {s["category"] for s in data["suggestions"]} == {"stay", "activity", "food"}
    assert all(s["confidence"] == 0.6 and s["price_note"].startswith("estimate") for s in data["suggestions"])
    _assert_private(response)


def test_category_filter_and_stays_priced_for_every_night(client, ready_trip):
    trip, members = ready_trip
    for category in ("stay", "activity", "food"):
        suggestions = _suggest(client, trip["id"], members[0], category).json()["suggestions"]
        assert suggestions and {s["category"] for s in suggestions} == {category}
        assert all(s["price_estimate_ron"] < CAP for s in suggestions)
    stays = _suggest(client, trip["id"], members[0], "stay").json()["suggestions"]
    # 19–22 December: 3 nights. The 70 €/night hotel (1,050 lei) doesn't fit everyone.
    assert [s["title"] for s in stays] == [
        "a&o Wien Hauptbahnhof (hostel)", "Wombat's City Hostel – The Naschmarkt", "MEININGER Hotel Wien Downtown Sissi"
    ]
    assert stays[0]["price_estimate_ron"] == 450 and stays[0]["price_note"] == "estimate, per person, 3 nights"


def test_a_higher_cap_lets_more_stays_in(client, make_group):
    trip, members = make_group("Ana", "Bogdan", "Cristi")
    _set_budgets(client, trip["id"], members, (3000, 2500, 1300))
    stays = _suggest(client, trip["id"], members[0], "stay").json()["suggestions"]
    assert [s["price_estimate_ron"] for s in stays] == [450, 570, 675, 1050, 1125]  # not the 4,500 lei Sacher


def test_unknown_category_is_rejected_and_body_is_optional(client, ready_trip):
    trip, members = ready_trip
    bad = client.post(f"/trips/{trip['id']}/suggestions", json={"category": "spa"}, headers=members[0])
    assert bad.status_code == 422
    no_body = client.post(f"/trips/{trip['id']}/suggestions", headers=members[0])
    assert no_body.status_code == 200 and no_body.json()["ready"] is True


def test_other_destinations_without_llm_get_nothing(client, make_group):
    trip, members = make_group("Ana", "Bogdan", "Cristi", destination="Lisbon")
    _set_budgets(client, trip["id"], members, BUDGETS)
    data = _suggest(client, trip["id"], members[0]).json()
    assert (data["ready"], data["generated_by"], data["suggestions"]) == (True, "none", [])
    assert data["range_label"] == "under 800 lei/person"


def test_non_members_get_404(client, ready_trip, make_guest):
    trip, _ = ready_trip
    response = client.post(f"/trips/{trip['id']}/suggestions", json={"category": "all"}, headers=make_guest("Eva"))
    assert response.status_code == 404
    assert response.json() == {"detail": "trip_not_found"}


def _item(title, category, price, description="A lovely place.", **extra):
    return {
        "title": title, "category": category, "price_estimate_ron": price, "price_note": "estimate, per person",
        "description": description, "place_name": title, "confidence": 0.8,
    } | extra


def test_llm_answers_are_cut_to_the_cap_by_code(client, ready_trip, monkeypatch, user_id, run_db):
    trip, members = ready_trip
    member_ids = [user_id(headers) for headers in members]

    async def liked_clips(session):
        clip = FeedItem(
            trip_id=trip["id"], destination_key="vienna", url="https://www.tiktok.com/@a/video/1", platform="tiktok",
            video_id="1", place_name="Café Central", category="food",
        )
        session.add(clip)
        await session.flush()
        session.add_all(FeedReaction(feed_item_id=clip.id, user_id=uid, value=1) for uid in member_ids[:3])
        await session.commit()

    run_db(liked_clips)
    answer = {"suggestions": [
        _item("Hotel Imperial", "stay", 9000),  # above the cap
        _item("Hostel without a price", "stay", None),  # no price
        _item("The Cheap Guesthouse", "stay", 600, description="Perfect for your budget of 760 lei."),  # names the cap
        _item("Spa Therme Wien", "wellness", 200),  # not a category we know
        _item("Café Central", "food", 100),
        _item("café central", "food", 90),  # same place twice
        _item("Riesenrad", "activity", 75.4),
        _item("Hostel Ruthensteiner", "stay", 540),
        _item("Just under the cap", "activity", 759.6),
    ]}
    prompts = _use_llm(client, monkeypatch, lambda _prompt: json.dumps(answer))

    response = _suggest(client, trip["id"], members[0])
    data = response.json()
    assert data["generated_by"] == "llm"
    assert [(s["title"], s["price_estimate_ron"]) for s in data["suggestions"]] == [
        ("Riesenrad", 75), ("café central", 90), ("Hostel Ruthensteiner", 540)
    ]
    _assert_private(response)

    prompt, system, _config = prompts[0]
    assert "Vienna" in prompt and "3 nights" in prompt and "4 people" in prompt
    assert "760 lei" in prompt  # the group's aggregate cap is allowed in the prompt (brief §11)
    assert not mentions_amount(prompt + system, Decimal(2000)) and not mentions_amount(prompt + system, Decimal(1500))
    assert "Café Central (food): +3" in prompt and "food +3" in prompt
    assert "Ana" not in prompt and "Bogdan" not in prompt  # nothing about who reacted

    only_food = _suggest(client, trip["id"], members[0], "food").json()["suggestions"]
    assert [s["title"] for s in only_food] == ["café central"]


def test_llm_failure_falls_back_to_curated(client, ready_trip, monkeypatch):
    trip, members = ready_trip
    _use_llm(client, monkeypatch, lambda _prompt: "not json")
    data = _suggest(client, trip["id"], members[0], "stay").json()
    assert data["generated_by"] == "curated" and len(data["suggestions"]) == 3


def test_the_llm_gets_a_short_timeout_and_all_asks_for_fewer(client, ready_trip, monkeypatch):
    trip, members = ready_trip
    prompts = _use_llm(client, monkeypatch, lambda _prompt: "not json")
    _suggest(client, trip["id"], members[0], "all")
    _suggest(client, trip["id"], members[0], "stay")
    assert suggestions_router.TIMEOUT_MS == 8_000 < llm.TIMEOUT_MS
    # The LLM helper may try several models per request: every attempt keeps the short timeout.
    assert all(config["http_options"] == {"timeout": 10_000} for _prompt, _system, config in prompts)
    assert "up to 9 options" in prompts[0][0] and "up to 12 options" in prompts[-1][0]


def test_a_slow_llm_falls_back_to_curated(client, ready_trip, monkeypatch):
    trip, members = ready_trip
    _use_llm(client, monkeypatch, lambda _prompt: "{}")

    async def slow(*_args):
        await asyncio.sleep(30)

    monkeypatch.setattr(llm, "_generate", slow)
    monkeypatch.setattr(suggestions_router, "TIMEOUT_MS", 10)  # the hard limit is this + 1 s
    data = _suggest(client, trip["id"], members[0], "stay").json()
    assert data["generated_by"] == "curated" and len(data["suggestions"]) == 3


def test_fit_budget_balances_categories_for_all():
    def s(n, category, price):
        return Suggestion(id=str(n), title=f"t{n}", category=category, price_estimate_ron=price, price_note="estimate",
                          description="d", place_name=None, confidence=0.6)

    cheap_food = [s(i, "food", 10 + i) for i in range(10)]
    picked = fit_budget([*cheap_food, s(100, "stay", 500), s(101, "activity", 50)], Decimal(600), "all")
    assert len(picked) == MAX_SUGGESTIONS
    assert {p.category for p in picked} == {"food", "stay", "activity"}
    assert [p.price_estimate_ron for p in picked] == sorted(p.price_estimate_ron for p in picked)


def test_curated_prices_follow_the_rate_and_nights():
    by_id = {s.id: s for s in curated_suggestions("vienna", 2, eur_to_ron=4.97)}
    assert len([p for p in VIENNA if p.category == "stay"]) == 6
    assert len([p for p in VIENNA if p.category == "activity"]) == 8
    assert len([p for p in VIENNA if p.category == "food"]) == 6
    assert by_id["vienna-aando-hbf"].price_estimate_ron == 300  # 30 € × 2 nights × 4.97 = 298.2 → 300
    assert by_id["vienna-aando-hbf"].price_note == "estimate, per person, 2 nights"
    assert by_id["vienna-bitzinger"].price_estimate_ron == 35
    assert curated_suggestions("lisbon", 3, 5.0) is None
    assert [nights_label(n) for n in (1, 3, 20)] == ["1 night", "3 nights", "20 nights"]


def test_mentions_amount():
    assert mentions_amount("the budget of 760 lei", Decimal(760))
    assert mentions_amount("760.00", Decimal(760))
    assert mentions_amount("1.250 lei", Decimal(1250)) and mentions_amount("1,250", Decimal(1250))
    assert not mentions_amount("1760 lei", Decimal(760))
    assert not mentions_amount("7600", Decimal(760))
    assert not mentions_amount("760.000", Decimal(760))
    assert not mentions_amount("code A760B", Decimal(760))
