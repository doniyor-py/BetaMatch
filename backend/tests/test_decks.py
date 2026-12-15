import json
import random
from pathlib import Path

import pytest

from app.characters import CHARACTERS
from app.decks import CLASSIC, DECK_SIZE, DECKS, FAMOUS, FAMOUS_JSON, load_famous_people

PUBLIC_DIR = Path(__file__).resolve().parents[2] / "frontend" / "public"


def test_registry_has_the_classic_and_famous_decks():
    assert DECKS == {"classic": CLASSIC, "famous": FAMOUS}
    assert CLASSIC.cards == CHARACTERS


def test_famous_deck_loads_every_person_in_the_file():
    entries = json.loads(FAMOUS_JSON.read_text(encoding="utf-8"))

    assert [card.id for card in FAMOUS.cards] == [entry["id"] for entry in entries]
    assert len({card.id for card in FAMOUS.cards}) == len(FAMOUS.cards)
    # More than one game's worth, or every game would get the same cards.
    assert len(FAMOUS.cards) > DECK_SIZE


def test_every_famous_photo_exists_and_is_credited():
    for card in FAMOUS.cards:
        assert (PUBLIC_DIR / card.image.lstrip("/")).is_file(), card.id
        assert card.credit.author and card.credit.license and card.credit.source, card.id


def test_a_deck_file_with_a_missing_field_is_rejected(tmp_path):
    broken = tmp_path / "famous.json"
    broken.write_text('[{"id": "ann", "name": "Ann", "credit": {"author": "Ben"}}]')

    with pytest.raises(TypeError):
        load_famous_people(broken)


def test_classic_draws_all_24_characters_in_order():
    assert CLASSIC.draw(random.Random(1)) == CHARACTERS


def test_famous_draws_24_different_people_from_the_pool():
    cards = FAMOUS.draw(random.Random(1))

    assert len(cards) == DECK_SIZE
    assert len({card.id for card in cards}) == DECK_SIZE
    assert set(cards) <= set(FAMOUS.cards)


def test_the_same_seed_draws_the_same_people():
    assert FAMOUS.draw(random.Random(1)) == FAMOUS.draw(random.Random(1))
    assert FAMOUS.draw(random.Random(1)) != FAMOUS.draw(random.Random(2))


def test_decks_endpoint_lists_both_decks(client):
    response = client.get("/decks")

    assert response.status_code == 200
    assert response.json() == [
        {"name": "classic", "label": "Classic", "size": 24},
        {"name": "famous", "label": "Famous people", "size": len(FAMOUS.cards)},
    ]


def test_credits_endpoint_lists_every_photo_in_the_pool(client):
    response = client.get("/decks/famous/credits")

    assert response.status_code == 200
    entries = json.loads(FAMOUS_JSON.read_text(encoding="utf-8"))
    assert response.json() == [
        {"name": entry["name"], "credit": entry["credit"]} for entry in entries
    ]
