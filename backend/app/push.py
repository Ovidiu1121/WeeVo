"""Expo push notifications (brief §7): poll reminders reach the phones that saved a push token.

Push is best effort: a failure is logged and never raised, so a reminder is still counted and
the live event still goes out. Only phones running our own build have an Expo push token.
"""

import logging
from collections.abc import Sequence
from typing import Any

import httpx

from .config import Settings

log = logging.getLogger(__name__)

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
BATCH_SIZE = 100  # Expo accepts at most 100 messages per request
TIMEOUT_SECONDS = 5.0


def is_expo_push_token(token: str) -> bool:
    return token.startswith(("ExponentPushToken[", "ExpoPushToken[")) and token.endswith("]")


async def send_push(
    settings: Settings,
    tokens: Sequence[str],
    *,
    title: str,
    body: str,
    data: dict[str, Any],
    client: httpx.AsyncClient | None = None,
) -> None:
    """Sends the same notification to every token. Does nothing unless settings.push_enabled."""
    if not settings.push_enabled:
        return
    valid = [token for token in dict.fromkeys(tokens) if is_expo_push_token(token)]
    if not valid:
        return
    messages = [
        {"to": token, "title": title, "body": body, "data": data, "sound": "default", "priority": "high"}
        for token in valid
    ]
    try:
        if client is None:
            async with httpx.AsyncClient(timeout=TIMEOUT_SECONDS) as own_client:
                await _post_batches(own_client, messages)
        else:
            await _post_batches(client, messages)
    except Exception:  # noqa: BLE001 - push must never break the reminder that triggered it
        log.warning("Expo push failed for %d phone(s)", len(messages), exc_info=True)


async def _post_batches(client: httpx.AsyncClient, messages: list[dict[str, Any]]) -> None:
    for start in range(0, len(messages), BATCH_SIZE):
        batch = messages[start : start + BATCH_SIZE]
        response = await client.post(EXPO_PUSH_URL, json=batch, headers={"Accept": "application/json"})
        if response.is_error:
            log.warning("Expo push rejected %d message(s): HTTP %s", len(batch), response.status_code)
            continue
        tickets = response.json().get("data", [])
        errors = [ticket for ticket in tickets if isinstance(ticket, dict) and ticket.get("status") == "error"]
        if errors:
            # Only the error codes (e.g. DeviceNotRegistered): ticket messages can contain the token.
            codes = sorted({str((ticket.get("details") or {}).get("error", "unknown")) for ticket in errors})
            log.warning("Expo push: %d of %d message(s) failed: %s", len(errors), len(batch), ", ".join(codes))
