import os
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import Annotated, Any

from fastapi import (
    FastAPI,
    HTTPException,
    Request,
    Response,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from pydantic import BaseModel, Field, StringConstraints

from app.connections import ConnectionManager
from app.game import GameError, Phase
from app.people import (
    MAX_CARDS,
    MIN_CARDS,
    PEOPLE,
    PHOTO_CREDITS,
    Deck,
    Person,
    PhotoCredit,
    pick_people,
)
from app.rooms import Player, Room, RoomFull, RoomManager, TooManyRooms

MAX_NAME_LENGTH = 20
MAX_CHAT_LENGTH = 200
MAX_QUESTION_LENGTH = 200
GAME_MOVES = {"choose", "ask", "answer", "guess", "rematch"}
# WebSocket close codes 4000-4999 are free for apps to use. These mirror HTTP 404/403.
CLOSE_ROOM_NOT_FOUND = 4004
CLOSE_NOT_IN_ROOM = 4003
# Where `npm run build` puts the React app. BETAMATCH_FRONTEND_DIR overrides it:
# the tests point it at a stand-in page, and a deploy may keep the build elsewhere.
FRONTEND_DIR = Path(
    os.environ.get(
        "BETAMATCH_FRONTEND_DIR",
        Path(__file__).resolve().parents[2] / "frontend" / "dist",
    )
)

# The longest request is a room with everyone in the deck: about 15 KB of ids. A
# limit keeps a huge one from using up the server's memory, and with it every room.
MAX_BODY_BYTES = 64 * 1024

app = FastAPI(title="BetaMatch API", max_body_size=MAX_BODY_BYTES)
manager = RoomManager()
connections = ConnectionManager()

# Serve the built React app at "/". Frontend routes are low priority: the API
# and socket routes below are always matched first. check_dir=False lets the
# API start before the frontend is built; until then "/" is a server error.
app.frontend("/", directory=FRONTEND_DIR, check_dir=False)

# How long browsers may keep a file without asking for it again, by path.
CACHE_RULES = {
    # The build puts a hash of the content in these names, so they never change.
    "/assets/": "public, max-age=31536000, immutable",
    # A person's photo can be replaced, but a week late is fine.
    "/faces/": "public, max-age=604800",
}


# What browsers may do with the page. Everything it needs comes from this server
# (and its icon from the page itself), so nothing else is allowed in, and no
# other website can show the game inside its own page.
SECURITY_HEADERS = {
    "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; object-src 'none';"
    " base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
    "Strict-Transport-Security": "max-age=31536000",
}
# FastAPI's own page about the API loads its scripts from another website.
API_DOCS = ("/docs", "/redoc")


@app.middleware("http")
async def add_headers(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    response = await call_next(request)
    if response.status_code < 400:
        # Everything else is checked every time. The page itself most of all: an
        # old one would ask for script files that a new version has deleted.
        rule = "no-cache"
        for start, long_rule in CACHE_RULES.items():
            if request.url.path.startswith(start):
                rule = long_rule
        response.headers["Cache-Control"] = rule
    if not request.url.path.startswith(API_DOCS):
        response.headers.update(SECURITY_HEADERS)
    return response


# Leading/trailing spaces are stripped first, so "   " counts as empty.
PlayerName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_NAME_LENGTH)
]


class NameRequest(BaseModel):
    name: PlayerName


class CreateRoomRequest(NameRequest):
    people: list[str] | None = None  # their ids; leave it out to play with everyone
    cards: int = Field(MIN_CARDS, ge=MIN_CARDS, le=MAX_CARDS)  # how many per game


class PlayerTicket(BaseModel):
    code: str
    player_id: str


class RoomInfo(BaseModel):
    code: str
    players: list[str]
    is_full: bool
    cards: int  # how many faces are on the board


def find_room_or_404(code: str) -> Room:
    room = manager.get_room(code)
    if room is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Room not found")
    return room


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/people")
def list_people() -> list[Person]:
    """Everyone a host can choose from."""
    return list(PEOPLE)


@app.get("/credits")
def list_photo_credits() -> list[PhotoCredit]:
    # CC BY photos may only be used if the author, licence and source are shown.
    return list(PHOTO_CREDITS)


@app.post("/rooms", status_code=status.HTTP_201_CREATED)
def create_room(body: CreateRoomRequest) -> PlayerTicket:
    try:
        people = pick_people(body.people)
    except ValueError as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error))
    try:
        room, host = manager.create_room(body.name, Deck(people, body.cards))
    except TooManyRooms:
        # 503: the server can't take this request right now, but may later.
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The server is full. Try again later.",
        )
    return PlayerTicket(code=room.code, player_id=host.id)


@app.get("/rooms/{code}")
def get_room(code: str) -> RoomInfo:
    room = find_room_or_404(code)
    return RoomInfo(
        code=room.code,
        players=[p.name for p in room.players],
        is_full=room.is_full,
        cards=room.deck.cards_per_game,
    )


@app.post("/rooms/{code}/join")
def join_room(code: str, body: NameRequest) -> PlayerTicket:
    room = find_room_or_404(code)
    try:
        player = room.add_player(body.name)
    except RoomFull:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Room is full")
    return PlayerTicket(code=room.code, player_id=player.id)


def presence_message(room: Room) -> dict[str, Any]:
    online = connections.connected_ids(room.code)
    return {
        "type": "presence",
        "players": [
            {"name": p.name, "online": p.id in online, "left": p.left} for p in room.players
        ],
    }


def everyone_online(room: Room) -> bool:
    online = connections.connected_ids(room.code)
    return room.is_full and all(p.id in online for p in room.players)


def game_message(room: Room, player_id: str) -> dict[str, Any]:
    return {"type": "game", **room.view_for(player_id)}


async def send_game_state(room: Room) -> None:
    # Each player gets their own view, so secret characters stay private.
    for p in room.players:
        await connections.send_to(room.code, p.id, game_message(room, p.id))


def clean_text(typed: Any, max_length: int) -> str:
    """What a player typed, or "" if there's nothing to pass on."""
    if not isinstance(typed, str):
        return ""
    # JSON can carry half of an emoji. Sending that on would fail every time.
    return typed.encode("utf-8", "ignore").decode().strip()[:max_length]


async def play_move(room: Room, player: Player, message: dict[str, Any]) -> None:
    """Check the message's shape, apply the move, then send both players the
    new state. Raises GameError if the move isn't allowed."""
    game = room.game
    if game is None:
        raise GameError("The game starts when both players are online")
    move = message["type"]
    if move == "choose":
        game.choose(player.id, str(message.get("character_id")))
    elif move == "ask":
        text = clean_text(message.get("text"), MAX_QUESTION_LENGTH)
        if not text:
            raise GameError("Type a question first")
        game.ask(player.id, text)
    elif move == "answer":
        answer = message.get("answer")  # None means "not sure"
        if "answer" not in message or not isinstance(answer, bool | None):
            raise GameError("Answer yes, no or not sure")
        game.answer(player.id, answer)
    elif move == "guess":
        game.guess(player.id, str(message.get("character_id")))
    elif move == "rematch" and game.phase is Phase.OVER:
        # Without the other player there, they'd never see how the last game ended.
        if not everyone_online(room):
            raise GameError("Your friend is offline. Play again when they're back")
        room.start_game()
    # If both press "Play again", the second one finds the new game already dealt.
    await send_game_state(room)


async def relay_chat(room: Room, sender: Player, typed: Any) -> None:
    text = clean_text(typed, MAX_CHAT_LENGTH)
    if not text:
        return
    await connections.broadcast(
        room.code,
        {
            "type": "chat",
            "from": sender.name,
            # The sender's seat (0 = host), so pages can color each player's
            # name and tell lines apart even if both picked the same name.
            "seat": room.players.index(sender),
            "text": text,
        },
    )


async def next_message(websocket: WebSocket) -> dict[str, Any]:
    """The next message with a type. The page sends nothing else, so whatever
    isn't JSON or has no type is skipped."""
    while True:
        try:
            message = await websocket.receive_json()
        except (KeyError, ValueError, RecursionError):
            continue
        if isinstance(message, dict) and isinstance(message.get("type"), str):
            return message


async def reject(websocket: WebSocket, close_code: int) -> None:
    # Accept first, then close: a socket closed before it's accepted reaches the
    # browser as a generic failure, without our close code.
    await websocket.accept()
    await websocket.close(code=close_code)


@app.websocket("/ws/{code}/{player_id}")
async def room_socket(websocket: WebSocket, code: str, player_id: str) -> None:
    room = manager.get_room(code)
    if room is None:
        await reject(websocket, CLOSE_ROOM_NOT_FOUND)
        return
    player = room.get_player(player_id)
    if player is None:
        await reject(websocket, CLOSE_NOT_IN_ROOM)
        return

    # Use room.code, not the URL's code, so "abc234" and "ABC234" share a room.
    await connections.connect(room.code, player.id, websocket)
    player.left = False
    manager.mark_occupied(room)
    try:
        await connections.broadcast(room.code, presence_message(room))
        if room.game is None and everyone_online(room):
            room.start_game()
            await send_game_state(room)
        elif room.game is not None:
            # A player coming back (e.g. after a reload) gets the game where it was.
            await connections.send_to(room.code, player.id, game_message(room, player.id))
        while True:
            message = await next_message(websocket)
            kind = message["type"]
            if kind == "chat":
                await relay_chat(room, player, message.get("text"))
            elif kind == "ping":
                # The page wants to know if this connection still works.
                await connections.send_to(room.code, player.id, {"type": "pong"})
            elif kind == "leave":
                # Tell the others now. Their page hangs up as well, but the proxy
                # in front of a hosted server can pass that on 10 seconds late.
                player.left = True
                break
            elif kind in GAME_MOVES:
                try:
                    await play_move(room, player, message)
                except GameError as error:
                    # Only the player who tried the move needs to know.
                    await connections.send_to(
                        room.code, player.id, {"type": "error", "message": str(error)}
                    )
            # Any other message type is ignored.
    except WebSocketDisconnect:
        pass
    finally:
        connections.disconnect(room.code, player.id, websocket)
        if not connections.connected_ids(room.code):
            manager.mark_empty(room)
        await connections.broadcast(room.code, presence_message(room))
