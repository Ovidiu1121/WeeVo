"""Who owes whom, in lei (brief §4 module 5). Shared by the expenses feature and "What you missed".

An expense is paid by one member and split into expense_shares, in the expense's own currency;
the shares of an expense add up to its amount. Balances are converted to lei.
"""

from collections import defaultdict
from collections.abc import Mapping, Sequence
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .models import Expense, ExpenseShare, TripMember

CENT = Decimal("0.01")
ZERO = Decimal("0.00")


def to_ron(amount: Decimal, currency: str, eur_to_ron: float) -> Decimal:
    """Lei from RON or EUR (the two currencies the app accepts), rounded to the ban."""
    if currency == "EUR":
        return (amount * Decimal(str(eur_to_ron))).quantize(CENT, rounding=ROUND_HALF_UP)
    return amount.quantize(CENT, rounding=ROUND_HALF_UP)


def split_cents(total: Decimal, weights: Sequence[Decimal]) -> list[Decimal]:
    """Splits `total` in proportion to `weights`, to the ban, so that the parts add up exactly to it:
    every part is rounded down, then the cents left over go to the largest remainders (the earlier part
    wins a tie). split_cents(100, [1, 1, 1]) == [33.34, 33.33, 33.33]."""
    cents = int(total.quantize(CENT, rounding=ROUND_HALF_UP) * 100)
    whole = sum(weights, ZERO)
    if whole <= 0:
        return [ZERO for _ in weights]
    parts: list[int] = []
    remainders: list[Decimal] = []
    for weight in weights:
        part, remainder = divmod(cents * weight, whole)  # exact: Decimal arithmetic on cents
        parts.append(int(part))
        remainders.append(remainder)
    leftover = cents - sum(parts)
    for index in sorted(range(len(parts)), key=remainders.__getitem__, reverse=True)[:leftover]:
        parts[index] += 1
    return [Decimal(part).scaleb(-2) for part in parts]


async def net_balances(session: AsyncSession, trip_id: int, eur_to_ron: float) -> dict[int, Decimal]:
    """Net balance in lei for every member: positive = the group owes them, negative = they owe.
    The balances add up to exactly zero."""
    balances: dict[int, Decimal] = {
        user_id: ZERO
        for user_id in await session.scalars(select(TripMember.user_id).where(TripMember.trip_id == trip_id))
    }
    shares: dict[int, list[tuple[int, Decimal]]] = defaultdict(list)
    for expense_id, user_id, amount in await session.execute(
        select(ExpenseShare.expense_id, ExpenseShare.user_id, ExpenseShare.amount)
        .join(Expense, Expense.id == ExpenseShare.expense_id)
        .where(Expense.trip_id == trip_id)
        .order_by(ExpenseShare.user_id)
    ):
        shares[expense_id].append((user_id, amount))
    for expense_id, paid_by, amount, currency in await session.execute(
        select(Expense.id, Expense.paid_by, Expense.amount, Expense.currency).where(Expense.trip_id == trip_id)
    ):
        amount_ron = to_ron(amount, currency, eur_to_ron)
        balances[paid_by] = balances.get(paid_by, ZERO) + amount_ron
        # The lei amount is split like the shares, so that the shares in lei add up exactly to it
        # (converting each euro share on its own could leave a ban over). For lei it changes nothing.
        users = [user_id for user_id, _ in shares[expense_id]]
        for user_id, share_ron in zip(users, split_cents(amount_ron, [share for _, share in shares[expense_id]])):
            balances[user_id] = balances.get(user_id, ZERO) - share_ron
    return balances


def settle(balances: Mapping[int, Decimal]) -> list[tuple[int, int, Decimal]]:
    """The transfers that make everyone even, as (from_user, to_user, amount_ron).

    The largest debtor pays the largest creditor, again and again: at most one transfer fewer than the
    people involved. Balances are rounded to the ban first, so no transfer is under 0.01. Ties go to the
    lower user id, so the result doesn't depend on the order of `balances`."""
    rounded = {user: balance.quantize(CENT, rounding=ROUND_HALF_UP) for user, balance in balances.items()}
    owes = {user: -balance for user, balance in rounded.items() if balance < 0}
    owed = {user: balance for user, balance in rounded.items() if balance > 0}
    transfers: list[tuple[int, int, Decimal]] = []
    while owes and owed:
        debtor = max(owes, key=lambda user: (owes[user], -user))
        creditor = max(owed, key=lambda user: (owed[user], -user))
        amount = min(owes[debtor], owed[creditor])
        transfers.append((debtor, creditor, amount))
        for side, user in ((owes, debtor), (owed, creditor)):
            side[user] -= amount
            if side[user] == 0:
                del side[user]
    return transfers
