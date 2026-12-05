"""Background jobs (brief §7): poll reminders and automatic closing at the deadline.

One APScheduler job runs app.poll_jobs.poll_tick every settings.scheduler_interval_seconds, on the
server's event loop, with a short-lived database session per tick. Tests call poll_tick directly.
"""

import asyncio
import logging
from datetime import UTC, datetime

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import FastAPI

from .poll_jobs import poll_tick

log = logging.getLogger(__name__)


async def run_poll_tick(app: FastAPI) -> None:
    try:
        await poll_tick(app.state.sessionmaker, app.state.hub, app.state.settings, datetime.now(UTC))
    except Exception:  # noqa: BLE001 - the next tick tries again
        log.exception("Poll tick failed")


async def start_scheduler(app: FastAPI) -> None:
    """Starts the periodic jobs. Called at startup only when settings.scheduler_enabled."""
    scheduler = AsyncIOScheduler(timezone=UTC)
    scheduler.add_job(
        run_poll_tick,
        "interval",
        seconds=app.state.settings.scheduler_interval_seconds,
        args=[app],
        id="poll_tick",
        next_run_time=datetime.now(UTC),  # right away: closes what expired while the server was down
        max_instances=1,  # a slow tick is never doubled up (the row locks would cope, but no need)
        coalesce=True,
        misfire_grace_time=None,
    )
    scheduler.start()
    app.state.scheduler = scheduler


async def stop_scheduler(app: FastAPI) -> None:
    """Stops them at shutdown. Must be safe to call when start_scheduler never ran."""
    scheduler: AsyncIOScheduler | None = getattr(app.state, "scheduler", None)
    app.state.scheduler = None
    if scheduler is not None and scheduler.running:
        scheduler.shutdown(wait=False)
        await asyncio.sleep(0)  # the asyncio scheduler shuts down on the loop's next turn
