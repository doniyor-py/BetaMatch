import threading
import time

import pytest

from app import main, rooms
from app.game import GameError
from app.main import MAX_NAME_LENGTH
from app.people import MAX_CARDS, MIN_CARDS, PEOPLE, Deck
from app.rooms import CODE_ALPHABET, CODE_LENGTH, MAX_PLAYERS, Room, RoomFull

BAD_NAMES = pytest.mark.parametrize(
    "name",
    ["", "   ", "x" * (MAX_NAME_LENGTH + 1)],
    ids=["empty", "only-spaces", "too-long"],
)


def create_room(client, name="Ann"):
    response = client.post("/rooms", json={"name": name})
    assert response.status_code == 201
    return response.json()


def test_health(client):
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_create_room(client):
    response = client.post("/rooms", json={"name": "Ann"})

    assert response.status_code == 201
    body = response.json()
    assert len(body["code"]) == CODE_LENGTH
    assert set(body["code"]) <= set(CODE_ALPHABET)
    assert body["player_id"]


def test_get_room(client):
    room = create_room(client, "Ann")

    response = client.get(f"/rooms/{room['code']}")

    assert response.status_code == 200
    assert response.json() == {
        "code": room["code"],
        "players": ["Ann"],
        "is_full": False,
        "cards": MIN_CARDS,
    }


IDS = [p.id for p in PEOPLE]


def test_a_room_plays_with_everyone_unless_the_host_chooses(client):
    room = create_room(client)

    assert main.manager.get_room(room["code"]).deck.people == PEOPLE


def test_the_host_can_choose_the_people_and_the_size_of_the_board(client):
    body = {"name": "Ann", "people": IDS[:80], "cards": 75}

    response = client.post("/rooms", json=body)

    assert response.status_code == 201
    code = response.json()["code"]
    assert client.get(f"/rooms/{code}").json()["cards"] == 75
    assert main.manager.get_room(code).deck.people == PEOPLE[:80]


@pytest.mark.parametrize(
    ("people", "problem"),
    [
        (IDS[: MIN_CARDS - 1], "Choose at least 50 people"),
        ([], "Choose at least 50 people"),
        ([*IDS, "nobody"], "Unknown person: nobody"),
    ],
    ids=["too-few", "none", "unknown"],
)
def test_a_choice_that_cannot_make_a_game_is_rejected(client, people, problem):
    response = client.post("/rooms", json={"name": "Ann", "people": people})

    assert response.status_code == 422
    assert response.json() == {"detail": problem}


@pytest.mark.parametrize("cards", [MIN_CARDS - 1, MAX_CARDS + 1, "many", None])
def test_a_board_that_is_too_small_or_too_big_is_rejected(client, cards):
    response = client.post("/rooms", json={"name": "Ann", "cards": cards})

    assert response.status_code == 422


def test_second_player_can_join(client):
    room = create_room(client, "Ann")

    response = client.post(f"/rooms/{room['code']}/join", json={"name": "Ben"})

    assert response.status_code == 200
    body = response.json()
    assert body["code"] == room["code"]
    assert body["player_id"] != room["player_id"]
    assert client.get(f"/rooms/{room['code']}").json() == {
        "code": room["code"],
        "players": ["Ann", "Ben"],
        "is_full": True,
        "cards": MIN_CARDS,
    }


def test_lowercase_code_works(client):
    room = create_room(client)
    lowercase_code = room["code"].lower()

    join = client.post(f"/rooms/{lowercase_code}/join", json={"name": "Ben"})
    lookup = client.get(f"/rooms/{lowercase_code}")

    assert join.status_code == 200
    assert join.json()["code"] == room["code"]
    assert lookup.status_code == 200
    assert lookup.json()["code"] == room["code"]


def test_third_player_is_rejected(client):
    room = create_room(client, "Ann")
    client.post(f"/rooms/{room['code']}/join", json={"name": "Ben"})

    response = client.post(f"/rooms/{room['code']}/join", json={"name": "Cat"})

    assert response.status_code == 409
    assert response.json() == {"detail": "Room is full"}
    assert client.get(f"/rooms/{room['code']}").json()["players"] == ["Ann", "Ben"]


def test_get_unknown_room_returns_404(client):
    response = client.get("/rooms/ZZZZZZ")

    assert response.status_code == 404
    assert response.json() == {"detail": "Room not found"}


def test_join_unknown_room_returns_404(client):
    response = client.post("/rooms/ZZZZZZ/join", json={"name": "Ben"})

    assert response.status_code == 404
    assert response.json() == {"detail": "Room not found"}


@BAD_NAMES
def test_create_room_rejects_bad_name(client, name):
    response = client.post("/rooms", json={"name": name})

    assert response.status_code == 422


@BAD_NAMES
def test_join_rejects_bad_name(client, name):
    room = create_room(client, "Ann")

    response = client.post(f"/rooms/{room['code']}/join", json={"name": name})

    assert response.status_code == 422
    assert client.get(f"/rooms/{room['code']}").json()["players"] == ["Ann"]


def test_name_at_max_length_is_accepted(client):
    response = client.post("/rooms", json={"name": "x" * MAX_NAME_LENGTH})

    assert response.status_code == 201


def test_simultaneous_joins_never_overfill_a_room(monkeypatch):
    room = Room(code="ABCDEF")
    real_player = rooms.Player

    def slow_player(name):
        # Widen the gap between "is the room full?" and "add the player" so
        # that, without a lock, every thread would get past the check.
        time.sleep(0.05)
        return real_player(name=name)

    monkeypatch.setattr(rooms, "Player", slow_player)

    def join(name):
        try:
            room.add_player(name)
        except RoomFull:
            pass

    threads = [threading.Thread(target=join, args=(f"P{i}",)) for i in range(5)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert len(room.players) == MAX_PLAYERS


def test_a_huge_request_is_refused(client):
    response = client.post("/rooms", json={"name": "Ann", "people": ["x" * 100] * 1000})

    assert response.status_code == 413


def full_room():
    """A room with Ann and Ben, both online, in their first game."""
    room = Room(code="ABCDEF", deck=Deck(PEOPLE, 50))
    ann, ben = room.add_player("Ann"), room.add_player("Ben")
    room.start_game()
    return room, ann.id, ben.id


def win(room, player_id):
    room.game.winner = player_id


def test_a_rematch_only_after_the_game_ends():
    room, _, _ = full_room()

    with pytest.raises(GameError, match="Finish this game first"):
        room.start_game()


def test_a_rematch_deals_people_who_were_not_on_the_last_board():
    room, ann, _ = full_room()
    first = room.game
    win(room, ann)

    room.start_game()

    assert room.game is not first
    assert not {*room.game.cards} & {*first.cards}
    assert (len(room.game.cards), room.game.secrets) == (50, {})


def test_whoever_lost_asks_first_in_the_rematch():
    room, ann, ben = full_room()

    for winner, loser in [(ann, ben), (ann, ben), (ben, ann)]:
        win(room, winner)
        room.start_game()
        assert room.game.turn == loser


def test_the_score_counts_every_game_in_the_room():
    room, ann, ben = full_room()
    assert room.view_for(ann)["score"] == {"you": 0, "them": 0}

    win(room, ann)
    assert room.view_for(ann)["score"] == {"you": 1, "them": 0}
    room.start_game()
    win(room, ben)
    room.start_game()
    win(room, ben)

    assert room.view_for(ann)["score"] == {"you": 1, "them": 2}
    assert room.view_for(ben)["score"] == {"you": 2, "them": 1}
