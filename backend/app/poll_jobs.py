"""The poll scheduler's work (brief §4 module 9, §11 "code only, no LLM"): reminders to the people
who haven't voted, and closing polls at their deadline.

poll_tick takes an explicit `now`, so tests drive time themselves. Every poll is handled in its
own short transaction under `FOR UPDATE SKIP LOCKED`, and each change depends on the state read
under that lock: two overlapping ticks never send the same reminder twice or close a poll twice.
"""

import logging
from collections import Counter
from dataclasses import dataclass, field
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from .config import Settings
from .itinerary_hooks import add_poll_winner
from .live import LiveHub
from .models import Poll, PollOption
from .poll_rules import MAX_REMINDERS, due_reminder, reminder_text, winning_option
from .poll_store import cast_votes, non_voters
from .push import send_push

log = logging.getLogger(__name__)


@dataclass
class TickReport:
    """What one tick did (for tests and logs)."""

    closed: list[int] = field(default_factory=list)  # poll ids
    reminders: list[tuple[int, int]] = field(default_factory=list)  # (poll id, reminder number)


def iso_utc(moment: datetime) -> str:
    """The same format as the API's datetimes: 2026-12-05T18:30:00Z."""
    return moment.astimezone(UTC).isoformat().replace("+00:00", "Z")


def _locked_poll(poll_id: int, *conditions):
    """The poll row, locked; skipped (None) while a vote or another tick holds it: the next tick retries.
    populate_existing: always the state read under the lock, never a copy already in the session."""
    return (
        select(Poll)
        .where(Poll.id == poll_id, *conditions)
        .with_for_update(skip_locked=True)
        .execution_options(populate_existing=True)
    )


async def poll_tick(
    sessionmaker: async_sessionmaker[AsyncSession], hub: LiveHub, settings: Settings, now: datetime
) -> TickReport:
    report = TickReport()
    async with sessionmaker() as session:
        await _close_due_polls(session, hub, now, report)
        await _send_due_reminders(session, hub, settings, now, report)
    return report


async def _close_due_polls(session: AsyncSession, hub: LiveHub, now: datetime, report: TickReport) -> None:
    due = list(
        await session.scalars(select(Poll.id).where(Poll.status == "open", Poll.deadline <= now).order_by(Poll.deadline))
    )
    await session.rollback()  # each poll gets its own transaction below
    for poll_id in due:
        try:
            closed = await _close_poll(session, poll_id, now)
        except Exception:  # noqa: BLE001 - one broken poll must not block the others
            log.exception("Closing poll %s failed; the next tick retries", poll_id)
            await session.rollback()
            continue
        if closed is not None:
            trip_id, winner_id, added_to_itinerary = closed
            report.closed.append(poll_id)
            await hub.broadcast(trip_id, {"type": "poll_closed", "trip_id": trip_id, "poll_id": poll_id, "winning_option_id": winner_id})
            if added_to_itinerary:
                await hub.broadcast(trip_id, {"type": "itinerary_updated", "trip_id": trip_id})


async def _close_poll(session: AsyncSession, poll_id: int, now: datetime) -> tuple[int, int | None, bool] | None:
    """Closes one poll; returns (trip id, winning option id, whether the itinerary got a new item),
    or None when there was nothing to do."""
    poll = await session.scalar(_locked_poll(poll_id, Poll.status == "open", Poll.deadline <= now))
    if poll is None:
        await session.rollback()
        return None
    trip_id = poll.trip_id
    # silence_rule "abstain": only the votes cast count; nobody's silence is counted for them.
    counts = Counter(vote.option_id for vote in (await cast_votes(session, [poll_id]))[poll_id])
    winner_id = winning_option(counts)
    poll.status = "closed"
    poll.closed_at = now
    poll.winning_option_id = winner_id
    added = False
    if winner_id is not None:
        option = await session.get(PollOption, winner_id)
        assert option is not None
        try:
            async with session.begin_nested():  # the poll closes even if the itinerary step fails
                added = await add_poll_winner(session, poll, option) is not None
        except Exception:  # noqa: BLE001
            log.exception("Adding the winner of poll %s to the itinerary failed; the poll closes anyway", poll_id)
    await session.commit()
    return trip_id, winner_id, added


async def _send_due_reminders(
    session: AsyncSession, hub: LiveHub, settings: Settings, now: datetime, report: TickReport
) -> None:
    candidates = (
        await session.execute(
            select(Poll.id, Poll.created_at, Poll.deadline, Poll.reminders_sent).where(
                Poll.status == "open", Poll.deadline > now, Poll.reminders_sent < MAX_REMINDERS
            )
        )
    ).all()
    await session.rollback()
    for poll_id, created_at, deadline, reminders_sent in candidates:
        if due_reminder(created_at, deadline, now, reminders_sent) is None:
            continue
        try:
            number = await _send_reminder(session, hub, settings, poll_id, now)
        except Exception:  # noqa: BLE001
            log.exception("Reminder for poll %s failed; the next tick retries", poll_id)
            await session.rollback()
            continue
        if number is not None:
            report.reminders.append((poll_id, number))


async def _send_reminder(
    session: AsyncSession, hub: LiveHub, settings: Settings, poll_id: int, now: datetime
) -> int | None:
    """Sends the next reminder of one poll to the members who haven't voted; returns its number."""
    poll = await session.scalar(_locked_poll(poll_id, Poll.status == "open"))
    number = due_reminder(poll.created_at, poll.deadline, now, poll.reminders_sent) if poll is not None else None
    if poll is None or number is None:
        await session.rollback()
        return None
    trip_id, question, deadline = poll.trip_id, poll.question, poll.deadline
    recipients = await non_voters(session, trip_id, poll_id)
    if not recipients:  # everyone voted: no reminder, and none is used up
        await session.rollback()
        return None
    poll.reminders_sent = number
    await session.commit()

    # Only to the people who haven't voted, never broadcast: who hasn't voted stays private (brief §8).
    await hub.send_to_users(
        trip_id,
        [recipient.user_id for recipient in recipients],
        {"type": "poll_reminder", "poll_id": poll_id, "question": question, "deadline": iso_utc(deadline), "reminder": number},
    )
    title, body = reminder_text(question, (deadline - now).total_seconds())
    await send_push(
        settings,
        [recipient.push_token for recipient in recipients if recipient.push_token],
        title=title,
        body=body,
        data={"tripId": trip_id, "pollId": poll_id},
    )
    return number
