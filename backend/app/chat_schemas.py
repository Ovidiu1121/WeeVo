"""Request and response bodies of the chat and the TikTok feed (brief §9)."""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

from .ai import Category

MessageText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]
Reaction = Literal[-1, 0, 1]
FeedScope = Literal["trip", "collective"]


class MessageIn(BaseModel):
    text: MessageText


class MessageOut(BaseModel):
    id: int
    user_id: int
    user_name: str
    text: str
    created_at: datetime
    # This trip's feed items made from the TikTok links in the message (for the „în feed" chip).
    feed_item_ids: list[int]


class FeedLinkIn(BaseModel):
    url: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]
    # Text about the clip, for the AI (like the chat message around a link).
    text: Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)] | None = None


class FeedItemOut(BaseModel):
    id: int
    video_id: str
    url: str
    author: str | None
    caption: str | None
    place_name: str | None
    category: Category | None
    price_estimate: float | None  # lei
    confidence: float | None  # null while the AI hasn't run yet; 1.0 = confirmed by a member
    lat: float | None
    lng: float | None
    likes: int
    dislikes: int
    my_reaction: Reaction
    # Only for this trip's own clips; never for other groups' clips in the collective feed.
    added_by_name: str | None
    in_this_trip: bool
    created_at: datetime


class ReactIn(BaseModel):
    value: Reaction  # 0 removes your reaction


class ReactOut(BaseModel):
    likes: int
    dislikes: int
    my_reaction: Reaction


class FeedItemPatch(BaseModel):
    """Confirms or corrects what the AI extracted. Only the fields sent change; null clears one."""

    place_name: Annotated[str, StringConstraints(strip_whitespace=True, max_length=160)] | None = None
    category: Category | None = None
    price_estimate: Annotated[float, Field(ge=0, le=100_000)] | None = None
