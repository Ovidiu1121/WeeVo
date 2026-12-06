"""Postgres tables from brief §9, with the additions approved on 2026-12-05.

Budgets and anonymous votes are stored per user (the server must know who voted),
but no endpoint may return them individually: see brief §8.
"""

from datetime import date, datetime, time
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Numeric,
    SmallInteger,
    String,
    Text,
    Time,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base

MONEY = Numeric(10, 2)


def created_at_column() -> Mapped[datetime]:
    return mapped_column(DateTime(timezone=True), server_default=func.now())


def trip_fk() -> Mapped[int]:
    return mapped_column(ForeignKey("trips.id", ondelete="CASCADE"), index=True)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(40))
    # Normalised "+40722123456" (brief §16.1). Shown only to its owner; matches invites by phone.
    phone: Mapped[str | None] = mapped_column(String(20), unique=True)
    avatar_url: Mapped[str | None] = mapped_column(Text)
    push_token: Mapped[str | None] = mapped_column(Text)
    # SHA-256 of the guest access token. The token itself is never stored.
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    created_at: Mapped[datetime] = created_at_column()


class Trip(Base):
    __tablename__ = "trips"
    __table_args__ = (CheckConstraint("end_date >= start_date", name="trip_dates_in_order"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    destination: Mapped[str] = mapped_column(String(80))
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)
    currency: Mapped[str] = mapped_column(String(3), default="RON", server_default="RON")
    invite_code: Mapped[str] = mapped_column(String(12), unique=True)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = created_at_column()


class TripMember(Base):
    __tablename__ = "trip_members"
    __table_args__ = (CheckConstraint("role in ('owner', 'member')", name="member_role"),)

    trip_id: Mapped[int] = mapped_column(ForeignKey("trips.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True)
    role: Mapped[str] = mapped_column(String(10), default="member")
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = created_at_column()


class Budget(Base):
    """Private: only the owner may read their own amount."""

    __tablename__ = "budgets"
    __table_args__ = (CheckConstraint("max_amount > 0", name="budget_positive"),)

    trip_id: Mapped[int] = mapped_column(ForeignKey("trips.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    max_amount: Mapped[Decimal] = mapped_column(MONEY)
    currency: Mapped[str] = mapped_column(String(3), default="RON", server_default="RON")
    created_at: Mapped[datetime] = created_at_column()


class Poll(Base):
    __tablename__ = "polls"
    __table_args__ = (
        CheckConstraint("kind in ('destination', 'dates', 'stay', 'activity', 'other')", name="poll_kind"),
        CheckConstraint("silence_rule in ('agree', 'abstain')", name="poll_silence_rule"),
        CheckConstraint("status in ('open', 'closed')", name="poll_status"),
        CheckConstraint("reminders_sent between 0 and 3", name="poll_reminders_sent"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    trip_id: Mapped[int] = trip_fk()
    question: Mapped[str] = mapped_column(String(200))
    kind: Mapped[str] = mapped_column(String(12), default="other")
    is_anonymous: Mapped[bool] = mapped_column(Boolean, default=False)
    deadline: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    silence_rule: Mapped[str] = mapped_column(String(8), default="abstain", server_default="abstain")
    status: Mapped[str] = mapped_column(String(8), default="open", server_default="open")
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = created_at_column()
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Fixed when the poll closes, after silence_rule is applied.
    winning_option_id: Mapped[int | None] = mapped_column(
        ForeignKey("poll_options.id", use_alter=True, name="fk_polls_winning_option", ondelete="SET NULL")
    )
    reminders_sent: Mapped[int] = mapped_column(SmallInteger, default=0, server_default="0")


class PollOption(Base):
    __tablename__ = "poll_options"

    id: Mapped[int] = mapped_column(primary_key=True)
    poll_id: Mapped[int] = mapped_column(ForeignKey("polls.id", ondelete="CASCADE"), index=True)
    label: Mapped[str] = mapped_column(String(120))
    price_estimate: Mapped[Decimal | None] = mapped_column(MONEY)
    feed_item_id: Mapped[int | None] = mapped_column(ForeignKey("feed_items.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = created_at_column()


class Vote(Base):
    """One vote per person per poll; for anonymous polls only totals leave the server."""

    __tablename__ = "votes"

    poll_id: Mapped[int] = mapped_column(ForeignKey("polls.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    option_id: Mapped[int] = mapped_column(ForeignKey("poll_options.id", ondelete="CASCADE"))
    value: Mapped[int] = mapped_column(SmallInteger, default=1)
    created_at: Mapped[datetime] = created_at_column()


class FeedItem(Base):
    __tablename__ = "feed_items"
    __table_args__ = (
        CheckConstraint(
            "category is null or category in ('food', 'sight', 'nightlife', 'activity', 'stay', 'other')",
            name="feed_category",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    # Null trip_id = only in the collective feed.
    trip_id: Mapped[int | None] = mapped_column(ForeignKey("trips.id", ondelete="CASCADE"), index=True)
    destination_key: Mapped[str] = mapped_column(String(80), index=True)
    url: Mapped[str] = mapped_column(Text)
    platform: Mapped[str] = mapped_column(String(16), default="tiktok")
    video_id: Mapped[str] = mapped_column(String(32))
    author: Mapped[str | None] = mapped_column(String(80))
    caption: Mapped[str | None] = mapped_column(Text)
    thumbnail_url: Mapped[str | None] = mapped_column(Text)
    place_name: Mapped[str | None] = mapped_column(String(160))
    lat: Mapped[float | None] = mapped_column(Float)
    lng: Mapped[float | None] = mapped_column(Float)
    category: Mapped[str | None] = mapped_column(String(12))
    price_estimate: Mapped[Decimal | None] = mapped_column(MONEY)
    added_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    confidence: Mapped[float | None] = mapped_column(Float)
    created_at: Mapped[datetime] = created_at_column()


class FeedReaction(Base):
    """Anonymous to the group: only totals leave the server."""

    __tablename__ = "feed_reactions"
    __table_args__ = (CheckConstraint("value in (-1, 1)", name="reaction_value"),)

    feed_item_id: Mapped[int] = mapped_column(ForeignKey("feed_items.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    value: Mapped[int] = mapped_column(SmallInteger)
    created_at: Mapped[datetime] = created_at_column()


class ItineraryItem(Base):
    __tablename__ = "itinerary_items"
    __table_args__ = (CheckConstraint("source in ('poll', 'feed', 'manual')", name="itinerary_source"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    trip_id: Mapped[int] = trip_fk()
    # Null day = not scheduled yet.
    day: Mapped[date | None] = mapped_column(Date)
    start_time: Mapped[time | None] = mapped_column(Time)
    title: Mapped[str] = mapped_column(String(160))
    place_name: Mapped[str | None] = mapped_column(String(160))
    lat: Mapped[float | None] = mapped_column(Float)
    lng: Mapped[float | None] = mapped_column(Float)
    cost_estimate: Mapped[Decimal | None] = mapped_column(MONEY)
    source: Mapped[str] = mapped_column(String(8), default="manual")
    created_at: Mapped[datetime] = created_at_column()


class Expense(Base):
    __tablename__ = "expenses"
    __table_args__ = (
        CheckConstraint("amount > 0", name="expense_positive"),
        CheckConstraint("split_type in ('equal', 'custom')", name="expense_split_type"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    trip_id: Mapped[int] = trip_fk()
    paid_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    amount: Mapped[Decimal] = mapped_column(MONEY)
    currency: Mapped[str] = mapped_column(String(3), default="RON", server_default="RON")
    description: Mapped[str] = mapped_column(String(200))
    split_type: Mapped[str] = mapped_column(String(8), default="equal")
    created_at: Mapped[datetime] = created_at_column()


class ExpenseShare(Base):
    __tablename__ = "expense_shares"

    expense_id: Mapped[int] = mapped_column(ForeignKey("expenses.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    amount: Mapped[Decimal] = mapped_column(MONEY)
    created_at: Mapped[datetime] = created_at_column()


class Message(Base):
    __tablename__ = "messages"
    __table_args__ = (Index("ix_messages_trip_created", "trip_id", "created_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    trip_id: Mapped[int] = mapped_column(ForeignKey("trips.id", ondelete="CASCADE"))
    # Empty for the AI assistant's messages (brief §16.2).
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    text: Mapped[str] = mapped_column(Text)
    kind: Mapped[str] = mapped_column(String(10), default="user", server_default="user")  # user / assistant
    # The assistant's proposed action: {"action": "poll", "question", "options", "status", "poll_id"}.
    payload: Mapped[dict | None] = mapped_column(JSONB)
    created_at: Mapped[datetime] = created_at_column()


class TripInvite(Base):
    """An invite by phone number (brief §16.1). It reaches whoever has (or later registers) that number."""

    __tablename__ = "trip_invites"
    __table_args__ = (UniqueConstraint("trip_id", "phone"), Index("ix_trip_invites_phone", "phone"))

    id: Mapped[int] = mapped_column(primary_key=True)
    trip_id: Mapped[int] = mapped_column(ForeignKey("trips.id", ondelete="CASCADE"))
    phone: Mapped[str] = mapped_column(String(20))
    invited_by: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    status: Mapped[str] = mapped_column(String(10), default="pending", server_default="pending")
    created_at: Mapped[datetime] = created_at_column()
