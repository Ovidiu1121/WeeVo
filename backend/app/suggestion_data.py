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
            "Hostel mare lângă Gara Centrală, cu paturi în camere comune sau camere private. "
            "Ajungi în centru cu metroul în câteva minute."),
    Curated("wombats-naschmarkt", "stay", "Wombat's City Hostel – The Naschmarkt", 38,
            "Wombat's City Hostel Vienna The Naschmarkt",
            "Hostel cu bar, chiar lângă Naschmarkt. Până la Karlsplatz și târgul de acolo mergi pe jos."),
    Curated("meininger-sissi", "stay", "MEININGER Hotel Wien Downtown Sissi", 45, "MEININGER Hotel Wien Downtown Sissi",
            "Hotel-hostel lângă parcul Augarten, cu camere private. Tramvaiul te duce în centru în 10 minute."),
    Curated("motel-one-staatsoper", "stay", "Motel One Wien-Staatsoper", 70, "Motel One Wien-Staatsoper",
            "Cameră dublă la două minute de Opera de Stat, în plin centru, aproape de târgurile de Crăciun."),
    Curated("ruby-marie", "stay", "Ruby Marie Hotel", 75, "Ruby Marie Hotel Vienna",
            "Hotel de design pe Mariahilfer Straße, strada cumpărăturilor, cu bar pe acoperiș. Cameră dublă."),
    Curated("hotel-sacher", "stay", "Hotel Sacher Wien", 300, "Hotel Sacher Wien",
            "Hotelul legendar de lângă Operă, unde s-a născut tortul Sacher. Cameră dublă de lux."),
    # Activities: euro per person.
    Curated("rathausplatz-market", "activity", "Târgul de Crăciun din fața Primăriei", 12, "Wiener Christkindlmarkt, Rathausplatz",
            "Cel mai mare târg de Crăciun din Viena, cu sute de căsuțe, lumini în copaci și punch fierbinte în căni de colecție.",
            "estimare pentru punch și gustări; intrarea e liberă"),
    Curated("spittelberg-market", "activity", "Târgul de Crăciun de pe Spittelberg", 12, "Weihnachtsmarkt am Spittelberg",
            "Târg mic printre străduțe pietruite din secolul al XVIII-lea, cu meșteșugari și mai puțină aglomerație.",
            "estimare pentru punch și gustări; intrarea e liberă"),
    Curated("stephansdom-tower", "activity", "Turnul de Sud al Catedralei Sf. Ștefan", 7, "Stephansdom, Stephansplatz",
            "Urci cele 343 de trepte și vezi tot centrul Vienei de sus, cu târgul de pe Stephansplatz la picioare."),
    Curated("riesenrad", "activity", "Roata Riesenrad din Prater", 15, "Wiener Riesenrad, Prater",
            "Roata panoramică din 1897, cu cabine de lemn. Seara se vede orașul luminat de sărbători."),
    Curated("staatsoper-standing", "activity", "Opera de Stat: bilet în picioare", 15, "Wiener Staatsoper",
            "Locuri în picioare la un spectacol de operă sau balet, cumpărate online. O seară vieneză clasică la preț mic."),
    Curated("schoenbrunn-imperial", "activity", "Palatul Schönbrunn: Imperial Tour", 24, "Schloss Schönbrunn",
            "Turul apartamentelor imperiale. În fața palatului e un târg de Crăciun cu intrare liberă."),
    Curated("belvedere-upper", "activity", "Belvedere Superior: „Sărutul” lui Klimt", 20, "Oberes Belvedere",
            "Palat baroc cu cea mai mare colecție Klimt din lume, inclusiv „Sărutul”."),
    Curated("sisi-museum", "activity", "Hofburg: Muzeul Sisi și Apartamentele Imperiale", 20, "Hofburg, Michaelerkuppel",
            "Povestea împărătesei Sisi și apartamentele în care a locuit, în palatul imperial din centru."),
    # Food: euro per person, one meal.
    Curated("bitzinger", "food", "Bitzinger Würstelstand la Albertina", 7, "Bitzinger Würstelstand Albertina",
            "Cel mai cunoscut chioșc de cârnăciori din Viena. Încearcă un Käsekrainer cu muștar."),
    Curated("naschmarkt", "food", "Naschmarkt: mâncare din piață", 15, "Naschmarkt",
            "Cea mai mare piață a Vienei, cu tarabe de street food din toată lumea și mici restaurante."),
    Curated("cafe-sacher", "food", "Café Sacher: tort Sacher și cafea", 16, "Café Sacher Wien",
            "Tortul Sacher original, cu frișcă, și o Wiener Melange în cafeneaua hotelului Sacher.",
            "estimare, de persoană"),
    Curated("cafe-central", "food", "Café Central", 20, "Café Central, Herrengasse",
            "Cafenea istorică sub bolți înalte, unde mergeau Freud și Trotki. Strudel și cafea vieneză."),
    Curated("figlmueller", "food", "Figlmüller: șnițel vienez", 32, "Figlmüller Wollzeile",
            "Șnițelul mai mare decât farfuria, celebru din 1905. Merită rezervare în decembrie."),
    Curated("plachutta", "food", "Plachutta Wollzeile: Tafelspitz", 45, "Plachutta Wollzeile",
            "Tafelspitz, rasol de vită fiert în supă, servit ca pe vremea împăratului Franz Joseph."),
)

CURATED: dict[str, tuple[Curated, ...]] = {"vienna": VIENNA}


def nights_label(nights: int) -> str:
    """1 noapte, 3 nopți, 20 de nopți (Romanian adds "de" from 20 on)."""
    if nights == 1:
        return "1 noapte"
    return f"{nights} de nopți" if nights % 100 >= 20 or nights % 100 == 0 else f"{nights} nopți"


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
            note = f"estimare, pe persoană, {nights_label(nights)}"
        else:
            price = _lei(place.eur, eur_to_ron)
            note = "estimare, bilet de persoană" if place.category == "activity" else "estimare, o masă de persoană"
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
