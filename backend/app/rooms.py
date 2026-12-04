"""In-memory game rooms.

Plain Python on purpose: no FastAPI imports, so this logic can be used and
tested without the web layer. main.py translates HTTP requests into calls here.
"""

import secrets
import threading
import uuid
from dataclasses import dataclass, field

from app.game import Game

MAX_PLAYERS = 2
CODE_LENGTH = 6
# No 0/O or 1/I, so codes are easy to read aloud and type.
CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


class RoomFull(Exception):
    """Raised when a player tries to join a room that already has MAX_PLAYERS."""


@dataclass
class Player:
    name: str
    id: str = field(default_factory=lambda: uuid.uuid4().hex)


@dataclass
class Room:
    code: str
    players: list[Player] = field(default_factory=list)
    _lock: threading.Lock = field(
        default_factory=threading.Lock, init=False, repr=False, compare=False
    )
    game: Game | None = None  # None until both players are online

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


class RoomManager:
    """Creates rooms and finds them by code. Rooms live only in memory."""

    def __init__(self) -> None:
        self._rooms: dict[str, Room] = {}

    def create_room(self, host_name: str) -> tuple[Room, Player]:
        room = Room(code=self._new_code())
        host = room.add_player(host_name)
        self._rooms[room.code] = room
        return room, host

    def get_room(self, code: str) -> Room | None:
        # Codes are stored uppercase, so "abc234" finds "ABC234".
        return self._rooms.get(code.upper())

    def _new_code(self) -> str:
        while True:
            code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))
            if code not in self._rooms:
                return code
