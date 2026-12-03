import pytest
from fastapi.testclient import TestClient

from app import main
from app.rooms import RoomManager


@pytest.fixture
def client(monkeypatch):
    # Give every test its own empty RoomManager so tests can't affect each other.
    monkeypatch.setattr(main, "manager", RoomManager())
    return TestClient(main.app)
