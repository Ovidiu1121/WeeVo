"""Database reads shared by the polls API and the scheduler.

A vote counts when its author is still a member of the trip; "not voted" = members without a
counted vote. Both the API and the reminders use these helpers, so the counts always agree.
"""

from collections import defaultdict
from collections.abc import Iterable, Sequence
from dataclasses import dataclass

from sqlalchemy import and_, exists, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .models import Poll, PollOption, TripMember, User, Vote
from .poll_rules import CastVote, option_results
from .poll_schemas import OptionOut, PollOut


async def member_counts(session: AsyncSession, trip_ids: Iterable[int]) -> dict[int, int]:
    trip_ids = set(trip_ids)
    if not trip_ids:
        return {}
    rows = await session.execute(
        select(TripMember.trip_id, func.count()).where(TripMember.trip_id.in_(trip_ids)).group_by(TripMember.trip_id)
    )
    counts = {trip_id: 0 for trip_id in trip_ids}
    counts.update({trip_id: count for trip_id, count in rows.all()})
    return counts


async def cast_votes(session: AsyncSession, poll_ids: Iterable[int]) -> dict[int, list[CastVote]]:
    """The counted votes of each poll."""
    poll_ids = set(poll_ids)
    votes: dict[int, list[CastVote]] = defaultdict(list)
    if not poll_ids:
        return votes
    rows = await session.execute(
        select(Vote.poll_id, Vote.user_id, Vote.option_id, User.name)
        .join(Poll, Poll.id == Vote.poll_id)
        .join(TripMember, and_(TripMember.trip_id == Poll.trip_id, TripMember.user_id == Vote.user_id))
        .join(User, User.id == Vote.user_id)
        .where(Vote.poll_id.in_(poll_ids))
    )
    for poll_id, user_id, option_id, name in rows.all():
        votes[poll_id].append(CastVote(user_id=user_id, option_id=option_id, voter_name=name))
    return votes


@dataclass(frozen=True)
class NonVoter:
    user_id: int
    push_token: str | None


async def non_voters(session: AsyncSession, trip_id: int, poll_id: int) -> list[NonVoter]:
    """Members without a vote in the poll: the people who get the reminders. Server-side only."""
    rows = await session.execute(
        select(TripMember.user_id, User.push_token)
        .join(User, User.id == TripMember.user_id)
        .where(
            TripMember.trip_id == trip_id,
            ~exists().where(Vote.poll_id == poll_id, Vote.user_id == TripMember.user_id),
        )
        .order_by(TripMember.user_id)
    )
    return [NonVoter(user_id, push_token) for user_id, push_token in rows.all()]


async def poll_outs(session: AsyncSession, polls: Sequence[Poll], viewer_id: int) -> list[PollOut]:
    """The polls as the viewer may see them (brief §8), in the order given."""
    if not polls:
        return []
    poll_ids = [poll.id for poll in polls]
    members = await member_counts(session, {poll.trip_id for poll in polls})
    votes = await cast_votes(session, poll_ids)
    creators = dict(
        (await session.execute(select(User.id, User.name).where(User.id.in_({poll.created_by for poll in polls})))).all()
    )
    options: dict[int, list[PollOption]] = defaultdict(list)
    for option in await session.scalars(
        select(PollOption).where(PollOption.poll_id.in_(poll_ids)).order_by(PollOption.id)
    ):
        options[option.poll_id].append(option)

    outs = []
    for poll in polls:
        poll_votes = votes[poll.id]
        results = option_results(
            (option.id for option in options[poll.id]),
            poll_votes,
            is_anonymous=poll.is_anonymous,
            closed=poll.status == "closed",
        )
        member_count = members[poll.trip_id]
        outs.append(
            PollOut(
                id=poll.id,
                trip_id=poll.trip_id,
                question=poll.question,
                kind=poll.kind,
                is_anonymous=poll.is_anonymous,
                deadline=poll.deadline,
                status=poll.status,
                created_by_name=creators.get(poll.created_by, ""),
                created_at=poll.created_at,
                closed_at=poll.closed_at,
                members=member_count,
                voted_count=len(poll_votes),
                not_voted_count=max(member_count - len(poll_votes), 0),
                my_option_id=next((vote.option_id for vote in poll_votes if vote.user_id == viewer_id), None),
                winning_option_id=poll.winning_option_id,
                reminders_sent=poll.reminders_sent,
                options=[
                    OptionOut(
                        id=option.id,
                        label=option.label,
                        price_estimate=float(option.price_estimate) if option.price_estimate is not None else None,
                        feed_item_id=option.feed_item_id,
                        votes=results[option.id].votes,
                        voters=results[option.id].voters,
                    )
                    for option in options[poll.id]
                ],
            )
        )
    return outs
