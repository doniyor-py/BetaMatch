"""Rules for one match: choosing characters, turns, questions and guesses.

Plain Python, no FastAPI: main.py turns socket messages into calls here.
Each move checks it's allowed and raises GameError if it isn't.
"""

import random
from dataclasses import dataclass, field
from enum import StrEnum
from typing import Any, Self

from app.characters import CHARACTERS_BY_ID, Character


class GameError(Exception):
    """A move that isn't allowed right now. The message is shown to the player."""


class Phase(StrEnum):
    CHOOSING = "choosing"  # each player picks the character they'll hide
    ASKING = "asking"  # the player whose turn it is may ask or guess
    ANSWERING = "answering"  # waiting for the other player to answer
    OVER = "over"


@dataclass(frozen=True)
class AnsweredQuestion:
    asker: str  # player_id
    text: str
    answer: bool


@dataclass
class Game:
    player_ids: tuple[str, str]
    turn: str  # player_id of whoever is asking this turn
    # player_id -> the character they're hiding. Filled in while choosing.
    secrets: dict[str, Character] = field(default_factory=dict)
    phase: Phase = Phase.CHOOSING
    question: str | None = None  # waiting for an answer
    history: list[AnsweredQuestion] = field(default_factory=list)
    winner: str | None = None

    @classmethod
    def start(cls, player_ids: list[str], rng: random.Random | None = None) -> Self:
        rng = rng or random.Random()
        first, second = player_ids
        # Who asks first is decided now, but only matters once both have chosen.
        return cls(player_ids=(first, second), turn=rng.choice(player_ids))

    def opponent(self, player_id: str) -> str:
        first, second = self.player_ids
        return second if player_id == first else first

    def choose(self, player_id: str, character_id: str) -> None:
        self._check_not_over()
        if self.phase is not Phase.CHOOSING:
            raise GameError("Both characters are already chosen")
        if player_id in self.secrets:
            raise GameError("You've already chosen your character")
        character = CHARACTERS_BY_ID.get(character_id)
        if character is None:
            raise GameError("Unknown character")
        self.secrets[player_id] = character
        if len(self.secrets) == len(self.player_ids):
            self.phase = Phase.ASKING

    def ask(self, player_id: str, text: str) -> None:
        self._check_your_move(player_id)
        self.question = text
        self.phase = Phase.ANSWERING

    def answer(self, player_id: str, yes: bool) -> None:
        self._check_not_over()
        if self.phase is not Phase.ANSWERING:
            raise GameError("There's no question to answer")
        if player_id == self.turn:
            raise GameError("Wait for the other player to answer")
        self.history.append(AnsweredQuestion(asker=self.turn, text=self.question, answer=yes))
        self.question = None
        self.phase = Phase.ASKING
        self.turn = player_id  # whoever answered asks next

    def guess(self, player_id: str, character_id: str) -> bool:
        self._check_your_move(player_id)
        if character_id not in CHARACTERS_BY_ID:
            raise GameError("Unknown character")
        opponent = self.opponent(player_id)
        correct = self.secrets[opponent].id == character_id
        # A wrong guess loses straight away.
        self.winner = player_id if correct else opponent
        self.phase = Phase.OVER
        return correct

    def rematch(self, rng: random.Random | None = None) -> Self:
        if self.phase is not Phase.OVER:
            raise GameError("Finish this game first")
        return type(self).start(list(self.player_ids), rng)

    def view_for(self, player_id: str) -> dict[str, Any]:
        """What one player may see. Their opponent's character stays hidden
        until the game is over."""
        over = self.phase is Phase.OVER
        mine = self.secrets.get(player_id)
        return {
            "phase": self.phase.value,
            # Nobody's turn yet while characters are being chosen.
            "your_turn": self.turn == player_id and self.phase is not Phase.CHOOSING,
            "your_character": mine.id if mine else None,
            "they_chose": self.opponent(player_id) in self.secrets,
            "question": self.question,
            "history": [
                {"you_asked": q.asker == player_id, "question": q.text, "answer": q.answer}
                for q in self.history
            ],
            "their_character": self.secrets[self.opponent(player_id)].id if over else None,
            "you_won": self.winner == player_id if over else None,
        }

    def _check_your_move(self, player_id: str) -> None:
        self._check_not_over()
        if self.phase is Phase.CHOOSING:
            raise GameError("Wait until both players have chosen a character")
        if player_id != self.turn:
            raise GameError("It's not your turn")
        if self.phase is Phase.ANSWERING:
            raise GameError("Wait for your question to be answered")

    def _check_not_over(self) -> None:
        if self.phase is Phase.OVER:
            raise GameError("The game is over")
