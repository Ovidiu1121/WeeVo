"""AI suggestions that fit the group's anonymous budget (brief §4 module 6, §8, §9, §11). P1.

POST /trips/{id}/suggestions: once at least 3 members have set a budget, the LLM proposes stays,
activities and places to eat (or, without an LLM, a curated set for destinations we know), and code
keeps only what costs less than the group's cap per person. The cap itself never leaves the server:
the response carries counts, the rounded range label and the suggestions that fit.
"""

from typing import Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel

from ..budget_rules import budget_counts, budget_range_label, group_budget_cap
from ..db import SessionDep
from ..destinations import destination_key
from ..llm import generate_json, llm_configured
from ..models import Trip
from ..security import UserDep
from ..suggestion_data import curated_suggestions
from ..suggestion_filter import RequestedCategory, Suggestion, fit_budget
from ..suggestion_prompt import SYSTEM, LlmSuggestions, build_prompt, group_preferences, to_suggestions
from .trips import require_member

router = APIRouter(tags=["suggestions"])

Source = Literal["llm", "curated", "none"]
TIMEOUT_MS = 8_000  # someone is waiting on the screen; after this the curated set is shown instead


class SuggestionsIn(BaseModel):
    category: RequestedCategory = "all"


class SuggestionsOut(BaseModel):
    ready: bool  # at least 3 budgets set
    budgets_set: int
    members: int
    range_label: str | None  # rounded, e.g. "sub 800 lei/persoană"; never the cap
    generated_by: Source
    suggestions: list[Suggestion]


@router.post("/trips/{trip_id}/suggestions", response_model=SuggestionsOut)
async def suggest(
    trip_id: int, request: Request, session: SessionDep, user: UserDep, body: SuggestionsIn | None = None
) -> SuggestionsOut:
    await require_member(session, trip_id, user.id)
    category = (body or SuggestionsIn()).category
    budgets_set, members = await budget_counts(session, trip_id)
    cap = await group_budget_cap(session, trip_id)
    if cap is None:
        return SuggestionsOut(
            ready=False, budgets_set=budgets_set, members=members, range_label=None, generated_by="none", suggestions=[]
        )

    trip = await session.get(Trip, trip_id)
    assert trip is not None  # membership implies the trip exists
    key = destination_key(trip.destination)
    nights = max(1, (trip.end_date - trip.start_date).days)
    settings = request.app.state.settings

    generated_by: Source = "none"
    suggestions: list[Suggestion] = []
    if llm_configured(settings):
        prompt = build_prompt(
            destination=trip.destination,
            start_date=trip.start_date,
            end_date=trip.end_date,
            nights=nights,
            members=members,
            cap=cap,
            category=category,
            preferences=await group_preferences(session, trip_id, key),
        )
        answer = await generate_json(settings, prompt, LlmSuggestions, system=SYSTEM, timeout_ms=TIMEOUT_MS)
        if answer is not None:
            generated_by, suggestions = "llm", fit_budget(to_suggestions(answer), cap, category)
    if not suggestions:  # no LLM, it failed, or nothing it proposed fits: the curated set, where we have one
        curated = curated_suggestions(key, nights, settings.eur_to_ron)
        if curated is not None:
            generated_by, suggestions = "curated", fit_budget(curated, cap, category)

    return SuggestionsOut(
        ready=True,
        budgets_set=budgets_set,
        members=members,
        range_label=budget_range_label(cap)[1],
        generated_by=generated_by,
        suggestions=suggestions,
    )
