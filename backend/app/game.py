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

from app.people import Person


class GameError(Exception):
    """A move that isn't allowed right now. The message is shown to the player."""


# How a question that only names a character can start: "Is it Messi?", "is your
# character messi", "I think it's Messi", or nothing at all, as in "Messi?".
_QUESTION_START = re.compile(
    r"^(?:is (?:(?:your|the|this|that) (?:character|person|one|card|guy|girl|player)"
    r"|it|that|this|he|she|they)"
    r"|are you|(?:i think |maybe )?(?:its|it is|hes|he is|shes|she is))"
    r" (?:called |named )?"
)
_NAME_SUFFIXES = {"jr", "junior", "sr", "ii", "iii", "viii"}
# Last names that are also something to ask about, like "Is he black?" with Jack
# Black on the board. On their own these are never a guess, which could cost a turn.
_ORDINARY_WORDS = {"black", "boy", "brown", "fat", "great", "king", "young"}
# "Son Heung-min", "Chow Yun-fat": here the last name comes first.
_LAST_NAME_FIRST = re.compile(r"\w+ \w+-[a-z]+")
_PLAIN_LETTERS = str.maketrans(
    # Letters that don't split into a plain letter plus an accent.
    {"ø": "o", "ł": "l", "đ": "d", "ı": "i", "æ": "ae", "œ": "oe"}
    # "Santos-Dumont" is also written "Santos Dumont", and "O'Neal" as "ONeal".
    | {"-": " ", ".": None}
    | dict.fromkeys("'’‘ʻʼ`´")
)


# Every move sends the whole history, so it can't grow forever. Far more than a
# game with 100 faces needs.
MAX_HISTORY = 500


def _plain(text: str) -> str:
    """Lowercase, without accents, dots or extra spaces: "Mbappé" -> "mbappe"."""
    # NFKD splits "é" into "e" + a combining accent, which is then left out.
    decomposed = unicodedata.normalize("NFKD", text.casefold().translate(_PLAIN_LETTERS))
    return " ".join("".join(c for c in decomposed if not unicodedata.combining(c)).split())


def _name_words(name: str) -> list[str]:
    words = _plain(name).split()
    while len(words) > 1 and words[-1] in _NAME_SUFFIXES:
        words.pop()
    return words


def _is_whole_name(card: Person, asked: list[str]) -> bool:
    """Whether this is all of a card's name. Spaces don't matter: "Mr Beast"."""
    return any(
        "".join(_name_words(name)) == "".join(asked) for name in (card.name, card.card_name)
    )


def _has_words(card: Person, asked: list[str]) -> bool:
    words, size = _name_words(card.name), len(asked)
    return any(words[i : i + size] == asked for i in range(len(words)))


def _ends_with(card: Person, asked: list[str]) -> bool:
    """Whether this is a last name, and not a first name on its own."""
    words = _name_words(card.name)
    if _LAST_NAME_FIRST.fullmatch(card.name) and words[:1] == asked:
        return True
    return words[-len(asked) :] == asked


def named_character(question: str, cards: Sequence[Person]) -> Person | None:
    """The card a question asks about by name, if that's all it asks.

    The full name counts, and so does the shorter one on the card ("Khabib").
    A last name is enough ("Messi", "De Bruyne") unless it could mean someone
    else on the board: with two Ronaldos, "Is it Ronaldo?" stays a question for
    the other player. So does anything longer ("Does he play with Messi?").
    """
    # Without the "?" at the end, or whatever else is there: "Is it Messi?? 🤔"
    text = re.sub(r"[\W_]+$", "", _plain(question))
    asked = _name_words(_QUESTION_START.sub("", text))
    if not asked or " ".join(asked) in _ORDINARY_WORDS:
        return None
    named = [card for card in cards if _is_whole_name(card, asked)]
    if not named:
        named = [card for card in cards if _has_words(card, asked)]
        if len(named) == 1 and not _ends_with(named[0], asked):
            return None  # a first name on its own
    return named[0] if len(named) == 1 else None


class Phase(StrEnum):
    CHOOSING = "choosing"  # each player picks the character they'll hide
    ASKING = "asking"  # the player whose turn it is may ask or guess
    ANSWERING = "answering"  # waiting for the other player to answer
    OVER = "over"


@dataclass(frozen=True)
class AnsweredQuestion:
    asker: str  # player_id
    text: str
    answer: bool | None  # None: the other player wasn't sure
    guess: str | None = None  # id of the character it named: the server answered it


@dataclass
class Game:
    player_ids: tuple[str, str]
    turn: str  # player_id of whoever is asking this turn
    cards: tuple[Person, ...]  # the ones both players see
    # player_id -> the character they're hiding. Filled in while choosing.
    secrets: dict[str, Person] = field(default_factory=dict)
    phase: Phase = Phase.CHOOSING
    question: str | None = None  # waiting for an answer
    history: list[AnsweredQuestion] = field(default_factory=list)
    winner: str | None = None

    @classmethod
    def start(
        cls, player_ids: list[str], cards: Sequence[Person], turn: str | None = None
    ) -> Self:
        """A new game with these cards. Unless told otherwise, luck decides who
        asks first. That only matters once both have chosen a character."""
        first, second = player_ids
        return cls(
            player_ids=(first, second),
            turn=turn or random.choice(player_ids),
            cards=tuple(cards),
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

    def answer(self, player_id: str, answer: bool | None) -> None:
        """Answer yes, no, or None for "not sure"."""
        self._check_not_over()
        if self.phase is not Phase.ANSWERING:
            raise GameError("There's no question to answer")
        if player_id == self.turn:
            raise GameError("Wait for the other player to answer")
        self.history.append(AnsweredQuestion(self.turn, self.question, answer))
        self.question = None
        self.phase = Phase.ASKING
        # Whoever answered asks next. "Not sure" tells the asker nothing, so
        # they get to ask something else.
        if answer is not None:
            self.turn = player_id

    def guess(self, player_id: str, character_id: str) -> bool:
        """Guess by picking a card: the same as asking "Is it <name>?"."""
        self._check_your_move(player_id)
        character = self._find_card(character_id)
        return self._settle_guess(player_id, f"Is it {character.name}?", character)

    def _settle_guess(self, player_id: str, text: str, character: Person) -> bool:
        opponent = self.opponent(player_id)
        correct = self.secrets[opponent].id == character.id
        self.history.append(AnsweredQuestion(player_id, text, correct, guess=character.id))
        if correct:
            self.winner = player_id
            self.phase = Phase.OVER
        else:
            # A wrong guess costs the turn, like any question answered "no".
            self.turn = opponent
        return correct

    def view_for(self, player_id: str) -> dict[str, Any]:
        """What one player may see. Their opponent's character stays hidden
        until the game is over."""
        over = self.phase is Phase.OVER
        mine = self.secrets.get(player_id)
        return {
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

    def _find_card(self, character_id: str) -> Person:
        """Only the cards on the board count, not everyone in people.json."""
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
        if len(self.history) >= MAX_HISTORY:
            raise GameError("That's enough questions for one game. Start a new room")
        if self.phase is Phase.ANSWERING:
            raise GameError("Wait for your question to be answered")

    def _check_not_over(self) -> None:
        if self.phase is Phase.OVER:
            raise GameError("The game is over")
