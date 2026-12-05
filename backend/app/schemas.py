from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, StringConstraints, model_validator

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
Role = Literal["owner", "member"]


class GuestIn(BaseModel):
    name: Name


class UserOut(BaseModel):
    id: int
    name: str


class GuestOut(BaseModel):
    token: str
    user: UserOut


class MeUpdate(BaseModel):
    name: Name


class PushTokenIn(BaseModel):
    push_token: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class TripIn(BaseModel):
    name: ShortText
    destination: ShortText
    start_date: date
    end_date: date

    @model_validator(mode="after")
    def dates_in_order(self) -> "TripIn":
        if self.end_date < self.start_date:
            raise ValueError("end_date is before start_date")
        return self


class JoinIn(BaseModel):
    invite_code: Annotated[str, StringConstraints(strip_whitespace=True, to_upper=True, min_length=4, max_length=16)]


class MemberOut(BaseModel):
    id: int
    name: str
    role: Role


class TripSummary(BaseModel):
    id: int
    name: str
    destination: str
    start_date: date
    end_date: date
    currency: str
    member_count: int
    role: Role


class TripDetail(TripSummary):
    invite_code: str
    invite_url: str
    members: list[MemberOut]
