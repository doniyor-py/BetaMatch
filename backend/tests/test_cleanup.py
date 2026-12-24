import pytest

from app import main, rooms
from app.rooms import ABANDONED_AFTER_SECONDS, RoomManager, TooManyRooms


class FakeClock:
    """A clock the test moves by hand, so "30 minutes later" takes no time."""

    def __init__(self) -> None:
        self.now = 0.0

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


@pytest.fixture
def clock():
    return FakeClock()


@pytest.fixture
def manager(clock):
    return RoomManager(clock=clock)


# Cleanup runs when a room is created, so the tests create one to trigger it.


def test_unused_room_is_removed_after_the_timeout(manager, clock):
    room, _ = manager.create_room("Ann")

    clock.advance(ABANDONED_AFTER_SECONDS + 1)
    manager.create_room("Ben")

    assert manager.get_room(room.code) is None


def test_unused_room_is_kept_before_the_timeout(manager, clock):
    room, _ = manager.create_room("Ann")

    clock.advance(ABANDONED_AFTER_SECONDS - 1)
    manager.create_room("Ben")

    assert manager.get_room(room.code) is room


def test_room_with_a_player_connected_is_never_removed(manager, clock):
    room, _ = manager.create_room("Ann")
    manager.mark_occupied(room)

    clock.advance(ABANDONED_AFTER_SECONDS * 10)
    manager.create_room("Ben")

    assert manager.get_room(room.code) is room


def test_timeout_starts_when_the_last_player_leaves(manager, clock):
    room, _ = manager.create_room("Ann")
    manager.mark_occupied(room)
    clock.advance(60 * 60)  # an hour-long game
    manager.mark_empty(room)

    clock.advance(ABANDONED_AFTER_SECONDS - 1)
    manager.create_room("Ben")
    assert manager.get_room(room.code) is room

    clock.advance(2)
    manager.create_room("Cat")
    assert manager.get_room(room.code) is None


@pytest.fixture
def app_clock(client, monkeypatch, clock):
    """Run the app with a manager on the fake clock."""
    monkeypatch.setattr(main, "manager", RoomManager(clock=clock))
    return clock


def test_open_socket_keeps_the_room_alive(client, app_clock):
    ticket = client.post("/rooms", json={"name": "Ann"}).json()
    code, ann_id = ticket["code"], ticket["player_id"]

    with client.websocket_connect(f"/ws/{code}/{ann_id}") as ann:
        ann.receive_json()  # presence
        app_clock.advance(ABANDONED_AFTER_SECONDS + 1)
        client.post("/rooms", json={"name": "Ben"})
        assert client.get(f"/rooms/{code}").status_code == 200


def test_room_is_removed_once_everyone_has_left_long_enough(client, app_clock):
    ticket = client.post("/rooms", json={"name": "Ann"}).json()
    code, ann_id = ticket["code"], ticket["player_id"]

    with client.websocket_connect(f"/ws/{code}/{ann_id}") as ann:
        ann.receive_json()  # presence
        app_clock.advance(60 * 60)
    # Leaving the "with" block closes Ann's socket and waits for the server
    # to finish handling it, so the room is marked empty at this point.

    app_clock.advance(ABANDONED_AFTER_SECONDS + 1)
    client.post("/rooms", json={"name": "Ben"})

    assert client.get(f"/rooms/{code}").status_code == 404


def test_room_that_everyone_has_left_closes_at_once(client):
    ticket = client.post("/rooms", json={"name": "Ann"}).json()
    code, ann_id = ticket["code"], ticket["player_id"]

    with client.websocket_connect(f"/ws/{code}/{ann_id}") as ann:
        ann.receive_json()  # presence
        ann.send_json({"type": "leave"})
        # So a friend with the link is told, instead of waiting for Ann forever.
        assert client.get(f"/rooms/{code}").status_code == 404


def test_room_stays_open_for_a_player_who_may_be_back(client):
    ann = client.post("/rooms", json={"name": "Ann"}).json()
    code = ann["code"]
    ben = client.post(f"/rooms/{code}/join", json={"name": "Ben"}).json()

    with client.websocket_connect(f"/ws/{code}/{ann['player_id']}"):
        pass  # Ann's phone lost its signal
    with client.websocket_connect(f"/ws/{code}/{ben['player_id']}") as socket:
        socket.send_json({"type": "leave"})

    assert client.get(f"/rooms/{code}").status_code == 200


def test_creating_past_the_room_limit_is_refused(manager, monkeypatch):
    monkeypatch.setattr(rooms, "MAX_ROOMS", 2)
    for name in ("Ann", "Ben"):
        room, _ = manager.create_room(name)
        manager.mark_occupied(room)

    with pytest.raises(TooManyRooms):
        manager.create_room("Cat")


def test_rooms_nobody_ever_used_make_space_for_new_ones(manager, monkeypatch):
    monkeypatch.setattr(rooms, "MAX_ROOMS", 3)
    playing, _ = manager.create_room("Ann")
    manager.mark_occupied(playing)
    older, _ = manager.create_room("A script")
    newer, _ = manager.create_room("A script")

    room, _ = manager.create_room("Ben")

    assert manager.get_room(older.code) is None
    assert all(manager.get_room(r.code) is r for r in (playing, newer, room))


def test_cleanup_makes_space_under_the_room_limit(manager, clock, monkeypatch):
    monkeypatch.setattr(rooms, "MAX_ROOMS", 1)
    old, _ = manager.create_room("Ann")

    clock.advance(ABANDONED_AFTER_SECONDS + 1)
    new, _ = manager.create_room("Ben")

    assert manager.get_room(old.code) is None
    assert manager.get_room(new.code) is new


def test_full_server_answers_503(client, monkeypatch):
    monkeypatch.setattr(rooms, "MAX_ROOMS", 1)
    ann = client.post("/rooms", json={"name": "Ann"}).json()

    with client.websocket_connect(f"/ws/{ann['code']}/{ann['player_id']}"):
        response = client.post("/rooms", json={"name": "Ben"})

    assert response.status_code == 503
    assert response.json() == {"detail": "The server is full. Try again later."}
