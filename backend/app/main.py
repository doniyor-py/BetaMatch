from typing import Annotated

from fastapi import FastAPI, HTTPException, status
from pydantic import BaseModel, StringConstraints

from app.rooms import Room, RoomFull, RoomManager

MAX_NAME_LENGTH = 20

app = FastAPI(title="BetaMatch API")
manager = RoomManager()

# Leading/trailing spaces are stripped first, so "   " counts as empty.
PlayerName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_NAME_LENGTH)
]


class NameRequest(BaseModel):
    name: PlayerName


class PlayerTicket(BaseModel):
    code: str
    player_id: str


class RoomInfo(BaseModel):
    code: str
    players: list[str]
    is_full: bool


def find_room_or_404(code: str) -> Room:
    room = manager.get_room(code)
    if room is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Room not found")
    return room


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/rooms", status_code=status.HTTP_201_CREATED)
def create_room(body: NameRequest) -> PlayerTicket:
    room, host = manager.create_room(body.name)
    return PlayerTicket(code=room.code, player_id=host.id)


@app.get("/rooms/{code}")
def get_room(code: str) -> RoomInfo:
    room = find_room_or_404(code)
    return RoomInfo(
        code=room.code,
        players=[p.name for p in room.players],
        is_full=room.is_full,
    )


@app.post("/rooms/{code}/join")
def join_room(code: str, body: NameRequest) -> PlayerTicket:
    room = find_room_or_404(code)
    try:
        player = room.add_player(body.name)
    except RoomFull:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Room is full")
    return PlayerTicket(code=room.code, player_id=player.id)
