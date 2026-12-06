"""Demo CLI for the jury demo (brief §12): drives the running backend over HTTP as the simulated members.

Run from backend/ (see DEMO.md at the repo root for the full runbook):

    uv run python -m app.demo invite-me --phone "0722 123 456"   # Andrei creates the trip and invites the phone(s)
    uv run python -m app.demo join K7M3QX --names "Bogdan,Carla"   # (rehearsal: when the trip comes from `new-trip`)
    uv run python -m app.demo budgets --amounts 900,1500
    uv run python -m app.demo chat-sample
    uv run python -m app.demo chat --as Bogdan "Let's go to Spittelberg, the punch is 6€" --clip 3
    uv run python -m app.demo react                       # every simulated member: 👍 on the newest clip
    uv run python -m app.demo poll --as Bogdan "Albertina Museum, yes or no?" --options "Yes,No" --minutes 2
    uv run python -m app.demo vote --as Carla --option Yes         # --poll latest by default
    uv run python -m app.demo vote-all --option Yes
    uv run python -m app.demo expense --as Bogdan "Accommodation" 1200 --split equal
    uv run python -m app.demo plan --as Carla "Christkindlmarkt am Rathausplatz" --day 2026-12-19 --time 18:00
    uv run python -m app.demo away --name Dana --days 3   # straight in the database: "What you missed" on Dana's phone
    uv run python -m app.demo digest --as Bogdan --today 2026-12-18
    uv run python -m app.demo status
    uv run python -m app.demo reset-demo --yes            # wipes the database, seeds the collective feed

Global options (before or after the command): --base-url (default $DEMO_BASE_URL or http://127.0.0.1:8000),
--sessions (default backend/.demo_sessions.json: the simulated members' tokens and the current trip).
Exit code 0 when everything worked, 1 on any error (the message says what to do), 2 on a usage error.
"""

import argparse
import asyncio
import json
import os
import re
import sys
from collections.abc import Callable, Sequence
from dataclasses import asdict, dataclass, field
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx

from .demo_api import DemoApi, DemoError
from .phone import normalize_phone
from .demo_db import DbRunner, database_name, database_runner, mark_away, name_key, reset_and_seed
from .seed_feed import default_clips_path, parse_lines

BACKEND_DIR = Path(__file__).resolve().parents[1]
DEFAULT_SESSIONS = BACKEND_DIR / ".demo_sessions.json"
DEFAULT_LINKS = BACKEND_DIR / "seed" / "vienna_links.txt"
DEFAULT_BASE_URL = "http://127.0.0.1:8000"  # not localhost: on Windows that tries IPv6 first (+2 s per command)

DEMO_TRIP = {"name": "Vienna, 19–22 Dec", "destination": "Vienna", "start_date": "2026-12-19", "end_date": "2026-12-22"}

# `invite-me`: Andrei (simulated) creates this trip and invites the presenters' phone numbers (brief §16.1).
INVITE_TRIP = DEMO_TRIP | {"name": "Trip to Wien Xmas Market"}
INVITE_ORGANISER = "Andrei"

# Chat messages for `chat-sample`: realistic English text that names a place and a price, so the AI extraction
# (or its rules, without Gemini) fills the clip's place and "How much?" live. Each goes with a clip of the
# team's Vienna links, picked by its author's handle (the first video of that author).
SAMPLE_MESSAGES: tuple[tuple[str, str], ...] = (
    ("@vienna_visitas", "Let's go to Spittelberg on Friday evening, the punch is 6€ and it's much cozier than downtown"),
    ("@foodiewien", "Garlic langos at the Naschmarkt, 5€ each. That is where I am eating on the first day 😍"),
    ("@anthonykatiekay", "The ice rink at Rathausplatz looks gorgeous in the evening, 12€ including skates"),
)


# --- simulated members (backend/.demo_sessions.json) ----------------------------------------------------------


@dataclass
class Guest:
    name: str
    token: str
    user_id: int
    role: str = "member"  # "owner" only for a trip created with `new-trip` (rehearsal without phones)
    trip_id: int | None = None  # the trip this guest joined last


@dataclass
class State:
    base_url: str | None = None
    trip_id: int | None = None
    trip_name: str | None = None
    invite_code: str | None = None
    guests: list[Guest] = field(default_factory=list)

    @classmethod
    def load(cls, path: Path) -> "State":
        if not path.is_file():
            return cls()
        data = json.loads(path.read_text(encoding="utf-8"))
        guests = [Guest(**guest) for guest in data.pop("guests", [])]
        return cls(**data, guests=guests)

    def save(self, path: Path) -> None:
        path.write_text(json.dumps(asdict(self), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    def find(self, name: str) -> Guest | None:
        return next((guest for guest in self.guests if name_key(guest.name) == name_key(name)), None)

    def guest(self, name: str) -> Guest:
        guest = self.find(name)
        if guest is None:
            known = ", ".join(g.name for g in self.guests) or "none (run `join`)"
            raise DemoError(f"\"{name}\" is not a simulated member. Simulated members: {known}")
        return guest

    def pick(self, names: str | None, *, default_members_only: bool = False) -> list[Guest]:
        """The guests named in a comma list; without one, every simulated member of the current trip
        (with default_members_only, its organiser only when there is nobody else)."""
        if names:
            return [self.guest(name) for name in parse_names(names)]
        in_trip = [g for g in self.guests if g.trip_id is not None and g.trip_id == self.trip_id]
        guests = [g for g in in_trip if g.role == "member"] if default_members_only else in_trip
        if not guests:
            guests = in_trip
        if not guests:
            raise DemoError("No simulated members yet: run `join <CODE> --names ...` first")
        return guests

    def require_trip(self) -> int:
        if self.trip_id is None:
            raise DemoError("No trip yet: run `join <CODE> --names ...` first")
        return self.trip_id


# --- parsing ------------------------------------------------------------------------------------------------


def parse_names(text: str) -> list[str]:
    """ "Bogdan, Carla" → ["Bogdan", "Carla"]. Duplicates (ignoring case and diacritics) are an error."""
    names = [name.strip() for name in text.split(",") if name.strip()]
    if not names:
        raise DemoError("The name list is empty")
    keys = [name_key(name) for name in names]
    if len(set(keys)) != len(keys):
        raise DemoError(f"Duplicate name in \"{text}\"")
    return names


_THOUSANDS = re.compile(r"\d{1,3}(?:\.\d{3})+")


def parse_amount(text: str) -> float:
    """Lei as people type them: "900", "1500", "1.500" (thousands separated by dots), "12,50" or "12.50"."""
    raw = text.strip().lower().removesuffix("lei").removesuffix("ron").strip()
    if _THOUSANDS.fullmatch(raw):
        raw = raw.replace(".", "")
    try:
        amount = float(raw.replace(",", "."))
    except ValueError:
        raise DemoError(f"\"{text}\" is not an amount") from None
    if not 0 < amount <= 1_000_000:
        raise DemoError(f"\"{text}\": the amount must be between 0 and 1,000,000")
    return amount


def parse_amounts(text: str) -> list[float]:
    """ "900,1500" → [900.0, 1500.0] (a comma separates amounts here)."""
    parts = [part for part in text.split(",") if part.strip()]
    if not parts:
        raise DemoError("The amount list is empty")
    return [parse_amount(part) for part in parts]


REACTIONS = {
    "up": 1, "like": 1, "yes": 1, "1": 1, "+1": 1, "👍": 1,
    "down": -1, "dislike": -1, "no": -1, "-1": -1, "👎": -1,
    "none": 0, "0": 0, "remove": 0,
}  # fmt: skip


def parse_reaction(text: str) -> int:
    value = REACTIONS.get(name_key(text))
    if value is None:
        raise DemoError(f"Unknown reaction \"{text}\": use up, down or none")
    return value


def select_poll(polls: list[dict], which: str) -> dict:
    """`latest`: the newest open poll. A number: that poll id."""
    if which == "latest":
        open_polls = [poll for poll in polls if poll["status"] == "open"]
        if not open_polls:
            raise DemoError("No open poll in the trip")
        return max(open_polls, key=lambda poll: (poll["created_at"], poll["id"]))
    if not which.isdigit():
        raise DemoError(f"--poll \"{which}\": use latest or a poll id")
    poll = next((poll for poll in polls if poll["id"] == int(which)), None)
    if poll is None:
        raise DemoError(f"Poll {which} is not in the trip")
    return poll


def select_option(poll: dict, wanted: str) -> dict:
    """An option by its label (ignoring case and diacritics) or by its id."""
    for option in poll["options"]:
        if name_key(option["label"]) == name_key(wanted) or str(option["id"]) == wanted.strip():
            return option
    labels = ", ".join(f"\"{option['label']}\"" for option in poll["options"])
    raise DemoError(f"No option \"{wanted}\" in \"{poll['question']}\". Options: {labels}")


def select_feed_item(items: list[dict], which: str) -> dict:
    if not items:
        raise DemoError(
            "The feed is still empty. Clips from the chat take a few seconds to show up: try again"
        )
    if which == "latest":
        return items[0]  # the API returns newest first
    item = next((item for item in items if str(item["id"]) == which.strip()), None)
    if item is None:
        raise DemoError(f"Clip {which} is not in the feed")
    return item


# --- the team's Vienna clips ------------------------------------------------------------------------------------


@dataclass(frozen=True)
class DemoVideo:
    short: str
    url: str  # the full link when seed/vienna_clips.json knows it (no network needed), else the short one
    author: str | None


def demo_videos(links: Path = DEFAULT_LINKS) -> list[DemoVideo]:
    """The playable videos of the team's links, in file order. Photo slideshows can't be embedded: skipped."""
    clips_path = default_clips_path(links)
    known = {}
    if clips_path.is_file():
        known = {entry["short"]: entry for entry in json.loads(clips_path.read_text(encoding="utf-8"))}
    videos = []
    for short, _ in parse_lines(links.read_text(encoding="utf-8")):
        entry = known.get(short)
        if entry is None:
            videos.append(DemoVideo(short, short, None))
        elif entry.get("kind") == "video" and entry.get("embeddable", True):
            videos.append(DemoVideo(short, entry["url"], entry.get("author")))
    return list({video.url: video for video in videos}.values())  # a link listed twice counts once


def video_by_author(videos: list[DemoVideo], author: str, used: set[str]) -> DemoVideo:
    for video in videos:
        if video.author == author and video.url not in used:
            return video
    for video in videos:  # the author isn't in the list (anymore): any clip not used yet
        if video.url not in used:
            return video
    raise DemoError("No clips left in seed/vienna_links.txt")


def clip_link(videos: list[DemoVideo], number: int, short: bool) -> str:
    if not 1 <= number <= len(videos):
        raise DemoError(f"--clip must be between 1 and {len(videos)}")
    video = videos[number - 1]
    return video.short if short else video.url


# --- commands -----------------------------------------------------------------------------------------------


@dataclass
class Context:
    args: argparse.Namespace
    api: DemoApi
    state: State
    sessions: Path
    out: Callable[[str], None]
    run_db: DbRunner | None

    def save(self) -> None:
        self.state.save(self.sessions)


def _ensure_guest(ctx: Context, name: str, role: str = "member") -> Guest:
    """The saved guest when the server still knows its token, otherwise a new guest session."""
    guest = ctx.state.find(name)
    if guest is not None and ctx.api.me(guest.token) is not None:
        return guest
    created = ctx.api.guest(name)
    fresh = Guest(name=created["user"]["name"], token=created["token"], user_id=created["user"]["id"], role=role)
    ctx.state.guests = [g for g in ctx.state.guests if name_key(g.name) != name_key(name)] + [fresh]
    ctx.save()
    return fresh


def _remember_trip(ctx: Context, trip: dict) -> None:
    state = ctx.state
    state.trip_id, state.trip_name, state.invite_code = trip["id"], trip["name"], trip["invite_code"]
    state.base_url = ctx.args.base_url
    ctx.save()


def cmd_new_trip(ctx: Context) -> None:
    """Rehearsal without phones: a simulated organiser creates the demo trip."""
    owner = _ensure_guest(ctx, ctx.args.as_, role="owner")
    body = DEMO_TRIP | {
        key: value
        for key, value in {
            "name": ctx.args.name, "destination": ctx.args.destination,
            "start_date": ctx.args.start, "end_date": ctx.args.end,
        }.items()
        if value
    }  # fmt: skip
    trip = ctx.api.create_trip(owner.token, body)
    owner.role, owner.trip_id = "owner", trip["id"]
    _remember_trip(ctx, trip)
    ctx.out(f"[ok] {owner.name} created \"{trip['name']}\" (trip {trip['id']}). Invite code: {trip['invite_code']}")


def cmd_join(ctx: Context) -> None:
    code = ctx.args.code.replace(" ", "").upper()
    trip = None
    for name in parse_names(ctx.args.names):
        guest = _ensure_guest(ctx, name)
        trip = ctx.api.join(guest.token, code)
        guest.role, guest.trip_id = ("owner" if trip["role"] == "owner" else "member"), trip["id"]
        _remember_trip(ctx, trip)
        ctx.out(f"[ok] {guest.name} joined \"{trip['name']}\" ({trip['member_count']} members)")
    assert trip is not None
    members = ", ".join(member["name"] for member in trip["members"])
    ctx.out(f"     Trip {trip['id']}, members: {members}")


def cmd_invite_me(ctx: Context) -> None:
    """Andrei creates the trip and invites the phone number(s); Bogdan and Carla join it by its code.
    The trip becomes "the demo trip" of every other command, like after `new-trip` + `join`."""
    invalid = [phone for phone in ctx.args.phone if normalize_phone(phone) is None]
    if invalid:  # checked before the trip exists, so a typo doesn't leave an extra trip behind
        raise DemoError(f"not a valid phone number: {', '.join(invalid)} (write 0722 123 456 or +40 722 123 456)")
    organiser = _ensure_guest(ctx, ctx.args.as_, role="owner")
    trip = ctx.api.create_trip(organiser.token, INVITE_TRIP)
    organiser.role, organiser.trip_id = "owner", trip["id"]
    _remember_trip(ctx, trip)
    ctx.out(f"[ok] {organiser.name} created \"{trip['name']}\" (trip {trip['id']}). Invite code: {trip['invite_code']}")
    for phone in ctx.args.phone:
        invite = ctx.api.invite_phone(organiser.token, trip["id"], phone)
        if invite["registered"]:
            ctx.out(f"[ok] {organiser.name} invited {phone}: the invite is on that phone now (Accept / Decline)")
        else:
            ctx.out(f"[warn] {phone} has no account yet: the invite waits and shows up when an account with this number exists")
    for name in ("Bogdan", "Carla"):
        guest = _ensure_guest(ctx, name)
        joined = ctx.api.join(guest.token, trip["invite_code"])
        guest.role, guest.trip_id = "member", joined["id"]
        ctx.out(f"[ok] {guest.name} joined \"{joined['name']}\" ({joined['member_count']} members)")
    ctx.save()


def cmd_budgets(ctx: Context) -> None:
    trip_id = ctx.state.require_trip()
    amounts = parse_amounts(ctx.args.amounts)
    guests = ctx.state.pick(ctx.args.as_)
    if len(amounts) != len(guests):
        names = ", ".join(guest.name for guest in guests)
        raise DemoError(
            f"{len(amounts)} amounts for {len(guests)} simulated members ({names}): give one per member or "
            f"pick them with --as"
        )
    for guest, amount in zip(guests, amounts):
        ctx.api.set_budget(guest.token, trip_id, amount)
        ctx.out(f"[ok] {guest.name} set their budget in secret")
    status = ctx.api.budget_status(guests[0].token, trip_id)
    ctx.out(f"     {status['set_count']}/{status['member_count']} budgets set" + _range_text(status))


def _range_text(status: dict) -> str:
    budget_range = status.get("range")
    return f"; group: {budget_range['label']}" if budget_range else f" (the range appears from {status['min_group']} members)"


def _post(ctx: Context, guest: Guest, trip_id: int, text: str) -> None:
    message = ctx.api.post_message(guest.token, trip_id, text)
    ctx.out(f"[ok] {guest.name}: {message['text']}")


def cmd_chat(ctx: Context) -> None:
    trip_id = ctx.state.require_trip()
    guest = ctx.state.guest(ctx.args.as_)
    text = ctx.args.text
    if ctx.args.clip is not None:
        text = f"{text} {clip_link(demo_videos(ctx.args.links), ctx.args.clip, ctx.args.short_links)}"
    _post(ctx, guest, trip_id, text)
    if "tiktok.com" in text:
        ctx.out("     The clip reaches the feed in a few seconds (the AI reads the text)")


def cmd_chat_sample(ctx: Context) -> None:
    trip_id = ctx.state.require_trip()
    senders = ctx.state.pick(ctx.args.as_, default_members_only=True)
    videos = demo_videos(ctx.args.links)
    used: set[str] = set()
    count = max(1, min(ctx.args.count, len(SAMPLE_MESSAGES)))
    for index, (author, text) in enumerate(SAMPLE_MESSAGES[:count]):
        video = video_by_author(videos, author, used)
        used.add(video.url)
        _post(ctx, senders[index % len(senders)], trip_id, f"{text} {video.short if ctx.args.short_links else video.url}")
    ctx.out("     The clips reach the group feed in a few seconds, with place and price extracted")


def cmd_poll(ctx: Context) -> None:
    trip_id = ctx.state.require_trip()
    guest = ctx.state.guest(ctx.args.as_)
    if ctx.args.minutes < 1:
        raise DemoError("--minutes must be at least 1")
    deadline = datetime.now(UTC) + timedelta(minutes=ctx.args.minutes, seconds=5)  # 5 s for the request itself
    body = {
        "question": ctx.args.question,
        "kind": ctx.args.kind,
        "is_anonymous": ctx.args.anonymous,
        "deadline": deadline.isoformat(),
        "options": [{"label": label} for label in parse_names(ctx.args.options)],
    }
    poll = ctx.api.create_poll(guest.token, trip_id, body)
    kind = "anonymous" if poll["is_anonymous"] else "named"
    ctx.out(f"[ok] {guest.name} started poll {poll['id']} \"{poll['question']}\" ({kind}), closes in {ctx.args.minutes:g} min")
    ctx.out(f"     Options: {', '.join(option['label'] for option in poll['options'])}")


def _vote(ctx: Context, guests: list[Guest]) -> None:
    trip_id = ctx.state.require_trip()
    poll = select_poll(ctx.api.polls(guests[0].token, trip_id), ctx.args.poll)
    option = select_option(poll, ctx.args.option)
    result = poll
    for guest in guests:
        result = ctx.api.vote(guest.token, poll["id"], option["id"])
        ctx.out(f"[ok] {guest.name} voted \"{option['label']}\" on \"{poll['question']}\"")
    ctx.out(f"     {result['voted_count']}/{result['members']} voted; {result['not_voted_count']} haven't yet")


def cmd_vote(ctx: Context) -> None:
    _vote(ctx, [ctx.state.guest(ctx.args.as_)])


def cmd_vote_all(ctx: Context) -> None:
    skip = {name_key(name) for name in parse_names(ctx.args.except_)} if ctx.args.except_ else set()
    guests = [guest for guest in ctx.state.pick(None) if name_key(guest.name) not in skip]
    if not guests:
        raise DemoError("No simulated member left to vote")
    _vote(ctx, guests)


def cmd_react(ctx: Context) -> None:
    trip_id = ctx.state.require_trip()
    guests = ctx.state.pick(ctx.args.as_)
    value = parse_reaction(ctx.args.value)
    item = select_feed_item(ctx.api.feed(guests[0].token, trip_id, ctx.args.scope), ctx.args.item)
    label = item["place_name"] or item["author"] or f"clip {item['id']}"
    result = None
    for guest in guests:
        result = ctx.api.react(guest.token, item["id"], value)
        word = {1: "👍", -1: "👎", 0: "no reaction"}[value]
        ctx.out(f"[ok] {guest.name}: {word} on \"{label}\"")
    assert result is not None
    ctx.out(f"     Total: {result['likes']} 👍, {result['dislikes']} 👎 (anonymous, totals only)")


def cmd_expense(ctx: Context) -> None:
    trip_id = ctx.state.require_trip()
    guest = ctx.state.guest(ctx.args.as_)
    amount = parse_amount(ctx.args.amount)
    body = {"amount": amount, "currency": ctx.args.currency, "description": ctx.args.description, "split_type": "equal"}
    expense = ctx.api.add_expense(guest.token, trip_id, body)
    shares = len(expense["shares"])
    ctx.out(
        f"[ok] {guest.name} paid for \"{expense['description']}\": {expense['amount']:g} {expense['currency']}"
        f" = {expense['amount_ron']:g} lei, split equally between {shares}"
    )


def cmd_plan(ctx: Context) -> None:
    trip_id = ctx.state.require_trip()
    guest = ctx.state.guest(ctx.args.as_)
    body = {"title": ctx.args.title, "day": ctx.args.day, "start_time": ctx.args.time, "place_name": ctx.args.place}
    item = ctx.api.add_itinerary_item(guest.token, trip_id, {key: value for key, value in body.items() if value})
    when = " ".join(part for part in (item["day"], item["start_time"]) if part) or "to schedule"
    ctx.out(f"[ok] {guest.name} added \"{item['title']}\" to the itinerary ({when})")


def cmd_digest(ctx: Context) -> None:
    trip_id = ctx.state.require_trip()
    guest = ctx.state.guest(ctx.args.as_)
    digest = ctx.api.digest(guest.token, trip_id, ctx.args.today)
    ctx.out(f"\"What you missed\" for {guest.name} (since {digest['since']}, {digest['generated_by']}):")
    if not digest["has_news"]:
        ctx.out("     nothing new")
    for line in digest["lines"]:
        ctx.out(f"   - {line}")


def cmd_status(ctx: Context) -> None:
    trip_id = ctx.state.require_trip()
    viewer = ctx.state.pick(None)[0]
    trip = ctx.api.trip(viewer.token, trip_id)
    ctx.out(f"Trip {trip['id']} \"{trip['name']}\", code {trip['invite_code']}, backend {ctx.args.base_url}")
    ctx.out(f"  Members ({trip['member_count']}): {', '.join(m['name'] + (' (organizer)' if m['role'] == 'owner' else '') for m in trip['members'])}")
    ctx.out(f"  Simulated: {', '.join(guest.name for guest in ctx.state.guests)}")
    try:
        status = ctx.api.budget_status(viewer.token, trip_id)
        ctx.out(f"  Budgets: {status['set_count']}/{status['member_count']} set{_range_text(status)}")
    except DemoError as error:
        ctx.out(f"  Budgets: {error}")
    for poll in ctx.api.polls(viewer.token, trip_id):
        ctx.out(f"  Poll {poll['id']} \"{poll['question']}\": {poll['status']}, {poll['voted_count']}/{poll['members']} voted")
    feed = ctx.api.feed(viewer.token, trip_id)
    collective = ctx.api.feed(viewer.token, trip_id, "collective")
    ctx.out(f"  Feed: {len(feed)} group clips, {len(collective)} in \"Everyone\"")
    for item in feed:
        parts = [item["place_name"]] if item["place_name"] else []
        if item["price_estimate"] is not None:
            parts.append(f"{item['price_estimate']:g} lei")
        parts.append(f"{item['likes']} 👍")
        author = f" [{item['author']}]" if item["author"] else ""
        ctx.out(f"    - {', '.join(parts)}{author}")


def cmd_clips(ctx: Context) -> None:
    videos = demo_videos(ctx.args.links)
    ctx.out(f"Video clips in {ctx.args.links.name} (the number goes to `chat --clip N`):")
    for number, video in enumerate(videos, start=1):
        ctx.out(f"  {number:2}. {video.author or '':<24} {video.url}")


def cmd_away(ctx: Context) -> None:
    trip_id = ctx.args.trip or ctx.state.require_trip()
    run_db = ctx.run_db or database_runner(ctx.args.database_url or _settings().database_url)
    result = run_db(lambda session: mark_away(session, trip_id, ctx.args.name, ctx.args.days))
    local = result.last_seen_at.astimezone().strftime("%d.%m %H:%M")
    ctx.out(f"[ok] {result.name} \"hasn't opened the app\" since {local} ({ctx.args.days:g} days)")
    if result.joins_moved:
        ctx.out(f"     {result.joins_moved} trip joins moved to before then, so they don't show up as news")
    ctx.out(f"     On {result.name}'s phone: go back to \"My trips\", then open the trip (or reload the app) "
            "to see \"What you missed\". Don't tap \"Got it\" before.")  # fmt: skip


def _settings():
    from .config import get_settings

    return get_settings()


def cmd_reset_demo(ctx: Context) -> None:
    settings = _settings()
    if ctx.args.database_url:
        settings = settings.model_copy(update={"database_url": ctx.args.database_url})
    if ctx.args.offline:
        settings = settings.model_copy(update={"network_enabled": False})
    database = database_name(settings.database_url)
    if not ctx.args.yes:
        raise DemoError(
            f"reset-demo wipes ALL the data in the database \"{database}\". Run it again with --yes"
        )
    report = asyncio.run(reset_and_seed(settings, ctx.args.links, ctx.args.destination))
    ctx.out(f"[ok] Database \"{database}\" wiped and recreated")
    ctx.out(
        f"[ok] Collective feed \"{ctx.args.destination}\": {len(report.added)} clips added, "
        f"{len(report.skipped)} skipped (photo slideshows)"
    )
    if ctx.sessions.exists():
        ctx.sessions.unlink()
        ctx.out(f"[ok] Simulated sessions deleted ({ctx.sessions.name}): they are not valid after a reset")
    ctx.out("     On the phones the app goes back to the name screen. Restart the backend (uvicorn), so the phones")
    ctx.out("     don't stay connected to the old trips (ids start again from 1)")


COMMANDS: dict[str, Callable[[Context], None]] = {
    "new-trip": cmd_new_trip,
    "join": cmd_join,
    "invite-me": cmd_invite_me,
    "budgets": cmd_budgets,
    "chat": cmd_chat,
    "chat-sample": cmd_chat_sample,
    "poll": cmd_poll,
    "vote": cmd_vote,
    "vote-all": cmd_vote_all,
    "react": cmd_react,
    "expense": cmd_expense,
    "plan": cmd_plan,
    "digest": cmd_digest,
    "status": cmd_status,
    "clips": cmd_clips,
    "away": cmd_away,
    "reset-demo": cmd_reset_demo,
}


# --- argument parsing ---------------------------------------------------------------------------------------


def build_parser() -> argparse.ArgumentParser:
    common = argparse.ArgumentParser(add_help=False)
    # SUPPRESS: given after the command, they override the main parser's defaults; not given, they don't.
    common.add_argument("--base-url", default=argparse.SUPPRESS, help="backend URL (default http://127.0.0.1:8000)")
    common.add_argument("--sessions", type=Path, default=argparse.SUPPRESS, help="simulated members' sessions file")

    parser = argparse.ArgumentParser(prog="python -m app.demo", description="Simulated members for the jury demo (brief §12).")
    parser.add_argument("--base-url", default=os.environ.get("DEMO_BASE_URL", DEFAULT_BASE_URL))
    parser.add_argument("--sessions", type=Path, default=Path(os.environ.get("DEMO_SESSIONS", DEFAULT_SESSIONS)))
    sub = parser.add_subparsers(dest="command", required=True, metavar="command")

    def command(name: str, help_text: str) -> argparse.ArgumentParser:
        return sub.add_parser(name, help=help_text, description=help_text, parents=[common])

    p = command("new-trip", "rehearsal without phones: a simulated organiser creates the demo trip")
    p.add_argument("--as", dest="as_", required=True, metavar="NAME")
    p.add_argument("--name", help=f"default \"{DEMO_TRIP['name']}\"")
    p.add_argument("--destination")
    p.add_argument("--start", help="YYYY-MM-DD")
    p.add_argument("--end", help="YYYY-MM-DD")

    p = command("join", "create the simulated guests and join them to the trip")
    p.add_argument("code", help="the invite code shown on the organiser's phone")
    p.add_argument("--names", required=True, help='e.g. "Bogdan,Carla"')

    p = command("invite-me", "Andrei creates the trip, invites the phone number(s), Bogdan and Carla join")
    p.add_argument("--phone", action="append", required=True, metavar="NUMBER", help="repeat for a second phone")
    p.add_argument("--as", dest="as_", default=INVITE_ORGANISER, metavar="NAME", help=f"default {INVITE_ORGANISER}")

    p = command("budgets", "the simulated members set their secret budgets (lei)")
    p.add_argument("--amounts", required=True, help="one per simulated member, in order, e.g. 900,1500")
    p.add_argument("--as", dest="as_", metavar="NAMES", help="who, comma separated (default: every simulated member)")

    p = command("chat", "send a chat message as a simulated member")
    p.add_argument("--as", dest="as_", required=True, metavar="NAME")
    p.add_argument("text")
    p.add_argument("--clip", type=int, metavar="N", help="append the N-th video of seed/vienna_links.txt")
    p.add_argument("--short-links", action="store_true", help="send vm.tiktok.com links (needs internet on the server)")
    p.add_argument("--links", type=Path, default=DEFAULT_LINKS)

    p = command("chat-sample", "2-3 messages with a TikTok link, a place and a price")
    p.add_argument("--count", type=int, default=len(SAMPLE_MESSAGES))
    p.add_argument("--as", dest="as_", metavar="NAMES", help="senders, in turn (default: the simulated members)")
    p.add_argument("--short-links", action="store_true", help="send vm.tiktok.com links (needs internet on the server)")
    p.add_argument("--links", type=Path, default=DEFAULT_LINKS)

    p = command("poll", "start a poll as a simulated member")
    p.add_argument("--as", dest="as_", required=True, metavar="NAME")
    p.add_argument("question")
    p.add_argument("--options", default="Yes,No", help='comma separated (default "Yes,No")')
    p.add_argument("--minutes", type=float, default=2.0, help="deadline in minutes (default 2, at least 1)")
    p.add_argument("--kind", default="activity", choices=["destination", "dates", "stay", "activity", "other"])
    p.add_argument("--anonymous", action=argparse.BooleanOptionalAction, default=True, help="default: anonymous")

    for name, help_text in (("vote", "one simulated member votes"), ("vote-all", "every simulated member votes")):
        p = command(name, help_text)
        if name == "vote":
            p.add_argument("--as", dest="as_", required=True, metavar="NAME")
        else:
            p.add_argument("--except", dest="except_", metavar="NAMES", help="simulated members who don't vote")
        p.add_argument("--poll", default="latest", help="latest (the newest open poll) or a poll id")
        p.add_argument("--option", required=True, help="the option's label (e.g. Yes) or id")

    p = command("react", "👍/👎 on a clip of the feed (anonymous)")
    p.add_argument("--as", dest="as_", metavar="NAMES", help="default: every simulated member")
    p.add_argument("--item", default="latest", help="latest (newest clip) or a feed item id")
    p.add_argument("--scope", default="trip", choices=["trip", "collective"])
    p.add_argument("--value", default="up", help="up, down or none")

    p = command("expense", "a simulated member pays for something, split equally")
    p.add_argument("--as", dest="as_", required=True, metavar="NAME")
    p.add_argument("description")
    p.add_argument("amount")
    p.add_argument("--currency", default="RON", choices=["RON", "EUR"])
    p.add_argument("--split", default="equal", choices=["equal"], help="equal between every member")

    p = command("plan", "add an item to the itinerary (e.g. on the first day, for the Tomorrow view)")
    p.add_argument("--as", dest="as_", required=True, metavar="NAME")
    p.add_argument("title")
    p.add_argument("--day", help="YYYY-MM-DD (default: to schedule)")
    p.add_argument("--time", help="HH:MM")
    p.add_argument("--place")

    p = command("digest", "print What you missed as a simulated member sees it")
    p.add_argument("--as", dest="as_", required=True, metavar="NAME")
    p.add_argument("--today", help="pretend today is YYYY-MM-DD (like EXPO_PUBLIC_DEMO_TODAY)")

    command("status", "the trip, members, budgets, polls and feed as the backend sees them")

    p = command("clips", "list the playable videos of seed/vienna_links.txt, numbered for `chat --clip N`")
    p.add_argument("--links", type=Path, default=DEFAULT_LINKS)

    p = command("away", "a real member 'hasn't opened the app for N days' (database, not HTTP)")
    p.add_argument("--name", required=True, help="the member's name as shown in the trip")
    p.add_argument("--days", type=float, default=3.0)
    p.add_argument("--trip", type=int, help="trip id (default: the trip of the last `join`)")
    p.add_argument("--database-url", help="default: DATABASE_URL from backend/.env")

    p = command("reset-demo", "wipe the database and seed the collective feed again")
    p.add_argument("--yes", action="store_true", help="really wipe every table")
    p.add_argument("--offline", action="store_true", help="seed without internet (no AI, no geocoding)")
    p.add_argument("--links", type=Path, default=DEFAULT_LINKS)
    p.add_argument("--destination", default="Vienna")
    p.add_argument("--database-url", help="default: DATABASE_URL from backend/.env")
    return parser


def main(
    argv: Sequence[str] | None = None,
    *,
    http: httpx.Client | None = None,
    run_db: DbRunner | None = None,
    out: Callable[[str], None] | None = None,
) -> int:
    """Runs one command. Tests inject `http` (the app's TestClient), `run_db` and `out`. Returns the exit code."""
    out = out or print
    args = build_parser().parse_args(argv)
    own_http = http is None
    client = http or httpx.Client(base_url=args.base_url, timeout=httpx.Timeout(30.0))
    try:
        ctx = Context(args, DemoApi(client), State.load(args.sessions), args.sessions, out, run_db)
        COMMANDS[args.command](ctx)
        return 0
    except DemoError as error:
        out(f"[error] {error}")
        return 1
    except json.JSONDecodeError as error:
        out(f"[error] {args.sessions} is not valid JSON ({error}); delete it and run `join` again")
        return 1
    finally:
        if own_http:
            client.close()


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        # 👍 on any console; piped to a file, UTF-8.
        sys.stdout.reconfigure(encoding="utf-8" if not sys.stdout.isatty() else None, errors="replace")
    sys.exit(main())
