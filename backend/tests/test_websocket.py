import asyncio
from contextlib import contextmanager

import pytest
from fastapi import WebSocketDisconnect
from starlette.websockets import WebSocketDisconnected

from app.connections import ConnectionManager
from app.main import MAX_CHAT_LENGTH
from app.people import PEOPLE


def make_room(client, **options):
    """Create a room with Ann (host) and Ben. Returns (code, ann_id, ben_id)."""
    ann = client.post("/rooms", json={"name": "Ann", **options}).json()
    ben = client.post(f"/rooms/{ann['code']}/join", json={"name": "Ben"}).json()
    return ann["code"], ann["player_id"], ben["player_id"]


def presence(ann_online, ben_online, ben_left=False):
    return {
        "type": "presence",
        "players": [
            {"name": "Ann", "online": ann_online, "left": False},
            {"name": "Ben", "online": ben_online, "left": ben_left},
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


def test_losing_the_connection_shows_a_player_offline(client):
    code, ann_id, ben_id = make_room(client)

    with client.websocket_connect(f"/ws/{code}/{ann_id}") as ann:
        ann.receive_json()
        with client.websocket_connect(f"/ws/{code}/{ben_id}") as ben:
            ben.receive_json()
            ann.receive_json()  # presence: both online
            ann.receive_json()  # the game starts
        # Ben's socket closed when the inner "with" block ended.
        assert ann.receive_json() == presence(ann_online=True, ben_online=False)


def test_leaving_tells_the_other_player_not_to_wait(client):
    code, ann_id, ben_id = make_room(client)

    with client.websocket_connect(f"/ws/{code}/{ann_id}") as ann:
        ann.receive_json()
        with client.websocket_connect(f"/ws/{code}/{ben_id}") as ben:
            ann.receive_json()  # presence: both online
            ann.receive_json()  # the game starts
            ben.send_json({"type": "leave"})
            # Right away, while Ben's socket is still open: on a hosted server
            # the news that he hung up can be 10 seconds late.
            assert ann.receive_json() == presence(ann_online=True, ben_online=False, ben_left=True)

        # He had the game open in a second tab, and goes on there after all.
        with client.websocket_connect(f"/ws/{code}/{ben_id}"):
            assert ann.receive_json() == presence(ann_online=True, ben_online=True)


def test_the_page_can_check_that_its_connection_still_works(client):
    code, ann_id, _ = make_room(client)

    with client.websocket_connect(f"/ws/{code}/{ann_id}") as ann:
        ann.receive_json()
        ann.send_json({"type": "ping"})
        assert ann.receive_json() == {"type": "pong"}


@contextmanager
def both_connected(client):
    """Connect Ann and Ben and read what they get when the game starts.
    Yields both sockets and Ann's first view of the game."""
    code, ann_id, ben_id = make_room(client)
    with client.websocket_connect(f"/ws/{code}/{ann_id}") as ann:
        ann.receive_json()
        with client.websocket_connect(f"/ws/{code}/{ben_id}") as ben:
            for socket in (ben, ann):
                socket.receive_json()  # presence: both online
                game = socket.receive_json()  # the game starts
            yield ann, ben, game


def test_chat_reaches_the_other_player(client):
    with both_connected(client) as (ann, ben, _):
        ann.send_json({"type": "chat", "text": "Hi Ben!"})

        hi = {"type": "chat", "from": "Ann", "seat": 0, "text": "Hi Ben!"}
        assert ben.receive_json() == hi
        # Broadcast goes to everyone, so the sender gets a copy too.
        assert ann.receive_json() == hi


def test_chat_says_which_seat_it_came_from(client):
    with both_connected(client) as (ann, ben, _):
        ben.send_json({"type": "chat", "text": "Hi Ann!"})

        assert ann.receive_json()["seat"] == 1


def test_long_chat_is_cut_to_max_length(client):
    with both_connected(client) as (ann, ben, _):
        ann.send_json({"type": "chat", "text": "x" * (MAX_CHAT_LENGTH + 50)})

        assert ben.receive_json()["text"] == "x" * MAX_CHAT_LENGTH


def test_other_message_types_are_ignored(client):
    with both_connected(client) as (ann, ben, _):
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


def test_an_old_connection_that_closes_late_leaves_the_new_one_alone():
    connections = ConnectionManager()
    before_reload, after_reload = FakeSocket(), FakeSocket()

    async def scenario():
        await connections.connect("ROOM01", "ann", before_reload)
        await connections.connect("ROOM01", "ann", after_reload)
        connections.disconnect("ROOM01", "ann", before_reload)
        await connections.send_to("ROOM01", "ann", {"type": "pong"})

    asyncio.run(scenario())

    assert connections.connected_ids("ROOM01") == {"ann"}
    assert after_reload.sent == [{"type": "pong"}]


@pytest.mark.parametrize("error", [WebSocketDisconnect(code=1006), WebSocketDisconnected()])
def test_a_socket_that_fails_does_not_stop_a_move(error):
    connections = ConnectionManager()
    dropped = FakeSocket()

    async def fail(message):
        raise error

    dropped.send_json = fail

    async def scenario():
        await connections.connect("ROOM01", "ann", dropped)
        await connections.send_to("ROOM01", "ann", {"type": "pong"})

    asyncio.run(scenario())  # no exception


def test_a_message_for_a_player_who_is_offline_is_dropped():
    asyncio.run(ConnectionManager().send_to("ROOM01", "ann", {"type": "pong"}))


@contextmanager
def game_started(client):
    """Connect both players, let Ann hide the first card and Ben the second, and
    read the messages on the way. Yields (asker, answerer, asker_game,
    answerer_game): the sockets ordered by who got the first turn, since the
    server picks at random."""
    with both_connected(client) as (ann, ben, game):
        ann.send_json({"type": "choose", "character_id": game["cards"][0]["id"]})
        ann.receive_json()  # Ann has chosen; still waiting for Ben
        ben.receive_json()
        ben.send_json({"type": "choose", "character_id": game["cards"][1]["id"]})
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
            card["id"] for card in asker_game["cards"][:2]
        }
        assert (asker_game["your_turn"], answerer_game["your_turn"]) == (True, False)


def test_choosing_twice_sends_an_error(client):
    with both_connected(client) as (ann, _, game):
        first, second = (card["id"] for card in game["cards"][:2])
        ann.send_json({"type": "choose", "character_id": first})
        ann.receive_json()
        ann.send_json({"type": "choose", "character_id": second})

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
        {"you_asked": True, "question": "Wearing a hat?", "answer": True, "guess": None}
    ]
    assert (asker_game["your_turn"], answerer_game["your_turn"]) == (False, True)


def test_not_sure_lets_the_asker_ask_again(client):
    with game_started(client) as (asker, answerer, _, _):
        asker.send_json({"type": "ask", "text": "Wearing a hat?"})
        answerer.receive_json()
        answerer.send_json({"type": "answer", "answer": None})
        asker.receive_json()
        asker_game = asker.receive_json()

    assert asker_game["history"][-1]["answer"] is None
    assert asker_game["your_turn"] is True


@pytest.mark.parametrize("message", [{}, {"answer": "yes"}, {"answer": 1}])
def test_an_answer_that_makes_no_sense_is_rejected(client, message):
    with game_started(client) as (asker, answerer, _, _):
        asker.send_json({"type": "ask", "text": "Wearing a hat?"})
        answerer.receive_json()
        answerer.send_json({"type": "answer", **message})

        assert answerer.receive_json() == {
            "type": "error",
            "message": "Answer yes, no or not sure",
        }


def test_move_out_of_turn_sends_an_error_only_to_that_player(client):
    with game_started(client) as (asker, answerer, _, _):
        answerer.send_json({"type": "ask", "text": "Hat?"})
        error = answerer.receive_json()
        # The asker got nothing from that, so their next message is their own question.
        asker.send_json({"type": "ask", "text": "Glasses?"})
        next_for_asker = asker.receive_json()

    assert error == {"type": "error", "message": "It's not your turn"}
    assert next_for_asker["question"] == "Glasses?"


@pytest.mark.parametrize("nonsense", ["hello", "[]", '{"type": []}', "[" * 100_000])
def test_messages_that_make_no_sense_are_skipped(client, nonsense):
    code, ann_id, _ = make_room(client)

    with client.websocket_connect(f"/ws/{code}/{ann_id}") as ann:
        ann.receive_json()
        ann.send_text(nonsense)
        ann.send_bytes(b"\x00")
        ann.send_json({"type": "ping"})
        assert ann.receive_json() == {"type": "pong"}


def test_half_an_emoji_does_not_break_the_room(client):
    with game_started(client) as (asker, answerer, _, _):
        asker.send_text('{"type": "ask", "text": "Hat \\ud83e?"}')

        assert asker.receive_json()["question"] == "Hat ?"
        assert answerer.receive_json()["question"] == "Hat ?"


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
        name = next(c["name"] for c in answerer_game["cards"] if c["id"] == secret)
        asker.send_json({"type": "ask", "text": f"Is it {name}?"})
        asker_end, answerer_end = asker.receive_json(), answerer.receive_json()

    assert (asker_end["phase"], asker_end["you_won"]) == ("over", True)
    assert (answerer_end["phase"], answerer_end["you_won"]) == ("over", False)
    assert answerer_end["history"][-1]["guess"] == secret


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
    assert [game["score"] for game in fresh] == [
        {"you": 1, "them": 0},
        {"you": 0, "them": 1},
    ]


def test_both_players_may_ask_for_a_rematch(client):
    with game_started(client) as (asker, answerer, _, answerer_game):
        asker.send_json({"type": "guess", "character_id": answerer_game["your_character"]})
        asker.receive_json()
        answerer.receive_json()
        asker.send_json({"type": "rematch"})
        first = asker.receive_json()
        answerer.receive_json()
        answerer.send_json({"type": "rematch"})
        second = asker.receive_json()

    # The same new game, and no complaint that it isn't finished yet.
    assert (second["type"], second["cards"]) == ("game", first["cards"])


@pytest.mark.parametrize("host_reloads", [True, False])
def test_a_player_who_reloads_sees_their_own_character(client, host_reloads):
    code, *ids = make_room(client)
    with (
        client.websocket_connect(f"/ws/{code}/{ids[0]}") as ann,
        client.websocket_connect(f"/ws/{code}/{ids[1]}") as ben,
    ):
        while (game := ben.receive_json())["type"] != "game":
            pass
        cards = [card["id"] for card in game["cards"]]
        ann.send_json({"type": "choose", "character_id": cards[0]})
        ben.receive_json()
        ben.send_json({"type": "choose", "character_id": cards[1]})
        ben.receive_json()

        seat = 0 if host_reloads else 1
        with client.websocket_connect(f"/ws/{code}/{ids[seat]}") as reloaded:
            reloaded.receive_json()  # presence
            game = reloaded.receive_json()

    assert game["your_character"] == cards[seat]
    assert cards[1 - seat] not in (game["your_character"], game["their_character"])


@pytest.mark.parametrize("text", ["", "   ", None])
def test_an_empty_question_or_chat_message_goes_nowhere(client, text):
    with game_started(client) as (asker, answerer, *_):
        asker.send_json({"type": "chat", "text": text})
        asker.send_json({"type": "ask", "text": text})
        reply = asker.receive_json()
        asker.send_json({"type": "ask", "text": "Hat?"})
        next_for_answerer = answerer.receive_json()

    assert reply == {"type": "error", "message": "Type a question first"}
    assert next_for_answerer["question"] == "Hat?"


def test_a_code_in_small_letters_leads_to_the_same_room(client):
    code, ann_id, ben_id = make_room(client)
    with (
        client.websocket_connect(f"/ws/{code}/{ann_id}") as ann,
        client.websocket_connect(f"/ws/{code.lower()}/{ben_id}"),
    ):
        ann.receive_json()

        assert ann.receive_json() == presence(ann_online=True, ben_online=True)


def test_a_rematch_waits_for_a_player_who_lost_their_connection(client):
    with game_started(client) as (asker, answerer, _, answerer_game):
        asker.send_json({"type": "guess", "character_id": answerer_game["your_character"]})
        asker.receive_json()
        answerer.receive_json()
        answerer.close()
        asker.receive_json()  # presence: the answerer is offline
        asker.send_json({"type": "rematch"})
        error = asker.receive_json()

    assert (error["type"], "offline" in error["message"]) == ("error", True)


def test_a_game_uses_only_the_people_the_host_chose(client):
    chosen = [p.id for p in PEOPLE[:60]]
    code, ann_id, ben_id = make_room(client, people=chosen, cards=50)
    with client.websocket_connect(f"/ws/{code}/{ann_id}") as ann:
        ann.receive_json()
        with client.websocket_connect(f"/ws/{code}/{ben_id}") as ben:
            ann.receive_json()  # presence: both online
            game = ann.receive_json()
            ben.receive_json()

    ids = [card["id"] for card in game["cards"]]
    assert len(set(ids)) == 50
    assert set(ids) <= set(chosen)
