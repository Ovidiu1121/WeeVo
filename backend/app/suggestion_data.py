"""Curated suggestions for destinations we know, used when the LLM isn't configured or fails (brief §11).

Real, well-known places. Prices are approximate public prices in euro, per person: a stay per night
(sharing a double room, or a hostel bed), an activity per ticket, a meal per person. They are
converted to lei with settings.eur_to_ron and rounded, and every one says it is an estimate.
"""

from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal

from .suggestion_filter import Category, Suggestion

CURATED_CONFIDENCE = 0.6
ROUND_TO_LEI = 5


@dataclass(frozen=True)
class Curated:
    key: str
    category: Category
    title: str
    eur: int
    place_name: str
    description: str
    note: str | None = None  # replaces the category's default note


VIENNA: tuple[Curated, ...] = (
    # Stays: euro per person per night.
    Curated("aando-hbf", "stay", "a&o Wien Hauptbahnhof (hostel)", 30, "a&o Wien Hauptbahnhof",
            "Big hostel next to the main station, with dorm beds or private rooms. "
            "The metro takes you to the center in a few minutes."),
    Curated("wombats-naschmarkt", "stay", "Wombat's City Hostel – The Naschmarkt", 38,
            "Wombat's City Hostel Vienna The Naschmarkt",
            "Hostel with a bar, right next to the Naschmarkt. Karlsplatz and its Christmas market are a walk away."),
    Curated("meininger-sissi", "stay", "MEININGER Hotel Wien Downtown Sissi", 45, "MEININGER Hotel Wien Downtown Sissi",
            "Hotel-hostel near Augarten park, with private rooms. The tram gets you to the center in 10 minutes."),
    Curated("motel-one-staatsoper", "stay", "Motel One Wien-Staatsoper", 70, "Motel One Wien-Staatsoper",
            "Double room two minutes from the State Opera, in the heart of town and close to the Christmas markets."),
    Curated("ruby-marie", "stay", "Ruby Marie Hotel", 75, "Ruby Marie Hotel Vienna",
            "Design hotel on Mariahilfer Straße, the shopping street, with a rooftop bar. Double room."),
    Curated("hotel-sacher", "stay", "Hotel Sacher Wien", 300, "Hotel Sacher Wien",
            "The legendary hotel next to the Opera, birthplace of the Sacher cake. Luxury double room."),
    # Activities: euro per person.
    Curated("rathausplatz-market", "activity", "Christmas Market at the City Hall", 12, "Wiener Christkindlmarkt, Rathausplatz",
            "Vienna's biggest Christmas market, with hundreds of stalls, lights in the trees and hot punch in collectible mugs.",
            "estimate for punch and snacks; entry is free"),
    Curated("spittelberg-market", "activity", "Spittelberg Christmas Market", 12, "Weihnachtsmarkt am Spittelberg",
            "Small market among 18th-century cobbled lanes, with craftspeople and fewer crowds.",
            "estimate for punch and snacks; entry is free"),
    Curated("stephansdom-tower", "activity", "St. Stephen's Cathedral South Tower", 7, "Stephansdom, Stephansplatz",
            "Climb the 343 steps and see the whole city center from above, with the Stephansplatz market at your feet."),
    Curated("riesenrad", "activity", "Prater Giant Ferris Wheel (Riesenrad)", 15, "Wiener Riesenrad, Prater",
            "The 1897 panoramic wheel, with wooden cabins. In the evening you see the city lit up for the holidays."),
    Curated("staatsoper-standing", "activity", "State Opera: standing ticket", 15, "Wiener Staatsoper",
            "Standing places at an opera or ballet performance, bought online. A classic Viennese evening at a small price."),
    Curated("schoenbrunn-imperial", "activity", "Schönbrunn Palace: Imperial Tour", 24, "Schloss Schönbrunn",
            "A tour of the imperial apartments. In front of the palace there is a Christmas market with free entry."),
    Curated("belvedere-upper", "activity", "Upper Belvedere: Klimt's \"The Kiss\"", 20, "Oberes Belvedere",
            "Baroque palace with the world's biggest Klimt collection, including \"The Kiss\"."),
    Curated("sisi-museum", "activity", "Hofburg: Sisi Museum and Imperial Apartments", 20, "Hofburg, Michaelerkuppel",
            "The story of Empress Sisi and the apartments where she lived, in the imperial palace in the center."),
    # Food: euro per person, one meal.
    Curated("bitzinger", "food", "Bitzinger Würstelstand at the Albertina", 7, "Bitzinger Würstelstand Albertina",
            "Vienna's best-known sausage stand. Try a Käsekrainer with mustard."),
    Curated("naschmarkt", "food", "Naschmarkt: market food", 15, "Naschmarkt",
            "Vienna's biggest market, with street food stalls from all over the world and small restaurants."),
    Curated("cafe-sacher", "food", "Café Sacher: Sacher cake and coffee", 16, "Café Sacher Wien",
            "The original Sacher cake, with whipped cream, and a Wiener Melange in the Hotel Sacher's café.",
            "estimate, per person"),
    Curated("cafe-central", "food", "Café Central", 20, "Café Central, Herrengasse",
            "Historic café under high vaults, where Freud and Trotsky used to go. Strudel and Viennese coffee."),
    Curated("figlmueller", "food", "Figlmüller: Viennese schnitzel", 32, "Figlmüller Wollzeile",
            "A schnitzel bigger than the plate, famous since 1905. Worth booking in December."),
    Curated("plachutta", "food", "Plachutta Wollzeile: Tafelspitz", 45, "Plachutta Wollzeile",
            "Tafelspitz, boiled beef served in its broth, the way it was in Emperor Franz Joseph's time."),
)

CURATED: dict[str, tuple[Curated, ...]] = {"vienna": VIENNA}


def nights_label(nights: int) -> str:
    """1 night, 3 nights."""
    return "1 night" if nights == 1 else f"{nights} nights"


def _lei(eur: int, rate: float) -> int:
    """Euro → lei, rounded to the nearest ROUND_TO_LEI lei: these are estimates, not quotes."""
    amount = Decimal(eur) * Decimal(str(rate)) / ROUND_TO_LEI
    return int(amount.quantize(Decimal(1), rounding=ROUND_HALF_UP)) * ROUND_TO_LEI


def curated_suggestions(destination_key: str, nights: int, eur_to_ron: float) -> list[Suggestion] | None:
    """Every curated suggestion for the destination, priced in lei per person for the whole trip;
    None when we have no curated set for it."""
    places = CURATED.get(destination_key)
    if places is None:
        return None
    nights = max(1, nights)
    suggestions = []
    for place in places:
        if place.category == "stay":
            price = _lei(place.eur * nights, eur_to_ron)
            note = f"estimate, per person, {nights_label(nights)}"
        else:
            price = _lei(place.eur, eur_to_ron)
            note = "estimate, ticket per person" if place.category == "activity" else "estimate, one meal per person"
        suggestions.append(
            Suggestion(
                id=f"{destination_key}-{place.key}",
                title=place.title,
                category=place.category,
                price_estimate_ron=price,
                price_note=place.note or note,
                description=place.description,
                place_name=place.place_name,
                confidence=CURATED_CONFIDENCE,
            )
        )
    return suggestions
