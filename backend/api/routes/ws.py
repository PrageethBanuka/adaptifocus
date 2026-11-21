"""WebSocket endpoint for real-time extension ↔ server communication.

Protocol (JSON messages):
    Client → Server (first message, within 5 s):
        {"type": "auth", "token": "<jwt>"}        — closes with 4001/4003 otherwise

    Server → Client:
        {"type": "auth_ok"}                       — authenticated
        {"type": "intervention", "data": {...}}   — push intervention decision
        {"type": "pong"}                          — heartbeat response

    Client → Server:
        {"type": "ping"}                          — heartbeat
"""

from __future__ import annotations

import asyncio
import json
from datetime import datetime, timezone
from typing import Dict

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from sqlalchemy import select
from starlette.websockets import WebSocketState

from api.auth import decode_token
from database.db import SessionLocal
from database.models import User

router = APIRouter()


class ConnectionManager:
    """Manages active WebSocket connections per user."""

    def __init__(self) -> None:
        self._connections: Dict[int, WebSocket] = {}

    async def register(self, user_id: int, ws: WebSocket) -> None:
        """Track an accepted, authenticated socket; close any older one for the same user."""
        old = self._connections.get(user_id)
        if old and old.client_state == WebSocketState.CONNECTED:
            try:
                await old.close(1000, "replaced")
            except Exception:
                pass
        self._connections[user_id] = ws

    def disconnect(self, user_id: int, ws: WebSocket | None = None) -> None:
        if ws is None or self._connections.get(user_id) is ws:
            self._connections.pop(user_id, None)

    async def send(self, user_id: int, message: dict) -> bool:
        """Send a JSON message to a connected user. Returns True if sent."""
        ws = self._connections.get(user_id)
        if ws and ws.client_state == WebSocketState.CONNECTED:
            try:
                await ws.send_json(message)
                return True
            except Exception:
                self.disconnect(user_id)
        return False

    def is_connected(self, user_id: int) -> bool:
        ws = self._connections.get(user_id)
        return ws is not None and ws.client_state == WebSocketState.CONNECTED

    @property
    def active_count(self) -> int:
        return len(self._connections)


manager = ConnectionManager()


AUTH_TIMEOUT_SECONDS = 5


async def _authenticate(token: object) -> int | None:
    """Return the id of the active user the token belongs to, or None."""
    if not isinstance(token, str) or not token:
        return None
    try:
        payload = decode_token(token)
        user_id = int(payload["sub"])
    except (HTTPException, KeyError, TypeError, ValueError):
        return None
    async with SessionLocal() as db:
        result = await db.execute(select(User.id).filter(User.id == user_id, User.is_active.is_(True)))
        return result.scalar_one_or_none()


@router.websocket("/ws")
async def websocket_endpoint(ws: WebSocket):
    """Real-time channel. The first message must be {"type": "auth", "token": "<jwt>"}."""
    await ws.accept()
    try:
        first = await asyncio.wait_for(ws.receive_json(), timeout=AUTH_TIMEOUT_SECONDS)
    except (asyncio.TimeoutError, WebSocketDisconnect, ValueError):
        await ws.close(4001, "Authentication required")
        return

    user_id = await _authenticate(first.get("token") if isinstance(first, dict) and first.get("type") == "auth" else None)
    if user_id is None:
        await ws.close(4003, "Invalid token")
        return

    await manager.register(user_id, ws)
    await ws.send_json({"type": "auth_ok"})

    try:
        while True:
            raw = await ws.receive_text()
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                continue
            if isinstance(msg, dict) and msg.get("type") == "ping":
                await ws.send_json({"type": "pong", "ts": datetime.now(timezone.utc).isoformat()})
    except WebSocketDisconnect:
        pass
    finally:
        manager.disconnect(user_id, ws)
