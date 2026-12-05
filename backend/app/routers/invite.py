"""The page behind an invite link: opens the app on the join screen, or shows the code to type."""

from html import escape

from fastapi import APIRouter, Request
from fastapi.responses import HTMLResponse
from sqlalchemy import select

from ..db import SessionDep
from ..models import Trip

router = APIRouter()

PAGE = """<!doctype html>
<html lang="ro"><head><meta charset="utf-8">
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


def _page(title: str, body: str, status_code: int = 200) -> HTMLResponse:
    return HTMLResponse(PAGE.format(title=title, body=body), status_code=status_code)


@router.get("/j/{code}", response_class=HTMLResponse, include_in_schema=False)
async def invite_page(code: str, request: Request, session: SessionDep) -> HTMLResponse:
    code = code.strip().upper()
    trip = await session.scalar(select(Trip).where(Trip.invite_code == code))
    if trip is None:
        return _page(
            "Invitație expirată",
            "<h1>Invitația nu mai e valabilă</h1><p class='muted'>Cere-i organizatorului un link nou.</p>",
            status_code=404,
        )

    app_link = f"{request.app.state.settings.app_scheme}://join/{code}"
    dates = f"{trip.start_date:%d.%m} – {trip.end_date:%d.%m.%Y}"
    body = f"""
      <p class="muted">Ai fost invitat în excursia</p>
      <h1>{escape(trip.name)}</h1>
      <p class="muted">{escape(trip.destination)} · {dates}</p>
      <a class="button" href="{escape(app_link)}">Deschide în aplicație</a>
      <p class="muted">Sau deschide aplicația și scrie codul:</p>
      <p class="code">{escape(code)}</p>"""
    return _page(f"Invitație: {escape(trip.name)}", body)
