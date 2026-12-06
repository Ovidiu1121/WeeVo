""""Book & save": partner offers per trip (brief §16.3).

A curated partner catalogue, no LLM. "Fits everyone" uses the same rule as the suggestions (price strictly
below the group's anonymous cap, only once 3 budgets are set); the cap never leaves the server. "Fits your
budget" is computed from the viewer's own budget and only appears in that viewer's response.
"""

from fastapi import APIRouter, Request
from pydantic import BaseModel
from sqlalchemy import select

from ..budget_rules import budget_counts, budget_range_label, group_budget_cap
from ..db import SessionDep
from ..destinations import destination_key
from ..models import Budget, Trip
from ..offers_data import SECTION_TITLES, Kind, Offer, catalogue
from ..security import UserDep
from .trips import require_member

router = APIRouter(tags=["offers"])


class OfferOut(BaseModel):
    id: str
    title: str
    partner: str
    description: str
    price_ron: int | None
    price_note: str | None
    reservation_required: bool
    url: str
    partner_label: str
    fits_group: bool | None
    fits_you: bool | None


class SectionOut(BaseModel):
    kind: Kind
    title: str
    offers: list[OfferOut]


class OffersOut(BaseModel):
    ready: bool  # at least 3 budgets set
    range_label: str | None  # rounded, never the cap
    sections: list[SectionOut]


@router.get("/trips/{trip_id}/offers", response_model=OffersOut)
async def read_offers(trip_id: int, request: Request, session: SessionDep, user: UserDep) -> OffersOut:
    await require_member(session, trip_id, user.id)
    trip = await session.get(Trip, trip_id)
    assert trip is not None  # membership implies the trip exists
    _, members = await budget_counts(session, trip_id)
    cap = await group_budget_cap(session, trip_id)
    own = await session.scalar(select(Budget.max_amount).where(Budget.trip_id == trip_id, Budget.user_id == user.id))
    settings = request.app.state.settings
    offers = catalogue(
        destination_key(trip.destination), trip.destination, trip.start_date, trip.end_date, members, settings.eur_to_ron
    )

    def convert(kind: Kind, offer: Offer) -> OfferOut:
        priced = kind != "insurance" and offer.price_ron is not None
        fits_group = offer.price_ron < int(cap) if priced and cap is not None and offer.price_ron is not None else None
        fits_you = offer.price_ron <= own if priced and own is not None and offer.price_ron is not None else None
        return OfferOut(**vars(offer), fits_group=fits_group, fits_you=fits_you)

    kinds: tuple[Kind, ...] = ("stay", "activity", "insurance")
    return OffersOut(
        ready=cap is not None,
        range_label=budget_range_label(cap)[1] if cap is not None else None,
        sections=[
            SectionOut(kind=k, title=SECTION_TITLES[k], offers=[convert(k, o) for o in offers[k]]) for k in kinds
        ],
    )
