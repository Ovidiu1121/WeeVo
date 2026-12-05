"""Request and response shapes of the polls API (brief §9)."""

from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import AwareDatetime, BaseModel, Field, StringConstraints

PollKind = Literal["destination", "dates", "stay", "activity", "other"]
PollStatus = Literal["open", "closed"]
Question = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
OptionLabel = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
# Fits the Numeric(10, 2) column; stored rounded to bani.
Price = Annotated[Decimal, Field(ge=0, lt=Decimal("100000000"))]


class OptionIn(BaseModel):
    label: OptionLabel
    price_estimate: Price | None = None
    # A clip from the trip's feed or the collective feed of its destination ("Fă din asta un vot").
    feed_item_id: int | None = None


class PollIn(BaseModel):
    question: Question
    kind: PollKind = "other"
    is_anonymous: bool = False
    # With a time zone; at least 1 minute and at most 30 days ahead (checked by the endpoint).
    deadline: AwareDatetime
    options: Annotated[list[OptionIn], Field(min_length=2, max_length=10)]


class VoteIn(BaseModel):
    option_id: int


class OptionOut(BaseModel):
    id: int
    label: str
    price_estimate: float | None
    feed_item_id: int | None
    # Null while hidden: anonymous polls show totals only once closed, and never names.
    votes: int | None
    voters: list[str] | None


class PollOut(BaseModel):
    id: int
    trip_id: int
    question: str
    kind: PollKind
    is_anonymous: bool
    deadline: datetime
    status: PollStatus
    created_by_name: str
    created_at: datetime
    closed_at: datetime | None
    members: int  # the trip's member count now
    voted_count: int
    not_voted_count: int  # people who haven't voted are only ever a number (brief §8)
    my_option_id: int | None  # the caller's own vote only
    winning_option_id: int | None
    reminders_sent: int
    options: list[OptionOut]


class OptionResultOut(BaseModel):
    id: int
    label: str
    votes: int | None
    voters: list[str] | None


class PollResultsOut(BaseModel):
    """GET /polls/{id}/results: the same visibility rules as PollOut."""

    poll_id: int
    status: PollStatus
    is_anonymous: bool
    members: int
    voted_count: int
    not_voted_count: int
    my_option_id: int | None
    winning_option_id: int | None
    options: list[OptionResultOut]
