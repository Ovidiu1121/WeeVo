from fastapi import APIRouter, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import SessionDep
from ..models import User
from ..phone import normalize_phone
from ..schemas import GuestIn, GuestOut, MeOut, MeUpdate, PushTokenIn
from ..security import UserDep, hash_token, new_token

router = APIRouter(tags=["auth"])


async def checked_phone(session: AsyncSession, raw: str | None, own_id: int | None = None) -> str | None:
    """The normalised phone for an account (brief §16.1): 422 invalid_phone, 409 phone_taken. None when not given."""
    if raw is None or not raw.strip():
        return None
    phone = normalize_phone(raw)
    if phone is None:
        raise HTTPException(422, "invalid_phone")
    owner = await session.scalar(select(User.id).where(User.phone == phone))
    if owner is not None and owner != own_id:
        raise HTTPException(status.HTTP_409_CONFLICT, "phone_taken")
    return phone


def me_out(user: User) -> MeOut:
    return MeOut(id=user.id, name=user.name, phone=user.phone)


@router.post("/auth/guest", response_model=GuestOut, status_code=status.HTTP_201_CREATED)
async def create_guest(body: GuestIn, session: SessionDep) -> GuestOut:
    """One-tap sign-in: a display name (and a phone number) in, an access token out. The token is shown only once."""
    phone = await checked_phone(session, body.phone)
    token = new_token()
    user = User(name=body.name, phone=phone, token_hash=hash_token(token))
    session.add(user)
    try:
        await session.commit()
    except IntegrityError:  # the same number registered at the same moment
        await session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "phone_taken") from None
    return GuestOut(token=token, user=me_out(user))


@router.get("/me", response_model=MeOut)
async def read_me(user: UserDep) -> MeOut:
    return me_out(user)


@router.patch("/me", response_model=MeOut)
async def update_me(body: MeUpdate, user: UserDep, session: SessionDep) -> MeOut:
    phone = await checked_phone(session, body.phone, user.id)
    if body.name is not None:
        user.name = body.name
    if phone is not None:
        user.phone = phone
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "phone_taken") from None
    return me_out(user)


@router.put("/me/push-token", status_code=status.HTTP_204_NO_CONTENT)
async def save_push_token(body: PushTokenIn, user: UserDep, session: SessionDep) -> Response:
    user.push_token = body.push_token
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
