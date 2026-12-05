"""Shared LLM access (brief §11).

Gemini through the google-genai SDK when the team sets GEMINI_API_KEY and GEMINI_MODEL; otherwise
(and on any error) these functions return None and the caller uses its rule-based fallback.

Rules for every caller: prompts in English, user-facing text in Romanian; never put an individual
budget or an anonymous voter into a prompt (only aggregates); structured outputs carry a confidence.
"""

import asyncio
import logging
from typing import TypeVar

from pydantic import BaseModel, ValidationError

from .config import Settings

log = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)
TIMEOUT_MS = 20_000  # the default; a caller someone waits on (suggestions) passes a shorter one


def llm_configured(settings: Settings) -> bool:
    return bool(settings.network_enabled and settings.gemini_api_key and settings.gemini_model)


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
    """_generate with the HTTP timeout set, and a hard limit on top in case the SDK retries or hangs."""
    config_fields = config_fields | {"http_options": {"timeout": timeout_ms}}
    return await asyncio.wait_for(_generate(settings, prompt, config_fields), timeout=timeout_ms / 1000 + 1)


async def generate_json(
    settings: Settings, prompt: str, schema: type[T], *, system: str | None = None, timeout_ms: int = TIMEOUT_MS
) -> T | None:
    """JSON from the model, validated against `schema`. None when not configured, on any failure or after
    `timeout_ms`."""
    if not llm_configured(settings):
        return None
    try:
        response = await _generate_within(
            settings,
            prompt,
            {"system_instruction": system, "response_mime_type": "application/json", "response_schema": schema},
            timeout_ms,
        )
        if isinstance(response.parsed, schema):
            return response.parsed
        return schema.model_validate_json(response.text or "")
    except (ValidationError, ValueError) as error:
        log.warning("LLM returned invalid JSON for %s: %s", schema.__name__, error)
    except Exception:  # noqa: BLE001 - network, quota, safety blocks: the caller falls back
        log.exception("LLM call failed")
    return None


async def generate_text(
    settings: Settings,
    prompt: str,
    *,
    system: str | None = None,
    max_output_tokens: int = 2048,
    timeout_ms: int = TIMEOUT_MS,
) -> str | None:
    """Plain text from the model. None when not configured, empty, on any failure or after `timeout_ms`.
    The model's thinking counts against max_output_tokens: keep it well above the answer's length."""
    if not llm_configured(settings):
        return None
    try:
        response = await _generate_within(
            settings, prompt, {"system_instruction": system, "max_output_tokens": max_output_tokens}, timeout_ms
        )
        text = (response.text or "").strip()
        return text or None
    except Exception:  # noqa: BLE001 - the caller falls back
        log.exception("LLM call failed")
    return None
