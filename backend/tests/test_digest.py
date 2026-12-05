"""GET /trips/{id}/digest and POST /trips/{id}/seen: "What you missed" (brief §4 module 10, §8, §11)."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import update

from app import digest_text
from app.digest_text import NOTHING_NEW
from app.models import FeedItem, Poll, PollOption, TripMember, Vote


@pytest.fixture(autouse=True)
def fixed_rate_and_empty_cache(client, monkeypatch):
    monkeypatch.setattr(client.app.state.settings, "eur_to_ron", 5.0)
    digest_text._cache.clear()


def digest(client, trip, headers, **params) -> dict:
    response = client.get(f"/trips/{trip['id']}/digest", headers=headers, params=params)
    assert response.status_code == 200, response.text
    return response.json()


def away_since(run_db, trip_id: int, user: int, days: float) -> None:
    """The member last opened the trip `days` ago."""

    async def move(session):
        await session.execute(
            update(TripMember)
            .where(TripMember.trip_id == trip_id, TripMember.user_id == user)
            .values(last_seen_at=datetime.now(UTC) - timedelta(days=days))
        )
        await session.commit()

    run_db(move)


def joined_days_ago(run_db, trip_id: int, days: float) -> None:
    """Everyone now in the trip joined `days` ago."""

    async def move(session):
        await session.execute(
            update(TripMember)
            .where(TripMember.trip_id == trip_id)
            .values(created_at=datetime.now(UTC) - timedelta(days=days))
        )
        await session.commit()

    run_db(move)


def add_poll(
    run_db,
    trip_id: int,
    created_by: int,
    question: str,
    labels: list[str],
    *,
    status: str = "open",
    winner: str | None = None,
    deadline: datetime | None = None,
    anonymous: bool = False,
    votes: dict[int, str] | None = None,
) -> int:
    """A poll inserted directly (the polls endpoints belong to another feature). votes: {user_id: label}."""

    async def insert(session):
        poll = Poll(
            trip_id=trip_id,
            question=question,
            kind="activity",
            is_anonymous=anonymous,
            deadline=deadline or datetime.now(UTC) + timedelta(days=1),
            status=status,
            created_by=created_by,
            closed_at=datetime.now(UTC) if status == "closed" else None,
        )
        session.add(poll)
        await session.flush()
        options = {label: PollOption(poll_id=poll.id, label=label) for label in labels}
        session.add_all(options.values())
        await session.flush()
        if winner:
            poll.winning_option_id = options[winner].id
        for voter, label in (votes or {}).items():
            session.add(Vote(poll_id=poll.id, user_id=voter, option_id=options[label].id))
        await session.commit()
        return poll.id

    return run_db(insert)


def add_clip(run_db, trip_id: int, added_by: int | None) -> None:
    async def insert(session):
        session.add(
            FeedItem(
                trip_id=trip_id,
                destination_key="vienna",
                url="https://www.tiktok.com/@wien/video/7300000000000000001",
                video_id="7300000000000000001",
                added_by=added_by,
            )
        )
        await session.commit()

    run_db(insert)


def say(client, trip, headers, text: str) -> None:
    response = client.post(f"/trips/{trip['id']}/messages", json={"text": text}, headers=headers)
    assert response.status_code == 201, response.text


def plan(client, trip, headers, **item) -> None:
    response = client.post(f"/trips/{trip['id']}/itinerary", json=item, headers=headers)
    assert response.status_code == 201, response.text


def spend(client, trip, headers, **body) -> None:
    response = client.post(f"/trips/{trip['id']}/expenses", json={"description": "Dinner"} | body, headers=headers)
    assert response.status_code == 201, response.text


def test_only_members_get_a_digest(client, make_group, make_guest):
    trip, _ = make_group("Ana", "Bogdan")
    stranger = make_guest("Dan")

    assert client.get(f"/trips/{trip['id']}/digest", headers=stranger).status_code == 404
    assert client.post(f"/trips/{trip['id']}/seen", headers=stranger).status_code == 404
    assert client.get(f"/trips/{trip['id']}/digest").status_code == 401


def test_nothing_new_right_after_joining(client, make_group):
    trip, (_, bogdan) = make_group("Ana", "Bogdan")

    data = digest(client, trip, bogdan)

    assert data["has_news"] is False
    assert data["lines"] == [NOTHING_NEW]
    assert data["generated_by"] == "rules"
    assert (data["decisions"], data["open_polls"], data["tomorrow"]) == ([], [], None)
    assert data["money"] == {"owe": 0, "owed_to_you": 0}
    assert data["counts"] == {
        "new_messages": 0,
        "new_feed_items": 0,
        "new_itinerary_items": 0,
        "new_members": 0,
        "new_expenses": 0,
    }


def test_the_member_away_for_three_days_gets_the_summary(client, make_group, make_guest, user_id, run_db):
    trip, (ana, bogdan, cristi) = make_group("Ana", "Bogdan", "Cristi")
    a, b, c = user_id(ana), user_id(bogdan), user_id(cristi)
    joined_days_ago(run_db, trip["id"], days=4)
    away_since(run_db, trip["id"], c, days=3)
    dana = make_guest("Dana")
    assert client.post("/trips/join", json={"invite_code": trip["invite_code"]}, headers=dana).status_code == 200

    say(client, trip, ana, "Found a great museum")
    say(client, trip, bogdan, "Let's go to the Albertina!")
    say(client, trip, cristi, "I am here")  # your own message isn't news
    add_clip(run_db, trip["id"], a)
    add_clip(run_db, trip["id"], c)  # your own clip isn't news
    plan(client, trip, ana, title="Schönbrunn Christmas market", day="2026-12-19", start_time="10:00")
    spend(client, trip, ana, amount=240)  # 60 lei each
    museum = add_poll(run_db, trip["id"], a, "Which museum do we visit?", ["Albertina", "Belvedere"], status="closed", winner="Albertina")
    tie = add_poll(run_db, trip["id"], a, "Shall we go to the opera?", ["Yes", "No"], status="closed")
    waiting = add_poll(run_db, trip["id"], b, "Where do we eat on Saturday?", ["Figlmüller", "Naschmarkt"])
    add_poll(run_db, trip["id"], b, "Skating?", ["Yes", "No"], votes={c: "Yes"})  # you already voted
    add_poll(run_db, trip["id"], b, "Expired", ["Yes", "No"], deadline=datetime.now(UTC) - timedelta(minutes=1))

    data = digest(client, trip, cristi)

    assert data["has_news"] is True
    assert data["generated_by"] == "rules"  # no LLM in tests
    assert [(d["poll_id"], d["question"], d["winner_label"]) for d in data["decisions"]] == [
        (museum, "Which museum do we visit?", "Albertina"),
        (tie, "Shall we go to the opera?", None),
    ]
    assert all(d["closed_at"] for d in data["decisions"])
    assert [(p["poll_id"], p["question"]) for p in data["open_polls"]] == [(waiting, "Where do we eat on Saturday?")]
    assert data["money"] == {"owe": 60, "owed_to_you": 0}
    assert data["counts"] == {
        "new_messages": 2,
        "new_feed_items": 1,
        "new_itinerary_items": 1,
        "new_members": 1,  # Dana joined after Cristi's last visit
        "new_expenses": 1,
    }
    assert 3 <= len(data["lines"]) <= 5
    text = " ".join(data["lines"])
    for fact in ("Albertina", "\"Where do we eat on Saturday?\"", "you owe 60 lei", "2 new messages", "Dana joined"):
        assert fact in text, (fact, data["lines"])


def test_your_own_activity_is_not_news(client, make_group, user_id, run_db):
    trip, (ana, bogdan) = make_group("Ana", "Bogdan")
    a = user_id(ana)
    assert client.post(f"/trips/{trip['id']}/seen", headers=ana).status_code == 204  # Bogdan's joining is old news
    say(client, trip, ana, "Hello")
    spend(client, trip, ana, amount=100)  # Ana paid: Bogdan owes her 50
    add_clip(run_db, trip["id"], a)
    add_poll(run_db, trip["id"], a, "What do we visit?", ["A", "B"])  # her own poll: waiting for her vote, but not news

    data = digest(client, trip, ana)

    assert data["has_news"] is False
    assert data["lines"] == [NOTHING_NEW]
    assert data["money"] == {"owe": 0, "owed_to_you": 50}
    assert [p["question"] for p in data["open_polls"]] == ["What do we visit?"]  # still shown as data


def test_got_it_marks_everything_seen(client, make_group):
    trip, (ana, bogdan) = make_group("Ana", "Bogdan")
    say(client, trip, ana, "Did you see what we voted?")
    assert digest(client, trip, bogdan)["has_news"] is True
    assert digest(client, trip, bogdan)["has_news"] is True  # reading the digest doesn't mark it seen

    response = client.post(f"/trips/{trip['id']}/seen", headers=bogdan)

    assert response.status_code == 204
    seen = digest(client, trip, bogdan)
    assert (seen["has_news"], seen["lines"]) == (False, [NOTHING_NEW])
    say(client, trip, ana, "One more message")
    later = digest(client, trip, bogdan)
    assert later["has_news"] is True
    assert later["counts"]["new_messages"] == 1
    assert datetime.fromisoformat(later["since"]) > datetime.fromisoformat(seen["since"]) - timedelta(seconds=1)


def test_tomorrow_follows_the_today_parameter(client, make_group):
    trip, (ana, bogdan) = make_group("Ana", "Bogdan")
    plan(client, trip, ana, title="Dinner at Figlmüller", day="2026-12-19", start_time="19:30", place_name="Figlmüller")
    plan(client, trip, ana, title="Christmas market", day="2026-12-19", start_time="10:00")
    plan(client, trip, ana, title="Walk", day="2026-12-19")
    plan(client, trip, ana, title="Another day", day="2026-12-20")

    data = digest(client, trip, bogdan, today="2026-12-18")

    assert data["tomorrow"] == {
        "day": "2026-12-19",
        "items": [
            {"title": "Christmas market", "start_time": "10:00", "place_name": None},
            {"title": "Dinner at Figlmüller", "start_time": "19:30", "place_name": "Figlmüller"},
            {"title": "Walk", "start_time": None, "place_name": None},
        ],
    }
    assert any(line.startswith("Tomorrow, 19 Dec: Christmas market at 10:00") for line in data["lines"])
    assert digest(client, trip, bogdan, today="2026-12-22")["tomorrow"] is None
    assert client.get(f"/trips/{trip['id']}/digest", params={"today": "yesterday"}, headers=bogdan).status_code == 422


def test_euro_debts_are_in_lei(client, make_group, user_id):
    trip, (ana, bogdan) = make_group("Ana", "Bogdan")
    spend(client, trip, ana, amount=20, currency="EUR", participants=[user_id(bogdan)])

    assert digest(client, trip, bogdan)["money"] == {"owe": 100, "owed_to_you": 0}


def test_no_budget_and_no_voter_ever_leaves_the_server(client, make_group, user_id, run_db, monkeypatch):
    """Brief §8, §11: neither the response nor the LLM prompt carries budgets, who voted what or who hasn't voted."""
    trip, (ana, bogdan, cristi) = make_group("Ana", "Bogdan", "Cristi")
    a, b, c = user_id(ana), user_id(bogdan), user_id(cristi)
    for headers, amount in ((ana, 4321), (bogdan, 8765), (cristi, 1234)):
        assert client.put(f"/trips/{trip['id']}/budget", json={"max_amount": amount}, headers=headers).status_code == 200
    add_poll(run_db, trip["id"], a, "Hotel?", ["Ibis", "Motel One"], status="closed", winner="Ibis", anonymous=True, votes={a: "Ibis", b: "Ibis"})
    add_poll(run_db, trip["id"], a, "Opera?", ["Yes", "No"], anonymous=True, votes={b: "No"})

    prompts: list[str] = []

    async def fake_llm(_settings, prompt, *, system=None, **_kwargs):
        prompts.append((system or "") + prompt)
        return None  # then the rules write the text

    monkeypatch.setattr(digest_text, "generate_text", fake_llm)
    response = client.get(f"/trips/{trip['id']}/digest", headers=cristi)

    assert response.status_code == 200
    assert len(prompts) == 1
    for leak in ("4321", "8765", "1234", "4.321", "8.765", "1.234", "Bogdan", "Ana"):
        assert leak not in response.text, leak
        assert leak not in prompts[0], leak
    assert response.json()["decisions"][0]["winner_label"] == "Ibis"


def test_the_llm_writes_the_lines_when_it_answers_well(client, make_group, monkeypatch):
    trip, (ana, bogdan) = make_group("Ana", "Bogdan")
    say(client, trip, ana, "Hello!")
    calls: list[str] = []

    async def fake_llm(_settings, prompt, *, system=None, **_kwargs):
        calls.append(prompt)
        return "- Ana wrote in the chat.\n\n2. You owe nothing.\n* Everything is calm. *"

    monkeypatch.setattr(digest_text, "generate_text", fake_llm)
    first = digest(client, trip, bogdan)
    second = digest(client, trip, bogdan)

    assert first["generated_by"] == "llm"
    assert first["lines"] == ["Ana wrote in the chat.", "You owe nothing.", "Everything is calm."]
    assert second["lines"] == first["lines"]
    assert len(calls) == 1  # the same facts reuse the text
    assert '"new_chat_messages": 1' in calls[0]


def test_a_bad_llm_answer_falls_back_to_the_rules(client, make_group, monkeypatch):
    trip, (ana, bogdan) = make_group("Ana", "Bogdan")
    say(client, trip, ana, "Hello!")

    async def rambling(*_args, **_kwargs):
        return "\n".join(f"Sentence {n}." for n in range(9))

    monkeypatch.setattr(digest_text, "generate_text", rambling)
    data = digest(client, trip, bogdan)

    assert data["generated_by"] == "rules"
    assert data["lines"] == ["While you were away: 1 new message in the chat."]


def test_no_llm_call_when_there_is_nothing_new(client, make_group, monkeypatch):
    trip, (_, bogdan) = make_group("Ana", "Bogdan")

    async def boom(*_args, **_kwargs):
        raise AssertionError("no LLM call for an empty digest")

    monkeypatch.setattr(digest_text, "generate_text", boom)
    assert digest(client, trip, bogdan)["lines"] == [NOTHING_NEW]
