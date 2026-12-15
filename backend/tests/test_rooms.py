import threading
import time

import pytest

from app import rooms
from app.main import MAX_NAME_LENGTH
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
        "deck": "classic",
    }


def test_host_can_choose_the_famous_deck(client):
    response = client.post("/rooms", json={"name": "Ann", "deck": "famous"})

    assert response.status_code == 201
    code = response.json()["code"]
    assert client.get(f"/rooms/{code}").json()["deck"] == "famous"


@pytest.mark.parametrize("deck", ["pokemon", "Famous", "", None, 1])
def test_unknown_deck_is_rejected(client, deck):
    response = client.post("/rooms", json={"name": "Ann", "deck": deck})

    assert response.status_code == 422


def test_joining_cannot_change_the_deck(client):
    room = create_room(client, "Ann")

    response = client.post(f"/rooms/{room['code']}/join", json={"name": "Ben", "deck": "famous"})

    assert response.status_code == 200
    assert client.get(f"/rooms/{room['code']}").json()["deck"] == "classic"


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
        "deck": "classic",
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
