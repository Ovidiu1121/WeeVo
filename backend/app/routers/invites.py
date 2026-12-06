"""Invites by phone number (brief §16.1)."""

from fastapi import APIRouter, HTTPException, Request, Response, status
from sqlalchemy import select

from ..db import SessionDep
from ..models import Trip, TripInvite, TripMember, User
from ..phone import normalize_phone
from ..push import send_push
from ..schemas import InviteIn, InviteOut, InviteTrip, PendingInvite, TripDetail, UserOut
from ..security import UserDep
from .trips import join_as_member, require_member

router = APIRouter(tags=["invites"])


@router.post("/trips/{trip_id}/invites", response_model=InviteOut)
async def invite_by_phone(
    trip_id: int, body: InviteIn, request: Request, response: Response, session: SessionDep, user: UserDep
) -> InviteOut:
    """201 for a new invite, 200 for the same phone again (a declined invite becomes pending again)."""
    inviter_id, inviter_name = user.id, user.name
    await require_member(session, trip_id, inviter_id)
    phone = normalize_phone(body.phone)
    if phone is None:
        raise HTTPException(422, "invalid_phone")
    trip = await session.get(Trip, trip_id)
    assert trip is not None  # membership implies the trip exists
    trip_name = trip.name
    invite_url = f"{request.app.state.settings.public_base_url.rstrip('/')}/j/{trip.invite_code}"

    invitee = await session.scalar(select(User).where(User.phone == phone))
    if invitee is not None and await session.get(TripMember, (trip_id, invitee.id)) is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "already_member")
    push_token = invitee.push_token if invitee is not None else None

    invite = await session.scalar(select(TripInvite).where(TripInvite.trip_id == trip_id, TripInvite.phone == phone))
    if invite is None:
        invite = TripInvite(trip_id=trip_id, phone=phone, invited_by=inviter_id)
        session.add(invite)
        response.status_code = status.HTTP_201_CREATED
    else:
        invite.status = "pending"
    await session.commit()

    if push_token:
        await send_push(
            request.app.state.settings,
            [push_token],
            title="Trip invite",
            body=f"{inviter_name} invited you to {trip_name}",
            data={"type": "trip_invite", "invite_id": invite.id},
        )
    return InviteOut(id=invite.id, status=invite.status, registered=invitee is not None, invite_url=invite_url)


@router.get("/me/invites", response_model=list[PendingInvite])
async def my_invites(session: SessionDep, user: UserDep) -> list[PendingInvite]:
    if user.phone is None:
        return []
    rows = (
        await session.execute(
            select(TripInvite, Trip, User)
            .join(Trip, Trip.id == TripInvite.trip_id)
            .join(User, User.id == TripInvite.invited_by)
            .where(
                TripInvite.phone == user.phone,
                TripInvite.status == "pending",
                # Already in the trip (e.g. joined with the code): nothing left to accept.
                ~select(TripMember.user_id)
                .where(TripMember.trip_id == TripInvite.trip_id, TripMember.user_id == user.id)
                .exists(),
            )
            .order_by(TripInvite.created_at.desc(), TripInvite.id.desc())
        )
    ).all()
    return [
        PendingInvite(
            id=invite.id,
            trip=InviteTrip(
                id=trip.id,
                name=trip.name,
                destination=trip.destination,
                start_date=trip.start_date,
                end_date=trip.end_date,
            ),
            invited_by=UserOut(id=inviter.id, name=inviter.name),
            created_at=invite.created_at,
        )
        for invite, trip, inviter in rows
    ]


async def _my_invite(session: SessionDep, user: User, invite_id: int) -> TripInvite:
    """The invite for the caller's own phone; anyone else gets 404, so ids reveal nothing."""
    invite = await session.get(TripInvite, invite_id)
    if invite is None or user.phone is None or invite.phone != user.phone:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "invite_not_found")
    return invite


@router.post("/invites/{invite_id}/accept", response_model=TripDetail)
async def accept_invite(invite_id: int, request: Request, session: SessionDep, user: UserDep) -> TripDetail:
    user_id, user_name = user.id, user.name
    invite = await _my_invite(session, user, invite_id)
    if invite.status == "declined":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "invite_not_found")
    trip = await session.get(Trip, invite.trip_id)
    assert trip is not None  # the invite cascades with its trip
    invite.status = "accepted"
    await session.commit()
    return await join_as_member(request, session, trip, user_id, user_name)


@router.post("/invites/{invite_id}/decline", status_code=status.HTTP_204_NO_CONTENT)
async def decline_invite(invite_id: int, session: SessionDep, user: UserDep) -> Response:
    invite = await _my_invite(session, user, invite_id)
    if invite.status == "pending":
        invite.status = "declined"
        await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
