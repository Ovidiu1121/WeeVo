"""The demo CLI (app/demo.py): parsing, the "away" backdating and the whole §12 flow against the test app."""

import asyncio
import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import pytest
from sqlalchemy import select

from app import demo
from app.demo import State, main
from app.demo_api import DemoApi, DemoError
from app.demo_db import JOIN_MARGIN, mark_away, name_key
from app.feed_extraction import extract
from app.models import Trip, TripMember


# --- parsing ------------------------------------------------------------------------------------------------


def test_parse_names_strips_and_rejects_duplicates() -> None:
    assert demo.parse_names(" Bogdan, Carla ,") == ["Bogdan", "Carla"]
    with pytest.raises(DemoError):
        demo.parse_names("Zoë, zoe")
    with pytest.raises(DemoError):
        demo.parse_names(" , ")


@pytest.mark.parametrize(
    ("text", "amount"),
    [("900", 900.0), ("1500", 1500.0), ("1.500", 1500.0), ("12,50", 12.5), ("12.50", 12.5), ("800 lei", 800.0)],
)
def test_parse_amount(text: str, amount: float) -> None:
    assert demo.parse_amount(text) == amount


@pytest.mark.parametrize("text", ["", "abc", "0", "-5", "2000000"])
def test_parse_amount_rejects(text: str) -> None:
    with pytest.raises(DemoError):
        demo.parse_amount(text)


def test_parse_amounts_splits_on_commas() -> None:
    assert demo.parse_amounts("900,1500, 1.200") == [900.0, 1500.0, 1200.0]


def test_parse_reaction() -> None:
    assert [demo.parse_reaction(v) for v in ("up", "LIKE", "👍", "down", "-1", "none")] == [1, 1, 1, -1, -1, 0]
    with pytest.raises(DemoError):
        demo.parse_reaction("maybe")


def test_name_key_ignores_case_and_diacritics() -> None:
    assert name_key(" Zoë ") == name_key("zoe")


def _poll(poll_id: int, status: str, created_at: str) -> dict:
    return {
        "id": poll_id,
        "status": status,
        "created_at": created_at,
        "question": f"Q{poll_id}",
        "options": [{"id": poll_id * 10 + 1, "label": "Yes"}, {"id": poll_id * 10 + 2, "label": "No, thanks"}],
    }


def test_select_poll_latest_is_newest_open() -> None:
    polls = [_poll(1, "open", "2026-12-05T10:00:00Z"), _poll(2, "open", "2026-12-05T11:00:00Z"), _poll(3, "closed", "2026-12-05T12:00:00Z")]
    assert demo.select_poll(polls, "latest")["id"] == 2
    assert demo.select_poll(polls, "3")["id"] == 3
    with pytest.raises(DemoError):
        demo.select_poll([_poll(3, "closed", "2026-12-05T12:00:00Z")], "latest")
    with pytest.raises(DemoError):
        demo.select_poll(polls, "9")


def test_select_option_by_label_or_id() -> None:
    poll = _poll(1, "open", "x")
    assert demo.select_option(poll, "yes")["id"] == 11
    assert demo.select_option(poll, "no, THANKS")["id"] == 12
    assert demo.select_option(poll, "12")["id"] == 12
    with pytest.raises(DemoError, match="\"Yes\""):
        demo.select_option(poll, "Maybe")


def test_state_round_trip(tmp_path: Path) -> None:
    path = tmp_path / "s.json"
    state = State(base_url="http://x", trip_id=4, trip_name="Vienna", invite_code="ABC123")
    state.guests.append(demo.Guest("Bogdan", "tok", 2))
    state.save(path)
    loaded = State.load(path)
    assert loaded == state
    assert loaded.guest("bogdan").token == "tok"
    with pytest.raises(DemoError):
        loaded.guest("Carla")
    assert State.load(tmp_path / "missing.json") == State()


def test_pick_defaults_to_the_current_trip() -> None:
    state = State(trip_id=2)
    state.guests += [
        demo.Guest("Ana", "t1", 1, role="owner", trip_id=2),
        demo.Guest("Bogdan", "t2", 2, trip_id=2),
        demo.Guest("Carla", "t3", 3, trip_id=1),  # left over from an older trip
        demo.Guest("Dana", "t4", 4),  # her join failed
    ]
    assert [g.name for g in state.pick(None)] == ["Ana", "Bogdan"]
    assert [g.name for g in state.pick(None, default_members_only=True)] == ["Bogdan"]
    assert [g.name for g in state.pick("dana,carla")] == ["Dana", "Carla"]
    with pytest.raises(DemoError, match="join"):
        State().pick(None)


def test_demo_videos_skip_photos_and_duplicates() -> None:
    videos = demo.demo_videos()
    assert len(videos) == 38  # the team's 48 links: 10 photo slideshows (one listed twice) are skipped
    assert all("/video/" in video.url for video in videos)
    assert len({video.url for video in videos}) == len(videos)


def test_sample_messages_give_a_place_and_a_price_without_the_llm() -> None:
    """chat-sample must look good live even when Gemini is down: the rules alone find the place and the price."""
    for author, text in demo.SAMPLE_MESSAGES:
        result = asyncio.run(
            extract(text=text, author=author, destination="Vienna", destination_key="vienna", eur_to_ron=5.0, llm=None)
        )
        assert result.place_name, text
        assert result.price_estimate_ron, text
    authors = {video.author for video in demo.demo_videos()}
    assert all(author in authors for author, _ in demo.SAMPLE_MESSAGES)


def test_unreachable_backend_is_a_clear_error() -> None:
    def refuse(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused", request=request)

    api = DemoApi(httpx.Client(base_url="http://localhost:1", transport=httpx.MockTransport(refuse)))
    with pytest.raises(DemoError, match="The backend does not answer"):
        api.guest("Bogdan")


def test_reset_needs_yes(tmp_path: Path) -> None:
    lines: list[str] = []
    assert main(["--sessions", str(tmp_path / "s.json"), "reset-demo"], http=httpx.Client(), out=lines.append) == 1
    assert "--yes" in lines[-1]


# --- away: backdating in the database -----------------------------------------------------------------------


def test_mark_away_moves_last_seen_and_joins(client, make_group, user_id, run_db) -> None:
    trip, headers = make_group("Ana", "Bogdan", "Zoë")
    now = datetime.now(UTC)
    result = run_db(lambda session: mark_away(session, trip["id"], "zoe", 3, now=now))
    assert result.name == "Zoë" and result.user_id == user_id(headers[2]) and result.joins_moved == 3

    async def rows(session):
        members = (await session.scalars(select(TripMember).where(TripMember.trip_id == trip["id"]))).all()
        return {m.user_id: (m.last_seen_at, m.created_at) for m in members}, await session.get(Trip, trip["id"])

    members, trip_row = run_db(rows)
    since = now - timedelta(days=3)
    assert members[result.user_id][0] == since
    assert all(created < since - JOIN_MARGIN + timedelta(minutes=5) for _, created in members.values())
    assert trip_row.created_at < since
    # The others are marked as seen now: with their joins moved back, they'd get a summary of their own.
    assert members[user_id(headers[0])][0] == now and members[user_id(headers[1])][0] == now

    ana = client.get(f"/trips/{trip['id']}/digest", headers=headers[0]).json()
    assert not ana["has_news"]  # the organiser has nothing to catch up on

    # Everyone else's activity since then is "What you missed"; joining is not news (they were all already there).
    client.post(f"/trips/{trip['id']}/messages", json={"text": "I bought the tickets"}, headers=headers[1])
    digest = client.get(f"/trips/{trip['id']}/digest", headers=headers[2]).json()
    assert digest["has_news"] and digest["counts"]["new_messages"] == 1 and digest["counts"]["new_members"] == 0

    # Running it again doesn't push the joins further back.
    assert run_db(lambda session: mark_away(session, trip["id"], "Zoë", 3)).joins_moved == 0


def test_mark_away_unknown_or_bad_input(client, make_group, run_db) -> None:
    trip, _ = make_group("Ana", "Bogdan", "Carla")
    with pytest.raises(DemoError, match="Ana, Bogdan, Carla"):
        run_db(lambda session: mark_away(session, trip["id"], "Dana", 3))
    with pytest.raises(DemoError):
        run_db(lambda session: mark_away(session, trip["id"], "Ana", 0))
    with pytest.raises(DemoError):
        run_db(lambda session: mark_away(session, 999_999, "Ana", 3))


# --- the whole §12 flow, through the CLI, against the test app ---------------------------------------------


def test_demo_flow_happy_path(client, run_db, tmp_path: Path) -> None:
    sessions = tmp_path / "sessions.json"
    lines: list[str] = []

    def run(*argv: str) -> int:
        lines.clear()
        return main(["--sessions", str(sessions), *argv], http=client, run_db=run_db, out=lines.append)

    # Step 2: the organiser (here simulated too) creates the trip; three friends join with the code.
    assert run("new-trip", "--as", "Ana") == 0, lines
    state = State.load(sessions)
    assert state.trip_name == "Vienna, 19–22 Dec" and state.guests[0].role == "owner"
    assert run("join", state.invite_code.lower(), "--names", "Bogdan, Carla,Dana") == 0, lines
    assert "4 members" in lines[-2]
    state = State.load(sessions)
    assert [g.name for g in state.guests] == ["Ana", "Bogdan", "Carla", "Dana"]
    ana, dana = (f"Bearer {g.token}" for g in (state.guests[0], state.guests[3]))
    trip_id = state.trip_id

    # Joining again reuses the saved sessions.
    assert run("join", state.invite_code, "--names", "Bogdan") == 0, lines
    assert State.load(sessions).guest("Bogdan").token == state.guest("Bogdan").token

    # Step 3: budgets; amounts must match the members.
    assert run("budgets", "--amounts", "900") == 1 and "4 simulated members" in lines[-1]
    assert run("budgets", "--as", "Bogdan,Carla", "--amounts", "900,1500") == 0, lines
    assert "2/4 budgets set" in lines[-1]
    assert lines[0] == "[ok] Bogdan set their budget in secret"  # the jury may see this window
    assert not any("900" in line or "1500" in line for line in lines)
    assert run("budgets", "--as", "Ana,Dana", "--amounts", "1.200,1000") == 0, lines
    assert "4/4 budgets set; group:" in lines[-1]

    # Step 4: TikTok links in the chat reach the feed with the place and price; reactions are totals only.
    assert run("chat-sample", "--as", "Bogdan,Carla") == 0, lines
    assert len(lines) == 4
    feed = client.get(f"/trips/{trip_id}/feed", headers={"Authorization": ana}).json()
    assert len(feed) == 3
    spittelberg = next(item for item in feed if item["place_name"] and "Spittelberg" in item["place_name"])
    assert spittelberg["price_estimate"] == 30.0  # 6€ at 5 lei
    assert run("chat", "--as", "Carla", "Check this out too", "--clip", "5") == 0, lines
    assert run("react", "--item", str(spittelberg["id"])) == 0, lines
    assert "Total: 4 👍, 0 👎" in lines[-1]

    # Step 5: an anonymous 2-minute poll; everyone but Dana (the "away" phone) votes.
    assert run("poll", "--as", "Bogdan", "Albertina Museum, yes or no?", "--minutes", "2") == 0, lines
    assert run("vote", "--as", "Carla", "--option", "Maybe") == 1 and "\"Yes\", \"No\"" in lines[-1]
    assert run("vote-all", "--option", "yes", "--except", "Dana") == 0, lines
    assert "3/4 voted; 1 haven't yet" in lines[-1]

    # Step 6 material: an expense, tomorrow's plan, Dana away for 3 days.
    assert run("expense", "--as", "Bogdan", "Accommodation", "1200", "--split", "equal") == 0, lines
    assert "split equally between 4" in lines[-1]
    assert run("plan", "--as", "Carla", "Christkindlmarkt am Rathausplatz", "--day", "2026-12-19", "--time", "18:00") == 0
    assert run("away", "--name", "dana", "--days", "3") == 0, lines

    digest = client.get(f"/trips/{trip_id}/digest", params={"today": "2026-12-18"}, headers={"Authorization": dana}).json()
    assert digest["has_news"]
    assert digest["money"]["owe"] == 300.0
    assert [p["question"] for p in digest["open_polls"]] == ["Albertina Museum, yes or no?"]
    assert digest["counts"]["new_members"] == 0 and digest["counts"]["new_feed_items"] == 4
    assert digest["tomorrow"]["items"][0]["title"] == "Christkindlmarkt am Rathausplatz"
    since = datetime.fromisoformat(digest["since"])
    assert timedelta(days=3) <= datetime.now(UTC) - since < timedelta(days=3, minutes=1)

    assert run("digest", "--as", "Dana", "--today", "2026-12-18") == 0, lines
    assert lines[0].startswith("\"What you missed\" for Dana") and len(lines) > 1
    assert run("status") == 0, lines
    assert any("Poll" in line and "3/4 voted" in line for line in lines)
    assert any("Weihnachtsmarkt am Spittelberg, 30 lei" in line for line in lines)

    # Sessions are plain JSON with the tokens (gitignored file in backend/).
    assert {g["name"] for g in json.loads(sessions.read_text(encoding="utf-8"))["guests"]} == {"Ana", "Bogdan", "Carla", "Dana"}


def test_errors_exit_non_zero(client, tmp_path: Path) -> None:
    lines: list[str] = []
    argv = ["--sessions", str(tmp_path / "s.json")]
    assert main([*argv, "join", "ZZZZZZ", "--names", "Bogdan"], http=client, out=lines.append) == 1
    assert "invite_code_not_found" in lines[-1]
    assert main([*argv, "chat", "--as", "Bogdan", "hello"], http=client, out=lines.append) == 1
    assert "join" in lines[-1]


def test_reset_demo_wipes_and_seeds(database_url: str, tmp_path: Path) -> None:
    sessions = tmp_path / "s.json"
    sessions.write_text("{}", encoding="utf-8")
    lines: list[str] = []
    argv = ["--sessions", str(sessions), "reset-demo", "--yes", "--offline", "--database-url", database_url]
    assert main(argv, http=httpx.Client(), out=lines.append) == 0, lines
    assert "38 clips added" in lines[1]
    assert not sessions.exists()


def test_invite_me_creates_the_trip_and_invites_the_phones(client, tmp_path: Path) -> None:
    sessions = tmp_path / "sessions.json"
    lines: list[str] = []

    def run(*argv: str) -> int:
        lines.clear()
        return main(["--sessions", str(sessions), *argv], http=client, out=lines.append)

    ana = client.post("/auth/guest", json={"name": "Ana", "phone": "0722 123 456"}).json()
    ana_headers = {"Authorization": f"Bearer {ana['token']}"}
    assert run("invite-me", "--phone", "+40 722 123 456", "--phone", "0733 000 111") == 0, lines
    assert any("invited +40 722 123 456" in line for line in lines)
    assert any("no account yet" in line for line in lines)

    state = State.load(sessions)
    assert state.trip_name == "Trip to Wien Xmas Market"
    assert [g.name for g in state.guests] == ["Andrei", "Bogdan", "Carla"]
    assert {g.trip_id for g in state.guests} == {state.trip_id}

    [invite] = client.get("/me/invites", headers=ana_headers).json()
    assert invite["trip"]["id"] == state.trip_id and invite["invited_by"]["name"] == "Andrei"
    assert invite["trip"]["start_date"] == "2026-12-19" and invite["trip"]["destination"] == "Vienna"
    assert client.post(f"/invites/{invite['id']}/accept", headers=ana_headers).status_code == 200

    # The other commands work on that trip.
    assert run("budgets", "--amounts", "900,1500,1100") == 0, lines
    assert "3/4 budgets set" in lines[-1]
    assert run("poll", "--as", "Bogdan", "Albertina Museum, yes or no?") == 0, lines
    assert run("vote-all", "--option", "Yes") == 0, lines
    assert "3/4 voted" in lines[-1]
    assert run("invite-me", "--phone", "12") == 1 and "not a valid phone number" in lines[-1]
