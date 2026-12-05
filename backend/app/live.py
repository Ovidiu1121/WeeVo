"""In-memory registry of the open WebSocket connections, per trip and per user.

One backend process runs on one laptop, so memory is enough: no broker needed.
"""

import logging
from collections import defaultdict
from collections.abc import Iterable
from typing import Any

from fastapi import WebSocket

log = logging.getLogger(__name__)


class LiveHub:
    def __init__(self) -> None:
        # trip_id -> {websocket: user_id}
        self._sockets: dict[int, dict[WebSocket, int]] = defaultdict(dict)

    def add(self, trip_id: int, websocket: WebSocket, user_id: int) -> None:
        self._sockets[trip_id][websocket] = user_id

    def remove(self, trip_id: int, websocket: WebSocket) -> None:
        sockets = self._sockets.get(trip_id)
        if sockets is not None:
            sockets.pop(websocket, None)
            if not sockets:
                del self._sockets[trip_id]

    def count(self, trip_id: int) -> int:
        return len(self._sockets.get(trip_id, ()))

    async def broadcast(self, trip_id: int, event: dict[str, Any]) -> None:
        """Sends the event to every phone that has this trip open."""
        await self._send(trip_id, event, only=None)

    async def send_to_users(self, trip_id: int, user_ids: Iterable[int], event: dict[str, Any]) -> None:
        """Sends the event only to these users (e.g. a reminder to the people who haven't voted).
        Use this instead of broadcasting a list of user ids: who hasn't voted must stay private (brief §8)."""
        await self._send(trip_id, event, only=set(user_ids))

    async def _send(self, trip_id: int, event: dict[str, Any], only: set[int] | None) -> None:
        for websocket, user_id in list(self._sockets.get(trip_id, {}).items()):
            if only is not None and user_id not in only:
                continue
            try:
                await websocket.send_json(event)
            except Exception:  # noqa: BLE001 - a closed socket must not break the request that sends
                log.info("Dropping a dead WebSocket for trip %s", trip_id)
                self.remove(trip_id, websocket)
