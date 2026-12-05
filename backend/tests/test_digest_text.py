"""The English words of "What you missed", without a database."""

from datetime import UTC, date, datetime
from decimal import Decimal

from app.digest_data import Counts, Decision, DigestFacts, MoneyOut, OpenPoll, Tomorrow, TomorrowItem
from app.digest_text import (
    NOTHING_NEW,
    build_prompt,
    clean_lines,
    count_phrase,
    deadline_phrase,
    lei,
    rule_lines,
)

NO_COUNTS = Counts(new_messages=0, new_feed_items=0, new_itinerary_items=0, new_members=0, new_expenses=0)


def facts(**overrides) -> DigestFacts:
    values = {
        "trip_name": "Vienna at Christmas",
        "destination": "Vienna",
        "since": datetime(2026, 12, 15, 9, 0, tzinfo=UTC),
        "decisions": [],
        "open_polls": [],
        "new_open_polls": 0,
        "money": MoneyOut(owe=Decimal(0), owed_to_you=Decimal(0)),
        "counts": NO_COUNTS,
        "new_member_names": [],
        "tomorrow": None,
    }
    return DigestFacts(**(values | overrides))


def test_counts_are_singular_only_for_one():
    assert count_phrase(1, "new message", "new messages") == "1 new message"
    assert count_phrase(3, "new message", "new messages") == "3 new messages"
    assert count_phrase(20, "poll", "polls") == "20 polls"
    assert count_phrase(0, "poll", "polls") == "0 polls"


def test_lei_are_written_the_english_way():
    assert lei(Decimal("1240.5")) == "1,240.50 lei"
    assert lei(Decimal("80")) == "80 lei"
    assert lei(Decimal("0.05")) == "0.05 lei"


def test_deadlines_in_trip_time():
    today = date(2026, 12, 18)
    assert deadline_phrase(datetime(2026, 12, 18, 16, 0, tzinfo=UTC), today) == "by today at 18:00"
    assert deadline_phrase(datetime(2026, 12, 18, 22, 30, tzinfo=UTC), today) == "by tomorrow at 00:30"
    assert deadline_phrase(datetime(2026, 12, 21, 8, 0, tzinfo=UTC), today) == "by 21 Dec at 10:00"


def test_open_poll_deadlines_count_from_the_digest_day_not_the_real_one():
    """The demo pretends it's 18 December: a poll closing on the 19th is "tomorrow" in every line, like "Tomorrow, 19 Dec"."""
    closes = datetime(2026, 12, 19, 16, 0, tzinfo=UTC)  # 18:00 in Bucharest
    one = [OpenPoll(poll_id=1, question="Opera?", deadline=closes)]
    two = one + [OpenPoll(poll_id=2, question="Skating?", deadline=datetime(2026, 12, 20, 16, tzinfo=UTC))]
    pretend = date(2026, 12, 18)
    single = rule_lines(facts(open_polls=one, new_open_polls=1, today=pretend))
    assert "The poll \"Opera?\" is waiting for your vote, by tomorrow at 18:00." in single
    several = rule_lines(facts(open_polls=two, new_open_polls=2, today=pretend))
    assert any("the first closes by tomorrow at 18:00" in line for line in several)
    assert '"closes": "by tomorrow at 18:00"' in build_prompt(facts(open_polls=one, new_open_polls=1, today=pretend))


def test_nothing_new_is_one_line():
    assert rule_lines(facts()) == [NOTHING_NEW]
    # Old debts and old open polls alone aren't news.
    old = facts(
        money=MoneyOut(owe=Decimal(80), owed_to_you=Decimal(0)),
        open_polls=[OpenPoll(poll_id=1, question="Opera?", deadline=datetime(2026, 12, 19, tzinfo=UTC))],
    )
    assert old.has_news is False
    assert rule_lines(old) == [NOTHING_NEW]


def test_most_important_first_and_never_more_than_five_lines():
    full = facts(
        decisions=[Decision(poll_id=1, question="Which museum?", winner_label="Albertina", closed_at=datetime.now(UTC))],
        open_polls=[
            OpenPoll(poll_id=2, question="Where do we eat?", deadline=datetime(2026, 12, 19, 16, tzinfo=UTC)),
            OpenPoll(poll_id=3, question="Skating?", deadline=datetime(2026, 12, 20, 16, tzinfo=UTC)),
        ],
        new_open_polls=2,
        money=MoneyOut(owe=Decimal(0), owed_to_you=Decimal("120.5")),
        counts=Counts(new_messages=25, new_feed_items=0, new_itinerary_items=1, new_members=2, new_expenses=0),
        new_member_names=["Dana", "Emil"],
        tomorrow=Tomorrow(
            day=date(2026, 12, 19),
            items=[
                TomorrowItem(title="Christmas market", start_time="10:00", place_name="Rathausplatz"),
                TomorrowItem(title="Dinner", start_time="19:00", place_name=None),
            ],
        ),
    )

    lines = rule_lines(full)

    assert lines[0] == "\"Which museum?\" was decided: Albertina won."
    assert lines[1].startswith("2 polls are waiting for your vote; the first closes by 19 Dec at 18:00: \"Where do we eat?\"")
    assert lines[2] == "The group owes you 120.50 lei."
    assert lines[3] == "Tomorrow, 19 Dec: Christmas market at 10:00 (Rathausplatz), plus 1 more activity."
    assert lines[4] == (
        "While you were away: 25 new messages in the chat and 1 new activity in the itinerary. Dana and Emil joined the trip."
    )


def test_a_tie_has_no_winner():
    tie = facts(decisions=[Decision(poll_id=1, question="Opera?", winner_label=None, closed_at=datetime.now(UTC))])
    assert rule_lines(tie) == ["The poll \"Opera?\" closed without a winner."]


def test_the_prompt_carries_only_the_facts_written_for_reading():
    prompt = build_prompt(facts(money=MoneyOut(owe=Decimal("1240.5"), owed_to_you=Decimal(0)), new_member_names=["Dana"]))
    assert '"you_owe_in_total": "1,240.50 lei"' in prompt
    assert '"people_who_joined": [\n  "Dana"\n ]' in prompt


def test_llm_lines_are_cleaned_or_refused():
    assert clean_lines("1. One.\n- Two.\n\n• Three.") == ["One.", "Two.", "Three."]
    assert clean_lines("**Bold.**") == ["Bold."]
    assert clean_lines("") is None
    assert clean_lines("\n".join(["Yes."] * 6)) is None
    assert clean_lines("x" * 301) is None
