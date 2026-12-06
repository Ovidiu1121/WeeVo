"""The chat AI assistant (brief §16.2): it reads a new chat message and, when someone proposes a plan,
posts a card that offers to start a poll.

Flow: a cheap rule gate picks the candidate messages; the LLM (6 s budget) judges those; without the LLM, or
when it fails, the rules build the question from the words after the verb. The assistant's message is a
`messages` row with kind "assistant", no user and a payload with the proposed poll. Privacy: the LLM gets only
the message text and the trip's destination.
"""

import logging
import re
from datetime import UTC, datetime, timedelta

from fastapi import FastAPI
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .llm import generate_json, llm_configured
from .models import Message, Poll, Trip

log = logging.getLogger(__name__)

MIN_CONFIDENCE = 0.6
LLM_TIMEOUT_MS = 6_000
DEFAULT_OPTIONS = ["Yes", "No"]
MAX_QUESTION = 200
MAX_PLACE_WORDS = 10

# --- Rule gate ------------------------------------------------------------------------------------------------

_TRIGGER = (
    r"(?:(?:do|would|will)\s+(?:you|u|ya|y'all|yall)\s+(?:wanna|want\s+to)"
    r"|(?:who|anyone|anybody)\s+(?:wanna|wants?\s+to)"
    r"|we\s+(?:wanna|want\s+to|could|should)"
    r"|should\s+we|shall\s+we|let'?s|lets|how\s+about|what\s+about|(?:anyone|anybody|who'?s)\s+up\s+for"
    r"|are\s+(?:you|u)\s+up\s+for)"
)
_VERBS = {
    "go": "Going",
    "visit": "Visiting",
    "see": "Seeing",
    "try": "Trying",
    "book": "Booking",
    "do": "Doing",
    "eat": "Eating",
    "check out": "Checking out",
}
_VERB_FORMS = "|".join(
    [rf"{re.escape(base)}(?:ing)?" for base in _VERBS if base != "go"] + ["go(?:ing)?", "goin"]
)
_GATE = re.compile(rf"\b{_TRIGGER}\s+(?:to\s+|and\s+)?({_VERB_FORMS})\b\s*(?P<rest>[^.?!,;\n]*)", re.IGNORECASE)
_URL = re.compile(r"https?://\S+|www\.\S+", re.IGNORECASE)
_FILLER_END = re.compile(r"\s+(?:guys|then|please|pls|lol|everyone|tho|though)$", re.IGNORECASE)
# Plans that are not group activities worth a vote.
_NOT_A_PLAN = re.compile(r"^(?:to\s+)?(?:sleep|bed|home|back|away|now|there|first|ahead|out)?$", re.IGNORECASE)


def _verb_key(form: str) -> str:
    form = form.lower()
    if form == "goin":
        return "go"
    if form.endswith("ing") and form[:-3] in _VERBS:
        return form[:-3]
    return form


def rule_question(text: str) -> str | None:
    """The poll question the rules build from a proposal message, or None when the message is no proposal.
    "do u wanna go to the Albertina museum?" -> "Going to the Albertina museum?"."""
    cleaned = _URL.sub(" ", text)
    cleaned = " ".join(cleaned.split())
    match = _GATE.search(cleaned)
    if match is None:
        return None
    verb = _verb_key(match.group(1))
    rest = _FILLER_END.sub("", match.group("rest").strip()).strip()
    if _NOT_A_PLAN.match(rest):
        return None
    words = rest.split()
    if len(words) > MAX_PLACE_WORDS:
        return None  # a long statement, not a short plan
    if re.fullmatch(r"(?:it|that|this|them|one|me|you|u|us|the)", rest, re.IGNORECASE):
        return None
    return f"{_VERBS[verb]} {rest}?"


def is_candidate(text: str) -> bool:
    """The cheap gate: only messages that pass reach the LLM."""
    return rule_question(text) is not None


# --- LLM ------------------------------------------------------------------------------------------------------


class LlmProposal(BaseModel):
    is_proposal: bool
    poll_question: str = ""
    place_name: str | None = None
    options: list[str] = Field(default_factory=list)
    confidence: float = 0.0


SYSTEM = (
    "You watch a group chat of friends planning a trip. Decide whether the message proposes a plan or activity "
    "that the group could vote on (go somewhere, visit, eat, book, try something). Questions about the weather, "
    "statements about the past, small talk and personal plans are not proposals. "
    "Answer with JSON only: is_proposal (boolean), poll_question (a short yes/no poll question in English, "
    'like "Going to the Albertina museum?", empty when not a proposal), place_name (the place or activity, or '
    "null), options (the answers, normally Yes and No), confidence (0 to 1)."
)


def _prompt(text: str, destination: str) -> str:
    return f"Trip destination: {destination}\nChat message: {text!r}"


def _clean_question(question: str) -> str | None:
    question = " ".join(question.split()).strip()
    if not question:
        return None
    if not question.endswith("?"):
        question = question.rstrip(".!") + "?"
    return question[:MAX_QUESTION]


def _clean_options(options: list[str]) -> list[str]:
    cleaned: list[str] = []
    for option in options:
        label = " ".join(option.split())[:120]
        if label and label.lower() not in {c.lower() for c in cleaned}:
            cleaned.append(label)
    return cleaned if 2 <= len(cleaned) <= 5 else list(DEFAULT_OPTIONS)


async def propose(settings, text: str, destination: str) -> tuple[str, list[str]] | None:
    """(question, options) for a message that proposes a plan, or None. The LLM decides when it answers;
    otherwise the rules do."""
    fallback = rule_question(text)
    if fallback is None:
        return None
    if llm_configured(settings):
        answer = await generate_json(
            settings, _prompt(text, destination), LlmProposal, system=SYSTEM, timeout_ms=LLM_TIMEOUT_MS
        )
        if answer is not None:
            if not answer.is_proposal or answer.confidence < MIN_CONFIDENCE:
                return None
            question = _clean_question(answer.poll_question)
            if question is not None:
                return question, _clean_options(answer.options)
    return _clean_question(fallback), list(DEFAULT_OPTIONS)


# --- Posting --------------------------------------------------------------------------------------------------


def proposal_text(question: str) -> str:
    return f'Sounds like something to vote on. Start a poll: "{question}"'


async def already_asked(session: AsyncSession, trip_id: int, question: str) -> bool:
    """An open poll or an open proposal with the same question (case-insensitive)."""
    key = question.casefold()
    open_poll = await session.scalar(
        select(Poll.id).where(Poll.trip_id == trip_id, Poll.status == "open", func.lower(Poll.question) == key).limit(1)
    )
    if open_poll is not None:
        return True
    payloads = await session.scalars(
        select(Message.payload).where(
            Message.trip_id == trip_id, Message.kind == "assistant", Message.payload["status"].astext == "open"
        )
    )
    return any(str((p or {}).get("question", "")).casefold() == key for p in payloads)


async def react_to_message(app: FastAPI, *, trip_id: int, message_id: int, text: str) -> int | None:
    """Background task after a user's message is saved and broadcast. Posts the assistant's proposal when the
    message proposes a plan and returns its message id; never raises."""
    try:
        if rule_question(text) is None:
            return None  # most messages (and bare TikTok links): no database work at all
        async with app.state.sessionmaker() as session:
            trip = await session.get(Trip, trip_id)
            source = await session.get(Message, message_id)
            if trip is None or source is None or source.kind != "user" or source.trip_id != trip_id:
                return None
            destination = trip.destination
        proposal = await propose(app.state.settings, text, destination)
        if proposal is None:
            return None
        question, options = proposal
        async with app.state.sessionmaker() as session:
            if await already_asked(session, trip_id, question):
                return None
            message = Message(
                trip_id=trip_id,
                user_id=None,
                kind="assistant",
                text=proposal_text(question),
                payload={"action": "poll", "question": question, "options": options, "status": "open", "poll_id": None},
            )
            session.add(message)
            await session.commit()
            from .routers.chat import assistant_message_out  # late: the router imports this module

            out = assistant_message_out(message)
        await app.state.hub.broadcast(
            trip_id, {"type": "message_created", "trip_id": trip_id, "message": out.model_dump(mode="json")}
        )
        return out.id
    except Exception:  # noqa: BLE001 - runs after the response: log, never raise
        log.exception("The chat assistant failed on a message in trip %s", trip_id)
        return None


def deadline_after_accept(now: datetime | None = None) -> datetime:
    return (now or datetime.now(UTC)) + timedelta(hours=24)
