"""The jury demo (brief §12) through the API, in one test: the features were built separately against written
contracts, and this walks the seams between them with the bodies the app really sends.

Network off: the TikTok link is a full URL (no short-link resolving), the AI uses its rules, no geocoding, no push.
"""

from contextlib import ExitStack
from datetime import UTC, datetime, timedelta

from sqlalchemy import update

from app.feed_service import FeedTarget, get_feed_service
from app.models import TripMember
from app.poll_jobs import poll_tick

NAMES = ("Ana", "Bogdan", "Cristi", "Dana")
CLIP = "https://www.tiktok.com/@vienna.guide/video/7408647659143073057"
SEEDED_CLIP = "https://www.tiktok.com/@cassandrazc/video/7048247216426945839"
SENTINEL = {"type": "sentinel"}


def ok(response, status: int = 200) -> dict | list:
    assert response.status_code == status, response.text
    return response.json() if response.content else {}


def poll_from_clip(clip: dict, member_count: int, now: datetime) -> dict:
    """What the app sends for "Make it a vote" (mobile/src/features/feed/feedLogic.ts, pollFromClip)."""
    yes = {"label": "Yes", "feed_item_id": clip["id"]}
    if clip["price_estimate"] is not None:
        yes["price_estimate"] = clip["price_estimate"]
    return {
        "question": f"Shall we go to {clip['place_name']}?",
        "kind": "activity",
        "is_anonymous": member_count >= 3,
        "deadline": (now + timedelta(hours=24)).isoformat().replace("+00:00", "Z"),  # JS toISOString()
        "options": [yes, {"label": "No"}],
    }


def poll_draft(chosen: list[dict], member_count: int, now: datetime) -> dict:
    """What the app sends to vote on suggestions (mobile/src/features/suggestions/suggestionText.ts, pollDraft)."""
    questions = {"stay": ("Where do we stay?", "stay"), "activity": ("What do we do?", "activity"), "food": ("Where do we eat?", "other")}
    categories = {s["category"] for s in chosen}
    question, kind = questions[chosen[0]["category"]] if len(categories) == 1 else ("What do we pick?", "other")
    return {
        "question": question,
        "kind": kind,
        "is_anonymous": member_count >= 3,
        "deadline": (now + timedelta(hours=24)).isoformat().replace("+00:00", "Z"),
        "options": [{"label": s["title"][:120], "price_estimate": s["price_estimate_ron"]} for s in chosen],
    }


def test_the_demo_flow_end_to_end(client, make_guest, user_id, run_db):
    h = {name: make_guest(name) for name in NAMES}
    ana, bogdan, cristi, dana = (h[name] for name in NAMES)

    # 2. Create and invite: the organiser creates the trip, the others join with the invite code.
    trip = ok(
        client.post(
            "/trips",
            json={"name": "Vienna, 19–22 Dec", "destination": "Vienna", "start_date": "2026-12-19", "end_date": "2026-12-22"},
            headers=ana,
        ),
        201,
    )
    trip_id = trip["id"]
    for member in (bogdan, cristi, dana):
        ok(client.post("/trips/join", json={"invite_code": trip["invite_code"].lower()}, headers=member))
    detail = ok(client.get(f"/trips/{trip_id}", headers=dana))
    assert detail["member_count"] == 4
    assert [m["name"] for m in detail["members"]] == list(NAMES)
    ids = {name: user_id(h[name]) for name in NAMES}

    # 3. Anonymous budget: no range before 3 budgets, then a rounded range; suggestions stay under the cap.
    not_ready = ok(client.post(f"/trips/{trip_id}/suggestions", json={"category": "all"}, headers=ana))
    assert (not_ready["ready"], not_ready["suggestions"]) == (False, [])
    budgets = {"Ana": 2000, "Bogdan": 1500, "Cristi": 760, "Dana": 1800}
    for name, amount in budgets.items():
        ok(client.put(f"/trips/{trip_id}/budget", json={"max_amount": amount}, headers=h[name]))
    status = ok(client.get(f"/trips/{trip_id}/budget/status", headers=bogdan))
    assert (status["set_count"], status["member_count"]) == (4, 4)
    assert status["range"] == {"upper": 800, "label": "under 800 lei/person"}
    assert ok(client.get(f"/trips/{trip_id}/budget", headers=bogdan)) == {"max_amount": 1500, "currency": "RON"}

    suggestions = ok(client.post(f"/trips/{trip_id}/suggestions", json={"category": "all"}, headers=dana))
    assert suggestions["ready"] and suggestions["range_label"] == "under 800 lei/person"
    assert suggestions["generated_by"] == "curated" and suggestions["suggestions"]
    assert all(s["price_estimate_ron"] < 760 for s in suggestions["suggestions"])
    assert "760" not in str(suggestions)  # the lowest budget never leaves the server

    # 4. TikTok feed: a link in the chat becomes a clip with the place and price the AI (rules) found.
    message = ok(
        client.post(f"/trips/{trip_id}/messages", json={"text": f"{CLIP} Spittelberg punch 6€"}, headers=bogdan), 201
    )
    assert message["user"] == {"id": ids["Bogdan"], "name": "Bogdan"}
    (clip,) = ok(client.get(f"/trips/{trip_id}/feed", params={"scope": "trip"}, headers=ana))
    assert clip["video_id"] == "7408647659143073057"
    assert clip["place_name"] == "Weihnachtsmarkt am Spittelberg"
    assert clip["price_estimate"] == 30.0  # 6 € at 5 lei
    assert clip["confidence"] is not None and clip["confidence"] >= 0.6  # no confirmation asked
    assert (clip["added_by_name"], clip["in_this_trip"], clip["trip_id"]) == ("Bogdan", True, trip_id)

    for name, value in (("Ana", 1), ("Cristi", 1), ("Dana", -1)):
        reacted = ok(client.post(f"/feed/{clip['id']}/react", json={"value": value}, headers=h[name]))
    assert (reacted["likes"], reacted["dislikes"], reacted["my_reaction"]) == (2, 1, -1)

    # The collective feed → "Add to itinerary": the app first brings the clip into the trip (addLink).
    service = get_feed_service(client.app)
    seeded = client.portal.call(service.add_link, FeedTarget(None, "Vienna"), SEEDED_CLIP, "Belvedere, mulled wine 5€", None)
    assert seeded is not None
    collective = ok(client.get(f"/trips/{trip_id}/feed", params={"scope": "collective"}, headers=cristi))
    seeded_item = next(item for item in collective if item["url"] == SEEDED_CLIP)
    assert seeded_item["trip_id"] is None and seeded_item["added_by_name"] is None
    own_copy = ok(client.post(f"/trips/{trip_id}/feed", json={"url": seeded_item["url"]}, headers=cristi), 201)
    assert own_copy["trip_id"] == trip_id and own_copy["place_name"] == "Weihnachtsdorf Schloss Belvedere"
    from_feed = ok(client.post(f"/feed/{own_copy['id']}/to-itinerary", json={}, headers=cristi), 201)
    assert (from_feed["title"], from_feed["source"], from_feed["day"]) == ("Weihnachtsdorf Schloss Belvedere", "feed", None)

    # Suggestions → itinerary, with the app's body.
    picked = suggestions["suggestions"][0]
    body = {"title": picked["title"][:160], "cost_estimate": picked["price_estimate_ron"]}
    if picked["place_name"] is not None:
        body["place_name"] = picked["place_name"]
    ok(client.post(f"/trips/{trip_id}/itinerary", json=body, headers=ana), 201)

    # 5. "Make it a vote", exactly as the app sends it → an anonymous poll; 3 of 4 vote.
    now = datetime.now(UTC)
    poll = ok(client.post(f"/trips/{trip_id}/polls", json=poll_from_clip(clip, detail["member_count"], now), headers=ana), 201)
    assert poll["is_anonymous"] and poll["kind"] == "activity"
    yes, no = (next(o for o in poll["options"] if o["label"] == label) for label in ("Yes", "No"))
    assert (yes["feed_item_id"], yes["price_estimate"]) == (clip["id"], 30.0)
    for name, option in (("Ana", yes), ("Bogdan", yes), ("Cristi", no)):
        ok(client.post(f"/polls/{poll['id']}/vote", json={"option_id": option["id"]}, headers=h[name]))
    open_view = ok(client.get(f"/polls/{poll['id']}", headers=dana))
    assert (open_view["voted_count"], open_view["not_voted_count"], open_view["my_option_id"]) == (3, 1, None)
    assert all(o["votes"] is None and o["voters"] is None for o in open_view["options"])  # totals hidden while open

    # The scheduler reminds only the member who hasn't voted.
    created = datetime.fromisoformat(poll["created_at"])
    deadline = datetime.fromisoformat(poll["deadline"])
    state = client.app.state
    with ExitStack() as stack:
        sockets = {
            name: stack.enter_context(
                client.websocket_connect(f"/trips/{trip_id}/live?token={h[name]['Authorization'].removeprefix('Bearer ')}")
            )
            for name in NAMES
        }
        halfway = created + (deadline - created) / 2 + timedelta(seconds=1)
        report = client.portal.call(poll_tick, state.sessionmaker, state.hub, state.settings, halfway)
        assert report.reminders == [(poll["id"], 1)]
        client.portal.call(state.hub.broadcast, trip_id, SENTINEL)
        received = {}
        for name, socket in sockets.items():
            events = []
            while (event := socket.receive_json()) != SENTINEL:
                events.append(event)
            received[name] = events
    assert received["Ana"] == received["Bogdan"] == received["Cristi"] == []
    assert [(e["type"], e["poll_id"], e["reminder"]) for e in received["Dana"]] == [("poll_reminder", poll["id"], 1)]

    # At the deadline the poll closes by itself; "Yes" wins and lands in the itinerary.
    report = client.portal.call(poll_tick, state.sessionmaker, state.hub, state.settings, deadline + timedelta(seconds=1))
    assert report.closed == [poll["id"]]
    closed = ok(client.get(f"/polls/{poll['id']}/results", headers=bogdan))
    assert (closed["status"], closed["winning_option_id"]) == ("closed", yes["id"])
    assert {o["label"]: (o["votes"], o["voters"]) for o in closed["options"]} == {"Yes": (2, None), "No": (1, None)}
    itinerary = ok(client.get(f"/trips/{trip_id}/itinerary", headers=dana))
    assert [d["day"] for d in itinerary["days"]] == ["2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22"]
    from_poll = [i for i in itinerary["unscheduled"] if i["source"] == "poll"]
    assert [(i["title"], i["cost_estimate"]) for i in from_poll] == [("Weihnachtsmarkt am Spittelberg", 30.0)]
    assert {i["source"] for i in itinerary["unscheduled"]} == {"poll", "feed", "manual"}

    # Another vote, from the suggestions, that Dana hasn't answered yet.
    chosen = [s for s in suggestions["suggestions"] if s["category"] == "activity"][:2]
    assert len(chosen) == 2
    second = ok(client.post(f"/trips/{trip_id}/polls", json=poll_draft(chosen, 4, datetime.now(UTC)), headers=bogdan), 201)

    # 7. An expense: Ana paid the deposit, split equally between the four.
    expense = ok(
        client.post(f"/trips/{trip_id}/expenses", json={"amount": 80, "currency": "EUR", "description": "Accommodation deposit"}, headers=ana),
        201,
    )
    assert expense["amount_ron"] == 400.0 and len(expense["shares"]) == 4
    money = ok(client.get(f"/trips/{trip_id}/expenses", headers=dana))
    assert money["my_net_ron"] == -100.0

    # 6. "What you missed": Dana hasn't opened the app for 3 days.
    async def away_three_days(session):
        await session.execute(
            update(TripMember)
            .where(TripMember.trip_id == trip_id, TripMember.user_id == ids["Dana"])
            .values(last_seen_at=datetime.now(UTC) - timedelta(days=3))
        )
        await session.commit()

    run_db(away_three_days)
    digest = ok(client.get(f"/trips/{trip_id}/digest", params={"today": "2026-12-18"}, headers=dana))
    assert digest["has_news"] and digest["generated_by"] == "rules"
    assert [(d["poll_id"], d["question"], d["winner_label"]) for d in digest["decisions"]] == [
        (poll["id"], "Shall we go to Weihnachtsmarkt am Spittelberg?", "Yes")
    ]
    assert digest["money"] == {"owe": 100.0, "owed_to_you": 0.0}
    assert [p["poll_id"] for p in digest["open_polls"]] == [second["id"]]
    assert digest["counts"]["new_expenses"] == 1
    text = " ".join(digest["lines"])
    assert "Spittelberg" in text and "100 lei" in text and second["question"] in text

    ok(client.post(f"/trips/{trip_id}/seen", headers=dana), 204)
    after = ok(client.get(f"/trips/{trip_id}/digest", headers=dana))
    # The poll was closed by a tick a day ahead, so only its decision still counts as news.
    assert set(after["counts"].values()) == {0} and after["money"]["owe"] == 100.0
