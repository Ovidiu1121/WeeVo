from datetime import UTC, datetime
from decimal import Decimal

from app.itinerary_hooks import add_poll_winner
from app.models import FeedItem, Poll, PollOption

TRIP_DAYS = ["2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22"]  # the default trip in conftest


def _token(headers: dict[str, str]) -> str:
    return headers["Authorization"].removeprefix("Bearer ")


def add_clip(run_db, trip_id: int | None, **fields) -> int:
    """A feed item inserted directly: the feed endpoints belong to another feature. trip_id None = collective only."""

    async def insert(session):
        clip = FeedItem(
            trip_id=trip_id,
            destination_key="vienna",
            url="https://www.tiktok.com/@wien/video/7300000000000000001",
            video_id="7300000000000000001",
            **fields,
        )
        session.add(clip)
        await session.commit()
        return clip.id

    return run_db(insert)


def close_poll(run_db, trip_id: int, created_by: int, *, kind: str, question: str, label: str, price=None, clip_id=None):
    """Closes a poll with `label` as the winner the way the poll closer does (add_poll_winner, then commit).
    Returns the new itinerary item's id, or None when nothing was added."""

    async def run(session):
        poll = Poll(
            trip_id=trip_id, question=question, kind=kind, deadline=datetime.now(UTC), created_by=created_by, status="closed"
        )
        session.add(poll)
        await session.flush()
        option = PollOption(poll_id=poll.id, label=label, price_estimate=price, feed_item_id=clip_id)
        session.add(option)
        await session.flush()
        item = await add_poll_winner(session, poll, option)
        if item is not None:  # returned already flushed, ready for the caller to commit
            assert item.id is not None
            assert (item.source, item.day, item.trip_id) == ("poll", None, trip_id)
        await session.commit()
        return None if item is None else item.id

    return run_db(run)


def itinerary(client, trip: dict, headers: dict[str, str]) -> dict:
    response = client.get(f"/trips/{trip['id']}/itinerary", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


def unscheduled_by_id(client, trip: dict, headers: dict[str, str]) -> dict[int, dict]:
    return {item["id"]: item for item in itinerary(client, trip, headers)["unscheduled"]}


# Manual items, moving, editing, deleting


def test_items_are_listed_under_every_trip_day_sorted_by_time(client, make_group):
    trip, (ana, bogdan) = make_group("Ana", "Bogdan")
    url = f"/trips/{trip['id']}/itinerary"

    dinner = client.post(
        url,
        json={
            "title": "  Dinner at Figlmüller ",
            "day": "2026-12-19",
            "start_time": "19:30",
            "place_name": "Figlmüller Wollzeile",
            "lat": 48.2087,
            "lng": 16.3747,
            "cost_estimate": 95.5,
        },
        headers=ana,
    )
    assert dinner.status_code == 201, dinner.text
    created = dinner.json()
    assert created == created | {
        "trip_id": trip["id"],
        "title": "Dinner at Figlmüller",
        "day": "2026-12-19",
        "start_time": "19:30",
        "place_name": "Figlmüller Wollzeile",
        "lat": 48.2087,
        "lng": 16.3747,
        "cost_estimate": 95.5,
        "source": "manual",
    }
    assert created["created_at"]

    market = client.post(url, json={"title": "Christkindlmarkt", "day": "2026-12-19", "start_time": "17:00"}, headers=bogdan)
    skating = client.post(url, json={"title": "Ice rink", "day": "2026-12-19"}, headers=ana)
    prater = client.post(url, json={"title": "Prater", "place_name": "  "}, headers=bogdan)
    assert {market.status_code, skating.status_code, prater.status_code} == {201}
    assert prater.json()["place_name"] is None
    assert prater.json()["cost_estimate"] is None

    plan = itinerary(client, trip, bogdan)
    assert [day["day"] for day in plan["days"]] == TRIP_DAYS  # every day, even the empty ones
    assert [item["title"] for item in plan["days"][0]["items"]] == ["Christkindlmarkt", "Dinner at Figlmüller", "Ice rink"]
    assert all(day["items"] == [] for day in plan["days"][1:])
    assert [item["title"] for item in plan["unscheduled"]] == ["Prater"]


def test_an_item_can_be_moved_edited_and_deleted(client, make_group):
    trip, (ana, bogdan) = make_group("Ana", "Bogdan")
    item = client.post(f"/trips/{trip['id']}/itinerary", json={"title": "Prater"}, headers=ana).json()
    url = f"/itinerary/{item['id']}"

    moved = client.patch(url, json={"day": "2026-12-21", "start_time": "15:00"}, headers=bogdan)
    assert moved.status_code == 200, moved.text
    assert (moved.json()["day"], moved.json()["start_time"], moved.json()["title"]) == ("2026-12-21", "15:00", "Prater")
    assert [i["id"] for i in itinerary(client, trip, ana)["days"][2]["items"]] == [item["id"]]

    edited = client.patch(
        url, json={"title": "Wheel in the Prater", "place_name": "Wiener Riesenrad", "cost_estimate": 70.333}, headers=ana
    ).json()
    assert edited == edited | {
        "title": "Wheel in the Prater",
        "place_name": "Wiener Riesenrad",
        "cost_estimate": 70.33,
        "day": "2026-12-21",  # fields that weren't sent stay as they were
        "start_time": "15:00",
    }

    back = client.patch(url, json={"day": None}, headers=ana).json()  # back to "To schedule"
    assert (back["day"], back["start_time"]) == (None, "15:00")
    assert list(unscheduled_by_id(client, trip, ana)) == [item["id"]]
    assert client.patch(url, json={"start_time": None, "cost_estimate": None}, headers=ana).json() == back | {
        "start_time": None,
        "cost_estimate": None,
    }

    assert client.delete(url, headers=bogdan).status_code == 204
    plan = itinerary(client, trip, ana)
    assert plan["unscheduled"] == [] and all(day["items"] == [] for day in plan["days"])
    for response in (client.delete(url, headers=ana), client.patch(url, json={"title": "x"}, headers=ana)):
        assert (response.status_code, response.json()["detail"]) == (404, "itinerary_item_not_found")


def test_a_day_outside_the_trip_is_rejected(client, make_group, run_db):
    trip, (ana,) = make_group("Ana")
    url = f"/trips/{trip['id']}/itinerary"
    clip = add_clip(run_db, trip["id"], place_name="Belvedere")

    first = client.post(url, json={"title": "Sosire", "day": "2026-12-19"}, headers=ana)
    last = client.post(url, json={"title": "Plecare", "day": "2026-12-22"}, headers=ana)
    assert (first.status_code, last.status_code) == (201, 201)  # both ends are inside

    for response in (
        client.post(url, json={"title": "Before", "day": "2026-12-18"}, headers=ana),
        client.post(url, json={"title": "After", "day": "2026-12-23"}, headers=ana),
        client.patch(f"/itinerary/{first.json()['id']}", json={"day": "2027-01-05"}, headers=ana),
        client.post(f"/feed/{clip}/to-itinerary", json={"day": "2026-12-25"}, headers=ana),
    ):
        assert (response.status_code, response.json()["detail"]) == (422, "day_outside_trip")
    assert [i["id"] for i in itinerary(client, trip, ana)["days"][0]["items"]] == [first.json()["id"]]  # not moved


def test_invalid_input_is_rejected(client, make_group):
    trip, (ana,) = make_group("Ana")
    url = f"/trips/{trip['id']}/itinerary"
    for body in (
        {"title": "   "},
        {"title": "x" * 161},
        {"title": "Dinner", "start_time": "25:00"},
        {"title": "Dinner", "start_time": "18:30:00"},
        {"title": "Dinner", "start_time": "7:30"},
        {"title": "Dinner", "cost_estimate": -1},
        {"title": "Dinner", "lat": 91},
    ):
        assert client.post(url, json=body, headers=ana).status_code == 422, body

    item = client.post(url, json={"title": "Dinner"}, headers=ana).json()
    assert client.patch(f"/itinerary/{item['id']}", json={"title": None}, headers=ana).status_code == 422


def test_non_members_get_404_on_every_endpoint(client, make_group, make_guest, run_db):
    trip, (ana,) = make_group("Ana")
    outsider = make_guest("Cristi")
    item = client.post(f"/trips/{trip['id']}/itinerary", json={"title": "Prater"}, headers=ana).json()
    clip = add_clip(run_db, trip["id"], place_name="Belvedere")

    for response, code in (
        (client.get(f"/trips/{trip['id']}/itinerary", headers=outsider), "trip_not_found"),
        (client.post(f"/trips/{trip['id']}/itinerary", json={"title": "x"}, headers=outsider), "trip_not_found"),
        (client.patch(f"/itinerary/{item['id']}", json={"title": "x"}, headers=outsider), "itinerary_item_not_found"),
        (client.delete(f"/itinerary/{item['id']}", headers=outsider), "itinerary_item_not_found"),
        (client.post(f"/feed/{clip}/to-itinerary", json={}, headers=outsider), "feed_item_not_found"),
        (client.get("/trips/999999/itinerary", headers=ana), "trip_not_found"),
        (client.patch("/itinerary/999999", json={"title": "x"}, headers=ana), "itinerary_item_not_found"),
        (client.post("/feed/999999/to-itinerary", json={}, headers=ana), "feed_item_not_found"),
    ):
        assert (response.status_code, response.json()["detail"]) == (404, code)

    assert [i["title"] for i in itinerary(client, trip, ana)["unscheduled"]] == ["Prater"]  # nothing changed
    assert client.get(f"/trips/{trip['id']}/itinerary").status_code == 401


# From the feed


def test_a_clip_goes_to_the_itinerary_with_its_place_coordinates_and_price(client, make_group, run_db, user_id):
    trip, (ana, bogdan) = make_group("Ana", "Bogdan")
    clip = add_clip(
        run_db,
        trip["id"],
        place_name="Christkindlmarkt am Rathausplatz",
        lat=48.2108,
        lng=16.3573,
        price_estimate=Decimal("25.00"),
        category="sight",
        added_by=user_id(ana),
    )

    added = client.post(f"/feed/{clip}/to-itinerary", json={}, headers=bogdan)
    assert added.status_code == 201, added.text
    assert added.json() == added.json() | {
        "trip_id": trip["id"],
        "title": "Christkindlmarkt am Rathausplatz",
        "place_name": "Christkindlmarkt am Rathausplatz",
        "lat": 48.2108,
        "lng": 16.3573,
        "cost_estimate": 25.0,
        "source": "feed",
        "day": None,  # waits in "To schedule"
        "start_time": None,
    }
    assert list(unscheduled_by_id(client, trip, ana)) == [added.json()["id"]]

    scheduled = client.post(f"/feed/{clip}/to-itinerary", json={"day": "2026-12-20", "start_time": "18:30"}, headers=ana)
    assert scheduled.status_code == 201
    assert (scheduled.json()["day"], scheduled.json()["start_time"]) == ("2026-12-20", "18:30")
    assert [i["id"] for i in itinerary(client, trip, ana)["days"][1]["items"]] == [scheduled.json()["id"]]


def test_a_clip_without_a_known_place_is_titled_by_its_caption_or_author(client, make_group, run_db):
    trip, (ana,) = make_group("Ana")
    long_caption = "Best punch of the whole trip, you have to try this one before the crowds arrive in town"
    captioned = add_clip(run_db, trip["id"], caption=f"  {long_caption}  ", author="@wien")
    by_author = add_clip(run_db, trip["id"], author="@wien")
    short = client.post(f"/feed/{captioned}/to-itinerary", headers=ana).json()["title"]
    assert short.startswith("Best punch of the whole trip") and short.endswith("…") and len(short) <= 60
    assert client.post(f"/feed/{by_author}/to-itinerary", headers=ana).json()["title"] == "TikTok by @wien"
    clip = add_clip(run_db, trip["id"], caption="Nice market", author="@wien")

    added = client.post(f"/feed/{clip}/to-itinerary", headers=ana)  # no body at all works like {}
    assert added.status_code == 201, added.text
    assert added.json() == added.json() | {
        "title": "Nice market",
        "place_name": None,
        "lat": None,
        "lng": None,
        "cost_estimate": None,
        "day": None,
    }


def test_collective_only_clips_are_refused(client, make_group, run_db):
    trip, (ana,) = make_group("Ana")
    collective = add_clip(run_db, None, place_name="Belvedere")  # same destination, but in no trip

    response = client.post(f"/feed/{collective}/to-itinerary", json={}, headers=ana)
    assert (response.status_code, response.json()["detail"]) == (404, "feed_item_not_found")
    assert itinerary(client, trip, ana)["unscheduled"] == []


# From winning votes (add_poll_winner, called by the poll closer)


def test_only_activity_and_stay_winners_join_the_itinerary(client, make_group, user_id, run_db):
    trip, (ana,) = make_group("Ana")
    ana_id = user_id(ana)

    added = {
        kind: close_poll(run_db, trip["id"], ana_id, kind=kind, question="What do we pick?", label=f"Option {kind}")
        for kind in ("activity", "stay", "destination", "dates", "other")
    }
    assert added["destination"] is None and added["dates"] is None and added["other"] is None
    unscheduled = unscheduled_by_id(client, trip, ana)
    assert sorted(unscheduled) == sorted([added["activity"], added["stay"]])
    assert unscheduled[added["stay"]]["title"] == "Option stay"
    assert {item["source"] for item in unscheduled.values()} == {"poll"}


def test_a_no_winner_adds_nothing(client, make_group, user_id, run_db):
    trip, (ana,) = make_group("Ana")
    for label in ("No", " no ", "NOPE", "No, thanks!", "no way"):
        assert close_poll(run_db, trip["id"], user_id(ana), kind="activity", question="Shall we go to the opera?", label=label) is None
    assert itinerary(client, trip, ana)["unscheduled"] == []


def test_a_yes_winner_takes_its_title_from_the_question(client, make_group, user_id, run_db):
    trip, (ana,) = make_group("Ana")
    ana_id = user_id(ana)
    cases = [
        ("Shall we go to the Albertina Museum?", "Yes", "Albertina Museum"),
        ("shall we go to the ice rink at the Rathaus?", " yes! ", "Ice rink at the Rathaus"),
        ("Shall we take a carriage ride through the center?", "Sure", "Shall we take a carriage ride through the center"),
        ("Let's go to the Prater?", "YES", "Prater"),
        ("Sisi Museum, yes or no?", "Yes", "Sisi Museum"),
        ("Christmas concert at Stephansdom", "Sure thing", "Christmas concert at Stephansdom"),
    ]
    ids = {
        close_poll(run_db, trip["id"], ana_id, kind="activity", question=question, label=label, price=Decimal("30")): title
        for question, label, title in cases
    }
    unscheduled = unscheduled_by_id(client, trip, ana)
    assert {item_id: unscheduled[item_id]["title"] for item_id in ids} == ids
    assert {item["cost_estimate"] for item in unscheduled.values()} == {30.0}  # the option's price
    assert {item["place_name"] for item in unscheduled.values()} == {None}  # no clip, no place


def test_other_winners_use_their_label(client, make_group, user_id, run_db):
    trip, (ana,) = make_group("Ana")
    hotel = close_poll(
        run_db, trip["id"], user_id(ana), kind="stay", question="Where do we sleep?", label=" Hotel Sacher ", price=Decimal("900")
    )
    nordsee = close_poll(run_db, trip["id"], user_id(ana), kind="activity", question="Where do we eat?", label="Nordsee")
    unscheduled = unscheduled_by_id(client, trip, ana)
    assert unscheduled[hotel] == unscheduled[hotel] | {"title": "Hotel Sacher", "cost_estimate": 900.0, "day": None}
    assert unscheduled[nordsee]["title"] == "Nordsee"  # starts with "No" but isn't a "no"


def test_a_winner_linked_to_a_clip_takes_the_clip_place(client, make_group, user_id, run_db):
    trip, (ana,) = make_group("Ana")
    ana_id = user_id(ana)
    cafe = add_clip(run_db, trip["id"], place_name="Café Central", lat=48.2104, lng=16.3653, price_estimate=Decimal("40"))
    unnamed = add_clip(run_db, trip["id"], lat=48.1857, lng=16.3122)

    from_clip = close_poll(run_db, trip["id"], ana_id, kind="activity", question="Where do we have coffee?", label="Yes", clip_id=cafe)
    own_price = close_poll(
        run_db, trip["id"], ana_id, kind="activity", question="Coffee?", label="The coffee house", price=Decimal("55"), clip_id=cafe
    )
    no_place = close_poll(run_db, trip["id"], ana_id, kind="stay", question="Where do we sleep?", label="The guesthouse", clip_id=unnamed)

    unscheduled = unscheduled_by_id(client, trip, ana)
    assert unscheduled[from_clip] == unscheduled[from_clip] | {
        "title": "Café Central",
        "place_name": "Café Central",
        "lat": 48.2104,
        "lng": 16.3653,
        "cost_estimate": 40.0,  # the clip's price when the option has none
        "source": "poll",
    }
    assert (unscheduled[own_price]["title"], unscheduled[own_price]["cost_estimate"]) == ("Café Central", 55.0)
    assert unscheduled[no_place] == unscheduled[no_place] | {
        "title": "The guesthouse",  # the clip doesn't know the place: the label is the title
        "place_name": None,
        "lat": 48.1857,
        "lng": 16.3122,
    }


def test_a_very_long_question_still_fits_the_title(client, make_group, user_id, run_db):
    trip, (ana,) = make_group("Ana")
    question = "Shall we go to " + "the Christmas market " * 8 + "?"  # 184 characters; a title holds 160
    item = close_poll(run_db, trip["id"], user_id(ana), kind="activity", question=question, label="Yes")
    title = unscheduled_by_id(client, trip, ana)[item]["title"]
    assert len(title) <= 160 and title.startswith("Christmas market") and title.endswith("…")


# Live updates


def test_every_change_is_broadcast_as_itinerary_updated(client, make_group, run_db):
    trip, (ana, bogdan) = make_group("Ana", "Bogdan")
    clip = add_clip(run_db, trip["id"], place_name="Belvedere")
    expected = {"type": "itinerary_updated", "trip_id": trip["id"]}

    with client.websocket_connect(f"/trips/{trip['id']}/live?token={_token(bogdan)}") as live:
        item = client.post(f"/trips/{trip['id']}/itinerary", json={"title": "Prater"}, headers=ana).json()
        assert live.receive_json() == expected
        client.patch(f"/itinerary/{item['id']}", json={"day": "2026-12-20"}, headers=ana)
        assert live.receive_json() == expected
        client.delete(f"/itinerary/{item['id']}", headers=ana)
        assert live.receive_json() == expected
        client.post(f"/feed/{clip}/to-itinerary", json={}, headers=ana)
        assert live.receive_json() == expected
