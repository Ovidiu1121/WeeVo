"""Anonymous budget rules (brief §8), shared by the budget and suggestions features.

The group's cap (the lowest budget among the members) never leaves the server: clients get only
counts and a rounded label. It may go into an LLM prompt only as the group's aggregate cap (§11).
"""

from decimal import Decimal

from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .models import Budget, TripMember

# With fewer people, an anonymous budget makes no sense (brief §8).
MIN_ANONYMOUS_GROUP = 3

# Budgets of current members only.
_MEMBER_BUDGETS = and_(TripMember.trip_id == Budget.trip_id, TripMember.user_id == Budget.user_id)


async def budget_counts(session: AsyncSession, trip_id: int) -> tuple[int, int]:
    """(how many members have set a budget, how many members the trip has)."""
    member_count = await session.scalar(
        select(func.count()).select_from(TripMember).where(TripMember.trip_id == trip_id)
    )
    set_count = await session.scalar(
        select(func.count()).select_from(Budget).join(TripMember, _MEMBER_BUDGETS).where(Budget.trip_id == trip_id)
    )
    return int(set_count or 0), int(member_count or 0)


async def group_budget_cap(session: AsyncSession, trip_id: int) -> Decimal | None:
    """The most every member can spend (lowest budget, lei/person), or None while fewer than
    MIN_ANONYMOUS_GROUP budgets are set. Server-side only: never return it to a client."""
    set_count, _ = await budget_counts(session, trip_id)
    if set_count < MIN_ANONYMOUS_GROUP:
        return None
    return await session.scalar(
        select(func.min(Budget.max_amount)).join(TripMember, _MEMBER_BUDGETS).where(Budget.trip_id == trip_id)
    )


def budget_range_label(cap: Decimal) -> tuple[int, str]:
    """Rounded, never exact: the cap rounded up past the next step. 760 → (800, "sub 800 lei/persoană");
    800 → (900, ...). Steps: 100 lei under 2.000, 250 under 5.000, 500 above."""
    step = 100 if cap < 2000 else 250 if cap < 5000 else 500
    upper = (int(cap) // step + 1) * step
    return upper, f"sub {upper:,} lei/persoană".replace(",", ".")
