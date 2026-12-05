import pytest

from app.destinations import destination_key


@pytest.mark.parametrize(
    ("destination", "key"),
    [
        ("Vienna", "vienna"),
        ("Wien, Austria", "vienna"),
        ("VIENNA", "vienna"),
        ("  Budapesta ", "budapest"),
        ("Brasov", "brasov"),
        ("Cluj-Napoca", "cluj napoca"),
    ],
)
def test_destination_key_groups_names_of_the_same_city(destination, key):
    assert destination_key(destination) == key
