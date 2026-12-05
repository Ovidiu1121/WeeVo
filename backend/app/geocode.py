"""Place name → coordinates with OpenStreetMap Nominatim (brief §7, §10 step 4).

Nominatim's usage policy: an identifying User-Agent (settings.nominatim_user_agent), at most one request
per second, and cached results. Known demo places (app/places.py) need no request at all.
Skipped when there is no place, or when the network is off (tests).
"""

import asyncio
import logging
import time

import httpx

from .places import match_known_place, normalize

log = logging.getLogger(__name__)

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"


class Geocoder:
    def __init__(
        self,
        *,
        user_agent: str,
        network_enabled: bool,
        transport: httpx.AsyncBaseTransport | None = None,
        min_interval: float = 1.0,
    ) -> None:
        self.user_agent = user_agent
        self.network_enabled = network_enabled
        self.transport = transport
        self.min_interval = min_interval
        # Successful answers only, empty ones included ("no such place"); errors are retried next time.
        self._cache: dict[str, tuple[float, float] | None] = {}
        self._lock: asyncio.Lock | None = None
        self._last_request = -float("inf")

    async def geocode(self, place_name: str | None, *, city: str | None, destination_key: str) -> tuple[float, float] | None:
        if not place_name:
            return None
        known = match_known_place(place_name, destination_key)
        if known is not None:
            return known.lat, known.lng
        if not self.network_enabled:
            return None

        query = ", ".join(part for part in (place_name, city) if part)
        key = normalize(query)
        if key in self._cache:
            return self._cache[key]
        if self._lock is None:
            self._lock = asyncio.Lock()
        async with self._lock:  # one request at a time, at least min_interval apart
            if key in self._cache:
                return self._cache[key]
            delay = self._last_request + self.min_interval - time.monotonic()
            if delay > 0:
                await asyncio.sleep(delay)
            try:
                result = await self._search(query)
            except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError):
                log.info("Nominatim lookup failed for %r", query, exc_info=True)
                return None
            finally:
                self._last_request = time.monotonic()
            self._cache[key] = result
            return result

    async def _search(self, query: str) -> tuple[float, float] | None:
        async with httpx.AsyncClient(transport=self.transport, timeout=10.0, headers={"User-Agent": self.user_agent}) as http:
            response = await http.get(NOMINATIM_URL, params={"q": query, "format": "jsonv2", "limit": 1})
        response.raise_for_status()
        results = response.json()
        if not results:
            return None
        return float(results[0]["lat"]), float(results[0]["lon"])
