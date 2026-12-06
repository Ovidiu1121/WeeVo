"""Curated partner offers for "Book & save" (brief §16.3, §13). No LLM.

Vienna has a hand-picked catalogue with indicative prices in euro per person (a hotel per night, an
activity per ticket); they are converted to lei with settings.eur_to_ron, the same
way as the curated suggestions. Other destinations get the partners' search links without prices.
Every offer carries the "Partner" label: paid placements are always marked.
"""

from dataclasses import dataclass
from datetime import date
from typing import Literal
from urllib.parse import urlencode

from .suggestion_data import _lei, nights_label

PARTNER_LABEL = "Partner"
INSURER = "Allianz-Tiriac"
INSURER_URL = "https://www.allianztiriac.ro"
# Allianz-Tiriac travel insurance: flat price in lei per person for the trip (team decision, 2026-12-06).
INSURANCE_PLANS = (
    ("classic", "Classic", 30, "Medical costs and repatriation."),
    ("plus", "Plus", 70, "Higher medical limits, luggage and trip cancellation."),
)

Kind = Literal["stay", "activity", "insurance"]
SECTION_TITLES: dict[Kind, str] = {"stay": "Hotels", "activity": "Activities", "insurance": "Travel insurance"}


@dataclass(frozen=True)
class Offer:
    id: str
    title: str
    partner: str
    description: str
    price_ron: int | None
    price_note: str | None
    reservation_required: bool
    url: str
    partner_label: str = PARTNER_LABEL


@dataclass(frozen=True)
class Hotel:
    key: str
    name: str
    eur_per_night: int
    description: str


@dataclass(frozen=True)
class Activity:
    key: str
    title: str
    eur: int
    description: str
    reservation_required: bool
    partner: str
    url: str | None = None  # the venue's official site; None = a GetYourGuide search
    search: str | None = None


VIENNA_HOTELS: tuple[Hotel, ...] = (
    Hotel("wombats-naschmarkt", "Wombat's City Hostel Vienna - The Naschmarkt", 38,
          "Hostel with a bar, next to the Naschmarkt. Dorm beds or private rooms."),
    Hotel("motel-one-staatsoper", "Motel One Wien-Staatsoper", 70,
          "Double room two minutes from the State Opera, close to the Christmas markets."),
    Hotel("ruby-marie", "Ruby Marie Hotel", 75,
          "Design hotel on Mariahilfer Strasse with a rooftop bar. Double room."),
    Hotel("hotel-rathaus", "Hotel Rathaus Wein & Design", 105,
          "Boutique hotel in Josefstadt, themed around Austrian wines, near the City Hall market."),
    Hotel("hotel-sacher", "Hotel Sacher Wien", 300,
          "The legendary luxury hotel next to the Opera, birthplace of the Sacher cake."),
)

VIENNA_ACTIVITIES: tuple[Activity, ...] = (
    Activity("schoenbrunn-imperial", "Schönbrunn Palace: Imperial Tour (timed entry)", 24,
             "Tour of the imperial apartments. Entry is for a fixed time slot, so book ahead.", True,
             "Schloss Schönbrunn", "https://www.schoenbrunn.at/en/"),
    Activity("spanish-riding-school", "Spanish Riding School: performance", 60,
             "The Lipizzaner horses in the Winter Riding School. Performances sell out.", True,
             "Spanish Riding School", "https://www.srs.at/en/"),
    Activity("state-opera", "Vienna State Opera: tickets", 45,
             "An opera or ballet evening in one of the world's great opera houses.", True,
             "Wiener Staatsoper", "https://www.wiener-staatsoper.at/en/"),
    Activity("christmas-markets-tour", "Christmas markets: guided walking tour", 25,
             "A guide takes you through the best markets in the center, with punch tasting.", True,
             "GetYourGuide", None, "Vienna Christmas markets walking tour"),
    Activity("danube-cruise", "Danube cruise", 22,
             "A boat trip on the Danube with views of the city from the water.", True,
             "GetYourGuide", None, "Vienna Danube cruise"),
    Activity("eistraum", "Wiener Eistraum: ice skating at the City Hall", 9,
             "Open-air ice rink in front of the City Hall. No booking needed, just turn up.", False,
             "Wiener Eistraum", "https://www.wienereistraum.com/en/"),
)


def booking_url(query: str, start: date, end: date, adults: int) -> str:
    params = {"ss": query, "checkin": start.isoformat(), "checkout": end.isoformat(), "group_adults": max(1, adults)}
    return "https://www.booking.com/searchresults.html?" + urlencode(params)


def getyourguide_url(query: str) -> str:
    return "https://www.getyourguide.com/s/?" + urlencode({"q": query})


def insurance_offers(nights: int) -> list[Offer]:
    days = nights + 1
    return [
        Offer(
            id=f"insurance-{key}",
            title=f"Travel insurance Europe, {days} days ({label})",
            partner=INSURER,
            description=description,
            price_ron=price,
            price_note="per person",
            reservation_required=False,
            url=INSURER_URL,
        )
        for key, label, price, description in INSURANCE_PLANS
    ]


def catalogue(
    destination_key: str, destination: str, start: date, end: date, members: int, eur_to_ron: float
) -> dict[Kind, list[Offer]]:
    """The offers per section for a trip. Prices are lei per person for the whole trip."""
    nights = max(1, (end - start).days)
    insurance = insurance_offers(nights)
    if destination_key != "vienna":
        city = destination.split(",")[0].strip() or destination
        return {
            "stay": [Offer(
                id="booking-search", title=f"Stays in {city} on Booking.com", partner="Booking.com",
                description="Search hotels and apartments for your dates. Compare prices and free cancellation.",
                price_ron=None, price_note=None, reservation_required=False,
                url=booking_url(city, start, end, members),
            )],
            "activity": [Offer(
                id="getyourguide-search", title=f"Tours and activities in {city}", partner="GetYourGuide",
                description="Search guided tours, tickets and experiences in the city.",
                price_ron=None, price_note=None, reservation_required=False,
                url=getyourguide_url(city),
            )],
            "insurance": insurance,
        }
    stays = [
        Offer(
            id=f"vienna-{h.key}", title=h.name, partner="Booking.com", description=h.description,
            price_ron=_lei(h.eur_per_night * nights, eur_to_ron),
            price_note=f"estimate, per person, {nights_label(nights)}", reservation_required=False,
            url=booking_url(f"{h.name} Vienna", start, end, members),
        )
        for h in VIENNA_HOTELS
    ]
    activities = [
        Offer(
            id=f"vienna-{a.key}", title=a.title, partner=a.partner, description=a.description,
            price_ron=_lei(a.eur, eur_to_ron), price_note="estimate, ticket per person",
            reservation_required=a.reservation_required,
            url=a.url or getyourguide_url(a.search or a.title),
        )
        for a in VIENNA_ACTIVITIES
    ]
    return {"stay": stays, "activity": activities, "insurance": insurance}
