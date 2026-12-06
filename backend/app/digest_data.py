"""The facts behind "What you missed" (brief §4 module 10, §11): what changed in a trip since a member's last visit.

Everything here is something the caller may already see in the app. Anonymity (brief §8): no budgets, never
who voted what, never who hasn't voted (only whether the caller has). The caller's own activity isn't news.
"""

from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from typing import Annotated
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, PlainSerializer
from sqlalchemy import exists, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .balances import ZERO, net_balances
from .models import Expense, ExpenseShare, FeedItem, ItineraryItem, Message, Poll, PollOption, TripMember, User, Vote

try:
    TRIP_ZONE: timezone | ZoneInfo = ZoneInfo("Europe/Bucharest")
except ZoneInfoNotFoundError:  # no tz database (tzdata comes with apscheduler; this is only a safety net)
    TRIP_ZONE = timezone(timedelta(hours=2))

# Money goes out as a JSON number, like in the expenses API.
Money = Annotated[Decimal, PlainSerializer(float, return_type=float, when_used="json")]


def local_today() -> date:
    """Today's date in the group's time zone (Europe/Bucharest)."""
    return datetime.now(TRIP_ZONE).date()


class Decision(BaseModel):
    poll_id: int
    question: str
    winner_label: str | None  # None: a tie or no votes
    closed_at: datetime


class OpenPoll(BaseModel):
    poll_id: int
    question: str
    deadline: datetime


class MoneyOut(BaseModel):
    owe: Money  # lei you still have to give, 0 if none
    owed_to_you: Money  # lei the group still owes you, 0 if none


class Counts(BaseModel):
    new_messages: int
    new_feed_items: int
    new_itinerary_items: int
    new_members: int
    new_expenses: int  # expenses someone else added that include you


class TomorrowItem(BaseModel):
    title: str
    start_time: str | None  # "HH:MM"
    place_name: str | None


class Tomorrow(BaseModel):
    day: date
    items: list[TomorrowItem]


class DigestFacts(BaseModel):
    """What the summary may talk about. Also the input of the text (rules or LLM)."""

    trip_name: str
    destination: str
    since: datetime
    decisions: list[Decision]
    open_polls: list[OpenPoll]
    new_open_polls: int  # how many of open_polls appeared since the last visit
    money: MoneyOut
    counts: Counts
    new_member_names: list[str]
    tomorrow: Tomorrow | None
    today: date | None = None  # the day "today"/"tomorrow" are counted from (the demo may pretend); None: really today

    @property
    def has_news(self) -> bool:
        """Something happened since the last visit. Debts and old open polls alone aren't news:
        once you've said "Got it", the card goes away until something new happens."""
        counts = self.counts
        return bool(
            self.decisions
            or self.new_open_polls
            or counts.new_messages
            or counts.new_feed_items
            or counts.new_itinerary_items
            or counts.new_members
            or counts.new_expenses
        )


def _hhmm(value: time | None) -> str | None:
    return value.strftime("%H:%M") if value else None


async def collect_facts(
    session: AsyncSession,
    *,
    trip_id: int,
    trip_name: str,
    destination: str,
    user_id: int,
    since: datetime,
    today: date,
    eur_to_ron: float,
) -> DigestFacts:
    now = datetime.now(timezone.utc)

    winner = PollOption.__table__.alias("winner")
    decisions = [
        Decision(poll_id=row.id, question=row.question, winner_label=row.label, closed_at=row.closed_at)
        for row in await session.execute(
            select(Poll.id, Poll.question, Poll.closed_at, winner.c.label)
            .outerjoin(winner, winner.c.id == Poll.winning_option_id)
            .where(Poll.trip_id == trip_id, Poll.status == "closed", Poll.closed_at > since)
            .order_by(Poll.closed_at, Poll.id)
        )
    ]

    you_voted = exists().where(Vote.poll_id == Poll.id, Vote.user_id == user_id)
    open_rows = (
        await session.execute(
            select(Poll.id, Poll.question, Poll.deadline, Poll.created_at, Poll.created_by)
            .where(Poll.trip_id == trip_id, Poll.status == "open", Poll.deadline > now, ~you_voted)
            .order_by(Poll.deadline, Poll.id)
        )
    ).all()
    open_polls = [OpenPoll(poll_id=row.id, question=row.question, deadline=row.deadline) for row in open_rows]
    new_open_polls = sum(1 for row in open_rows if row.created_at > since and row.created_by != user_id)

    balance = (await net_balances(session, trip_id, eur_to_ron)).get(user_id, ZERO)
    money = MoneyOut(owe=max(-balance, ZERO), owed_to_you=max(balance, ZERO))

    async def count(statement) -> int:
        return int(await session.scalar(statement) or 0)

    new_messages = await count(
        select(func.count())
        .select_from(Message)
        .where(
            Message.trip_id == trip_id,
            Message.kind == "user",  # the AI assistant's cards are nobody's message
            Message.created_at > since,
            Message.user_id.is_distinct_from(user_id),
        )
    )
    new_feed_items = await count(
        select(func.count())
        .select_from(FeedItem)
        .where(FeedItem.trip_id == trip_id, FeedItem.created_at > since, FeedItem.added_by.is_distinct_from(user_id))
    )
    # itinerary_items has no author column: everything added since counts (winners of polls included).
    new_itinerary_items = await count(
        select(func.count())
        .select_from(ItineraryItem)
        .where(ItineraryItem.trip_id == trip_id, ItineraryItem.created_at > since)
    )
    new_member_names = list(
        await session.scalars(
            select(User.name)
            .join(TripMember, TripMember.user_id == User.id)
            .where(TripMember.trip_id == trip_id, TripMember.created_at > since, TripMember.user_id != user_id)
            .order_by(TripMember.created_at, User.id)
        )
    )
    new_expenses = await count(
        select(func.count())
        .select_from(Expense)
        .join(ExpenseShare, ExpenseShare.expense_id == Expense.id)
        .where(
            Expense.trip_id == trip_id,
            Expense.created_at > since,
            Expense.paid_by != user_id,
            ExpenseShare.user_id == user_id,
        )
    )

    day = today + timedelta(days=1)
    tomorrow_items = [
        TomorrowItem(title=row.title, start_time=_hhmm(row.start_time), place_name=row.place_name)
        for row in await session.execute(
            select(ItineraryItem.title, ItineraryItem.start_time, ItineraryItem.place_name)
            .where(ItineraryItem.trip_id == trip_id, ItineraryItem.day == day)
            .order_by(ItineraryItem.start_time.asc().nulls_last(), ItineraryItem.id)
        )
    ]

    return DigestFacts(
        trip_name=trip_name,
        destination=destination,
        since=since,
        decisions=decisions,
        open_polls=open_polls,
        new_open_polls=new_open_polls,
        money=money,
        counts=Counts(
            new_messages=new_messages,
            new_feed_items=new_feed_items,
            new_itinerary_items=new_itinerary_items,
            new_members=len(new_member_names),
            new_expenses=new_expenses,
        ),
        new_member_names=new_member_names,
        tomorrow=Tomorrow(day=day, items=tomorrow_items) if tomorrow_items else None,
        today=today,
    )
