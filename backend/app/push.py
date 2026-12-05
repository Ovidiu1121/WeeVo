"""Expo push notifications (brief §7): poll reminders for phones that registered a push token.

Real push needs our own build; Expo Go on Android can't receive it, so the live event `poll_reminder`
is the main channel and a push is a bonus. Sent only when settings.push_enabled and
settings.network_enabled. Failures are logged, never raised.
"""

import logging
from typing import Any

import httpx

from .config import Settings

log = logging.getLogger(__name__)

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
TIMEOUT_SECONDS = 5.0


def is_expo_token(token: str | None) -> bool:
    """Expo push tokens look like ExponentPushToken[...] (or ExpoPushToken[...])."""
    return token is not None and token.startswith(("ExponentPushToken[", "ExpoPushToken[")) and token.endswith("]")


async def send_push(settings: Settings, tokens: list[str], *, title: str, body: str, data: dict[str, Any]) -> None:
    """Sends the same notification to every valid Expo push token. Never raises."""
    tokens = [token for token in tokens if is_expo_token(token)]
    if not tokens or not (settings.push_enabled and settings.network_enabled):
        return
    messages = [
        {"to": token, "title": title, "body": body, "data": data, "sound": "default", "priority": "high"}
        for token in dict.fromkeys(tokens)  # one push per phone, even if two users share a token
    ]
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT_SECONDS) as client:
            response = await client.post(EXPO_PUSH_URL, json=messages, headers={"Accept": "application/json"})
        response.raise_for_status()
        for ticket in response.json().get("data", []):
            if ticket.get("status") == "error":
                # Only the error code: Expo's message repeats the push token, which shouldn't land in logs.
                log.warning("Expo rejected a push: %s", (ticket.get("details") or {}).get("error", "unknown"))
    except Exception:  # noqa: BLE001 - best effort: the live event already reached the open apps
        log.warning("Expo push failed", exc_info=True)
