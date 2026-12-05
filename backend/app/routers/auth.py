from fastapi import APIRouter, Response, status

from ..db import SessionDep
from ..models import User
from ..schemas import GuestIn, GuestOut, MeUpdate, PushTokenIn, UserOut
from ..security import UserDep, hash_token, new_token

router = APIRouter(tags=["auth"])


@router.post("/auth/guest", response_model=GuestOut, status_code=status.HTTP_201_CREATED)
async def create_guest(body: GuestIn, session: SessionDep) -> GuestOut:
    """One-tap sign-in: a display name in, an access token out. The token is shown only once."""
    token = new_token()
    user = User(name=body.name, token_hash=hash_token(token))
    session.add(user)
    await session.commit()
    return GuestOut(token=token, user=UserOut(id=user.id, name=user.name))


@router.get("/me", response_model=UserOut)
async def read_me(user: UserDep) -> UserOut:
    return UserOut(id=user.id, name=user.name)


@router.patch("/me", response_model=UserOut)
async def update_me(body: MeUpdate, user: UserDep, session: SessionDep) -> UserOut:
    user.name = body.name
    await session.commit()
    return UserOut(id=user.id, name=user.name)


@router.put("/me/push-token", status_code=status.HTTP_204_NO_CONTENT)
async def save_push_token(body: PushTokenIn, user: UserDep, session: SessionDep) -> Response:
    user.push_token = body.push_token
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
