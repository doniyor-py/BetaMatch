"""The famous people a game is played with.

Plain Python, no FastAPI. people.json is written by scripts/build_deck.py.
"""

import json
import random
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from pathlib import Path

PEOPLE_JSON = Path(__file__).parent / "people.json"
MIN_CARDS = 50  # every game has at least this many faces
MAX_CARDS = 100


@dataclass(frozen=True)
class Person:
    """One card. Everything here is shown to both players."""

    id: str
    name: str
    card_name: str  # shorter than the name when that wouldn't fit on a card
    category: str
    country: str
    continent: str
    about: str  # who this is, in a few words
    gender: str | None  # "woman", "man", or None when neither fits
    born: int | None  # years; BC is negative
    died: int | None  # None while they're alive
    fame: int  # how many Wikipedias have an article about them
    image: str


@dataclass(frozen=True)
class PhotoCredit:
    name: str  # who is in the photo
    author: str
    license: str
    license_url: str | None  # public domain photos have no licence page
    source: str


def load_people(
    path: Path = PEOPLE_JSON,
) -> tuple[tuple[Person, ...], tuple[PhotoCredit, ...]]:
    # A missing or unexpected field raises here, so a bad file stops the server
    # from starting instead of breaking a game later.
    people, credits = [], []
    for entry in json.loads(path.read_text(encoding="utf-8")):
        credit = entry.pop("credit")
        people.append(Person(**entry))
        credits.append(PhotoCredit(name=entry["name"], **credit))
    return tuple(people), tuple(credits)


PEOPLE, PHOTO_CREDITS = load_people()
_BY_ID = {person.id: person for person in PEOPLE}


def pick_people(ids: Iterable[str] | None = None) -> tuple[Person, ...]:
    """The people with these ids, or everyone. Raises ValueError if they can't
    make a game."""
    if ids is None:
        return PEOPLE
    chosen = set(ids)
    if unknown := chosen - _BY_ID.keys():
        raise ValueError(f"Unknown person: {min(unknown)}")
    if len(chosen) < MIN_CARDS:
        raise ValueError(f"Choose at least {MIN_CARDS} people")
    return tuple(person for person in PEOPLE if person.id in chosen)


class Deck:
    """The people a room plays with, dealt like a real deck of cards: nobody
    comes back until everyone has been on the board."""

    def __init__(
        self,
        people: Sequence[Person] = PEOPLE,
        cards_per_game: int = MIN_CARDS,
        rng: random.Random | None = None,
    ) -> None:
        self.people = tuple(people)
        # A small choice of people simply makes a smaller board.
        self.cards_per_game = min(cards_per_game, len(self.people))
        self._rng = rng or random.Random()
        self._pile: list[Person] = []  # shuffled, still to be dealt

    def deal(self) -> tuple[Person, ...]:
        """The cards for the next game."""
        if len(self._pile) < self.cards_per_game:
            left = {person.id for person in self._pile}
            played = [person for person in self.people if person.id not in left]
            self._rng.shuffle(played)
            self._pile += played  # goes underneath the cards that are left
        cards = self._pile[: self.cards_per_game]
        del self._pile[: self.cards_per_game]
        return tuple(cards)
