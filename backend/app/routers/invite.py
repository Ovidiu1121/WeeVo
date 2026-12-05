"""The page behind an invite link: opens the app on the join screen, or shows the code to type."""

from datetime import date
from html import escape

from fastapi import APIRouter, Request
from fastapi.responses import HTMLResponse
from sqlalchemy import select

from ..db import SessionDep
from ..models import Trip

router = APIRouter()

PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<style>
  body {{ margin: 0; font-family: system-ui, sans-serif; background: #F6F5ED; color: #182E28; }}
  main {{ max-width: 26rem; margin: 0 auto; padding: 3rem 1.25rem; }}
  h1 {{ font-family: Georgia, serif; font-size: 1.9rem; margin: 0 0 .5rem; }}
  .muted {{ color: #4C6257; }}
  .button {{ display: block; text-align: center; background: #182E28; color: #F6F5ED; text-decoration: none;
             font-weight: 700; padding: 1rem; border-radius: 2rem; margin: 2rem 0 1.5rem; }}
  .code {{ font-size: 2rem; font-weight: 700; letter-spacing: .3rem; background: #D3EE95; border-radius: .75rem;
           padding: .75rem; text-align: center; }}
</style></head>
<body><main>{body}</main></body></html>"""


def _date_range(start: date, end: date) -> str:
    """"19–22 Dec 2026", "28 Nov – 2 Dec 2026", "30 Dec 2026 – 2 Jan 2027"."""
    if start.year != end.year:
        return f"{start.day} {start:%b} {start.year} – {end.day} {end:%b} {end.year}"
    if start.month != end.month:
        return f"{start.day} {start:%b} – {end.day} {end:%b} {end.year}"
    if start.day == end.day:
        return f"{end.day} {end:%b} {end.year}"
    return f"{start.day}–{end.day} {end:%b} {end.year}"


def _page(title: str, body: str, status_code: int = 200) -> HTMLResponse:
    return HTMLResponse(PAGE.format(title=title, body=body), status_code=status_code)


@router.get("/j/{code}", response_class=HTMLResponse, include_in_schema=False)
async def invite_page(code: str, request: Request, session: SessionDep) -> HTMLResponse:
    code = code.strip().upper()
    trip = await session.scalar(select(Trip).where(Trip.invite_code == code))
    if trip is None:
        return _page(
            "Invitation expired",
            "<h1>This invitation is no longer valid</h1><p class='muted'>Ask the organizer for a new link.</p>",
            status_code=404,
        )

    app_link = f"{request.app.state.settings.app_scheme}://join/{code}"
    dates = f"{_date_range(trip.start_date, trip.end_date)}"
    body = f"""
      <p class="muted">You are invited to the trip</p>
      <h1>{escape(trip.name)}</h1>
      <p class="muted">{escape(trip.destination)} · {dates}</p>
      <a class="button" href="{escape(app_link)}">Open in the app</a>
      <p class="muted">Or open the app and enter the code:</p>
      <p class="code">{escape(code)}</p>"""
    return _page(f"Invitation: {escape(trip.name)}", body)
