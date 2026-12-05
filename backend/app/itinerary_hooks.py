"""Bridge between polls and the itinerary ("itinerary from votes", brief §4 module 4).

The poll closer calls add_poll_winner for every poll that closes with a winner, then commits and
broadcasts `itinerary_updated` when it returned an item.
"""

import re

from sqlalchemy.ext.asyncio import AsyncSession

from .models import FeedItem, ItineraryItem, Poll, PollOption

# Only these polls decide something that belongs in the day-by-day plan.
ITINERARY_KINDS = {"activity", "stay"}
# Winning labels that only say "yes": the plan takes its title from the question instead.
YES_LABELS = {"da", "yes", "sigur", "da mergem", "sigur că da"}
# „Mergem la Muzeul Albertina?" → „Muzeul Albertina". The longest prefix comes first.
QUESTION_PREFIXES = ("mergem la ", "mergem ", "vrem la ")
# „Muzeul Albertina, da sau nu?" (the demo's question, brief §12) → „Muzeul Albertina".
YES_OR_NO_SUFFIX = re.compile(r"[\s,]*\bda sau nu$", re.IGNORECASE)
TITLE_MAX = 160  # itinerary_items.title


def _words(label: str) -> list[str]:
    """Lowercase words, without punctuation: " Nu, mersi! " → ["nu", "mersi"]."""
    return re.findall(r"\w+", label.casefold())


def _is_no(label: str) -> bool:
    """„Nu", „No", „Nu mergem", „nu, mersi"...: a winning "no" adds nothing."""
    words = _words(label)
    return words == ["no"] or words[:1] == ["nu"]


def _is_yes(label: str) -> bool:
    return " ".join(_words(label)) in YES_LABELS


def _title_from_question(question: str) -> str:
    title = question.strip().rstrip("?").strip()
    for prefix in QUESTION_PREFIXES:
        if title[: len(prefix)].lower() == prefix:
            title = title[len(prefix) :]
            break
    title = YES_OR_NO_SUFFIX.sub("", title).strip()
    return title[:1].upper() + title[1:]


def _fit(title: str) -> str:
    return title if len(title) <= TITLE_MAX else title[: TITLE_MAX - 1].rstrip() + "…"


async def add_poll_winner(session: AsyncSession, poll: Poll, option: PollOption) -> ItineraryItem | None:
    """Adds the winning option of a closed poll to the trip's itinerary, when it fits, and returns the
    new item (None when nothing was added). The caller commits, then broadcasts `itinerary_updated`
    when an item was returned.

    Only activity and stay polls count, and a "no" winner adds nothing. The title is the place of the
    option's clip, else the question for a plain "yes", else the option's label. The item starts in
    „De programat" (no day) with the clip's place and coordinates and the option's price (else the clip's).
    """
    if poll.kind not in ITINERARY_KINDS or _is_no(option.label):
        return None
    clip = await session.get(FeedItem, option.feed_item_id) if option.feed_item_id is not None else None
    if clip is not None and clip.place_name:
        title = clip.place_name
    elif _is_yes(option.label):
        title = _title_from_question(poll.question)
    else:
        title = option.label.strip()
    cost = option.price_estimate
    if cost is None and clip is not None:
        cost = clip.price_estimate

    item = ItineraryItem(
        trip_id=poll.trip_id,
        title=_fit(title or poll.question.strip()),
        place_name=clip.place_name if clip else None,
        lat=clip.lat if clip else None,
        lng=clip.lng if clip else None,
        cost_estimate=cost,
        source="poll",
    )
    session.add(item)
    await session.flush()
    return item
