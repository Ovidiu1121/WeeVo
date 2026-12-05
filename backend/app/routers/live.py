from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect, status

from ..models import TripMember
from ..security import user_from_token

router = APIRouter()


@router.websocket("/trips/{trip_id}/live")
async def trip_live(websocket: WebSocket, trip_id: int, token: str = Query(default="")) -> None:
    """Real-time events for one trip. The token goes in the query string: React Native's
    WebSocket can't set an Authorization header."""
    async with websocket.app.state.sessionmaker() as session:  # short-lived: not held while the socket is open
        user = await user_from_token(session, token)
        member = await session.get(TripMember, (trip_id, user.id)) if user else None
    if user is None or member is None:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    hub = websocket.app.state.hub
    await websocket.accept()
    hub.add(trip_id, websocket, member.user_id)
    try:
        while True:
            await websocket.receive_text()  # nothing to read yet; this waits for the disconnect
    except WebSocketDisconnect:
        pass
    finally:
        hub.remove(trip_id, websocket)
