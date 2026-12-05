"""The LLM side of the suggestions (brief §11): what goes into the prompt and what comes back.

The prompt gets only aggregates: the group's cap (allowed by §11), the member count, and the net 👍
per place and per category from the group's feed reactions. Never an individual budget, never who
reacted to what.
"""

import hashlib
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from pydantic import BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from .models import FeedItem, FeedReaction, TripMember
from .suggestion_filter import CATEGORIES, RequestedCategory, Suggestion

ASK_FOR = 12  # more than we show: code drops whatever doesn't fit the cap
ASK_FOR_ALL = 9  # three per category: a shorter answer keeps the "all" tab within the suggestions timeout
TOP_PLACES = 10

SYSTEM = (
    "You are a travel planner for a group of friends from Romania. You suggest real, existing places "
    "with realistic current prices. Write every user-facing field in Romanian, with diacritics. "
    "Never mention the group's budget or its maximum amount in any field."
)

CATEGORY_TEXT = {
    "stay": "places to stay (hotels, hostels, apartments); price = the whole stay, every night, per person sharing a room",
    "activity": "activities and sights; price = per person (ticket, plus a typical small spend if entry is free)",
    "food": "restaurants, cafés and street food; price = one typical meal per person",
}


class LlmSuggestion(BaseModel):
    title: str
    category: str
    price_estimate_ron: float | None
    price_note: str | None
    description: str
    place_name: str | None
    confidence: float


class LlmSuggestions(BaseModel):
    suggestions: list[LlmSuggestion]


@dataclass(frozen=True)
class Preferences:
    places: list[tuple[str, str | None, int]]  # (place name, category, net 👍), most liked first
    categories: dict[str, int]  # net 👍 per feed category


async def group_preferences(session: AsyncSession, trip_id: int, destination_key: str) -> Preferences:
    """Net 👍 of the trip's members on the clips of its feed (its own and the destination's collective one).
    Totals only: nothing about who reacted."""
    net = func.sum(FeedReaction.value).label("net")
    rows = (
        await session.execute(
            select(FeedItem.place_name, FeedItem.category, net)
            .join(FeedReaction, FeedReaction.feed_item_id == FeedItem.id)
            .join(TripMember, (TripMember.user_id == FeedReaction.user_id) & (TripMember.trip_id == trip_id))
            .where(or_(FeedItem.trip_id == trip_id, FeedItem.destination_key == destination_key))
            .group_by(FeedItem.place_name, FeedItem.category)
        )
    ).all()
    categories: dict[str, int] = {}
    places: list[tuple[str, str | None, int]] = []
    for place_name, category, total in rows:
        total = int(total or 0)
        if category:
            categories[category] = categories.get(category, 0) + total
        if place_name and total > 0:
            places.append((place_name, category, total))
    places.sort(key=lambda row: (-row[2], row[0]))
    return Preferences(places=places[:TOP_PLACES], categories=categories)


def build_prompt(
    *,
    destination: str,
    start_date: date,
    end_date: date,
    nights: int,
    members: int,
    cap: Decimal,
    category: RequestedCategory,
    preferences: Preferences,
) -> str:
    wanted = CATEGORIES if category == "all" else (category,)
    lines = [
        f"Suggest up to {ASK_FOR_ALL if category == 'all' else ASK_FOR} options for a group trip.",
        f"Destination: {destination}",
        f"Dates: {start_date.isoformat()} to {end_date.isoformat()} ({nights} nights)",
        f"Group size: {members} people",
        f"Group budget: at most {int(cap)} lei (RON) per person for the whole trip. "
        "Every option must cost at most this, per person. Prefer a spread of prices below it.",
        "Categories wanted:",
        *(f"- {name}: {CATEGORY_TEXT[name]}" for name in wanted),
    ]
    if preferences.places or preferences.categories:
        lines.append("What the group liked in its shared TikTok feed (net thumbs up, totals only):")
        lines += [f"- {name} ({cat or 'unknown'}): {score:+d}" for name, cat, score in preferences.places]
        if preferences.categories:
            lines.append(
                "By category: " + ", ".join(f"{cat} {score:+d}" for cat, score in sorted(preferences.categories.items()))
            )
        lines.append("Lean towards what the group liked; it's fine to include the liked places themselves.")
    lines += [
        "",
        "Return JSON: {\"suggestions\": [{title, category, price_estimate_ron, price_note, description, place_name, confidence}]}",
        f"- category: one of {', '.join(wanted)}",
        "- title: the place's name, short (max 80 characters), in Romanian where it has a Romanian name",
        "- price_estimate_ron: estimated price in lei per person as described above; null if you don't know",
        "- price_note: short Romanian note saying it's an estimate and what it covers, "
        f"e.g. \"estimare, pe persoană, {nights} nopți\"",
        "- description: one or two Romanian sentences on why it's worth it",
        "- place_name: the exact name to find it on a map",
        "- confidence: 0 to 1, how sure you are that the place exists and the price is right",
        "Only real places at the destination. No sponsored or invented places.",
    ]
    return "\n".join(lines)


def to_suggestions(result: LlmSuggestions) -> list[Suggestion]:
    """The model's answer as suggestions; anything malformed (unknown category, no price) is dropped."""
    suggestions = []
    for item in result.suggestions:
        title = item.title.strip()[:120]
        if item.category not in CATEGORIES or item.price_estimate_ron is None or not title:
            continue
        digest = hashlib.sha1(f"{item.category}:{title.casefold()}".encode()).hexdigest()[:10]
        suggestions.append(
            Suggestion(
                id=f"ai-{digest}",
                title=title,
                category=item.category,  # type: ignore[arg-type]  # checked against CATEGORIES above
                price_estimate_ron=round(item.price_estimate_ron),
                price_note=(item.price_note or "estimare, pe persoană").strip()[:120],
                description=item.description.strip()[:400],
                place_name=(item.place_name or "").strip()[:160] or None,
                confidence=min(1.0, max(0.0, item.confidence)),
            )
        )
    return suggestions
