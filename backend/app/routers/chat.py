"""Trip chat (brief §4 module 2, §9). A TikTok link sent in the chat reaches the trip's feed (§10):
after a message is saved, the feed feature reads its links in the background (app/feed_ingest.py)."""

from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, HTTPException, Query, Request, status
from pydantic import BaseModel, StringConstraints
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import chat_assistant, feed_ingest
from ..db import SessionDep
from ..models import Message, Poll, PollOption, User
from ..poll_schemas import PollOut
from ..poll_store import member_counts, poll_outs
from ..schemas import UserOut
from ..security import UserDep
from .trips import require_member

MIN_ANONYMOUS_MEMBERS = 3  # brief §8, as in the polls router

router = APIRouter(tags=["chat"])


class MessageIn(BaseModel):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


class MessageOut(BaseModel):
    id: int
    trip_id: int
    user: UserOut | None  # null for the AI assistant's messages
    text: str
    kind: str = "user"
    payload: dict | None = None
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
    query = (
        select(Message, User.name)
        .outerjoin(User, User.id == Message.user_id)
        .where(Message.trip_id == trip_id)
    )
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
    # The chat assistant offers a poll when the message proposes a plan (brief §16.2).
    background.add_task(
        chat_assistant.react_to_message, request.app, trip_id=trip_id, message_id=out.id, text=message.text
    )
    return out


def _message_out(message: Message, user_name: str | None) -> MessageOut:
    return MessageOut(
        id=message.id,
        trip_id=message.trip_id,
        user=None if message.user_id is None else UserOut(id=message.user_id, name=user_name or ""),
        text=message.text,
        kind=message.kind,
        payload=message.payload,
        created_at=message.created_at,
    )


def assistant_message_out(message: Message) -> MessageOut:
    return _message_out(message, None)


async def _proposal(session: AsyncSession, trip_id: int, message_id: int, user_id: int) -> Message:
    """The assistant's proposal, locked for the change; 404 for non-members and for anything that isn't one."""
    await require_member(session, trip_id, user_id)
    message = await session.scalar(
        select(Message)
        .where(Message.id == message_id, Message.trip_id == trip_id, Message.kind == "assistant")
        .with_for_update()
    )
    if message is None or (message.payload or {}).get("action") != "poll":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "message_not_found")
    return message


async def _broadcast_update(request: Request, message: Message) -> None:
    out = _message_out(message, None)
    await request.app.state.hub.broadcast(
        message.trip_id, {"type": "message_updated", "trip_id": message.trip_id, "message": out.model_dump(mode="json")}
    )


@router.post("/trips/{trip_id}/messages/{message_id}/accept", response_model=PollOut)
async def accept_proposal(
    trip_id: int, message_id: int, request: Request, session: SessionDep, user: UserDep
) -> PollOut:
    """Starts the proposed poll once; a second tap returns the same poll."""
    user_id = user.id
    message = await _proposal(session, trip_id, message_id, user_id)
    payload = dict(message.payload or {})
    if payload.get("status") == "accepted" and payload.get("poll_id") is not None:
        poll = await session.get(Poll, payload["poll_id"])
        if poll is not None:
            return (await poll_outs(session, [poll], user_id))[0]
    if payload.get("status") == "dismissed":
        raise HTTPException(status.HTTP_409_CONFLICT, "proposal_dismissed")

    now = datetime.now(UTC)
    poll = Poll(
        trip_id=trip_id,
        question=str(payload["question"])[:200],
        kind="activity",
        is_anonymous=(await member_counts(session, [trip_id]))[trip_id] >= MIN_ANONYMOUS_MEMBERS,
        deadline=chat_assistant.deadline_after_accept(now),
        silence_rule="abstain",
        status="open",
        created_by=user_id,
        created_at=now,
        reminders_sent=0,
    )
    session.add(poll)
    await session.flush()
    session.add_all(
        PollOption(poll_id=poll.id, label=str(label), created_at=now)
        for label in (payload.get("options") or chat_assistant.DEFAULT_OPTIONS)
    )
    message.payload = {**payload, "status": "accepted", "poll_id": poll.id}
    await session.commit()
    await request.app.state.hub.broadcast(
        trip_id, {"type": "poll_created", "trip_id": trip_id, "poll_id": poll.id, "question": poll.question}
    )
    await _broadcast_update(request, message)
    return (await poll_outs(session, [poll], user_id))[0]


@router.post("/trips/{trip_id}/messages/{message_id}/dismiss", response_model=MessageOut)
async def dismiss_proposal(
    trip_id: int, message_id: int, request: Request, session: SessionDep, user: UserDep
) -> MessageOut:
    """Closes the proposal for everyone. Idempotent; an accepted proposal stays accepted."""
    message = await _proposal(session, trip_id, message_id, user.id)
    payload = dict(message.payload or {})
    if payload.get("status") == "open":
        message.payload = {**payload, "status": "dismissed"}
        await session.commit()
        await _broadcast_update(request, message)
    return _message_out(message, None)
