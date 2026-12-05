"""HTTP side of the demo CLI (app/demo.py): the backend's API as the simulated members call it.

Any httpx.Client works: a real one with base_url for the demo, FastAPI's TestClient in the tests.
Every failure becomes a DemoError with a message for the person running the demo.
"""

from typing import Any

import httpx


class DemoError(Exception):
    """Something the person running the demo must know about. The CLI prints it and exits with 1."""

    def __init__(self, message: str, status: int | None = None) -> None:
        super().__init__(message)
        self.status = status  # the HTTP status, when the backend answered


# The backend's error codes the demo can hit, explained (Romanian first, English in brackets).
ERROR_HINTS = {
    "invalid_token": "sesiunea simulată nu mai există (baza de date a fost resetată?); rulează din nou `join` "
    "[session unknown to the server: run `join` again]",
    "invite_code_not_found": "codul de invitație nu există [invite code not found]",
    "trip_not_found": "excursia nu există sau membrul nu e în ea [trip not found or not a member]",
    "budget_needs_three_members": "bugetul anonim cere cel puțin 3 membri [budget needs 3 members]",
    "poll_closed": "votul s-a închis deja [the poll is closed]",
    "deadline_too_soon": "termenul trebuie să fie la cel puțin 1 minut [deadline at least 1 minute ahead]",
    "anonymous_needs_3_members": "votul anonim cere cel puțin 3 membri [anonymous poll needs 3 members]",
    "duplicate_option": "opțiunile se repetă [duplicate options]",
    "not_a_member": "plătitorul sau participanții nu sunt în excursie [payer or participant not in the trip]",
    "feed_item_not_found": "clipul nu există în feed-ul excursiei [clip not in this trip's feed]",
}


class DemoApi:
    def __init__(self, http: httpx.Client) -> None:
        self.http = http

    def _call(self, method: str, path: str, token: str | None = None, **kwargs: Any) -> Any:
        headers = {"Authorization": f"Bearer {token}"} if token else {}
        try:
            response = self.http.request(method, path, headers=headers, **kwargs)
        except httpx.TransportError as error:
            base = str(self.http.base_url) or "(no base URL)"
            raise DemoError(
                f"Backend-ul nu răspunde la {base}. Pornește uvicorn sau verifică --base-url. "
                f"[backend not reachable: {error.__class__.__name__}]"
            ) from error
        if response.status_code >= 400:
            raise DemoError(f"{method} {path} → {response.status_code}: {_explain(response)}", response.status_code)
        if response.status_code == 204 or not response.content:
            return None
        return response.json()

    # --- auth and trips ---------------------------------------------------------------------------------
    def guest(self, name: str) -> dict:
        return self._call("POST", "/auth/guest", json={"name": name})

    def me(self, token: str) -> dict | None:
        """The user behind a token, or None when the server doesn't know it (e.g. after a reset)."""
        try:
            return self._call("GET", "/me", token)
        except DemoError as error:
            if error.status == 401:
                return None
            raise

    def create_trip(self, token: str, body: dict) -> dict:
        return self._call("POST", "/trips", token, json=body)

    def join(self, token: str, invite_code: str) -> dict:
        return self._call("POST", "/trips/join", token, json={"invite_code": invite_code})

    def trip(self, token: str, trip_id: int) -> dict:
        return self._call("GET", f"/trips/{trip_id}", token)

    # --- features ---------------------------------------------------------------------------------------
    def set_budget(self, token: str, trip_id: int, amount: float) -> dict:
        return self._call("PUT", f"/trips/{trip_id}/budget", token, json={"max_amount": amount})

    def budget_status(self, token: str, trip_id: int) -> dict:
        return self._call("GET", f"/trips/{trip_id}/budget/status", token)

    def post_message(self, token: str, trip_id: int, text: str) -> dict:
        return self._call("POST", f"/trips/{trip_id}/messages", token, json={"text": text})

    def polls(self, token: str, trip_id: int) -> list[dict]:
        return self._call("GET", f"/trips/{trip_id}/polls", token)

    def create_poll(self, token: str, trip_id: int, body: dict) -> dict:
        return self._call("POST", f"/trips/{trip_id}/polls", token, json=body)

    def vote(self, token: str, poll_id: int, option_id: int) -> dict:
        return self._call("POST", f"/polls/{poll_id}/vote", token, json={"option_id": option_id})

    def feed(self, token: str, trip_id: int, scope: str = "trip") -> list[dict]:
        return self._call("GET", f"/trips/{trip_id}/feed", token, params={"scope": scope})

    def react(self, token: str, item_id: int, value: int) -> dict:
        return self._call("POST", f"/feed/{item_id}/react", token, json={"value": value})

    def add_expense(self, token: str, trip_id: int, body: dict) -> dict:
        return self._call("POST", f"/trips/{trip_id}/expenses", token, json=body)

    def add_itinerary_item(self, token: str, trip_id: int, body: dict) -> dict:
        return self._call("POST", f"/trips/{trip_id}/itinerary", token, json=body)

    def digest(self, token: str, trip_id: int, today: str | None = None) -> dict:
        params = {"today": today} if today else {}
        return self._call("GET", f"/trips/{trip_id}/digest", token, params=params)


def _explain(response: httpx.Response) -> str:
    try:
        detail = response.json().get("detail")
    except ValueError:
        return response.text[:200] or response.reason_phrase
    if isinstance(detail, str):
        return f"{detail} ({ERROR_HINTS[detail]})" if detail in ERROR_HINTS else detail
    if isinstance(detail, list):  # Pydantic validation errors
        return "; ".join(f"{'.'.join(str(p) for p in item.get('loc', []))}: {item.get('msg')}" for item in detail)
    return str(detail)
