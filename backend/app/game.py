"""Rules for one match: secret characters, turns, questions and guesses.

Plain Python, no FastAPI: main.py turns socket messages into calls here.
Each move checks it's allowed and raises GameError if it isn't.
"""

import random
from dataclasses import dataclass
from enum import StrEnum
from typing import Any, Self

from app.characters import CHARACTERS, Character


class GameError(Exception):
    """A move that isn't allowed right now. The message is shown to the player."""


class Phase(StrEnum):
    ASKING = "asking"  # the player whose turn it is may ask or guess
    ANSWERING = "answering"  # waiting for the other player to answer
    OVER = "over"


@dataclass
class Game:
    player_ids: tuple[str, str]
    secrets: dict[str, Character]  # player_id -> the character they're hiding
    turn: str  # player_id of whoever is asking this turn
    phase: Phase = Phase.ASKING

    @classmethod
    def start(cls, player_ids: list[str], rng: random.Random | None = None) -> Self:
        rng = rng or random.Random()
        first, second = player_ids
        return cls(
            player_ids=(first, second),
            secrets={first: rng.choice(CHARACTERS), second: rng.choice(CHARACTERS)},
            turn=rng.choice(player_ids),
        )

    def opponent(self, player_id: str) -> str:
        first, second = self.player_ids
        return second if player_id == first else first

    def view_for(self, player_id: str) -> dict[str, Any]:
        """What one player may see. Their opponent's character stays hidden."""
        return {
            "phase": self.phase.value,
            "your_turn": self.turn == player_id,
            "your_character": self.secrets[player_id].id,
        }
