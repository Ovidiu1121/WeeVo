"""Trip chat (brief §4 module 2, §9). A TikTok link sent in the chat reaches the trip's feed (§10):
after a message is saved, the feed feature reads its links in the background (app/feed_ingest.py)."""

from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Query, Request, status
from pydantic import BaseModel, StringConstraints
from sqlalchemy import select

from .. import feed_ingest
from ..db import SessionDep
from ..models import Message, User
from ..schemas import UserOut
from ..security import UserDep
from .trips import require_member

router = APIRouter(tags=["chat"])


class MessageIn(BaseModel):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


class MessageOut(BaseModel):
    id: int
    trip_id: int
    user: UserOut
    text: str
    created_at: datetime


@router.get("/trips/{trip_id}/messages", response_model=list[MessageOut])
async def list_messages(
    trip_id: int,
    session: SessionDep,
    user: UserDep,
    before_id: int | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> list[MessageOut]:
    """The latest `limit` messages, oldest first. Older pages: `before_id` = the oldest id already shown."""
    await require_member(session, trip_id, user.id)
    query = select(Message, User.name).join(User, User.id == Message.user_id).where(Message.trip_id == trip_id)
    if before_id is not None:
        query = query.where(Message.id < before_id)
    rows = (await session.execute(query.order_by(Message.id.desc()).limit(limit))).all()
    return [_message_out(message, name) for message, name in reversed(rows)]


@router.post("/trips/{trip_id}/messages", response_model=MessageOut, status_code=status.HTTP_201_CREATED)
async def post_message(
    trip_id: int, body: MessageIn, request: Request, background: BackgroundTasks, session: SessionDep, user: UserDep
) -> MessageOut:
    user_id, user_name = user.id, user.name
    await require_member(session, trip_id, user_id)
    message = Message(trip_id=trip_id, user_id=user_id, text=body.text)
    session.add(message)
    await session.commit()

    out = _message_out(message, user_name)
    await request.app.state.hub.broadcast(
        trip_id, {"type": "message_created", "trip_id": trip_id, "message": out.model_dump(mode="json")}
    )
    # The feed feature turns the TikTok links of the message into feed items, after the response is sent.
    background.add_task(
        feed_ingest.ingest_message_links, request.app, trip_id=trip_id, user_id=user_id, text=message.text
    )
    return out


def _message_out(message: Message, user_name: str) -> MessageOut:
    return MessageOut(
        id=message.id,
        trip_id=message.trip_id,
        user=UserOut(id=message.user_id, name=user_name),
        text=message.text,
        created_at=message.created_at,
    )
