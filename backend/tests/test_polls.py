"""Polls through the API: creation rules, voting, options, anonymity on every endpoint and live
event (the raw JSON is inspected), and the scheduler's reminders and automatic closing."""

import asyncio
from collections.abc import Callable, Iterator
from contextlib import ExitStack, contextmanager
from dataclasses import dataclass
import time
from datetime import UTC, datetime, timedelta, timezone

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import insert, select, update

import app.poll_jobs
from app.config import Settings
from app.main import create_app
from app.manage import truncate_all
from app.models import FeedItem, Poll
from app.poll_jobs import TickReport, poll_tick
from app.scheduler import stop_scheduler

POLL_KEYS = {
    "id", "trip_id", "question", "kind", "is_anonymous", "deadline", "status", "created_by_name", "created_at",
    "closed_at", "members", "voted_count", "not_voted_count", "my_option_id", "winning_option_id",
    "reminders_sent", "options",
}  # fmt: skip
OPTION_KEYS = {"id", "label", "price_estimate", "feed_item_id", "votes", "voters"}
RESULTS_KEYS = {
    "poll_id", "status", "is_anonymous", "members", "voted_count", "not_voted_count", "my_option_id",
    "winning_option_id", "options",
}  # fmt: skip
RESULT_OPTION_KEYS = {"id", "label", "votes", "voters"}
FOUR = ("Ana", "Bogdan", "Cristi", "Dana")
SENTINEL = {"type": "sentinel"}


# Helpers ----------------------------------------------------------------------------------------


@dataclass
class Group:
    trip_id: int
    headers: dict[str, dict[str, str]]
    ids: dict[str, int]

    def __getitem__(self, name: str) -> dict[str, str]:
        return self.headers[name]


def join_group(client: TestClient, make_guest, make_trip, names: tuple[str, ...], **trip: str) -> Group:
    headers = {names[0]: make_guest(names[0])}
    created = make_trip(headers[names[0]], **trip)
    for name in names[1:]:
        headers[name] = make_guest(name)
        joined = client.post("/trips/join", json={"invite_code": created["invite_code"]}, headers=headers[name])
        assert joined.status_code == 200, joined.text
    ids = {name: client.get("/me", headers=h).json()["id"] for name, h in headers.items()}
    return Group(created["id"], headers, ids)


@pytest.fixture
def group(client, make_guest, make_trip) -> Callable[..., Group]:
    """group("Ana", "Bogdan", ...): a trip created by the first name, joined by the others."""
    return lambda *names, **trip: join_group(client, make_guest, make_trip, names, **trip)


def in_minutes(minutes: float) -> str:
    return (datetime.now(UTC) + timedelta(minutes=minutes)).isoformat()


def poll_body(**overrides) -> dict:
    body = {
        "question": "Shall we go to Albertina?",
        "kind": "activity",
        "is_anonymous": True,
        "deadline": in_minutes(60),
        "options": [{"label": "Yes"}, {"label": "No"}],
    }
    return body | overrides


def create_poll(client: TestClient, group: Group, author: str = "Ana", **overrides) -> dict:
    response = client.post(f"/trips/{group.trip_id}/polls", json=poll_body(**overrides), headers=group[author])
    assert response.status_code == 201, response.text
    return response.json()


def option_id(poll: dict, label: str) -> int:
    return next(option["id"] for option in poll["options"] if option["label"] == label)


def vote(client: TestClient, group: Group, name: str, poll: dict, label: str):
    return client.post(f"/polls/{poll['id']}/vote", json={"option_id": option_id(poll, label)}, headers=group[name])


def read(client: TestClient, group: Group, name: str, poll: dict) -> dict:
    response = client.get(f"/polls/{poll['id']}", headers=group[name])
    assert response.status_code == 200, response.text
    return response.json()


def parse(value: str) -> datetime:
    return datetime.fromisoformat(value)


def share_of_time(poll: dict, share: float) -> datetime:
    """Just after `share` of the poll's time (created_at → deadline) has passed."""
    created, deadline = parse(poll["created_at"]), parse(poll["deadline"])
    return created + (deadline - created) * share + timedelta(milliseconds=1)


def tick(client: TestClient, now: datetime) -> TickReport:
    state = client.app.state
    return client.portal.call(poll_tick, state.sessionmaker, state.hub, state.settings, now)


def update_poll(client: TestClient, poll_id: int, **values) -> None:
    async def run() -> None:
        async with client.app.state.sessionmaker() as session:
            await session.execute(update(Poll).where(Poll.id == poll_id).values(**values))
            await session.commit()

    client.portal.call(run)


@contextmanager
def live(client: TestClient, group: Group, *names: str) -> Iterator[list]:
    """Open live connections for these members, in this order."""
    with ExitStack() as stack:
        yield [
            stack.enter_context(
                client.websocket_connect(
                    f"/trips/{group.trip_id}/live?token={group[name]['Authorization'].removeprefix('Bearer ')}"
                )
            )
            for name in names
        ]


def events_so_far(client: TestClient, group: Group, *sockets) -> list[list[dict]]:
    """Everything each socket received until now: a sentinel broadcast marks the end."""
    client.portal.call(client.app.state.hub.broadcast, group.trip_id, SENTINEL)
    received = []
    for socket in sockets:
        events = []
        while (event := socket.receive_json()) != SENTINEL:
            events.append(event)
        received.append(events)
    return received


def assert_shape(poll: dict) -> None:
    """Exactly the documented fields: nothing extra (like voter ids) can leak."""
    assert set(poll) == POLL_KEYS
    assert all(set(option) == OPTION_KEYS for option in poll["options"])


# Creating polls ---------------------------------------------------------------------------------


def test_a_new_poll_starts_open_with_nobody_voted(client, group):
    trip = group(*FOUR)
    poll = create_poll(
        client, trip, options=[{"label": "Yes", "price_estimate": 120.555}, {"label": "No", "price_estimate": None}]
    )
    assert_shape(poll)
    assert poll["trip_id"] == trip.trip_id
    assert (poll["question"], poll["kind"], poll["is_anonymous"], poll["status"]) == (
        "Shall we go to Albertina?", "activity", True, "open",
    )  # fmt: skip
    assert poll["created_by_name"] == "Ana"
    assert (poll["members"], poll["voted_count"], poll["not_voted_count"]) == (4, 0, 4)
    assert (poll["my_option_id"], poll["winning_option_id"], poll["closed_at"], poll["reminders_sent"]) == (None,) * 3 + (0,)
    assert [(o["label"], o["price_estimate"], o["votes"], o["voters"]) for o in poll["options"]] == [
        ("Yes", 120.56, None, None),
        ("No", None, None, None),
    ]
    assert abs((parse(poll["deadline"]) - parse(poll["created_at"])).total_seconds() - 3600) < 5
    assert poll["deadline"].endswith("Z") and poll["created_at"].endswith("Z")


def test_a_deadline_sent_with_any_offset_comes_back_in_utc(client, group):
    trip = group(*FOUR)
    local = (datetime.now(UTC) + timedelta(hours=1)).astimezone(timezone(timedelta(hours=2)))
    poll = create_poll(client, trip, deadline=local.isoformat())
    assert poll["deadline"] == read(client, trip, "Ana", poll)["deadline"]
    assert parse(poll["deadline"]) == local


def test_kind_and_anonymity_have_defaults(client, group):
    trip = group("Ana", "Bogdan")
    body = poll_body()
    del body["kind"], body["is_anonymous"]
    response = client.post(f"/trips/{trip.trip_id}/polls", json=body, headers=trip["Ana"])
    assert response.status_code == 201
    assert (response.json()["kind"], response.json()["is_anonymous"]) == ("other", False)


@pytest.mark.parametrize(
    "overrides",
    [
        {"question": "   "},
        {"question": "x" * 201},
        {"kind": "party"},
        {"options": [{"label": "Yes"}]},
        {"options": [{"label": f"Varianta {i}"} for i in range(11)]},
        {"options": [{"label": "Yes"}, {"label": "x" * 121}]},
        {"options": [{"label": "Yes"}, {"label": " "}]},
        {"options": [{"label": "Yes", "price_estimate": -1}, {"label": "No"}]},
        {"deadline": (datetime.now() + timedelta(hours=1)).isoformat()},  # no time zone
        {"deadline": "tomorrow"},
    ],
)
def test_malformed_polls_are_rejected(client, group, overrides):
    trip = group(*FOUR)
    response = client.post(f"/trips/{trip.trip_id}/polls", json=poll_body(**overrides), headers=trip["Ana"])
    assert response.status_code == 422


@pytest.mark.parametrize(
    ("minutes", "code"),
    [(0.5, "deadline_too_soon"), (-5, "deadline_too_soon"), (31 * 24 * 60, "deadline_too_far")],
)
def test_the_deadline_is_between_one_minute_and_thirty_days_ahead(client, group, minutes, code):
    trip = group(*FOUR)
    response = client.post(f"/trips/{trip.trip_id}/polls", json=poll_body(deadline=in_minutes(minutes)), headers=trip["Ana"])
    assert (response.status_code, response.json()["detail"]) == (422, code)
    for ok in (2, 29 * 24 * 60):
        assert create_poll(client, trip, deadline=in_minutes(ok))["status"] == "open"


def test_option_labels_must_differ_ignoring_case(client, group):
    trip = group(*FOUR)
    body = poll_body(options=[{"label": "Yes"}, {"label": "No"}, {"label": " yes "}])
    response = client.post(f"/trips/{trip.trip_id}/polls", json=body, headers=trip["Ana"])
    assert (response.status_code, response.json()["detail"]) == (422, "duplicate_option")


def test_an_anonymous_poll_needs_at_least_three_members(client, group):
    pair = group("Ana", "Bogdan")
    response = client.post(f"/trips/{pair.trip_id}/polls", json=poll_body(is_anonymous=True), headers=pair["Ana"])
    assert (response.status_code, response.json()["detail"]) == (422, "anonymous_needs_3_members")
    assert create_poll(client, pair, is_anonymous=False)["is_anonymous"] is False
    assert create_poll(client, group("Ana", "Bogdan", "Cristi"), is_anonymous=True)["is_anonymous"] is True


def test_an_option_can_point_at_a_clip_of_the_trip_or_of_its_destination(client, group):
    vienna = group(*FOUR, destination="Vienna")
    other_vienna = group("Ema", destination="Wien, Austria")
    bran = group("Felix", destination="Bran")

    async def add_clips() -> list[int]:
        async with client.app.state.sessionmaker() as session:
            ids = []
            for trip_id, key in [
                (vienna.trip_id, "vienna"),  # this trip's feed
                (None, "vienna"),  # collective feed only
                (other_vienna.trip_id, "vienna"),  # another group going to Vienna
                (bran.trip_id, "bran"),  # another destination
            ]:
                ids.append(
                    await session.scalar(
                        insert(FeedItem)
                        .values(trip_id=trip_id, destination_key=key, url="https://www.tiktok.com/@a/video/1", video_id="1")
                        .returning(FeedItem.id)
                    )
                )
            await session.commit()
            return ids

    own, collective, other_group, elsewhere = client.portal.call(add_clips)

    def with_clip(clip_id: int):
        options = [{"label": "Yes", "feed_item_id": clip_id, "price_estimate": 50}, {"label": "No"}]
        return client.post(f"/trips/{vienna.trip_id}/polls", json=poll_body(options=options), headers=vienna["Ana"])

    for clip_id in (own, collective, other_group):
        response = with_clip(clip_id)
        assert response.status_code == 201, response.text
        assert response.json()["options"][0]["feed_item_id"] == clip_id
    for clip_id in (elsewhere, 999_999):
        response = with_clip(clip_id)
        assert (response.status_code, response.json()["detail"]) == (422, "feed_item_not_found")

    poll = create_poll(client, vienna)
    added = client.post(f"/polls/{poll['id']}/options", json={"label": "Poate", "feed_item_id": elsewhere}, headers=vienna["Bogdan"])
    assert (added.status_code, added.json()["detail"]) == (422, "feed_item_not_found")


def test_outsiders_get_404_everywhere(client, group, make_guest):
    trip = group(*FOUR)
    poll = create_poll(client, trip)
    outsider = make_guest("Stranger")

    for method, path in [("post", f"/trips/{trip.trip_id}/polls"), ("get", f"/trips/{trip.trip_id}/polls")]:
        response = client.request(method, path, json=poll_body(), headers=outsider)
        assert (response.status_code, response.json()["detail"]) == (404, "trip_not_found")

    for poll_id in (poll["id"], 999_999):
        for method, path, body in [
            ("get", f"/polls/{poll_id}", None),
            ("get", f"/polls/{poll_id}/results", None),
            ("post", f"/polls/{poll_id}/options", {"label": "Poate"}),
            ("post", f"/polls/{poll_id}/vote", {"option_id": poll["options"][0]["id"]}),
        ]:
            response = client.request(method, path, json=body, headers=outsider)
            assert (response.status_code, response.json()["detail"]) == (404, "poll_not_found"), path


def test_open_polls_come_first_by_deadline_then_closed_ones_most_recent_first(client, group):
    trip = group(*FOUR)
    in_2h, in_1h, in_3h, in_10m, in_20m = (
        create_poll(client, trip, question=f"{minutes} min", deadline=in_minutes(minutes)) for minutes in (120, 60, 180, 10, 20)
    )
    tick(client, parse(in_10m["deadline"]) + timedelta(seconds=1))  # closes the 10-minute poll
    tick(client, parse(in_20m["deadline"]) + timedelta(seconds=1))  # then the 20-minute one

    listed = client.get(f"/trips/{trip.trip_id}/polls", headers=trip["Bogdan"]).json()
    assert [p["id"] for p in listed] == [in_1h["id"], in_2h["id"], in_3h["id"], in_20m["id"], in_10m["id"]]
    assert [p["status"] for p in listed] == ["open"] * 3 + ["closed"] * 2


# Voting and options -----------------------------------------------------------------------------


def test_one_vote_per_person_that_can_change_until_the_deadline(client, group):
    trip = group(*FOUR)
    poll = create_poll(client, trip)

    first = vote(client, trip, "Bogdan", poll, "Yes")
    assert first.status_code == 200
    assert (first.json()["my_option_id"], first.json()["voted_count"], first.json()["not_voted_count"]) == (
        option_id(poll, "Yes"), 1, 3,
    )  # fmt: skip
    changed = vote(client, trip, "Bogdan", poll, "No").json()
    assert (changed["my_option_id"], changed["voted_count"]) == (option_id(poll, "No"), 1)

    assert read(client, trip, "Bogdan", poll)["my_option_id"] == option_id(poll, "No")
    assert read(client, trip, "Cristi", poll)["my_option_id"] is None  # only ever your own vote


def test_a_vote_must_name_an_option_of_this_poll(client, group):
    trip = group(*FOUR)
    poll, other = create_poll(client, trip), create_poll(client, trip)
    for wrong in (other["options"][0]["id"], 999_999):
        response = client.post(f"/polls/{poll['id']}/vote", json={"option_id": wrong}, headers=trip["Bogdan"])
        assert (response.status_code, response.json()["detail"]) == (422, "option_not_in_poll")


def test_anyone_in_the_trip_can_add_options_while_the_poll_is_open(client, group):
    trip = group(*FOUR)
    poll = create_poll(client, trip, options=[{"label": f"Varianta {i}"} for i in range(1, 11)])

    added = client.post(f"/polls/{poll['id']}/options", json={"label": "  Poate ", "price_estimate": 35}, headers=trip["Dana"])
    assert added.status_code == 201
    assert_shape(added.json())
    assert (added.json()["options"][-1]["label"], added.json()["options"][-1]["price_estimate"]) == ("Poate", 35.0)

    duplicate = client.post(f"/polls/{poll['id']}/options", json={"label": "POATE"}, headers=trip["Cristi"])
    assert (duplicate.status_code, duplicate.json()["detail"]) == (422, "duplicate_option")

    for i in range(12, 21):
        assert client.post(f"/polls/{poll['id']}/options", json={"label": f"Varianta {i}"}, headers=trip["Ana"]).status_code == 201
    too_many = client.post(f"/polls/{poll['id']}/options", json={"label": "One more"}, headers=trip["Ana"])
    assert (too_many.status_code, too_many.json()["detail"]) == (422, "too_many_options")


def test_nothing_is_accepted_after_the_deadline_even_before_the_scheduler_closes_the_poll(client, group):
    trip = group(*FOUR)
    poll = create_poll(client, trip)
    update_poll(client, poll["id"], deadline=datetime.now(UTC) - timedelta(seconds=1))
    assert read(client, trip, "Bogdan", poll)["status"] == "open"  # the scheduler hasn't run

    for response in (
        vote(client, trip, "Bogdan", poll, "Yes"),
        client.post(f"/polls/{poll['id']}/options", json={"label": "Poate"}, headers=trip["Bogdan"]),
    ):
        assert (response.status_code, response.json()["detail"]) == (409, "poll_closed")

    tick(client, datetime.now(UTC))
    assert (vote(client, trip, "Bogdan", poll, "Yes").status_code, read(client, trip, "Ana", poll)["status"]) == (409, "closed")


# Anonymity on every endpoint and event ----------------------------------------------------------


def every_view(client: TestClient, group: Group, name: str, poll: dict) -> list[tuple[str, dict, str]]:
    """(endpoint, the poll as `name` sees it, raw response text) for each endpoint that shows a poll."""
    views = []
    response = client.get(f"/polls/{poll['id']}", headers=group[name])
    views.append(("GET /polls/{id}", response.json(), response.text))
    response = client.get(f"/trips/{group.trip_id}/polls", headers=group[name])
    views.append(("GET /trips/{id}/polls", next(p for p in response.json() if p["id"] == poll["id"]), response.text))
    response = client.get(f"/polls/{poll['id']}/results", headers=group[name])
    results = response.json()
    assert set(results) == RESULTS_KEYS
    assert all(set(option) == RESULT_OPTION_KEYS for option in results["options"])
    views.append(("GET /polls/{id}/results", results, response.text))
    return views


def test_an_open_anonymous_poll_shows_only_how_many_voted(client, group):
    trip = group(*FOUR)
    poll = create_poll(client, trip, is_anonymous=True)
    posted = [
        vote(client, trip, "Bogdan", poll, "Yes"),
        vote(client, trip, "Cristi", poll, "No"),
        client.post(f"/polls/{poll['id']}/options", json={"label": "Poate"}, headers=trip["Dana"]),
    ]
    assert [(r.json()["voted_count"], r.json()["not_voted_count"]) for r in posted] == [(1, 3), (2, 2), (2, 2)]
    for response in posted:
        assert_shape(response.json())

    views = [(response.json(), response.text) for response in posted]
    for viewer in FOUR:
        for endpoint, view, text in every_view(client, trip, viewer, poll):
            assert (view["voted_count"], view["not_voted_count"]) == (2, 2), endpoint
            views.append((view, text))
    for view, text in views:
        assert all(option["votes"] is None and option["voters"] is None for option in view["options"])
        for name in ("Bogdan", "Cristi", "Dana"):  # Ana's name appears only as the poll's author
            assert name not in text


def test_a_closed_anonymous_poll_shows_totals_but_never_names(client, group):
    trip = group(*FOUR)
    poll = create_poll(client, trip, is_anonymous=True)
    vote(client, trip, "Bogdan", poll, "Yes")
    vote(client, trip, "Cristi", poll, "Yes")
    vote(client, trip, "Dana", poll, "No")
    tick(client, parse(poll["deadline"]) + timedelta(seconds=1))

    for viewer in FOUR:
        for endpoint, view, text in every_view(client, trip, viewer, poll):
            assert view["status"] == "closed", endpoint
            assert [(o["label"], o["votes"], o["voters"]) for o in view["options"]] == [("Yes", 2, None), ("No", 1, None)]
            assert view["winning_option_id"] == option_id(poll, "Yes")
            assert (view["voted_count"], view["not_voted_count"]) == (3, 1)
            for voter in ("Bogdan", "Cristi", "Dana"):
                assert voter not in text, endpoint


def test_a_public_poll_shows_who_voted_what_but_non_voters_only_as_a_number(client, group):
    trip = group(*FOUR)
    poll = create_poll(client, trip, is_anonymous=False, question="Where do we eat?")
    vote(client, trip, "Bogdan", poll, "Yes")
    vote(client, trip, "Ana", poll, "Yes")
    vote(client, trip, "Cristi", poll, "No")

    for viewer in FOUR:
        for endpoint, view, text in every_view(client, trip, viewer, poll):
            assert [(o["votes"], o["voters"]) for o in view["options"]] == [(2, ["Ana", "Bogdan"]), (1, ["Cristi"])], endpoint
            assert view["not_voted_count"] == 1
            assert "Dana" not in text  # Dana hasn't voted: she is only the "1"


def test_live_events_carry_ids_and_counts_only(client, group):
    trip = group(*FOUR)
    with live(client, trip, "Ana", "Dana") as (ana, dana):
        poll = create_poll(client, trip, is_anonymous=True)
        vote(client, trip, "Bogdan", poll, "Yes")
        vote(client, trip, "Bogdan", poll, "No")  # a changed anonymous vote: nothing visible changes, no event
        vote(client, trip, "Cristi", poll, "No")
        client.post(f"/polls/{poll['id']}/options", json={"label": "Poate"}, headers=trip["Dana"])

        # Far deadline: no reminder of its own is due when the tick below closes the first poll.
        public = create_poll(client, trip, is_anonymous=False, deadline=in_minutes(29 * 24 * 60))
        vote(client, trip, "Bogdan", public, "Yes")
        vote(client, trip, "Bogdan", public, "No")  # public: names move, so everyone refreshes
        vote(client, trip, "Bogdan", public, "No")  # the same vote again changes nothing

        expected = [
            {"type": "poll_created", "trip_id": trip.trip_id, "poll_id": poll["id"], "question": poll["question"]},
            {"type": "poll_voted", "trip_id": trip.trip_id, "poll_id": poll["id"], "voted_count": 1, "not_voted_count": 3},
            {"type": "poll_voted", "trip_id": trip.trip_id, "poll_id": poll["id"], "voted_count": 2, "not_voted_count": 2},
            {"type": "poll_option_added", "trip_id": trip.trip_id, "poll_id": poll["id"]},
            {"type": "poll_created", "trip_id": trip.trip_id, "poll_id": public["id"], "question": public["question"]},
            {"type": "poll_voted", "trip_id": trip.trip_id, "poll_id": public["id"], "voted_count": 1, "not_voted_count": 3},
            {"type": "poll_voted", "trip_id": trip.trip_id, "poll_id": public["id"], "voted_count": 1, "not_voted_count": 3},
        ]
        assert events_so_far(client, trip, ana, dana) == [expected, expected]

        tick(client, parse(poll["deadline"]) + timedelta(seconds=1))
        closed = [{"type": "poll_closed", "trip_id": trip.trip_id, "poll_id": poll["id"], "winning_option_id": option_id(poll, "No")}]
        assert events_so_far(client, trip, ana, dana) == [closed, closed]


# Scheduler: reminders ---------------------------------------------------------------------------


def test_reminders_go_only_to_people_who_havent_voted_at_50_75_and_90_percent(client, group):
    trip = group(*FOUR)
    poll = create_poll(client, trip, deadline=in_minutes(2))
    vote(client, trip, "Bogdan", poll, "Yes")

    def reminder(number: int) -> dict:
        return {"type": "poll_reminder", "poll_id": poll["id"], "question": poll["question"], "deadline": poll["deadline"], "reminder": number}

    with live(client, trip, "Ana", "Bogdan", "Cristi") as (ana, bogdan, cristi):
        assert tick(client, share_of_time(poll, 0.45)).reminders == []
        for share, number in [(0.5, 1), (0.6, None), (0.75, 2), (0.9, 3), (0.99, None)]:
            report = tick(client, share_of_time(poll, share))
            assert report.reminders == ([(poll["id"], number)] if number else []), share
        expected = [reminder(1), reminder(2), reminder(3)]
        # Ana (who created the poll) and Cristi haven't voted; Bogdan has and hears nothing.
        assert events_so_far(client, trip, ana, bogdan, cristi) == [expected, [], expected]

    view = read(client, trip, "Ana", poll)
    assert view["reminders_sent"] == 3
    assert_shape(view)


def test_a_late_tick_still_sends_one_reminder_at_a_time(client, group):
    trip = group(*FOUR)
    poll = create_poll(client, trip, deadline=in_minutes(10))
    late = share_of_time(poll, 0.95)
    assert [tick(client, late).reminders for _ in range(4)] == [[(poll["id"], 1)], [(poll["id"], 2)], [(poll["id"], 3)], []]


def test_no_reminder_when_everyone_has_voted(client, group):
    trip = group(*FOUR)
    poll = create_poll(client, trip)
    for name in FOUR:
        vote(client, trip, name, poll, "Yes")
    assert tick(client, share_of_time(poll, 0.95)).reminders == []
    assert read(client, trip, "Ana", poll)["reminders_sent"] == 0


def test_a_reminder_is_also_pushed_to_non_voters_with_a_push_token(client, group, monkeypatch):
    trip = group(*FOUR)
    for name in ("Ana", "Bogdan", "Cristi"):  # Dana has no push token
        client.put("/me/push-token", json={"push_token": f"ExponentPushToken[{name}]"}, headers=trip[name])
    poll = create_poll(client, trip, question="Shall we go to Prater?", deadline=in_minutes(10))
    vote(client, trip, "Bogdan", poll, "Yes")

    pushes = []

    async def fake_push(settings, tokens, *, title, body, data, client=None):
        pushes.append({"tokens": list(tokens), "title": title, "body": body, "data": data})

    monkeypatch.setattr(app.poll_jobs, "send_push", fake_push)
    tick(client, share_of_time(poll, 0.5))
    assert pushes == [
        {
            "tokens": ["ExponentPushToken[Ana]", "ExponentPushToken[Cristi]"],
            "title": "Time to vote",
            "body": "\"Shall we go to Prater?\" closes in 5 min.",
            "data": {"tripId": trip.trip_id, "pollId": poll["id"]},
        }
    ]


# Scheduler: closing -----------------------------------------------------------------------------


@pytest.fixture
def winners(monkeypatch) -> list[tuple[int, int]]:
    """Records the calls to the itinerary hook as (poll id, option id)."""
    calls: list[tuple[int, int]] = []

    async def record(session, poll, option):
        calls.append((poll.id, option.id))

    monkeypatch.setattr(app.poll_jobs, "add_poll_winner", record)
    return calls


def test_at_the_deadline_the_most_voted_option_wins(client, group, winners):
    trip = group(*FOUR)
    poll = create_poll(client, trip)
    vote(client, trip, "Bogdan", poll, "Yes")
    vote(client, trip, "Cristi", poll, "Yes")
    vote(client, trip, "Dana", poll, "No")  # Ana stays silent: abstains

    now = parse(poll["deadline"]) + timedelta(seconds=2)
    assert tick(client, now).closed == [poll["id"]]
    view = read(client, trip, "Ana", poll)
    assert (view["status"], parse(view["closed_at"]), view["winning_option_id"]) == ("closed", now, option_id(poll, "Yes"))
    assert winners == [(poll["id"], option_id(poll, "Yes"))]
    assert tick(client, now + timedelta(seconds=5)).closed == []  # closing is idempotent


def test_a_tie_or_no_votes_closes_without_a_winner(client, group, winners):
    trip = group(*FOUR)
    tie, empty = create_poll(client, trip), create_poll(client, trip)
    vote(client, trip, "Bogdan", tie, "Yes")
    vote(client, trip, "Cristi", tie, "No")

    assert sorted(tick(client, parse(empty["deadline"]) + timedelta(seconds=1)).closed) == sorted([tie["id"], empty["id"]])
    for poll in (tie, empty):
        view = read(client, trip, "Ana", poll)
        assert (view["status"], view["winning_option_id"]) == ("closed", None)
    assert winners == []


def test_a_winning_activity_lands_in_the_itinerary_and_everyone_refreshes_it(client, group):
    trip = group(*FOUR)
    poll = create_poll(client, trip, question="Shall we go to Albertina?", kind="activity", deadline=in_minutes(5))
    losing = create_poll(client, trip, question="Shall we go to Prater?", kind="activity", deadline=in_minutes(5))
    vote(client, trip, "Bogdan", poll, "Yes")
    vote(client, trip, "Bogdan", losing, "No")  # a winning "no" adds nothing

    with live(client, trip, "Ana") as (ana,):
        tick(client, parse(losing["deadline"]) + timedelta(seconds=1))
        (events,) = events_so_far(client, trip, ana)
    won = {"type": "poll_closed", "trip_id": trip.trip_id, "poll_id": poll["id"], "winning_option_id": option_id(poll, "Yes")}
    lost = {"type": "poll_closed", "trip_id": trip.trip_id, "poll_id": losing["id"], "winning_option_id": option_id(losing, "No")}
    updated = {"type": "itinerary_updated", "trip_id": trip.trip_id}
    assert sorted(events, key=str) == sorted([won, lost, updated], key=str)
    assert events.index(updated) == events.index(won) + 1  # after the commit and poll_closed

    itinerary = client.get(f"/trips/{trip.trip_id}/itinerary", headers=trip["Cristi"]).json()
    assert all(day["items"] == [] for day in itinerary["days"])
    assert [(item["title"], item["source"]) for item in itinerary["unscheduled"]] == [("Albertina", "poll")]


def test_a_failing_itinerary_hook_does_not_keep_the_poll_open(client, group, monkeypatch):
    async def broken(session, poll, option):
        raise RuntimeError("itinerary is down")

    monkeypatch.setattr(app.poll_jobs, "add_poll_winner", broken)
    trip = group(*FOUR)
    poll = create_poll(client, trip)
    vote(client, trip, "Bogdan", poll, "No")
    assert tick(client, parse(poll["deadline"]) + timedelta(seconds=1)).closed == [poll["id"]]
    assert read(client, trip, "Ana", poll)["winning_option_id"] == option_id(poll, "No")


def test_a_poll_locked_by_a_vote_in_progress_is_closed_on_the_next_tick(client, group):
    trip = group(*FOUR)
    poll = create_poll(client, trip)
    state = client.app.state
    now = parse(poll["deadline"]) + timedelta(seconds=1)

    async def scenario() -> tuple[list[int], list[int]]:
        async with state.sessionmaker() as vote_in_progress:  # holds the same lock a vote takes
            await vote_in_progress.execute(select(Poll).where(Poll.id == poll["id"]).with_for_update(read=True))
            during = await poll_tick(state.sessionmaker, state.hub, state.settings, now)
        after = await poll_tick(state.sessionmaker, state.hub, state.settings, now)
        return during.closed, after.closed

    assert client.portal.call(scenario) == ([], [poll["id"]])


def test_overlapping_ticks_close_and_remind_only_once(client, group, winners):
    trip = group(*FOUR)
    closing = create_poll(client, trip, deadline=in_minutes(5))
    reminding = create_poll(client, trip, deadline=in_minutes(8))
    vote(client, trip, "Bogdan", closing, "Yes")
    now = parse(closing["deadline"]) + timedelta(seconds=1)  # 5 of the other poll's 8 minutes: reminder 1 due
    state = client.app.state

    async def two_at_once() -> list[TickReport]:
        return list(await asyncio.gather(*(poll_tick(state.sessionmaker, state.hub, state.settings, now) for _ in range(2))))

    with live(client, trip, "Cristi") as (cristi,):
        reports = client.portal.call(two_at_once)
        assert sorted(poll_id for report in reports for poll_id in report.closed) == [closing["id"]]
        assert [r for report in reports for r in report.reminders] == [(reminding["id"], 1)]
        third = tick(client, now)
        assert (third.closed, third.reminders) == ([], [])
        (events,) = events_so_far(client, trip, cristi)
    assert sorted(event["type"] for event in events) == ["poll_closed", "poll_reminder"]
    assert winners == [(closing["id"], option_id(closing, "Yes"))]
    assert read(client, trip, "Ana", reminding)["reminders_sent"] == 1


# The scheduler itself ---------------------------------------------------------------------------


def test_the_scheduler_closes_polls_by_itself(database_url):
    asyncio.run(truncate_all(database_url))
    settings = Settings(
        database_url=database_url,
        public_base_url="https://trip.example",
        scheduler_enabled=True,
        scheduler_interval_seconds=0.1,
        network_enabled=False,
        push_enabled=False,
        gemini_api_key=None,
        gemini_model=None,
    )
    with TestClient(create_app(settings)) as client:
        headers = {"Authorization": f"Bearer {client.post('/auth/guest', json={'name': 'Ana'}).json()['token']}"}
        trip = client.post(
            "/trips", json={"name": "Vienna", "destination": "Vienna", "start_date": "2026-12-19", "end_date": "2026-12-22"}, headers=headers
        ).json()
        body = poll_body(is_anonymous=False)
        poll = client.post(f"/trips/{trip['id']}/polls", json=body, headers=headers).json()
        assert client.post(f"/polls/{poll['id']}/vote", json={"option_id": poll["options"][1]["id"]}, headers=headers).status_code == 200
        update_poll(client, poll["id"], deadline=datetime.now(UTC) - timedelta(seconds=1))

        view = poll
        for _ in range(100):  # up to 10 s; usually one or two ticks
            view = client.get(f"/polls/{poll['id']}", headers=headers).json()
            if view["status"] == "closed":
                break
            time.sleep(0.1)  # the server's event loop (and the scheduler) runs in another thread
        assert (view["status"], view["winning_option_id"]) == ("closed", poll["options"][1]["id"])
        assert client.app.state.scheduler.running
    assert client.app.state.scheduler is None  # stopped at shutdown


def test_stopping_the_scheduler_is_safe_when_it_never_started():
    asyncio.run(stop_scheduler(FastAPI()))
