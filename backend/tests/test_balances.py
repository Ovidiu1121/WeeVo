from decimal import Decimal

from app.balances import net_balances, settle, split_cents, to_ron
from app.models import Expense, ExpenseShare


def D(*values: str) -> list[Decimal]:
    return [Decimal(value) for value in values]


def test_to_ron_converts_euro_and_rounds():
    assert to_ron(Decimal("10"), "EUR", 5.0) == Decimal("50.00")
    assert to_ron(Decimal("3.33"), "EUR", 4.97) == Decimal("16.55")
    assert to_ron(Decimal("12.5"), "RON", 5.0) == Decimal("12.50")


def test_split_cents_adds_up_exactly():
    assert split_cents(Decimal("100"), D("1", "1", "1")) == D("33.34", "33.33", "33.33")
    assert split_cents(Decimal("0.02"), D("1", "1", "1")) == D("0.01", "0.01", "0.00")
    assert split_cents(Decimal("90"), D("1", "1", "1")) == D("30.00", "30.00", "30.00")
    # In proportion: 11.43 lei for two euro shares of 1.15 each (rounding each share alone gives 5.72 + 5.72).
    assert split_cents(Decimal("11.43"), D("1.15", "1.15")) == D("5.72", "5.71")
    # The leftover ban goes to the largest remainder, not just to the first part.
    assert split_cents(Decimal("10"), D("1", "2")) == D("3.33", "6.67")
    assert split_cents(Decimal("10"), []) == []


def _apply(balances: dict[int, Decimal], transfers: list[tuple[int, int, Decimal]]) -> dict[int, Decimal]:
    after = dict(balances)
    for debtor, creditor, amount in transfers:
        after[debtor] += amount
        after[creditor] -= amount
    return after


def test_settle_largest_debtor_pays_largest_creditor():
    # Ana paid 200 and Bogdan 120 for the four of them: Cristi and Dana owe 80 each.
    ana, bogdan, cristi, dana = 1, 2, 3, 4
    balances = {ana: Decimal("120"), bogdan: Decimal("40"), cristi: Decimal("-80"), dana: Decimal("-80")}

    transfers = settle(balances)

    assert transfers == [(cristi, ana, Decimal("80.00")), (dana, ana, Decimal("40.00")), (dana, bogdan, Decimal("40.00"))]
    assert all(value == 0 for value in _apply(balances, transfers).values())


def test_settle_needs_one_transfer_per_matching_pair():
    balances = {1: Decimal("50"), 2: Decimal("30"), 3: Decimal("-30"), 4: Decimal("-50")}
    assert settle(balances) == [(4, 1, Decimal("50.00")), (3, 2, Decimal("30.00"))]
    # The order of the input doesn't matter.
    assert settle(dict(reversed(balances.items()))) == settle(balances)


def test_settle_rounds_to_the_ban_and_skips_what_is_even():
    assert settle({1: Decimal("10.004"), 2: Decimal("-10.004")}) == [(2, 1, Decimal("10.00"))]
    assert settle({1: Decimal("0.004"), 2: Decimal("-0.004")}) == []
    assert settle({1: Decimal("0"), 2: Decimal("0")}) == []
    assert settle({}) == []


def test_net_balances_in_lei_for_every_member(client, make_group, user_id, run_db):
    trip, members = make_group("Ana", "Bogdan", "Cristi")
    ana, bogdan, cristi = (user_id(h) for h in members)

    async def insert(session):
        dinner = Expense(trip_id=trip["id"], paid_by=ana, amount=Decimal("90"), currency="RON", description="Dinner")
        tickets = Expense(trip_id=trip["id"], paid_by=bogdan, amount=Decimal("10"), currency="EUR", description="Tickets")
        session.add_all([dinner, tickets])
        await session.flush()
        for user in (ana, bogdan, cristi):
            session.add(ExpenseShare(expense_id=dinner.id, user_id=user, amount=Decimal("30")))
        for user in (ana, bogdan):
            session.add(ExpenseShare(expense_id=tickets.id, user_id=user, amount=Decimal("5")))
        await session.commit()

    run_db(insert)
    balances = run_db(lambda s: net_balances(s, trip["id"], 5.0))
    assert balances == {ana: Decimal("35.00"), bogdan: Decimal("-5.00"), cristi: Decimal("-30.00")}
    assert sum(balances.values()) == 0
