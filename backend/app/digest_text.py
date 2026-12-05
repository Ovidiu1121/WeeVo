"""The words of "What you missed" (brief §11): 3–5 short English sentences, most important first.

The LLM writes them from the facts (prompt in English); without an LLM, or when its answer doesn't look right,
simple English rules write them. The facts come from app/digest_data.py, so nothing private reaches the prompt.
"""

import hashlib
import json
import re
from datetime import date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

from .config import Settings
from .digest_data import TRIP_ZONE, DigestFacts, local_today
from .llm import generate_text

NOTHING_NEW = "Nothing new since your last visit."
MAX_LINES = 5
MAX_LINE_LENGTH = 300

MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


# ---- English wording -----------------------------------------------------------------------------------------


def count_phrase(count: int, singular: str, plural: str) -> str:
    """"1 new message", "3 new messages"."""
    return f"1 {singular}" if count == 1 else f"{count} {plural}"


def lei(amount: Decimal) -> str:
    """1240.5 → "1,240.50 lei", 80 → "80 lei"."""
    cents = int((amount * 100).quantize(Decimal(1), rounding=ROUND_HALF_UP))
    whole, rest = divmod(abs(cents), 100)
    number = f"{whole:,}" + (f".{rest:02d}" if rest else "")
    return f"{number} lei"


def short_date(day: date) -> str:
    return f"{day.day} {MONTHS[day.month - 1]}"


def deadline_phrase(deadline: datetime, today: date | None = None) -> str:
    """"by today at 18:00", "by tomorrow at 09:30", "by 19 Dec at 18:00" (Bucharest time)."""
    local = deadline.astimezone(TRIP_ZONE)
    today = today or local_today()
    clock = local.strftime("%H:%M")
    if local.date() == today:
        return f"by today at {clock}"
    if local.date() == today + timedelta(days=1):
        return f"by tomorrow at {clock}"
    return f"by {short_date(local.date())} at {clock}"


def join_names(items: list[str]) -> str:
    if len(items) <= 1:
        return "".join(items)
    if len(items) == 2:
        return f"{items[0]} and {items[1]}"
    return ", ".join(items[:-1]) + " and " + items[-1]


def quoted(text: str) -> str:
    return f"\"{text}\""


# ---- Rule-based text -----------------------------------------------------------------------------------------


def _decisions_line(facts: DigestFacts) -> str | None:
    decisions = facts.decisions
    if not decisions:
        return None
    if len(decisions) == 1:
        decision = decisions[0]
        if decision.winner_label:
            return f"{quoted(decision.question)} was decided: {decision.winner_label} won."
        return f"The poll {quoted(decision.question)} closed without a winner."
    shown = [
        f"{quoted(d.question)} → {d.winner_label}" if d.winner_label else f"{quoted(d.question)} without a winner"
        for d in decisions[:3]
    ]
    extra = len(decisions) - len(shown)
    if extra:
        shown.append(f"{count_phrase(extra, 'more poll', 'more polls')}")
    return f"{count_phrase(len(decisions), 'poll', 'polls')} closed: {join_names(shown)}."


def _open_polls_line(facts: DigestFacts) -> str | None:
    polls = facts.open_polls
    if not polls:
        return None
    first = polls[0]
    if len(polls) == 1:
        return f"The poll {quoted(first.question)} is waiting for your vote, {deadline_phrase(first.deadline, facts.today)}."
    return (
        f"{count_phrase(len(polls), 'poll is', 'polls are')} waiting for your vote; the first closes "
        f"{deadline_phrase(first.deadline, facts.today)}: {quoted(first.question)}."
    )


def _money_line(facts: DigestFacts) -> str | None:
    owe, owed = facts.money.owe, facts.money.owed_to_you
    new = facts.counts.new_expenses
    added = f"{count_phrase(new, 'new expense was', 'new expenses were')} added with you" if new else None
    if owe > 0:
        position = f"you owe {lei(owe)} in total"
    elif owed > 0:
        position = f"the group owes you {lei(owed)}"
    else:
        position = None
    if added and position:
        return f"{added}; now {position}."
    if position:
        return position[0].upper() + position[1:] + "."
    if added:
        return f"{added}, and you're all settled up."
    return None


def _tomorrow_line(facts: DigestFacts) -> str | None:
    tomorrow = facts.tomorrow
    if not tomorrow or not tomorrow.items:
        return None
    first = tomorrow.items[0]
    what = first.title
    if first.start_time:
        what += f" at {first.start_time}"
    if first.place_name and first.place_name != first.title:
        what += f" ({first.place_name})"
    extra = len(tomorrow.items) - 1
    more = ""
    if extra:
        more = ", plus 1 more activity" if extra == 1 else f", plus {extra} more activities"
    return f"Tomorrow, {short_date(tomorrow.day)}: {what}{more}."


def _activity_line(facts: DigestFacts) -> str | None:
    counts = facts.counts
    parts = []
    if counts.new_messages:
        parts.append(f"{count_phrase(counts.new_messages, 'new message', 'new messages')} in the chat")
    if counts.new_feed_items:
        parts.append(f"{count_phrase(counts.new_feed_items, 'new clip', 'new clips')} in the feed")
    if counts.new_itinerary_items:
        parts.append(
            f"{count_phrase(counts.new_itinerary_items, 'new activity', 'new activities')} in the itinerary"
        )
    if not parts:
        return None
    return f"While you were away: {join_names(parts)}."


def _members_line(facts: DigestFacts) -> str | None:
    names = facts.new_member_names
    if not names:
        return None
    if len(names) == 1:
        return f"{names[0]} joined the trip."
    shown = names[:3] if len(names) <= 3 else names[:2] + [f"{len(names) - 2} more"]
    return f"{join_names(shown)} joined the trip."


def rule_lines(facts: DigestFacts) -> list[str]:
    """The summary without an LLM, most important first, at most five sentences."""
    if not facts.has_news:
        return [NOTHING_NEW]
    lines = [
        line
        for line in (
            _decisions_line(facts),
            _open_polls_line(facts),
            _money_line(facts),
            _tomorrow_line(facts),
            _activity_line(facts),
            _members_line(facts),
        )
        if line
    ]
    if len(lines) > MAX_LINES:  # the two least important share a line
        lines = lines[: MAX_LINES - 1] + [" ".join(lines[MAX_LINES - 1 :])]
    return lines


# ---- LLM text ------------------------------------------------------------------------------------------------

SYSTEM = (
    "You write the 'What you missed' summary of a group-trip planning app for friends. "
    "Write in English, warm and friendly, addressing the reader as \"you\". Use only the facts you are given: never invent names, places, amounts, times or "
    "decisions, and never guess who voted for what."
)


def prompt_facts(facts: DigestFacts) -> dict:
    """The facts as the model sees them: amounts and times already written out, so it copies them."""
    return {
        "trip": facts.trip_name,
        "destination": facts.destination,
        "polls_closed_since_last_visit": [
            {"question": d.question, "winner": d.winner_label or "no winner (tie or no votes)"} for d in facts.decisions
        ],
        "polls_waiting_for_your_vote": [
            {"question": p.question, "closes": deadline_phrase(p.deadline, facts.today)} for p in facts.open_polls
        ],
        "money": {
            "you_owe_in_total": lei(facts.money.owe) if facts.money.owe > 0 else None,
            "the_group_owes_you": lei(facts.money.owed_to_you) if facts.money.owed_to_you > 0 else None,
            "new_expenses_that_include_you": facts.counts.new_expenses,
        },
        "tomorrow": (
            {
                "date": short_date(facts.tomorrow.day),
                "plan": [
                    {"title": item.title, "time": item.start_time, "place": item.place_name}
                    for item in facts.tomorrow.items
                ],
            }
            if facts.tomorrow
            else None
        ),
        "new_chat_messages": facts.counts.new_messages,
        "new_tiktok_clips_in_feed": facts.counts.new_feed_items,
        "new_itinerary_items": facts.counts.new_itinerary_items,
        "people_who_joined": facts.new_member_names,
    }


def build_prompt(facts: DigestFacts) -> str:
    return (
        "Summarise for the reader what happened in their trip while they were away.\n"
        "Facts (JSON):\n"
        f"{json.dumps(prompt_facts(facts), ensure_ascii=False, indent=1)}\n\n"
        "Rules:\n"
        "- 3 to 5 short sentences, each on its own line. No bullets, numbering, markdown, emoji or greeting.\n"
        "- Most important first: decisions taken, votes waiting for the reader (with when they close), money the "
        "reader owes or is owed, tomorrow's plan, then the rest of the activity.\n"
        "- Skip facts that are empty, null or zero. Copy amounts, dates and times exactly as written.\n"
        "- Put poll questions in double quotes."
    )


_BULLET = re.compile(r"^\s*(?:[-*•·]|\d+[.)])\s*")


def clean_lines(text: str) -> list[str] | None:
    """The model's answer as lines, or None if it doesn't look like the summary we asked for."""
    lines = [_BULLET.sub("", line).strip().strip("*").strip() for line in text.splitlines()]
    lines = [line for line in lines if line]
    if not 1 <= len(lines) <= MAX_LINES or any(len(line) > MAX_LINE_LENGTH for line in lines):
        return None
    return lines


# The same facts give the same summary: no second LLM call when someone reopens the trip.
_cache: dict[str, list[str]] = {}
_CACHE_SIZE = 256


async def summary_lines(settings: Settings, facts: DigestFacts) -> tuple[list[str], str]:
    """(lines, generated_by): from the LLM when it is configured and answers well, else from the rules."""
    if not facts.has_news:
        return [NOTHING_NEW], "rules"
    prompt = build_prompt(facts)
    key = hashlib.sha256(prompt.encode()).hexdigest()
    if key in _cache:
        return _cache[key], "llm"
    text = await generate_text(settings, prompt, system=SYSTEM)
    lines = clean_lines(text) if text else None
    if lines is None:
        return rule_lines(facts), "rules"
    if len(_cache) >= _CACHE_SIZE:
        _cache.pop(next(iter(_cache)))
    _cache[key] = lines
    return lines, "llm"
