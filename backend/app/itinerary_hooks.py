"""Bridge between polls and the itinerary ("itinerary from votes", brief §4 module 4).

The poll scheduler (step 4) calls add_poll_winner when a poll closes with a winner;
the itinerary feature (step 6) implements it.
"""

from sqlalchemy.ext.asyncio import AsyncSession

from .models import Poll, PollOption


async def add_poll_winner(session: AsyncSession, poll: Poll, option: PollOption) -> None:
    """Adds the winning option of a closed poll to the trip's itinerary, when it fits. The caller commits."""
    return None
