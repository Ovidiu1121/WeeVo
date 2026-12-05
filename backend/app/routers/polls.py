"""Polls with anonymity, deadlines and reminders (brief §4 modules 3, 8, 9; §8; §9). Step 4.

Anonymous to the group, not to the server: the server knows who voted (one vote per person,
reminders for whoever hasn't voted) but only returns what poll_rules.option_results allows.
Live events carry ids and counts only, never who voted what or who hasn't voted.
"""

from datetime import UTC, datetime
from decimal import ROUND_HALF_UP, Decimal
from typing import Literal

from fastapi import APIRouter, HTTPException, Request, status
from sqlalchemy import and_, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import SessionDep
from ..destinations import destination_key
from ..models import FeedItem, Poll, PollOption, Trip, TripMember, Vote
from ..poll_rules import MAX_OPTIONS, MAX_POLL_DURATION, MIN_POLL_DURATION, has_duplicate_labels, label_key
from ..poll_schemas import OptionIn, OptionResultOut, PollIn, PollOut, PollResultsOut, VoteIn
from ..poll_store import member_counts, poll_outs
from ..security import UserDep
from .trips import require_member

router = APIRouter(tags=["polls"])

MIN_ANONYMOUS_MEMBERS = 3  # brief §8: with 2 people, anonymity makes no sense
UNPROCESSABLE = status.HTTP_422_UNPROCESSABLE_CONTENT


def _now() -> datetime:
    return datetime.now(UTC)


def _price(value: Decimal | None) -> Decimal | None:
    return None if value is None else value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


async def _member_poll(
    session: AsyncSession, poll_id: int, user_id: int, lock: Literal["share", "update"] | None = None
) -> Poll:
    """The poll, if the caller is a member of its trip; otherwise 404, so poll ids reveal nothing.
    lock="share" for votes and lock="update" for new options: the scheduler closes a poll only
    under an exclusive row lock, so nothing slips in while it counts the votes."""
    query = (
        select(Poll)
        .join(TripMember, and_(TripMember.trip_id == Poll.trip_id, TripMember.user_id == user_id))
        .where(Poll.id == poll_id)
    )
    if lock is not None:
        query = query.with_for_update(read=lock == "share", of=Poll)
    poll = await session.scalar(query)
    if poll is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "poll_not_found")
    return poll


def _require_open(poll: Poll) -> None:
    """A closed poll, or one past its deadline that the scheduler hasn't closed yet, takes nothing new.
    Called once the row lock is held, so the time is read after any wait for the lock."""
    if poll.status != "open" or poll.deadline <= _now():
        raise HTTPException(status.HTTP_409_CONFLICT, "poll_closed")


async def _check_feed_items(session: AsyncSession, trip_id: int, options: list[OptionIn]) -> None:
    """A clip must come from this trip's feed or from the collective feed of its destination."""
    wanted = {option.feed_item_id for option in options if option.feed_item_id is not None}
    if not wanted:
        return
    trip = await session.get(Trip, trip_id)
    assert trip is not None  # membership implies the trip exists
    found = await session.scalars(
        select(FeedItem.id).where(
            FeedItem.id.in_(wanted),
            or_(FeedItem.trip_id == trip_id, FeedItem.destination_key == destination_key(trip.destination)),
        )
    )
    if set(found) != wanted:
        raise HTTPException(UNPROCESSABLE, "feed_item_not_found")


async def _poll_out(session: AsyncSession, poll: Poll, viewer_id: int) -> PollOut:
    return (await poll_outs(session, [poll], viewer_id))[0]


def _list_order(poll: PollOut) -> tuple[int, float, int]:
    """Open polls first, nearest deadline first; then closed ones, most recently closed first."""
    if poll.status == "open":
        return (0, poll.deadline.timestamp(), poll.id)
    closed_at = poll.closed_at or poll.deadline
    return (1, -closed_at.timestamp(), -poll.id)


@router.post("/trips/{trip_id}/polls", response_model=PollOut, status_code=status.HTTP_201_CREATED)
async def create_poll(trip_id: int, body: PollIn, request: Request, session: SessionDep, user: UserDep) -> PollOut:
    user_id = user.id
    await require_member(session, trip_id, user_id)
    now = _now()
    if body.deadline < now + MIN_POLL_DURATION:
        raise HTTPException(UNPROCESSABLE, "deadline_too_soon")
    if body.deadline > now + MAX_POLL_DURATION:
        raise HTTPException(UNPROCESSABLE, "deadline_too_far")
    if has_duplicate_labels(option.label for option in body.options):
        raise HTTPException(UNPROCESSABLE, "duplicate_option")
    if body.is_anonymous and (await member_counts(session, [trip_id]))[trip_id] < MIN_ANONYMOUS_MEMBERS:
        raise HTTPException(UNPROCESSABLE, "anonymous_needs_3_members")
    await _check_feed_items(session, trip_id, body.options)

    poll = Poll(
        trip_id=trip_id,
        question=body.question,
        kind=body.kind,
        is_anonymous=body.is_anonymous,
        deadline=body.deadline.astimezone(UTC),  # as later reads return it, whatever offset the phone sent
        silence_rule="abstain",  # team decision: non-voters are left out, only the votes cast count
        status="open",
        created_by=user_id,
        created_at=now,  # the reminder schedule runs from here to the deadline
        reminders_sent=0,
    )
    session.add(poll)
    await session.flush()
    session.add_all(
        PollOption(
            poll_id=poll.id,
            label=option.label,
            price_estimate=_price(option.price_estimate),
            feed_item_id=option.feed_item_id,
            created_at=now,
        )
        for option in body.options
    )
    await session.commit()
    await request.app.state.hub.broadcast(
        trip_id, {"type": "poll_created", "trip_id": trip_id, "poll_id": poll.id, "question": poll.question}
    )
    return await _poll_out(session, poll, user_id)


@router.get("/trips/{trip_id}/polls", response_model=list[PollOut])
async def list_polls(trip_id: int, session: SessionDep, user: UserDep) -> list[PollOut]:
    user_id = user.id
    await require_member(session, trip_id, user_id)
    polls = (await session.scalars(select(Poll).where(Poll.trip_id == trip_id))).all()
    return sorted(await poll_outs(session, polls, user_id), key=_list_order)


@router.get("/polls/{poll_id}", response_model=PollOut)
async def read_poll(poll_id: int, session: SessionDep, user: UserDep) -> PollOut:
    user_id = user.id
    return await _poll_out(session, await _member_poll(session, poll_id, user_id), user_id)


@router.get("/polls/{poll_id}/results", response_model=PollResultsOut)
async def poll_results(poll_id: int, session: SessionDep, user: UserDep) -> PollResultsOut:
    user_id = user.id
    poll = await _poll_out(session, await _member_poll(session, poll_id, user_id), user_id)
    return PollResultsOut(
        poll_id=poll.id,
        status=poll.status,
        is_anonymous=poll.is_anonymous,
        members=poll.members,
        voted_count=poll.voted_count,
        not_voted_count=poll.not_voted_count,
        my_option_id=poll.my_option_id,
        winning_option_id=poll.winning_option_id,
        options=[
            OptionResultOut(id=option.id, label=option.label, votes=option.votes, voters=option.voters)
            for option in poll.options
        ],
    )


@router.post("/polls/{poll_id}/options", response_model=PollOut, status_code=status.HTTP_201_CREATED)
async def add_option(poll_id: int, body: OptionIn, request: Request, session: SessionDep, user: UserDep) -> PollOut:
    """Anyone in the trip can add an option while the poll is open."""
    user_id = user.id
    poll = await _member_poll(session, poll_id, user_id, lock="update")  # one new option at a time per poll
    _require_open(poll)
    labels = list(await session.scalars(select(PollOption.label).where(PollOption.poll_id == poll_id)))
    if label_key(body.label) in {label_key(label) for label in labels}:
        raise HTTPException(UNPROCESSABLE, "duplicate_option")
    if len(labels) >= MAX_OPTIONS:
        raise HTTPException(UNPROCESSABLE, "too_many_options")
    trip_id = poll.trip_id
    await _check_feed_items(session, trip_id, [body])

    session.add(
        PollOption(
            poll_id=poll_id,
            label=body.label,
            price_estimate=_price(body.price_estimate),
            feed_item_id=body.feed_item_id,
            created_at=_now(),
        )
    )
    await session.commit()
    await request.app.state.hub.broadcast(trip_id, {"type": "poll_option_added", "trip_id": trip_id, "poll_id": poll_id})
    return await _poll_out(session, poll, user_id)


@router.post("/polls/{poll_id}/vote", response_model=PollOut)
async def vote(poll_id: int, body: VoteIn, request: Request, session: SessionDep, user: UserDep) -> PollOut:
    """One vote per person, changeable until the deadline."""
    user_id = user.id
    poll = await _member_poll(session, poll_id, user_id, lock="share")
    _require_open(poll)
    option_in_poll = await session.scalar(
        select(PollOption.id).where(PollOption.id == body.option_id, PollOption.poll_id == poll_id)
    )
    if option_in_poll is None:
        raise HTTPException(UNPROCESSABLE, "option_not_in_poll")

    previous = await session.scalar(select(Vote.option_id).where(Vote.poll_id == poll_id, Vote.user_id == user_id))
    await session.execute(
        insert(Vote)
        .values(poll_id=poll_id, user_id=user_id, option_id=body.option_id, value=1)
        .on_conflict_do_update(index_elements=[Vote.poll_id, Vote.user_id], set_={"option_id": body.option_id})
    )
    await session.commit()

    out = await _poll_out(session, poll, user_id)
    # A changed vote in an anonymous poll changes nothing the group can see, so it sends no event:
    # nobody can tell from the timing that the person next to them just changed their mind.
    if previous is None or (previous != body.option_id and not poll.is_anonymous):
        await request.app.state.hub.broadcast(
            poll.trip_id,
            {
                "type": "poll_voted",
                "trip_id": poll.trip_id,
                "poll_id": poll_id,
                "voted_count": out.voted_count,
                "not_voted_count": out.not_voted_count,
            },
        )
    return out
