"""Live WebSocket connections, grouped by room.

This module only deals with sockets. It knows room codes and player IDs, but
nothing about names or game rules (that's rooms.py and game.py).
"""

from typing import Any

from starlette.websockets import WebSocket, WebSocketDisconnect, WebSocketDisconnected


class ConnectionManager:
    def __init__(self) -> None:
        # room code -> {player_id -> WebSocket}
        self._rooms: dict[str, dict[str, WebSocket]] = {}

    async def connect(self, code: str, player_id: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self._rooms.setdefault(code, {})[player_id] = websocket

    def disconnect(self, code: str, player_id: str, websocket: WebSocket) -> None:
        sockets = self._rooms.get(code, {})
        # Only remove this exact socket: if the player has already reconnected
        # (for example after a page refresh), keep their newer connection.
        if sockets.get(player_id) is websocket:
            del sockets[player_id]
        if not sockets:
            self._rooms.pop(code, None)

    def connected_ids(self, code: str) -> set[str]:
        return set(self._rooms.get(code, {}))

    async def broadcast(self, code: str, message: dict[str, Any]) -> None:
        # Copy the sockets first: the dict can change while we wait on a send.
        for websocket in list(self._rooms.get(code, {}).values()):
            await _send(websocket, message)

    async def send_to(self, code: str, player_id: str, message: dict[str, Any]) -> None:
        websocket = self._rooms.get(code, {}).get(player_id)
        if websocket is not None:
            await _send(websocket, message)


async def _send(websocket: WebSocket, message: dict[str, Any]) -> None:
    try:
        await websocket.send_json(message)
    except (WebSocketDisconnect, WebSocketDisconnected):
        # That player just dropped and their own endpoint will clean up.
        # One dead socket must not stop the message reaching everyone else.
        pass
