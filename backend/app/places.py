"""Places the demo is about (brief §12: the Vienna Christmas markets), known without any network call.

The rule-based AI fallback recognises them in a chat message (confidence 0.7), and the geocoder gives
their coordinates without asking Nominatim. Everything else goes to the LLM and to Nominatim.
Only trips going to Vienna use them: a "Rathaus" exists in many cities.
"""

import re
import unicodedata
from dataclasses import dataclass


@dataclass(frozen=True)
class KnownPlace:
    name: str
    city: str
    category: str
    lat: float
    lng: float
    # Lowercase, without diacritics (see normalize). Matched as whole words.
    patterns: tuple[str, ...]


# Order matters: the first place with a matching pattern wins, so the more specific names come first
# ("Altwiener Christkindlmarkt" is on the Freyung, not on the Rathausplatz).
VIENNA: tuple[KnownPlace, ...] = (
    KnownPlace("Altwiener Christkindlmarkt (Freyung)", "Vienna", "activity", 48.2118, 16.3653, ("altwiener", "freyung")),
    KnownPlace("Art Advent Karlsplatz", "Vienna", "activity", 48.1987, 16.3713, ("art advent", "karlsplatz", "karlskirche")),
    KnownPlace(
        "Weihnachtsmarkt Schloss Schönbrunn",
        "Vienna",
        "activity",
        48.1860,
        16.3127,
        ("schonbrunn", "schoenbrunn"),
    ),
    KnownPlace("Weihnachtsdorf Schloss Belvedere", "Vienna", "activity", 48.1916, 16.3805, ("belvedere",)),
    KnownPlace("Weihnachtsmarkt am Spittelberg", "Vienna", "activity", 48.2026, 16.3546, ("spittelberg",)),
    KnownPlace("Adventmarkt Am Hof", "Vienna", "activity", 48.2110, 16.3679, ("am hof",)),
    KnownPlace(
        "Weihnachtsdorf Maria-Theresien-Platz",
        "Vienna",
        "activity",
        48.2046,
        16.3614,
        ("maria theresien", "maria-theresien", "mariatheresien"),
    ),
    KnownPlace(
        "Weihnachtsmarkt am Stephansplatz",
        "Vienna",
        "activity",
        48.2085,
        16.3727,
        ("stephansplatz", "stephansdom", "st. stephan", "sf. stefan", "sfantul stefan"),
    ),
    KnownPlace("Wintermarkt am Riesenradplatz (Prater)", "Vienna", "activity", 48.2166, 16.3958, ("prater", "riesenrad")),
    KnownPlace(
        "Christkindlmarkt am Rathausplatz",
        "Vienna",
        "activity",
        48.2105,
        16.3595,
        ("christkindlmarkt", "rathausplatz", "rathaus", "weihnachtstraum", "eistraum"),
    ),
    KnownPlace("Naschmarkt", "Vienna", "food", 48.1986, 16.3622, ("naschmarkt",)),
    KnownPlace("Hofburg", "Vienna", "sight", 48.2066, 16.3656, ("hofburg",)),
    KnownPlace("MuseumsQuartier", "Vienna", "activity", 48.2034, 16.3584, ("museumsquartier", "museums quartier")),
    KnownPlace("Kunsthistorisches Museum", "Vienna", "sight", 48.2038, 16.3617, ("kunsthistorisches",)),
    KnownPlace("Albertina", "Vienna", "sight", 48.2046, 16.3684, ("albertina",)),
)


def normalize(text: str) -> str:
    """Lowercase, without diacritics: "Schönbrunn" → "schonbrunn", "Ștefan" → "stefan"."""
    text = text.replace("ß", "ss").replace("ẞ", "ss")
    return unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()


def _contains(haystack: str, pattern: str) -> bool:
    return re.search(rf"(?<![a-z0-9]){re.escape(pattern)}(?![a-z0-9])", haystack) is not None


# By destination_key (app/destinations.py).
KNOWN_PLACES: dict[str, tuple[KnownPlace, ...]] = {"vienna": VIENNA}


def match_known_place(text: str | None, destination_key: str) -> KnownPlace | None:
    """The first known place of this destination named in a text, or None."""
    if not text:
        return None
    haystack = normalize(text)
    for place in KNOWN_PLACES.get(destination_key, ()):
        if any(_contains(haystack, pattern) for pattern in place.patterns):
            return place
    return None
