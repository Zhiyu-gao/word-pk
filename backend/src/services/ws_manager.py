import asyncio

from fastapi import WebSocket
from fastapi.encoders import jsonable_encoder


class WebSocketManager:
    def __init__(self):
        self.active_connections: dict[int, set[WebSocket]] = {}
        self.loop: asyncio.AbstractEventLoop | None = None

    async def connect(self, user_id: int, websocket: WebSocket) -> bool:
        self.loop = asyncio.get_running_loop()
        await websocket.accept()
        was_offline = user_id not in self.active_connections
        self.active_connections.setdefault(user_id, set()).add(websocket)
        return was_offline

    def disconnect(self, user_id: int, websocket: WebSocket) -> bool:
        connections = self.active_connections.get(user_id)
        if not connections:
            return False
        connections.discard(websocket)
        if not connections:
            self.active_connections.pop(user_id, None)
            return True
        return False

    def is_user_online(self, user_id: int) -> bool:
        return bool(self.active_connections.get(user_id))

    def online_user_ids(self) -> set[int]:
        return set(self.active_connections.keys())

    async def send_to_user(self, user_id: int, message: dict):
        connections = list(self.active_connections.get(user_id, set()))
        for websocket in connections:
            try:
                await websocket.send_json(jsonable_encoder(message))
            except Exception:
                self.disconnect(user_id, websocket)

    async def send_to_users(self, user_ids: list[int], message: dict):
        for user_id in user_ids:
            await self.send_to_user(user_id, message)

    def emit_to_user(self, user_id: int, message: dict):
        if self.loop and self.loop.is_running():
            print(f"WebSocket emit user={user_id} count={len(self.active_connections.get(user_id, set()))} type={message.get('type')}")
            future = asyncio.run_coroutine_threadsafe(self.send_to_user(user_id, message), self.loop)
            future.add_done_callback(self._log_emit_error)

    def emit_to_users(self, user_ids: list[int], message: dict):
        if self.loop and self.loop.is_running():
            future = asyncio.run_coroutine_threadsafe(self.send_to_users(user_ids, message), self.loop)
            future.add_done_callback(self._log_emit_error)

    @staticmethod
    def _log_emit_error(future):
        error = future.exception()
        if error:
            print(f"WebSocket emit failed: {error}")


ws_manager = WebSocketManager()
