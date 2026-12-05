"""The budget rule for suggestions, enforced by code, not by the model (brief §8, §11).

Whatever the LLM or the curated set proposes, only what fits the group's cap leaves the server,
and nothing that mentions the cap itself (it is the lowest member's budget).
"""

import re
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel

Category = Literal["stay", "activity", "food"]
RequestedCategory = Literal["stay", "activity", "food", "all"]
CATEGORIES: tuple[Category, ...] = ("stay", "activity", "food")
MAX_SUGGESTIONS = 8


class Suggestion(BaseModel):
    id: str
    title: str
    category: Category
    price_estimate_ron: int  # lei, per person, for the whole trip (a stay covers every night)
    price_note: str
    description: str
    place_name: str | None
    confidence: float


def mentions_amount(text: str, amount: Decimal) -> bool:
    """Whether the amount's whole lei appear in the text as a number: 760, 760.00, 760,5, 1.250, 1,250 or 1 250.
    Digits inside a longer number or a word don't count."""
    whole = int(amount)
    forms = {str(whole), f"{whole:,}", f"{whole:,}".replace(",", "."), f"{whole:,}".replace(",", " ")}
    return any(re.search(rf"(?<![\w.,]){re.escape(form)}(?![\w]|[.,]\d{{3}})", text) for form in forms)


def _fits(suggestion: Suggestion, cap: Decimal) -> bool:
    # Strictly below the whole lei: a price equal to the cap would put the lowest member's budget in the response.
    if not 0 <= suggestion.price_estimate_ron < int(cap):
        return False
    text = " ".join(filter(None, (suggestion.title, suggestion.description, suggestion.price_note, suggestion.place_name)))
    return not mentions_amount(text, cap)


def fit_budget(suggestions: list[Suggestion], cap: Decimal, category: RequestedCategory) -> list[Suggestion]:
    """Only what everyone can afford: below the cap per person, in the asked category, no repeated titles,
    cheapest first, at most MAX_SUGGESTIONS. For "all", the categories take turns (stay, activity, food) so
    cheap snacks don't crowd out every stay; the picks are then sorted by price."""
    seen: set[str] = set()
    fitting: list[Suggestion] = []
    for suggestion in sorted(suggestions, key=lambda s: (s.price_estimate_ron, s.title)):
        title_key = suggestion.title.strip().casefold()
        if (category != "all" and suggestion.category != category) or title_key in seen or not _fits(suggestion, cap):
            continue
        seen.add(title_key)
        fitting.append(suggestion)
    if category != "all":
        return fitting[:MAX_SUGGESTIONS]

    queues = {name: [s for s in fitting if s.category == name] for name in CATEGORIES}
    picked: list[Suggestion] = []
    while len(picked) < MAX_SUGGESTIONS and any(queues.values()):
        for name in CATEGORIES:
            if queues[name] and len(picked) < MAX_SUGGESTIONS:
                picked.append(queues[name].pop(0))
    return sorted(picked, key=lambda s: (s.price_estimate_ron, s.title))
