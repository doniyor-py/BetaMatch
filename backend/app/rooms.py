"""In-memory game rooms.

Plain Python on purpose: no FastAPI imports, so this logic can be used and
tested without the web layer. main.py translates HTTP requests into calls here.
"""

import secrets
import threading
import time
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from app.game import Game, GameError
from app.people import Deck

MAX_PLAYERS = 2
CODE_LENGTH = 6
# No 0/O or 1/I, so codes are easy to read aloud and type.
CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
# Rooms live in memory, so a public server has to forget them at some point:
# a room nobody has been connected to for this long is removed.
ABANDONED_AFTER_SECONDS = 30 * 60
# A hard ceiling on top of that, so a flood of "create room" requests can't
# use up the server's memory before the cleanup gets to them.
MAX_ROOMS = 1000


class RoomFull(Exception):
    """Raised when a player tries to join a room that already has MAX_PLAYERS."""


class TooManyRooms(Exception):
    """Raised when creating a room would go past MAX_ROOMS."""


@dataclass
class Player:
    name: str
    id: str = field(default_factory=lambda: uuid.uuid4().hex)
    left: bool = False  # said goodbye, unlike someone who lost their connection


@dataclass
class Room:
    code: str
    players: list[Player] = field(default_factory=list)
    _lock: threading.Lock = field(
        default_factory=threading.Lock, init=False, repr=False, compare=False
    )
    deck: Deck = field(default_factory=Deck)  # the people the host chose
    game: Game | None = None  # None until both players are online
    past_winners: list[str] = field(default_factory=list)  # player IDs
    # Clock time when the room last had nobody connected, or None while a
    # player is connected. A new room counts as empty until its host connects.
    empty_since: float | None = None
    visited: bool = False  # whether anyone has ever connected

    @property
    def is_full(self) -> bool:
        return len(self.players) >= MAX_PLAYERS

    def get_player(self, player_id: str) -> Player | None:
        return next((p for p in self.players if p.id == player_id), None)

    def add_player(self, name: str) -> Player:
        # FastAPI runs plain `def` endpoints in a thread pool, so two joins can
        # run at the same time. The lock makes "check if full, then add" one
        # step, so both can't pass the check before either is added.
        with self._lock:
            if self.is_full:
                raise RoomFull(f"Room {self.code} already has {MAX_PLAYERS} players")
            player = Player(name=name)
            self.players.append(player)
            return player

    def start_game(self) -> None:
        """Deal the cards for the first game, or for a rematch."""
        first_to_ask = None  # luck decides
        if self.game is not None:
            if self.game.winner is None:
                raise GameError("Finish this game first")
            self.past_winners.append(self.game.winner)
            # Asking first helps a little, so that goes to whoever lost.
            first_to_ask = self.game.opponent(self.game.winner)
        self.game = Game.start([p.id for p in self.players], self.deck.deal(), first_to_ask)

    def wins(self, player_id: str) -> int:
        won_this_game = self.game is not None and self.game.winner == player_id
        return self.past_winners.count(player_id) + won_this_game

    def view_for(self, player_id: str) -> dict[str, Any]:
        """What one player may see of the current game, plus the score."""
        opponent = self.game.opponent(player_id)
        return {
            **self.game.view_for(player_id),
            "score": {"you": self.wins(player_id), "them": self.wins(opponent)},
        }


class RoomManager:
    """Creates rooms, finds them by code and forgets abandoned ones.
    Rooms live only in memory."""

    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._rooms: dict[str, Room] = {}
        # Seconds from an arbitrary start. Tests pass a fake clock they can
        # move forward instead of waiting half an hour.
        self._clock = clock
        # Like Room.add_player: creates run in FastAPI's thread pool, so the
        # lock makes "clean up, then add" one step.
        self._lock = threading.Lock()

    def create_room(self, host_name: str, deck: Deck | None = None) -> tuple[Room, Player]:
        with self._lock:
            # Creating rooms is the only way memory use grows, so cleaning up
            # here keeps it in check without a background task.
            self._remove_abandoned()
            if len(self._rooms) >= MAX_ROOMS:
                self._remove_oldest_unvisited()
            room = Room(
                code=self._new_code(), deck=deck or Deck(), empty_since=self._clock()
            )
            host = room.add_player(host_name)
            self._rooms[room.code] = room
            return room, host

    def get_room(self, code: str) -> Room | None:
        # Codes are stored uppercase, so "abc234" finds "ABC234".
        return self._rooms.get(code.upper())

    def mark_occupied(self, room: Room) -> None:
        """A player connected, so the room is in use."""
        room.empty_since = None
        room.visited = True

    def mark_empty(self, room: Room) -> None:
        """Nobody is connected anymore. Someone may be back, so the abandonment
        timer starts now, but a room that everyone has left closes at once."""
        room.empty_since = self._clock()
        if all(player.left for player in room.players):
            with self._lock:
                self._rooms.pop(room.code, None)

    def _remove_abandoned(self) -> None:
        cutoff = self._clock() - ABANDONED_AFTER_SECONDS
        abandoned = [
            code
            for code, room in self._rooms.items()
            if room.empty_since is not None and room.empty_since < cutoff
        ]
        for code in abandoned:
            del self._rooms[code]

    def _remove_oldest_unvisited(self) -> None:
        """Make space by removing a room that nobody ever connected to. A host's
        page connects right away, so that's a script that only creates rooms."""
        code = next((code for code, room in self._rooms.items() if not room.visited), None)
        if code is None:
            raise TooManyRooms(f"The server already holds {MAX_ROOMS} rooms")
        del self._rooms[code]

    def _new_code(self) -> str:
        while True:
            code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))
            if code not in self._rooms:
                return code
