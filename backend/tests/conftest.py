import asyncio
import os
from collections.abc import Callable, Iterator

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.manage import ensure_database, reset_schema, truncate_all

# A separate database, wiped before every test.
TEST_DATABASE_URL = os.environ.get(
    "TEST_DATABASE_URL", "postgresql+asyncpg://postgres@localhost:5432/grouptrip_test"
)


@pytest.fixture(scope="session")
def database_url() -> str:
    asyncio.run(ensure_database(TEST_DATABASE_URL))
    asyncio.run(reset_schema(TEST_DATABASE_URL))
    return TEST_DATABASE_URL


@pytest.fixture
def client(database_url: str) -> Iterator[TestClient]:
    asyncio.run(truncate_all(database_url))
    settings = Settings(
        database_url=database_url,
        public_base_url="https://trip.example",
        scheduler_enabled=False,  # tests call the jobs directly
        network_enabled=False,  # no TikTok, geocoding or LLM calls from tests
        push_enabled=False,
        gemini_api_key=None,
        gemini_model=None,
    )
    with TestClient(create_app(settings)) as test_client:
        yield test_client


@pytest.fixture
def make_guest(client: TestClient) -> Callable[[str], dict[str, str]]:
    """Creates a guest session and returns the Authorization header for it."""

    def make(name: str) -> dict[str, str]:
        response = client.post("/auth/guest", json={"name": name})
        assert response.status_code == 201, response.text
        return {"Authorization": f"Bearer {response.json()['token']}"}

    return make


@pytest.fixture
def make_trip(client: TestClient) -> Callable[..., dict]:
    def make(headers: dict[str, str], **overrides: str) -> dict:
        body = {"name": "Vienna at Christmas", "destination": "Vienna", "start_date": "2026-12-19", "end_date": "2026-12-22"}
        response = client.post("/trips", json=body | overrides, headers=headers)
        assert response.status_code == 201, response.text
        return response.json()

    return make


@pytest.fixture
def make_group(client: TestClient, make_guest: Callable[[str], dict[str, str]], make_trip: Callable[..., dict]):
    """make_group("Ana", "Bogdan", "Cristi"): a trip created by the first name and joined by the others.
    Returns (trip, [Authorization headers in the same order]). Trip fields can be overridden by keyword."""

    def make(*names: str, **trip_overrides: str) -> tuple[dict, list[dict[str, str]]]:
        headers = [make_guest(name) for name in names]
        trip = make_trip(headers[0], **trip_overrides)
        for member in headers[1:]:
            response = client.post("/trips/join", json={"invite_code": trip["invite_code"]}, headers=member)
            assert response.status_code == 200, response.text
        return trip, headers

    return make


@pytest.fixture
def user_id(client: TestClient) -> Callable[[dict[str, str]], int]:
    """The user id behind an Authorization header."""

    def get(headers: dict[str, str]) -> int:
        return client.get("/me", headers=headers).json()["id"]

    return get


@pytest.fixture
def run_db(client: TestClient):
    """run_db(fn): awaits fn(session) on the app's event loop with a fresh session and returns its result.
    For tests that insert rows directly or move time (e.g. last_seen_at three days ago). fn commits itself."""

    def run(fn):
        async def call():
            async with client.app.state.sessionmaker() as session:
                return await fn(session)

        return client.portal.call(call)

    return run
