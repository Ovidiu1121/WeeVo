"""Poll rules as pure functions (no database, no web framework), so each one is easy to test.

Anonymity (brief §8): in an anonymous poll the group sees only how many people voted while it
is open, and only per-option totals once it closes; never who voted what. People who haven't
voted are only ever a number, in every poll.
"""

import math
from collections import Counter
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from datetime import datetime, timedelta

# Deadline limits for a new poll.
MIN_POLL_DURATION = timedelta(minutes=1)
MAX_POLL_DURATION = timedelta(days=30)
# Anyone in the trip can add options, up to this many per poll.
MAX_OPTIONS = 20

# Reminder k (1-3) is due once this share of the poll's time (created_at → deadline) has passed.
REMINDER_THRESHOLDS = (0.5, 0.75, 0.9)
MAX_REMINDERS = len(REMINDER_THRESHOLDS)


def due_reminder(created_at: datetime, deadline: datetime, now: datetime, reminders_sent: int) -> int | None:
    """The number of the reminder to send now (reminders_sent + 1), or None.

    Only the next reminder is ever due, so a poll gets at most one reminder per call,
    even when a late tick finds several thresholds already passed."""
    number = reminders_sent + 1
    if number > MAX_REMINDERS or now >= deadline:
        return None
    total = (deadline - created_at).total_seconds()
    if total <= 0:
        return None
    elapsed = (now - created_at).total_seconds()
    return number if elapsed >= REMINDER_THRESHOLDS[number - 1] * total else None


def winning_option(votes_per_option: Mapping[int, int]) -> int | None:
    """The option with the most votes cast. silence_rule "abstain": people who didn't vote are
    left out. A tie for first place, or no votes at all, means no winner."""
    ranked = sorted(((count, option_id) for option_id, count in votes_per_option.items() if count > 0), reverse=True)
    if not ranked or (len(ranked) > 1 and ranked[0][0] == ranked[1][0]):
        return None
    return ranked[0][1]


@dataclass(frozen=True)
class CastVote:
    """One counted vote, as the server knows it. Never sent to the app as such."""

    user_id: int
    option_id: int
    voter_name: str


@dataclass(frozen=True)
class OptionResult:
    votes: int | None  # None = hidden from the group
    voters: list[str] | None  # names; None = hidden from the group


def option_results(
    option_ids: Iterable[int], votes: Iterable[CastVote], *, is_anonymous: bool, closed: bool
) -> dict[int, OptionResult]:
    """What the group may see for each option:
    - not anonymous: totals and voter names, live;
    - anonymous and open: nothing per option (only how many voted, elsewhere);
    - anonymous and closed: totals only."""
    show_totals = closed or not is_anonymous
    show_names = not is_anonymous
    votes = list(votes)
    totals = Counter(vote.option_id for vote in votes)
    results = {}
    for option_id in option_ids:
        names = sorted(
            (vote.voter_name for vote in votes if vote.option_id == option_id), key=lambda name: (name.casefold(), name)
        )
        results[option_id] = OptionResult(
            votes=totals[option_id] if show_totals else None,
            voters=names if show_names else None,
        )
    return results


def label_key(label: str) -> str:
    """Options of one poll must differ ignoring case and extra spaces: "Da" and " da " are the same."""
    return " ".join(label.split()).casefold()


def has_duplicate_labels(labels: Iterable[str]) -> bool:
    keys = [label_key(label) for label in labels]
    return len(keys) != len(set(keys))


def _round(value: float) -> int:
    return math.floor(value + 0.5)  # half up, like the app's Math.round (Python's round() is half-even)


def time_left_text(seconds: float) -> str:
    """Romanian duration for "se închide în …": "2 min", "3 h", "1 zi", "2 zile", "20 de zile".
    The same rules as timeLeftText in the app (mobile/src/features/polls/rules.ts)."""
    if seconds < 60:
        return "mai puțin de un minut"
    minutes = _round(seconds / 60)
    if minutes < 60:
        return f"{minutes} min"
    hours = _round(seconds / 3600)
    if hours < 24:
        return f"{hours} h"
    days = _round(seconds / 86400)
    if days == 1:
        return "1 zi"
    return f"{days} de zile" if days % 100 == 0 or days % 100 >= 20 else f"{days} zile"


def reminder_text(question: str, seconds_left: float) -> tuple[str, str]:
    """Title and body of a reminder notification."""
    return "Mai ai de votat", f"„{question}” se închide în {time_left_text(seconds_left)}."
