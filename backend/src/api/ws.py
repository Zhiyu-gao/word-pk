from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from ..database import SessionLocal
from ..models.friend_relation import FriendRelation, FriendStatus
from ..models.user import RoleEnum, User
from ..services.auth_service import get_user_by_id
from ..services.ws_manager import ws_manager
from ..utils.jwt import decode_access_token

router = APIRouter()


def presence_watchers(db, user_id: int) -> list[int]:
    friend_relations = db.query(FriendRelation).filter(
        ((FriendRelation.user_id == user_id) | (FriendRelation.friend_id == user_id)),
        FriendRelation.status == FriendStatus.ACCEPTED,
    ).all()
    watcher_ids = {
        relation.friend_id if relation.user_id == user_id else relation.user_id
        for relation in friend_relations
    }

    admin_ids = [
        admin.id
        for admin in db.query(User.id).filter(User.role == RoleEnum.ADMIN).all()
        if admin.id != user_id
    ]
    watcher_ids.update(admin_ids)
    return list(watcher_ids)


def emit_presence_change(user_id: int, is_online: bool):
    db = SessionLocal()
    try:
        watcher_ids = presence_watchers(db, user_id)
    finally:
        db.close()

    if watcher_ids:
        ws_manager.emit_to_users(watcher_ids, {
            "type": "online_status_changed",
            "data": {
                "user_id": user_id,
                "is_online": is_online,
            },
        })


@router.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    token = websocket.query_params.get("token", "")
    payload = decode_access_token(token)
    if not payload:
        await websocket.close(code=1008)
        return

    db = SessionLocal()
    try:
        user_id = int(payload.get("sub"))
        user = get_user_by_id(db, user_id)
        if not user:
            await websocket.close(code=1008)
            return
    finally:
        db.close()

    became_online = await ws_manager.connect(user_id, websocket)
    await websocket.send_json({"type": "connected", "user_id": user_id})
    if became_online:
        emit_presence_change(user_id, True)

    try:
        while True:
            message = await websocket.receive_json()
            if message.get("type") == "ping":
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        became_offline = ws_manager.disconnect(user_id, websocket)
        if became_offline:
            emit_presence_change(user_id, False)
    except Exception:
        became_offline = ws_manager.disconnect(user_id, websocket)
        if became_offline:
            emit_presence_change(user_id, False)
