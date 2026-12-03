import pytest
from fastapi.testclient import TestClient

from app import main
from app.connections import ConnectionManager
from app.rooms import RoomManager


@pytest.fixture
def client(monkeypatch):
    # Give every test its own empty managers so tests can't affect each other.
    monkeypatch.setattr(main, "manager", RoomManager())
    monkeypatch.setattr(main, "connections", ConnectionManager())
    # The "with" block runs the app on one event loop, like a real server, so
    # WebSockets opened in the same test can send messages to each other.
    with TestClient(main.app) as client:
        yield client
