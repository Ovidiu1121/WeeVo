"""Expenses and "who owes whom" in lei (brief §4 module 5, §9). P1.

Who paid what, split equally or in custom amounts, in lei or euro; the balances and the transfers
that settle them come from app/balances.py (shared with "What you missed"), always in lei.
"""

from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Request, Response, status
from pydantic import BaseModel, ConfigDict, Field, PlainSerializer, StringConstraints, model_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..balances import ZERO, net_balances, settle, split_cents, to_ron
from ..db import SessionDep
from ..models import Expense, ExpenseShare, TripMember, User
from ..schemas import UserOut
from ..security import UserDep
from .trips import require_member

router = APIRouter(tags=["expenses"])

# An amount typed by a person: lei or euro, to the ban. Over a million for one trip expense is a typo.
Amount = Annotated[Decimal, Field(gt=0, le=1_000_000, decimal_places=2)]
# Money goes out as a JSON number (Pydantic would write a Decimal as a string).
Money = Annotated[Decimal, PlainSerializer(float, return_type=float, when_used="json")]


class ShareIn(BaseModel):
    user_id: int
    amount: Amount


class ExpenseIn(BaseModel):
    amount: Amount
    currency: Literal["RON", "EUR"] = "RON"
    description: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    paid_by: int | None = None  # default: you
    split_type: Literal["equal", "custom"] = "equal"
    participants: Annotated[list[int], Field(min_length=1)] | None = None  # equal split; default: every member
    shares: Annotated[list[ShareIn], Field(min_length=1)] | None = None  # custom split, in the expense's currency

    @model_validator(mode="after")
    def custom_split_has_one_share_per_person(self) -> "ExpenseIn":
        if self.split_type == "custom":
            if not self.shares:
                raise ValueError("a custom split needs shares")
            if len({share.user_id for share in self.shares}) != len(self.shares):
                raise ValueError("one share per person")
        return self


class ShareOut(BaseModel):
    user: UserOut
    amount: Money


class ExpenseOut(BaseModel):
    id: int
    trip_id: int
    paid_by: UserOut
    amount: Money
    currency: str
    amount_ron: Money
    description: str
    split_type: str
    shares: list[ShareOut]
    created_at: datetime


class BalanceOut(BaseModel):
    user: UserOut
    net_ron: Money


class SettlementOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    from_: UserOut = Field(alias="from")  # `from` is a Python keyword
    to: UserOut
    amount_ron: Money


class ExpensesOut(BaseModel):
    expenses: list[ExpenseOut]
    balances: list[BalanceOut]
    settlements: list[SettlementOut]
    my_net_ron: Money
    total_ron: Money


async def trip_members(session: AsyncSession, trip_id: int) -> dict[int, UserOut]:
    """Every member of the trip, in the order they joined."""
    rows = await session.execute(
        select(User.id, User.name)
        .join(TripMember, TripMember.user_id == User.id)
        .where(TripMember.trip_id == trip_id)
        .order_by(TripMember.created_at, User.id)
    )
    return {row.id: UserOut(id=row.id, name=row.name) for row in rows}


def expense_out(
    expense: Expense, shares: list[tuple[int, Decimal]], members: dict[int, UserOut], eur_to_ron: float
) -> ExpenseOut:
    return ExpenseOut(
        id=expense.id,
        trip_id=expense.trip_id,
        paid_by=members[expense.paid_by],
        amount=expense.amount,
        currency=expense.currency,
        amount_ron=to_ron(expense.amount, expense.currency, eur_to_ron),
        description=expense.description,
        split_type=expense.split_type,
        shares=[ShareOut(user=members[user_id], amount=amount) for user_id, amount in shares],
        created_at=expense.created_at,
    )


@router.get("/trips/{trip_id}/expenses", response_model=ExpensesOut)
async def list_expenses(trip_id: int, request: Request, session: SessionDep, user: UserDep) -> ExpensesOut:
    """Every expense (newest first), each member's balance in lei, and who pays whom to settle up."""
    await require_member(session, trip_id, user.id)
    eur_to_ron = request.app.state.settings.eur_to_ron
    members = await trip_members(session, trip_id)
    expenses = list(
        await session.scalars(
            select(Expense).where(Expense.trip_id == trip_id).order_by(Expense.created_at.desc(), Expense.id.desc())
        )
    )
    shares: dict[int, list[tuple[int, Decimal]]] = {expense.id: [] for expense in expenses}
    for expense_id, user_id, amount in await session.execute(
        select(ExpenseShare.expense_id, ExpenseShare.user_id, ExpenseShare.amount)
        .join(Expense, Expense.id == ExpenseShare.expense_id)
        .where(Expense.trip_id == trip_id)
        .order_by(ExpenseShare.user_id)
    ):
        shares[expense_id].append((user_id, amount))
    balances = await net_balances(session, trip_id, eur_to_ron)

    return ExpensesOut(
        expenses=[expense_out(expense, shares[expense.id], members, eur_to_ron) for expense in expenses],
        balances=[BalanceOut(user=member, net_ron=balances[member_id]) for member_id, member in members.items()],
        settlements=[
            SettlementOut(from_=members[debtor], to=members[creditor], amount_ron=amount)
            for debtor, creditor, amount in settle(balances)
        ],
        my_net_ron=balances[user.id],
        total_ron=sum((to_ron(expense.amount, expense.currency, eur_to_ron) for expense in expenses), ZERO),
    )


@router.post("/trips/{trip_id}/expenses", response_model=ExpenseOut, status_code=status.HTTP_201_CREATED)
async def add_expense(
    trip_id: int, body: ExpenseIn, request: Request, session: SessionDep, user: UserDep
) -> ExpenseOut:
    """Records who paid and how the amount is split. An equal split gives the leftover cents to the first
    participants (by user id): 100 among three is 33.34 + 33.33 + 33.33."""
    await require_member(session, trip_id, user.id)
    members = await trip_members(session, trip_id)
    paid_by = user.id if body.paid_by is None else body.paid_by
    if body.split_type == "equal":
        participants = sorted(set(members if body.participants is None else body.participants))
        shares = dict(zip(participants, split_cents(body.amount, [Decimal(1)] * len(participants))))
    else:
        assert body.shares is not None  # checked by ExpenseIn
        shares = {share.user_id: share.amount for share in body.shares}
    if paid_by not in members or not shares.keys() <= members.keys():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "not_a_member")
    if sum(shares.values(), ZERO) != body.amount:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "shares_must_sum_to_amount")

    expense = Expense(
        trip_id=trip_id,
        paid_by=paid_by,
        amount=body.amount,
        currency=body.currency,
        description=body.description,
        split_type=body.split_type,
    )
    session.add(expense)
    await session.flush()
    session.add_all(ExpenseShare(expense_id=expense.id, user_id=user_id, amount=amount) for user_id, amount in shares.items())
    await session.commit()
    await request.app.state.hub.broadcast(trip_id, {"type": "expenses_updated", "trip_id": trip_id})
    return expense_out(expense, sorted(shares.items()), members, request.app.state.settings.eur_to_ron)


@router.delete("/expenses/{expense_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_expense(expense_id: int, request: Request, session: SessionDep, user: UserDep) -> Response:
    """For an expense entered by mistake: only its payer or the trip's organiser may delete it."""
    expense = await session.get(Expense, expense_id)
    member = await session.get(TripMember, (expense.trip_id, user.id)) if expense else None
    if expense is None or member is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "expense_not_found")
    if expense.paid_by != user.id and member.role != "owner":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "not_allowed")

    trip_id = expense.trip_id
    await session.delete(expense)  # its shares go with it (ON DELETE CASCADE)
    await session.commit()
    await request.app.state.hub.broadcast(trip_id, {"type": "expenses_updated", "trip_id": trip_id})
    return Response(status_code=status.HTTP_204_NO_CONTENT)
