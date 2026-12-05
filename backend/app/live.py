"""In-memory registry of the open WebSocket connections, per trip.

One backend process runs on one laptop, so memory is enough: no broker needed.
"""

import logging
from collections import defaultdict
from typing import Any

from fastapi import WebSocket

log = logging.getLogger(__name__)


class LiveHub:
    def __init__(self) -> None:
        self._sockets: dict[int, set[WebSocket]] = defaultdict(set)

    def add(self, trip_id: int, websocket: WebSocket) -> None:
        self._sockets[trip_id].add(websocket)

    def remove(self, trip_id: int, websocket: WebSocket) -> None:
        sockets = self._sockets.get(trip_id)
        if sockets is not None:
            sockets.discard(websocket)
            if not sockets:
                del self._sockets[trip_id]

    def count(self, trip_id: int) -> int:
        return len(self._sockets.get(trip_id, ()))

    async def broadcast(self, trip_id: int, event: dict[str, Any]) -> None:
        """Sends the event to every phone that has this trip open. Dead sockets are dropped."""
        for websocket in list(self._sockets.get(trip_id, ())):
            try:
                await websocket.send_json(event)
            except Exception:  # noqa: BLE001 - a closed socket must not break the request that broadcasts
                log.info("Dropping a dead WebSocket for trip %s", trip_id)
                self.remove(trip_id, websocket)
