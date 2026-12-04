import asyncio
from contextlib import contextmanager

import pytest
from fastapi import WebSocketDisconnect

from app.connections import ConnectionManager
from app.main import MAX_CHAT_LENGTH


def make_room(client):
    """Create a room with Ann (host) and Ben. Returns (code, ann_id, ben_id)."""
    ann = client.post("/rooms", json={"name": "Ann"}).json()
    ben = client.post(f"/rooms/{ann['code']}/join", json={"name": "Ben"}).json()
    return ann["code"], ann["player_id"], ben["player_id"]


def presence(ann_online, ben_online):
    return {
        "type": "presence",
        "players": [
            {"name": "Ann", "online": ann_online},
            {"name": "Ben", "online": ben_online},
        ],
    }


def test_first_player_sees_self_online_and_other_offline(client):
    code, ann_id, _ = make_room(client)

    with client.websocket_connect(f"/ws/{code}/{ann_id}") as ann:
        assert ann.receive_json() == presence(ann_online=True, ben_online=False)


def test_second_player_connecting_shows_both_online(client):
    code, ann_id, ben_id = make_room(client)

    with client.websocket_connect(f"/ws/{code}/{ann_id}") as ann:
        ann.receive_json()  # Ann's own presence update
        with client.websocket_connect(f"/ws/{code}/{ben_id}") as ben:
            assert ben.receive_json() == presence(ann_online=True, ben_online=True)
            assert ann.receive_json() == presence(ann_online=True, ben_online=True)


def test_player_leaving_shows_them_offline(client):
    code, ann_id, ben_id = make_room(client)

    with client.websocket_connect(f"/ws/{code}/{ann_id}") as ann:
        ann.receive_json()
        with client.websocket_connect(f"/ws/{code}/{ben_id}") as ben:
            ben.receive_json()
            ann.receive_json()  # presence: both online
            ann.receive_json()  # the game starts
        # Ben's socket closed when the inner "with" block ended.
        assert ann.receive_json() == presence(ann_online=True, ben_online=False)


@contextmanager
def both_connected(client):
    """Connect Ann and Ben, read their presence and game-start messages,
    then hand over both sockets."""
    code, ann_id, ben_id = make_room(client)
    with client.websocket_connect(f"/ws/{code}/{ann_id}") as ann:
        ann.receive_json()
        with client.websocket_connect(f"/ws/{code}/{ben_id}") as ben:
            for socket in (ann, ben):
                socket.receive_json()  # presence: both online
                socket.receive_json()  # the game starts
            yield ann, ben


def test_chat_reaches_the_other_player(client):
    with both_connected(client) as (ann, ben):
        ann.send_json({"type": "chat", "text": "Hi Ben!"})

        assert ben.receive_json() == {"type": "chat", "from": "Ann", "text": "Hi Ben!"}
        # Broadcast goes to everyone, so the sender gets a copy too.
        assert ann.receive_json() == {"type": "chat", "from": "Ann", "text": "Hi Ben!"}


def test_long_chat_is_cut_to_max_length(client):
    with both_connected(client) as (ann, ben):
        ann.send_json({"type": "chat", "text": "x" * (MAX_CHAT_LENGTH + 50)})

        assert ben.receive_json()["text"] == "x" * MAX_CHAT_LENGTH


def test_other_message_types_are_ignored(client):
    with both_connected(client) as (ann, ben):
        ann.send_json({"type": "guess", "name": "Bob"})
        ann.send_json({"type": "chat", "text": "still here"})

        # The guess produced nothing, so the next message Ben sees is the chat.
        assert ben.receive_json() == {"type": "chat", "from": "Ann", "text": "still here"}


def close_code_for(client, url):
    """Connect to url and return the close code the server ends it with."""
    with client.websocket_connect(url) as ws:
        with pytest.raises(WebSocketDisconnect) as closed:
            ws.receive_json()
    return closed.value.code


def test_unknown_player_id_is_rejected(client):
    code, _, _ = make_room(client)

    assert close_code_for(client, f"/ws/{code}/not-a-player") == 4003


def test_unknown_room_is_rejected(client):
    _, ann_id, _ = make_room(client)

    assert close_code_for(client, f"/ws/ZZZZZZ/{ann_id}") == 4004


class FakeSocket:
    """Stands in for a WebSocket. A closed one fails on send, like a dropped player."""

    def __init__(self, closed=False):
        self.closed = closed
        self.sent = []

    async def accept(self):
        pass

    async def send_json(self, message):
        if self.closed:
            raise WebSocketDisconnect(code=1006)
        self.sent.append(message)


def test_broadcast_skips_a_socket_that_already_closed():
    connections = ConnectionManager()
    dropped, still_here = FakeSocket(closed=True), FakeSocket()

    async def scenario():
        await connections.connect("ROOM01", "dropped", dropped)
        await connections.connect("ROOM01", "still-here", still_here)
        await connections.broadcast("ROOM01", {"type": "chat", "text": "hi"})

    asyncio.run(scenario())

    assert still_here.sent == [{"type": "chat", "text": "hi"}]
