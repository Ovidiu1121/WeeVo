from decimal import Decimal

from app.budget_rules import budget_counts, budget_range_label, group_budget_cap
from app.models import Budget


def _set_budgets(run_db, trip_id: int, amounts: dict[int, str]) -> None:
    async def insert(session):
        for user, amount in amounts.items():
            session.add(Budget(trip_id=trip_id, user_id=user, max_amount=Decimal(amount)))
        await session.commit()

    run_db(insert)


def test_cap_stays_hidden_until_three_budgets(client, make_group, user_id, run_db):
    trip, members = make_group("Ana", "Bogdan", "Cristi", "Dana")
    ids = [user_id(h) for h in members]

    _set_budgets(run_db, trip["id"], {ids[0]: "900", ids[1]: "760"})
    assert run_db(lambda s: budget_counts(s, trip["id"])) == (2, 4)
    assert run_db(lambda s: group_budget_cap(s, trip["id"])) is None

    _set_budgets(run_db, trip["id"], {ids[2]: "1500"})
    assert run_db(lambda s: budget_counts(s, trip["id"])) == (3, 4)
    assert run_db(lambda s: group_budget_cap(s, trip["id"])) == Decimal("760")


def test_range_label_is_rounded_past_the_next_step():
    assert budget_range_label(Decimal("760")) == (800, "sub 800 lei/persoană")
    assert budget_range_label(Decimal("800")) == (900, "sub 900 lei/persoană")
    assert budget_range_label(Decimal("1999.99")) == (2000, "sub 2.000 lei/persoană")
    assert budget_range_label(Decimal("2100")) == (2250, "sub 2.250 lei/persoană")
    assert budget_range_label(Decimal("7300")) == (7500, "sub 7.500 lei/persoană")
