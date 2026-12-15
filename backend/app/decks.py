"""The decks a room can play with.

Plain Python, no FastAPI. Every game uses DECK_SIZE cards: the classic deck has
exactly that many, the famous deck is a bigger pool that each game draws from.
"""

import json
import random
from dataclasses import dataclass
from enum import StrEnum
from pathlib import Path

from app.characters import CHARACTERS, Character

DECK_SIZE = 24
# Written by scripts/build_deck.py.
FAMOUS_JSON = Path(__file__).parent / "decks" / "famous.json"


class DeckName(StrEnum):
    CLASSIC = "classic"
    FAMOUS = "famous"


@dataclass(frozen=True)
class PhotoCredit:
    author: str
    license: str
    license_url: str | None  # public domain photos have no licence page
    source: str


@dataclass(frozen=True)
class FamousPerson:
    id: str
    name: str
    card_name: str  # shorter than the name when that wouldn't fit on a card
    category: str
    image: str
    credit: PhotoCredit


Card = Character | FamousPerson


@dataclass(frozen=True)
class Deck:
    name: DeckName
    label: str  # what players see
    cards: tuple[Card, ...]

    def draw(self, rng: random.Random) -> tuple[Card, ...]:
        """The cards for one game: all of them, or a random DECK_SIZE."""
        if len(self.cards) <= DECK_SIZE:
            return self.cards
        return tuple(rng.sample(self.cards, DECK_SIZE))


def load_famous_people(path: Path = FAMOUS_JSON) -> tuple[FamousPerson, ...]:
    # A missing or unexpected field raises here, so a bad file stops the server
    # from starting instead of breaking a game later.
    return tuple(
        FamousPerson(**{**entry, "credit": PhotoCredit(**entry["credit"])})
        for entry in json.loads(path.read_text(encoding="utf-8"))
    )


CLASSIC = Deck(DeckName.CLASSIC, "Classic", CHARACTERS)
FAMOUS = Deck(DeckName.FAMOUS, "Famous people", load_famous_people())

DECKS: dict[DeckName, Deck] = {deck.name: deck for deck in (CLASSIC, FAMOUS)}
