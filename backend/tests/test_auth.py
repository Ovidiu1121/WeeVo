import asyncio
import hashlib

from sqlalchemy import text

from app.db import make_engine


def test_guest_session_gives_a_token_that_identifies_the_user(client):
    response = client.post("/auth/guest", json={"name": "  Ana  "})
    assert response.status_code == 201
    body = response.json()
    assert body["user"]["name"] == "Ana"
    assert len(body["token"]) >= 40

    me = client.get("/me", headers={"Authorization": f"Bearer {body['token']}"})
    assert me.status_code == 200
    assert me.json() == body["user"]


def test_requests_without_a_valid_token_are_rejected(client):
    assert client.get("/me").status_code == 401
    assert client.get("/me", headers={"Authorization": "Bearer not-a-real-token"}).status_code == 401
    assert client.get("/trips").status_code == 401


def test_empty_or_too_long_names_are_rejected(client):
    assert client.post("/auth/guest", json={"name": "   "}).status_code == 422
    assert client.post("/auth/guest", json={"name": "x" * 41}).status_code == 422


def test_the_server_stores_only_a_hash_of_the_token(client, database_url):
    token = client.post("/auth/guest", json={"name": "Ana"}).json()["token"]

    async def stored_hashes() -> list[str]:
        engine = make_engine(database_url)
        async with engine.connect() as conn:
            rows = (await conn.execute(text("select token_hash from users"))).scalars().all()
        await engine.dispose()
        return list(rows)

    assert asyncio.run(stored_hashes()) == [hashlib.sha256(token.encode()).hexdigest()]


def test_name_and_push_token_can_be_changed(client, make_guest):
    headers = make_guest("Ana")
    renamed = client.patch("/me", json={"name": "Ana M."}, headers=headers)
    assert renamed.status_code == 200
    assert renamed.json()["name"] == "Ana M."
    assert client.put("/me/push-token", json={"push_token": "ExponentPushToken[abc]"}, headers=headers).status_code == 204
