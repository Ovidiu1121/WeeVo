from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from .config import Settings, get_settings
from .db import make_engine, make_sessionmaker
from .live import LiveHub
from .routers import (
    auth,
    budget,
    chat,
    digest,
    expenses,
    feed,
    invite,
    invites,
    itinerary,
    live,
    offers,
    polls,
    suggestions,
    trips,
)
from .scheduler import start_scheduler, stop_scheduler


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    # The engine is created here, on the server's event loop (asyncpg connections belong to one loop).
    engine = make_engine(app.state.settings.database_url)
    app.state.sessionmaker = make_sessionmaker(engine)
    app.state.hub = LiveHub()
    if app.state.settings.scheduler_enabled:
        await start_scheduler(app)
    try:
        yield
    finally:
        await stop_scheduler(app)
        await engine.dispose()


def create_app(settings: Settings | None = None) -> FastAPI:
    app = FastAPI(title="Group Trip API", version="0.1.0", lifespan=lifespan)
    app.state.settings = settings or get_settings()
    for module in (
        auth, trips, invite, invites, live, budget, polls, chat, feed, itinerary, expenses, digest, suggestions, offers
    ):
        app.include_router(module.router)

    @app.get("/health", tags=["meta"])
    async def health() -> dict[str, bool]:
        return {"ok": True}

    return app


app = create_app()
