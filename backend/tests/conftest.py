import os
from pathlib import Path

# Serve a stand-in page instead of the real React build, so the tests don't
# depend on whether `npm run build` has been run. Must be set before app.main
# is imported, because main reads it once at import time.
os.environ["BETAMATCH_FRONTEND_DIR"] = str(Path(__file__).parent / "frontend_stub")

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
