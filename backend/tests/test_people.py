import csv
import json
import random
from collections import Counter
from pathlib import Path

import pytest
from helpers import person

from app.people import (
    MIN_CARDS,
    PEOPLE,
    PEOPLE_JSON,
    PHOTO_CREDITS,
    Deck,
    load_people,
    pick_people,
)

ROOT = Path(__file__).resolve().parents[2]
PUBLIC_DIR = ROOT / "frontend" / "public"


def test_everyone_in_the_file_is_loaded():
    entries = json.loads(PEOPLE_JSON.read_text(encoding="utf-8"))

    assert [p.id for p in PEOPLE] == [entry["id"] for entry in entries]
    assert len({p.id for p in PEOPLE}) == len(PEOPLE)


def test_every_continent_and_uzbekistan_can_fill_a_board_alone():
    people_from = Counter(p.continent for p in PEOPLE)
    people_from["Uzbekistan"] = sum(p.country == "Uzbekistan" for p in PEOPLE)
    # The lobby counts Uzbekistan on its own, not as a part of Asia.
    people_from["Asia"] -= people_from["Uzbekistan"]

    assert len(people_from) == 7
    assert min(people_from.values()) >= MIN_CARDS, people_from


def test_every_photo_exists_and_is_credited():
    assert [credit.name for credit in PHOTO_CREDITS] == [p.name for p in PEOPLE]
    for p, credit in zip(PEOPLE, PHOTO_CREDITS):
        assert (PUBLIC_DIR / p.image.lstrip("/")).is_file(), p.name
        assert credit.author and credit.license and credit.source, p.name


def test_the_facts_make_sense():
    for p in PEOPLE:
        assert p.about and p.country, p.name
        assert p.gender in ("woman", "man", None), p.name
        assert p.born is not None, p.name
        if p.died is None:
            assert p.born > 1910, f"{p.name} would be very old"
        else:
            assert p.born < p.died, p.name


def test_the_deck_was_rebuilt_after_the_last_change_to_the_list():
    with (ROOT / "scripts" / "people.csv").open(encoding="utf-8", newline="") as file:
        rows = {row["name"]: row for row in csv.DictReader(file)}

    for p in PEOPLE:
        row = rows[p.name]
        assert p.card_name == (row["card_name"] or row["name"])
        for column in ("category", "country", "continent"):
            assert getattr(p, column) == row[column], p.name


def test_a_file_with_a_missing_field_is_rejected(tmp_path):
    broken = tmp_path / "people.json"
    broken.write_text('[{"id": "ann", "name": "Ann", "credit": {"author": "Ben"}}]')

    with pytest.raises(TypeError):
        load_people(broken)


def test_picking_nobody_in_particular_means_everyone():
    assert pick_people() == PEOPLE


def test_picking_people_by_id():
    ids = [p.id for p in PEOPLE[:MIN_CARDS]]

    assert pick_people(reversed(ids)) == PEOPLE[:MIN_CARDS]


def test_too_few_people_are_rejected():
    ids = [p.id for p in PEOPLE[: MIN_CARDS - 1]]

    with pytest.raises(ValueError, match="at least 50"):
        pick_people(ids)
    with pytest.raises(ValueError, match="at least 50"):
        pick_people([*ids, ids[0]])  # the same person twice is still one person


def test_unknown_people_are_rejected():
    with pytest.raises(ValueError, match="Unknown person: nobody"):
        pick_people([p.id for p in PEOPLE] + ["nobody"])


CROWD = [person(f"Person {number}") for number in range(10)]


def test_a_deck_deals_everyone_before_anyone_comes_back():
    deck = Deck(CROWD, cards_per_game=4, rng=random.Random(1))

    first, second, third = deck.deal(), deck.deal(), deck.deal()

    assert len({*first, *second}) == 8
    # The two people who are left come first, then the deck is shuffled again.
    assert {*third[:2]} == {*CROWD} - {*first, *second}
    assert len({*third}) == 4


def test_a_deck_is_shuffled():
    deals = {Deck(CROWD, 4, random.Random(seed)).deal() for seed in range(5)}

    assert len(deals) == 5


def test_a_small_choice_of_people_makes_a_smaller_board():
    deck = Deck(CROWD, cards_per_game=100)

    assert deck.cards_per_game == 10
    assert {*deck.deal()} == {*deck.deal()} == {*CROWD}


def test_people_endpoint_lists_everyone_a_host_can_choose(client):
    response = client.get("/people")

    assert response.status_code == 200
    people = response.json()
    assert [p["id"] for p in people] == [p.id for p in PEOPLE]
    assert set(people[0]) == {
        "id",
        "name",
        "card_name",
        "category",
        "country",
        "continent",
        "about",
        "gender",
        "born",
        "died",
        "fame",
        "image",
    }


def test_credits_endpoint_lists_every_photo(client):
    response = client.get("/credits")

    assert response.status_code == 200
    entries = json.loads(PEOPLE_JSON.read_text(encoding="utf-8"))
    assert response.json() == [{"name": e["name"], **e["credit"]} for e in entries]
