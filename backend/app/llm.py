"""Shared LLM access (brief §11).

Gemini through the google-genai SDK when the team sets GEMINI_API_KEY (the model comes from GEMINI_MODEL).
A call tries the main model, then each of GEMINI_FALLBACK_MODELS, all within the caller's time budget. A model
that answers "quota exhausted" (429) or "not available" (403/404) is skipped for GEMINI_COOLDOWN_SECONDS, so a
dead free-tier quota costs no time on later calls. When every model fails (or none is configured) these
functions return None and the caller uses its rule-based fallback: the app keeps working without the AI.

Rules for every caller: prompts in English, output text in English; never put an individual budget or an
anonymous voter into a prompt (only aggregates); structured outputs carry a confidence.
"""

import asyncio
import logging
import time
from typing import TypeVar

from pydantic import BaseModel, ValidationError

from .config import Settings

log = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)
TIMEOUT_MS = 20_000  # the default; a caller someone waits on (suggestions) passes a shorter one
MIN_ATTEMPT_MS = 1_500  # below this, another model can't answer in time: give up and use the rules
MIN_SERVER_DEADLINE_MS = 10_000  # Gemini refuses a shorter request deadline (400 INVALID_ARGUMENT)
COOLDOWN_CODES = {403, 404, 429}  # no permission, unknown model, quota exhausted: retrying soon won't help

_cooldown_until: dict[str, float] = {}  # model -> time.monotonic() when it may be tried again


def llm_configured(settings: Settings) -> bool:
    return bool(settings.network_enabled and settings.gemini_api_key and settings.gemini_model)


def model_chain(settings: Settings) -> list[str]:
    """The main model, then the fallbacks, without duplicates or empty names."""
    names = [settings.gemini_model or "", *(settings.gemini_fallback_models or "").split(",")]
    chain: list[str] = []
    for name in (n.strip() for n in names):
        if name and name not in chain:
            chain.append(name)
    return chain


def reset_cooldowns() -> None:
    """Forget every cooldown (tests, or after the team swaps the API key)."""
    _cooldown_until.clear()


def _available(model: str) -> bool:
    return _cooldown_until.get(model, 0.0) <= time.monotonic()


def _error_code(error: Exception) -> int | None:
    code = getattr(error, "code", None) or getattr(error, "status_code", None)
    if isinstance(code, int):
        return code
    return 429 if "RESOURCE_EXHAUSTED" in str(error) else None


async def _generate(settings: Settings, prompt: str, config_fields: dict):
    from google import genai  # imported lazily: tests and keyless runs never load the SDK
    from google.genai import types

    client = genai.Client(api_key=settings.gemini_api_key)
    if settings.gemini_thinking_level:
        thinking = types.ThinkingConfig(thinking_level=settings.gemini_thinking_level)
        config_fields = {"thinking_config": thinking} | config_fields
    return await client.aio.models.generate_content(
        model=settings.gemini_model, contents=prompt, config=types.GenerateContentConfig(**config_fields)
    )


async def _generate_within(settings: Settings, prompt: str, config_fields: dict, timeout_ms: int):
    """_generate with the HTTP timeout set, and a hard limit on top in case the SDK retries or hangs.
    Gemini rejects a request deadline under 10 s (400 "Minimum allowed deadline is 10s"), so the HTTP timeout
    is at least that; our own shorter budget is kept by the asyncio limit."""
    http_timeout = max(timeout_ms, MIN_SERVER_DEADLINE_MS)
    config_fields = config_fields | {"http_options": {"timeout": http_timeout}}
    return await asyncio.wait_for(_generate(settings, prompt, config_fields), timeout=timeout_ms / 1000 + 1)


async def _first_answer(settings: Settings, prompt: str, config_fields: dict, timeout_ms: int, read):
    """Tries each available model of the chain until `read(response)` returns a value. `read` raises
    ValidationError/ValueError on an unusable answer (then the next model gets a chance). None when every
    model failed, is cooling down, or the time budget ran out."""
    deadline = time.monotonic() + timeout_ms / 1000
    first = True
    for model in model_chain(settings):
        if not _available(model):
            continue
        budget_ms = timeout_ms if first else int((deadline - time.monotonic()) * 1000)
        if budget_ms < MIN_ATTEMPT_MS:
            break
        first = False
        try:
            response = await _generate_within(
                settings.model_copy(update={"gemini_model": model}), prompt, config_fields, budget_ms
            )
            value = read(response)
            if value is not None:
                return value
            log.warning("LLM %s gave an empty answer", model)
        except (ValidationError, ValueError) as error:
            log.warning("LLM %s returned an unusable answer: %s", model, error)
        except Exception as error:  # noqa: BLE001 - network, quota, safety blocks: try the next model
            code = _error_code(error)
            if code in COOLDOWN_CODES:
                _cooldown_until[model] = time.monotonic() + settings.gemini_cooldown_seconds
                log.warning("LLM %s unavailable (%s): skipped for %.0f s", model, code, settings.gemini_cooldown_seconds)
            elif isinstance(error, TimeoutError):
                log.warning("LLM %s timed out after %d ms", model, budget_ms)
            else:
                log.exception("LLM %s call failed", model)
    return None


async def generate_json(
    settings: Settings, prompt: str, schema: type[T], *, system: str | None = None, timeout_ms: int = TIMEOUT_MS
) -> T | None:
    """JSON from the model, validated against `schema`. None when not configured, when every model failed
    or after `timeout_ms` in total."""
    if not llm_configured(settings):
        return None

    def read(response) -> T:
        if isinstance(response.parsed, schema):
            return response.parsed
        return schema.model_validate_json(response.text or "")

    config = {"system_instruction": system, "response_mime_type": "application/json", "response_schema": schema}
    return await _first_answer(settings, prompt, config, timeout_ms, read)


async def generate_text(
    settings: Settings,
    prompt: str,
    *,
    system: str | None = None,
    max_output_tokens: int = 2048,
    timeout_ms: int = TIMEOUT_MS,
) -> str | None:
    """Plain text from the model. None when not configured, empty, when every model failed or after
    `timeout_ms` in total. The model's thinking counts against max_output_tokens: keep it well above the
    answer's length."""
    if not llm_configured(settings):
        return None

    def read(response) -> str | None:
        return (response.text or "").strip() or None

    config = {"system_instruction": system, "max_output_tokens": max_output_tokens}
    return await _first_answer(settings, prompt, config, timeout_ms, read)
