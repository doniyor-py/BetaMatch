"""Rules for one match: choosing characters, turns, questions and guesses.

Plain Python, no FastAPI: main.py turns socket messages into calls here.
Each move checks it's allowed and raises GameError if it isn't.
"""

import random
import re
import unicodedata
from collections.abc import Sequence
from dataclasses import asdict, dataclass, field
from enum import StrEnum
from typing import Any, Self

from app.characters import CHARACTERS
from app.decks import CLASSIC, Card, Deck, FamousPerson


class GameError(Exception):
    """A move that isn't allowed right now. The message is shown to the player."""


# How a question that only names a character can start: "Is it Oskar?", "is your
# character oskar", or nothing at all, as in "Oskar?".
_QUESTION_START = re.compile(
    r"^(?:is (?:it|that|this|he|she|they|(?:your|the) (?:character|person|one|card))"
    r"|are you) (?:called |named )?"
)
_NAME_SUFFIXES = {"jr", "sr", "ii", "iii"}


def _plain(text: str) -> str:
    """Lowercase, without accents, dots or extra spaces: "Mbappé" -> "mbappe"."""
    # NFKD splits "é" into "e" + a combining accent, which is then left out.
    decomposed = unicodedata.normalize("NFKD", text.casefold())
    kept = (c for c in decomposed if c != "." and not unicodedata.combining(c))
    return " ".join("".join(kept).split())


def _name_words(name: str) -> list[str]:
    words = _plain(name).split()
    while len(words) > 1 and words[-1] in _NAME_SUFFIXES:
        words.pop()
    return words


def _goes_by(card: Card, asked: list[str]) -> bool:
    """Whether these words are the card's name, its last name or the name on the card."""
    if _name_words(card.name)[-len(asked) :] == asked:
        return True
    # All of it: "David" isn't enough for "Sir David", there may be other Davids.
    return isinstance(card, FamousPerson) and _name_words(card.card_name) == asked


def named_character(question: str, cards: Sequence[Card] = CHARACTERS) -> Card | None:
    """The card a question asks about by name, if that's all it asks.

    A full name counts, and so does just its end ("Messi", "De Bruyne") or the
    shorter name on the card ("Khabib"). Anything longer ("Does your character
    have Oskar's hair?") stays a normal question for the other player to answer,
    and so does a name that fits several cards.
    """
    asked = _name_words(_QUESTION_START.sub("", _plain(question).rstrip("?! ")))
    if not asked:
        return None
    matches = [card for card in cards if _goes_by(card, asked)]
    return matches[0] if len(matches) == 1 else None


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
    guess: bool = False  # named a character, so the server answered it


@dataclass
class Game:
    player_ids: tuple[str, str]
    turn: str  # player_id of whoever is asking this turn
    deck: Deck = CLASSIC  # remembered, so a rematch can draw from it again
    cards: tuple[Card, ...] = CLASSIC.cards  # the ones both players see
    # player_id -> the character they're hiding. Filled in while choosing.
    secrets: dict[str, Card] = field(default_factory=dict)
    phase: Phase = Phase.CHOOSING
    question: str | None = None  # waiting for an answer
    history: list[AnsweredQuestion] = field(default_factory=list)
    winner: str | None = None

    @classmethod
    def start(
        cls, player_ids: list[str], rng: random.Random | None = None, deck: Deck = CLASSIC
    ) -> Self:
        rng = rng or random.Random()
        first, second = player_ids
        return cls(
            player_ids=(first, second),
            # Who asks first is decided now, but only matters once both have chosen.
            turn=rng.choice(player_ids),
            deck=deck,
            cards=deck.draw(rng),
        )

    def opponent(self, player_id: str) -> str:
        first, second = self.player_ids
        return second if player_id == first else first

    def choose(self, player_id: str, character_id: str) -> None:
        self._check_not_over()
        if self.phase is not Phase.CHOOSING:
            raise GameError("Both characters are already chosen")
        if player_id in self.secrets:
            raise GameError("You've already chosen your character")
        self.secrets[player_id] = self._find_card(character_id)
        if len(self.secrets) == len(self.player_ids):
            self.phase = Phase.ASKING

    def ask(self, player_id: str, text: str) -> None:
        self._check_your_move(player_id)
        named = named_character(text, self.cards)
        if named is not None:
            # Asking about one character by name is a guess. The server knows
            # the answer, so nobody has to answer it, and nobody can get it wrong.
            self._settle_guess(player_id, text, named)
            return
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
        """Guess by picking a card: the same as asking "Is it <name>?"."""
        self._check_your_move(player_id)
        character = self._find_card(character_id)
        return self._settle_guess(player_id, f"Is it {character.name}?", character)

    def _settle_guess(self, player_id: str, text: str, character: Card) -> bool:
        opponent = self.opponent(player_id)
        correct = self.secrets[opponent].id == character.id
        self.history.append(AnsweredQuestion(player_id, text, answer=correct, guess=True))
        if correct:
            self.winner = player_id
            self.phase = Phase.OVER
        else:
            # A wrong guess costs the turn, like any question answered "no".
            self.turn = opponent
        return correct

    def rematch(self, rng: random.Random | None = None) -> Self:
        if self.phase is not Phase.OVER:
            raise GameError("Finish this game first")
        return type(self).start(list(self.player_ids), rng, self.deck)

    def view_for(self, player_id: str) -> dict[str, Any]:
        """What one player may see. Their opponent's character stays hidden
        until the game is over."""
        over = self.phase is Phase.OVER
        mine = self.secrets.get(player_id)
        return {
            "deck": self.deck.name.value,
            # Not a secret: both players see the same cards.
            "cards": [asdict(card) for card in self.cards],
            "phase": self.phase.value,
            # Nobody's turn yet while characters are being chosen.
            "your_turn": self.turn == player_id and self.phase is not Phase.CHOOSING,
            "your_character": mine.id if mine else None,
            "they_chose": self.opponent(player_id) in self.secrets,
            "question": self.question,
            "history": [
                {
                    "you_asked": q.asker == player_id,
                    "question": q.text,
                    "answer": q.answer,
                    "guess": q.guess,
                }
                for q in self.history
            ],
            "their_character": self.secrets[self.opponent(player_id)].id if over else None,
            "you_won": self.winner == player_id if over else None,
        }

    def _find_card(self, character_id: str) -> Card:
        """Only this game's cards count, not everyone in the deck's pool."""
        card = next((c for c in self.cards if c.id == character_id), None)
        if card is None:
            raise GameError("Unknown character")
        return card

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
