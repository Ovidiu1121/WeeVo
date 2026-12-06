import secrets

from fastapi import APIRouter, HTTPException, Request, Response, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..balances import ZERO, net_balances
from ..db import SessionDep
from ..models import Budget, Trip, TripMember, User
from ..schemas import JoinIn, MemberOut, TripDetail, TripIn, TripSummary
from ..security import UserDep

router = APIRouter(tags=["trips"])

# No 0/O and 1/I/L, so a code read aloud or typed by hand can't be mixed up.
INVITE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


def new_invite_code() -> str:
    return "".join(secrets.choice(INVITE_ALPHABET) for _ in range(6))


async def require_member(session: AsyncSession, trip_id: int, user_id: int) -> TripMember:
    """The caller's membership. Non-members get 404, so trip ids reveal nothing."""
    member = await session.get(TripMember, (trip_id, user_id))
    if member is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "trip_not_found")
    return member


async def trip_detail(request: Request, session: AsyncSession, trip: Trip, role: str) -> TripDetail:
    rows = (
        await session.execute(
            select(User.id, User.name, TripMember.role)
            .join(TripMember, TripMember.user_id == User.id)
            .where(TripMember.trip_id == trip.id)
            .order_by(TripMember.created_at, User.id)
        )
    ).all()
    base_url = request.app.state.settings.public_base_url.rstrip("/")
    return TripDetail(
        id=trip.id,
        name=trip.name,
        destination=trip.destination,
        start_date=trip.start_date,
        end_date=trip.end_date,
        currency=trip.currency,
        member_count=len(rows),
        role=role,
        invite_code=trip.invite_code,
        invite_url=f"{base_url}/j/{trip.invite_code}",
        members=[MemberOut(id=row.id, name=row.name, role=row.role) for row in rows],
    )


@router.post("/trips", response_model=TripDetail, status_code=status.HTTP_201_CREATED)
async def create_trip(body: TripIn, request: Request, session: SessionDep, user: UserDep) -> TripDetail:
    user_id = user.id  # read before a possible rollback expires the object
    for _ in range(5):  # retry on the (unlikely) invite code collision
        trip = Trip(
            name=body.name,
            destination=body.destination,
            start_date=body.start_date,
            end_date=body.end_date,
            invite_code=new_invite_code(),
            created_by=user_id,
        )
        session.add(trip)
        try:
            await session.flush()
        except IntegrityError:
            await session.rollback()
            continue
        session.add(TripMember(trip_id=trip.id, user_id=user_id, role="owner"))
        await session.commit()
        return await trip_detail(request, session, trip, "owner")
    raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "invite_code_collision")


async def join_as_member(request: Request, session: AsyncSession, trip: Trip, user_id: int, user_name: str) -> TripDetail:
    """Adds the user to the trip as a member and tells the open apps; joining again changes nothing.
    Shared by /trips/join and accepting an invite by phone."""
    member = await session.get(TripMember, (trip.id, user_id))
    if member is not None:  # already in: joining again changes nothing
        return await trip_detail(request, session, trip, member.role)

    session.add(TripMember(trip_id=trip.id, user_id=user_id, role="member"))
    await session.commit()
    detail = await trip_detail(request, session, trip, "member")
    await request.app.state.hub.broadcast(
        trip.id,
        {"type": "member_joined", "trip_id": trip.id, "member_count": detail.member_count, "name": user_name},
    )
    return detail


@router.post("/trips/join", response_model=TripDetail)
async def join_trip(body: JoinIn, request: Request, session: SessionDep, user: UserDep) -> TripDetail:
    user_id, user_name = user.id, user.name
    trip = await session.scalar(select(Trip).where(Trip.invite_code == body.invite_code.replace(" ", "")))
    if trip is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "invite_code_not_found")
    return await join_as_member(request, session, trip, user_id, user_name)


@router.get("/trips", response_model=list[TripSummary])
async def list_my_trips(session: SessionDep, user: UserDep) -> list[TripSummary]:
    counts = (
        select(TripMember.trip_id, func.count().label("member_count")).group_by(TripMember.trip_id).subquery()
    )
    rows = (
        await session.execute(
            select(Trip, TripMember.role, counts.c.member_count)
            .join(TripMember, TripMember.trip_id == Trip.id)
            .join(counts, counts.c.trip_id == Trip.id)
            .where(TripMember.user_id == user.id)
            .order_by(Trip.start_date, Trip.id)
        )
    ).all()
    return [
        TripSummary(
            id=trip.id,
            name=trip.name,
            destination=trip.destination,
            start_date=trip.start_date,
            end_date=trip.end_date,
            currency=trip.currency,
            member_count=member_count,
            role=role,
        )
        for trip, role, member_count in rows
    ]


@router.get("/trips/{trip_id}", response_model=TripDetail)
async def read_trip(trip_id: int, request: Request, session: SessionDep, user: UserDep) -> TripDetail:
    member = await require_member(session, trip_id, user.id)
    trip = await session.get(Trip, trip_id)
    assert trip is not None  # membership implies the trip exists
    return await trip_detail(request, session, trip, member.role)


@router.post("/trips/{trip_id}/leave", status_code=status.HTTP_204_NO_CONTENT)
async def leave_trip(trip_id: int, request: Request, session: SessionDep, user: UserDep) -> Response:
    """Leaves the trip. 409 settle_expenses_first while the leaver owes or is owed money (the balances must
    keep adding up). Their private budget goes with them; chat messages, votes and expenses already settled
    stay. When the owner leaves, the member who joined first becomes the owner."""
    user_id = user.id
    member = await require_member(session, trip_id, user_id)
    balances = await net_balances(session, trip_id, request.app.state.settings.eur_to_ron)
    if balances.get(user_id, ZERO) != ZERO:
        raise HTTPException(status.HTTP_409_CONFLICT, "settle_expenses_first")
    was_owner = member.role == "owner"
    budget = await session.get(Budget, (trip_id, user_id))
    if budget is not None:
        await session.delete(budget)
    await session.delete(member)
    await session.flush()
    if was_owner:
        heir = await session.scalar(
            select(TripMember).where(TripMember.trip_id == trip_id).order_by(TripMember.created_at, TripMember.user_id)
        )
        if heir is not None:
            heir.role = "owner"
    member_count = await session.scalar(select(func.count()).select_from(TripMember).where(TripMember.trip_id == trip_id)) or 0
    await session.commit()
    await request.app.state.hub.broadcast(
        trip_id, {"type": "member_left", "trip_id": trip_id, "member_count": member_count}
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
