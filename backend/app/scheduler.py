"""Background jobs (brief §7): poll reminders and automatic closing at the deadline. Built in step 4."""

from fastapi import FastAPI


async def start_scheduler(app: FastAPI) -> None:
    """Starts the periodic jobs. Called at startup only when settings.scheduler_enabled."""


async def stop_scheduler(app: FastAPI) -> None:
    """Stops them at shutdown. Must be safe to call when start_scheduler never ran."""
