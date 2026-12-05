"""Pure poll rules, and the Expo push sender the reminders use (no database)."""

import asyncio
import json
import logging
from datetime import UTC, datetime, timedelta

import httpx
import pytest

from app.config import Settings
from app.poll_rules import (
    CastVote,
    due_reminder,
    has_duplicate_labels,
    option_results,
    reminder_text,
    time_left_text,
    winning_option,
)
import app.push
from app.push import EXPO_PUSH_URL, send_push

START = datetime(2026, 12, 5, 18, 0, tzinfo=UTC)
DEADLINE = START + timedelta(minutes=100)


def at(minutes: float) -> datetime:
    return START + timedelta(minutes=minutes)


def test_reminders_are_due_at_50_75_and_90_percent_of_the_poll_time():
    assert due_reminder(START, DEADLINE, at(49.9), 0) is None
    assert due_reminder(START, DEADLINE, at(50), 0) == 1
    assert due_reminder(START, DEADLINE, at(74.9), 1) is None
    assert due_reminder(START, DEADLINE, at(75), 1) == 2
    assert due_reminder(START, DEADLINE, at(89.9), 2) is None
    assert due_reminder(START, DEADLINE, at(90), 2) == 3


def test_only_the_next_reminder_is_ever_due_and_never_more_than_three():
    assert due_reminder(START, DEADLINE, at(95), 0) == 1  # a late tick still sends them one at a time
    assert due_reminder(START, DEADLINE, at(95), 1) == 2
    assert due_reminder(START, DEADLINE, at(99), 3) is None
    assert due_reminder(START, DEADLINE, at(100), 0) is None  # at the deadline the poll closes instead
    assert due_reminder(START, START, START, 0) is None


@pytest.mark.parametrize(
    ("counts", "winner"),
    [
        ({1: 2, 2: 1}, 1),
        ({1: 0, 2: 1}, 2),
        ({1: 1, 2: 1}, None),  # tie
        ({1: 3, 2: 3, 3: 1}, None),  # tie for first place
        ({1: 0, 2: 0}, None),  # nobody voted
        ({}, None),
    ],
)
def test_the_most_voted_option_wins_and_a_tie_has_no_winner(counts, winner):
    assert winning_option(counts) == winner


VOTES = [CastVote(1, 10, "bogdan"), CastVote(2, 10, "Ana"), CastVote(3, 11, "Cristi")]


def test_a_public_poll_shows_totals_and_names_live():
    results = option_results([10, 11, 12], VOTES, is_anonymous=False, closed=False)
    assert results[10].votes == 2 and results[10].voters == ["Ana", "bogdan"]
    assert results[11].votes == 1 and results[11].voters == ["Cristi"]
    assert results[12].votes == 0 and results[12].voters == []


def test_an_open_anonymous_poll_shows_nothing_per_option():
    results = option_results([10, 11], VOTES, is_anonymous=True, closed=False)
    assert all(result.votes is None and result.voters is None for result in results.values())


def test_a_closed_anonymous_poll_shows_totals_but_never_names():
    results = option_results([10, 11], VOTES, is_anonymous=True, closed=True)
    assert [(results[10].votes, results[10].voters), (results[11].votes, results[11].voters)] == [(2, None), (1, None)]


def test_option_labels_must_differ_ignoring_case_and_spaces():
    assert has_duplicate_labels(["Da", "Nu", " da "])
    assert has_duplicate_labels(["Muzeul  Albertina", "muzeul albertina"])
    assert not has_duplicate_labels(["Da", "Nu", "Poate"])


@pytest.mark.parametrize(
    ("seconds", "text"),
    [
        (30, "mai puțin de un minut"),
        (89, "1 min"),
        (90, "2 min"),
        (45 * 60, "45 min"),
        (59.6 * 60, "1 h"),
        (3 * 3600, "3 h"),
        (23.6 * 3600, "1 zi"),
        (36 * 3600, "2 zile"),
        (19 * 86400, "19 zile"),
        (20 * 86400, "20 de zile"),
        (30 * 86400, "30 de zile"),
    ],
)
def test_time_left_reads_naturally_in_romanian(seconds, text):
    assert time_left_text(seconds) == text


def test_reminder_text_names_the_question_and_the_time_left():
    assert reminder_text("Mergem la Albertina?", 300) == ("Mai ai de votat", "„Mergem la Albertina?” se închide în 5 min.")


# Expo push (main's app/push.py, as the reminders use it) ---------------------------------------

TOKENS = ["ExponentPushToken[aaa]", "ExpoPushToken[bbb]"]


def run_push(monkeypatch, handler, tokens=TOKENS, enabled: bool = True) -> None:
    real_client = httpx.AsyncClient

    def mocked_client(**kwargs) -> httpx.AsyncClient:
        return real_client(transport=httpx.MockTransport(handler), **kwargs)

    monkeypatch.setattr(app.push.httpx, "AsyncClient", mocked_client)
    settings = Settings(push_enabled=enabled, network_enabled=True)
    asyncio.run(send_push(settings, tokens, title="Mai ai de votat", body="b", data={"pollId": 1}))
    monkeypatch.setattr(app.push.httpx, "AsyncClient", real_client)


def test_push_sends_one_message_per_valid_token(monkeypatch):
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, json={"data": [{"status": "ok", "id": "x"}, {"status": "ok", "id": "y"}]})

    run_push(monkeypatch, handler, tokens=[*TOKENS, "not-a-push-token"])
    assert len(requests) == 1
    assert str(requests[0].url) == EXPO_PUSH_URL
    sent = json.loads(requests[0].content)
    assert [message["to"] for message in sent] == TOKENS  # junk dropped
    assert sent[0] | {"to": None} == {
        "to": None,
        "title": "Mai ai de votat",
        "body": "b",
        "data": {"pollId": 1},
        "sound": "default",
        "priority": "high",
    }


def test_push_does_nothing_when_disabled_or_without_tokens(monkeypatch):
    def handler(request: httpx.Request) -> httpx.Response:
        raise AssertionError("no request expected")

    run_push(monkeypatch, handler, enabled=False)
    run_push(monkeypatch, handler, tokens=[])
    run_push(monkeypatch, handler, tokens=["not-a-push-token"])


def test_push_failures_are_logged_and_never_raised(monkeypatch, caplog):
    def server_error(request: httpx.Request) -> httpx.Response:
        return httpx.Response(500, text="boom")

    def unreachable(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("no network", request=request)

    def rejected_ticket(request: httpx.Request) -> httpx.Response:
        error = {"status": "error", "message": "DeviceNotRegistered", "details": {"error": "DeviceNotRegistered"}}
        return httpx.Response(200, json={"data": [error, {"status": "ok", "id": "y"}]})

    with caplog.at_level(logging.WARNING, logger="app.push"):
        for handler in (server_error, unreachable, rejected_ticket):
            run_push(monkeypatch, handler)

    assert len(caplog.records) == 3
    assert "DeviceNotRegistered" in caplog.text
