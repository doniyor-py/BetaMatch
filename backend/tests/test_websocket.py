import asyncio
from contextlib import contextmanager

import pytest
from fastapi import WebSocketDisconnect

from app.connections import ConnectionManager
from app.main import MAX_CHAT_LENGTH


def make_room(client, **options):
    """Create a room with Ann (host) and Ben. Returns (code, ann_id, ben_id)."""
    ann = client.post("/rooms", json={"name": "Ann", **options}).json()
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

        hi = {"type": "chat", "from": "Ann", "seat": 0, "text": "Hi Ben!"}
        assert ben.receive_json() == hi
        # Broadcast goes to everyone, so the sender gets a copy too.
        assert ann.receive_json() == hi


def test_chat_says_which_seat_it_came_from(client):
    with both_connected(client) as (ann, ben):
        ben.send_json({"type": "chat", "text": "Hi Ann!"})

        assert ann.receive_json()["seat"] == 1


def test_long_chat_is_cut_to_max_length(client):
    with both_connected(client) as (ann, ben):
        ann.send_json({"type": "chat", "text": "x" * (MAX_CHAT_LENGTH + 50)})

        assert ben.receive_json()["text"] == "x" * MAX_CHAT_LENGTH


def test_other_message_types_are_ignored(client):
    with both_connected(client) as (ann, ben):
        ann.send_json({"type": "dance"})
        ann.send_json({"type": "chat", "text": "still here"})

        # The unknown message produced nothing, so the next message Ben sees is the chat.
        assert ben.receive_json()["text"] == "still here"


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


@contextmanager
def game_started(client):
    """Connect both players, let Ann hide Hiro and Ben hide Lena, and read the
    messages on the way. Yields (asker, answerer, asker_game, answerer_game):
    the sockets ordered by who got the first turn, since the server picks at
    random."""
    with both_connected(client) as (ann, ben):
        ann.send_json({"type": "choose", "character_id": "hiro"})
        ann.receive_json()  # Ann has chosen; still waiting for Ben
        ben.receive_json()
        ben.send_json({"type": "choose", "character_id": "lena"})
        ann_game, ben_game = ann.receive_json(), ben.receive_json()
        if ann_game["your_turn"]:
            yield ann, ben, ann_game, ben_game
        else:
            yield ben, ann, ben_game, ann_game


def test_game_starts_with_both_players_choosing(client):
    code, ann_id, ben_id = make_room(client)
    with client.websocket_connect(f"/ws/{code}/{ann_id}") as ann:
        ann.receive_json()
        with client.websocket_connect(f"/ws/{code}/{ben_id}") as ben:
            ann.receive_json()  # presence: both online
            ben.receive_json()
            openings = [ann.receive_json(), ben.receive_json()]

    for game in openings:
        assert game["type"] == "game"
        assert (game["phase"], game["your_character"], game["your_turn"]) == (
            "choosing",
            None,
            False,
        )


def test_questions_start_once_both_have_chosen(client):
    with game_started(client) as (_, _, asker_game, answerer_game):
        for game in (asker_game, answerer_game):
            assert game["phase"] == "asking"
            assert game["their_character"] is None
        assert {asker_game["your_character"], answerer_game["your_character"]} == {
            "hiro",
            "lena",
        }
        assert (asker_game["your_turn"], answerer_game["your_turn"]) == (True, False)


def test_choosing_twice_sends_an_error(client):
    with both_connected(client) as (ann, ben):
        ann.send_json({"type": "choose", "character_id": "hiro"})
        ann.receive_json()
        ann.send_json({"type": "choose", "character_id": "lena"})

        assert ann.receive_json() == {
            "type": "error",
            "message": "You've already chosen your character",
        }


def test_game_does_not_start_with_one_player_online(client):
    code, ann_id, _ = make_room(client)

    with client.websocket_connect(f"/ws/{code}/{ann_id}") as ann:
        ann.receive_json()  # presence
        ann.send_json({"type": "ask", "text": "Hat?"})

        assert ann.receive_json() == {
            "type": "error",
            "message": "The game starts when both players are online",
        }


def test_player_who_reconnects_gets_the_game_back(client):
    code, ann_id, ben_id = make_room(client)

    with client.websocket_connect(f"/ws/{code}/{ann_id}") as ann:
        ann.receive_json()
        with client.websocket_connect(f"/ws/{code}/{ben_id}") as ben:
            ben.receive_json()
            ben_game = ben.receive_json()
        # Ben's page reloads: he connects again.
        with client.websocket_connect(f"/ws/{code}/{ben_id}") as ben:
            assert ben.receive_json() == presence(ann_online=True, ben_online=True)
            assert ben.receive_json() == ben_game


def test_question_and_answer_reach_both_players(client):
    with game_started(client) as (asker, answerer, _, _):
        asker.send_json({"type": "ask", "text": "Wearing a hat?"})
        asker.receive_json()
        waiting = answerer.receive_json()
        answerer.send_json({"type": "answer", "answer": True})
        asker_game, answerer_game = asker.receive_json(), answerer.receive_json()

    assert (waiting["phase"], waiting["question"]) == ("answering", "Wearing a hat?")
    assert asker_game["history"] == [
        {"you_asked": True, "question": "Wearing a hat?", "answer": True, "guess": False}
    ]
    assert (asker_game["your_turn"], answerer_game["your_turn"]) == (False, True)


def test_move_out_of_turn_sends_an_error_only_to_that_player(client):
    with game_started(client) as (asker, answerer, _, _):
        answerer.send_json({"type": "ask", "text": "Hat?"})
        error = answerer.receive_json()
        # The asker got nothing from that, so their next message is their own question.
        asker.send_json({"type": "ask", "text": "Glasses?"})
        next_for_asker = asker.receive_json()

    assert error == {"type": "error", "message": "It's not your turn"}
    assert next_for_asker["question"] == "Glasses?"


def test_right_guess_ends_the_game_for_both(client):
    with game_started(client) as (asker, answerer, _, answerer_game):
        secret = answerer_game["your_character"]
        asker.send_json({"type": "guess", "character_id": secret})
        asker_end, answerer_end = asker.receive_json(), answerer.receive_json()

    assert (asker_end["phase"], asker_end["you_won"], asker_end["their_character"]) == (
        "over",
        True,
        secret,
    )
    assert (answerer_end["phase"], answerer_end["you_won"]) == ("over", False)


def test_asking_for_the_right_name_ends_the_game_for_both(client):
    with game_started(client) as (asker, answerer, _, answerer_game):
        secret = answerer_game["your_character"]
        asker.send_json({"type": "ask", "text": f"Is it {secret}?"})
        asker_end, answerer_end = asker.receive_json(), answerer.receive_json()

    assert (asker_end["phase"], asker_end["you_won"]) == ("over", True)
    assert (answerer_end["phase"], answerer_end["you_won"]) == ("over", False)
    assert answerer_end["history"][-1]["guess"] is True


def test_rematch_starts_a_new_game_for_both(client):
    with game_started(client) as (asker, answerer, _, answerer_game):
        secret = answerer_game["your_character"]
        asker.send_json({"type": "guess", "character_id": secret})
        asker.receive_json()
        answerer.receive_json()
        answerer.send_json({"type": "rematch"})
        fresh = [asker.receive_json(), answerer.receive_json()]

    assert [game["phase"] for game in fresh] == ["choosing", "choosing"]
    assert [game["your_character"] for game in fresh] == [None, None]
    assert [game["history"] for game in fresh] == [[], []]


def test_a_classic_game_sends_the_same_cards_as_the_characters_endpoint(client):
    with game_started(client) as (_, _, asker_game, _):
        assert asker_game["deck"] == "classic"
        assert asker_game["cards"] == client.get("/characters").json()


def test_a_famous_room_plays_and_replays_with_the_famous_deck(client):
    code, ann_id, ben_id = make_room(client, deck="famous")
    with client.websocket_connect(f"/ws/{code}/{ann_id}") as ann:
        ann.receive_json()
        with client.websocket_connect(f"/ws/{code}/{ben_id}") as ben:

            def receive_both():
                return ann.receive_json(), ben.receive_json()

            receive_both()  # presence: both online
            opening, _ = receive_both()
            anns_card, bens_card = opening["cards"][:2]
            ann.send_json({"type": "choose", "character_id": anns_card["id"]})
            receive_both()
            ben.send_json({"type": "choose", "character_id": bens_card["id"]})
            ann_game, _ = receive_both()
            asker, secret = (ann, bens_card) if ann_game["your_turn"] else (ben, anns_card)
            asker.send_json({"type": "ask", "text": f"Is it {secret['name']}?"})
            ending, _ = receive_both()
            ben.send_json({"type": "rematch"})
            rematch, _ = receive_both()

    assert (opening["deck"], len(opening["cards"])) == ("famous", 24)
    assert ending["phase"] == "over"
    assert (rematch["deck"], len(rematch["cards"])) == ("famous", 24)
    assert {c["id"] for c in rematch["cards"]} != {c["id"] for c in opening["cards"]}
