"""Anonymous budget (brief §8, §9): PUT/GET /trips/{id}/budget, GET /trips/{id}/budget/status. Step 3.

Each member's amount is private: only its owner ever reads it back. The group gets counts and, once
MIN_ANONYMOUS_GROUP budgets are set, a rounded range above the lowest one. Live events carry only counts.
"""

from decimal import ROUND_HALF_UP, Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Request, status
from pydantic import AfterValidator, BaseModel, BeforeValidator, Field
from sqlalchemy.dialects.postgresql import insert

from ..budget_rules import MIN_ANONYMOUS_GROUP, budget_counts, budget_range_label, group_budget_cap
from ..db import SessionDep
from ..models import Budget
from ..security import UserDep
from .trips import require_member

router = APIRouter(tags=["budget"])

MAX_BUDGET_LEI = 1_000_000
CENT = Decimal("0.01")


def _json_number(value: object) -> object:
    # Pydantic would also parse strings, and "1.250" (European thousands separator: 1250 lei) would become 1.25 lei.
    if isinstance(value, str):
        raise ValueError("must be a JSON number")
    return value


def _round_to_bani(value: Decimal) -> Decimal:
    rounded = value.quantize(CENT, rounding=ROUND_HALF_UP)
    if rounded <= 0:
        raise ValueError("must be at least 0.01")
    return rounded


# Lei, more than 0 and at most MAX_BUDGET_LEI, stored with 2 decimals.
BudgetAmount = Annotated[
    Decimal, BeforeValidator(_json_number), Field(gt=0, le=MAX_BUDGET_LEI), AfterValidator(_round_to_bani)
]


class BudgetIn(BaseModel):
    max_amount: BudgetAmount


class BudgetOut(BaseModel):
    max_amount: float | None  # None: not set yet
    currency: Literal["RON"] = "RON"


class BudgetRange(BaseModel):
    upper: int
    label: str


class BudgetStatus(BaseModel):
    set_count: int
    member_count: int
    you_set: bool
    min_group: int = MIN_ANONYMOUS_GROUP
    range: BudgetRange | None  # only once MIN_ANONYMOUS_GROUP budgets are set


@router.put("/trips/{trip_id}/budget", response_model=BudgetOut)
async def set_my_budget(trip_id: int, body: BudgetIn, request: Request, session: SessionDep, user: UserDep) -> BudgetOut:
    user_id = user.id
    await require_member(session, trip_id, user_id)
    _, member_count = await budget_counts(session, trip_id)
    if member_count < MIN_ANONYMOUS_GROUP:
        raise HTTPException(status.HTTP_409_CONFLICT, "budget_needs_three_members")

    upsert = insert(Budget).values(trip_id=trip_id, user_id=user_id, max_amount=body.max_amount, currency="RON")
    await session.execute(
        upsert.on_conflict_do_update(
            index_elements=[Budget.trip_id, Budget.user_id], set_={"max_amount": upsert.excluded.max_amount}
        )
    )
    await session.commit()

    set_count, member_count = await budget_counts(session, trip_id)
    # Counts only, never the range: the person next to you must not see it move when you tap (brief §8).
    await request.app.state.hub.broadcast(
        trip_id, {"type": "budget_status", "trip_id": trip_id, "set_count": set_count, "member_count": member_count}
    )
    return BudgetOut(max_amount=float(body.max_amount))


@router.get("/trips/{trip_id}/budget", response_model=BudgetOut)
async def read_my_budget(trip_id: int, session: SessionDep, user: UserDep) -> BudgetOut:
    """Your own amount, and only yours."""
    await require_member(session, trip_id, user.id)
    budget = await session.get(Budget, (trip_id, user.id))
    return BudgetOut(max_amount=None if budget is None else float(budget.max_amount))


@router.get("/trips/{trip_id}/budget/status", response_model=BudgetStatus)
async def read_budget_status(trip_id: int, session: SessionDep, user: UserDep) -> BudgetStatus:
    """What the group may know: how many budgets are set and a rounded range. Nothing individual."""
    await require_member(session, trip_id, user.id)
    set_count, member_count = await budget_counts(session, trip_id)
    cap = await group_budget_cap(session, trip_id)
    budget_range = None
    if cap is not None:
        upper, label = budget_range_label(cap)
        budget_range = BudgetRange(upper=upper, label=label)
    return BudgetStatus(
        set_count=set_count,
        member_count=member_count,
        you_set=await session.get(Budget, (trip_id, user.id)) is not None,
        range=budget_range,
    )
