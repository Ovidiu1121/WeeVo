"""One key per destination, so the collective feed groups the clips of every trip going there (brief §10)."""

import re
import unicodedata

# Romanian, local and English names of the same city share one key.
ALIASES = {
    "viena": "vienna",
    "wien": "vienna",
    "vienne": "vienna",
    "budapesta": "budapest",
    "praga": "prague",
    "praha": "prague",
    "roma": "rome",
    "londra": "london",
    "munchen": "munich",
    "muenchen": "munich",
}


def destination_key(destination: str) -> str:
    """"Viena", "Wien, Austria" and "VIENNA" → "vienna". Only the part before the first comma counts."""
    city = destination.split(",")[0]
    ascii_text = unicodedata.normalize("NFKD", city).encode("ascii", "ignore").decode().lower()
    key = " ".join(re.findall(r"[a-z0-9]+", ascii_text))
    return ALIASES.get(key, key)
