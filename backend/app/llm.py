"""Shared LLM access (brief §11).

Gemini through the google-genai SDK when the team sets GEMINI_API_KEY and GEMINI_MODEL; otherwise
(and on any error) these functions return None and the caller uses its rule-based fallback.

Rules for every caller: prompts in English, user-facing text in Romanian; never put an individual
budget or an anonymous voter into a prompt (only aggregates); structured outputs carry a confidence.
"""

import logging
from typing import TypeVar

from pydantic import BaseModel, ValidationError

from .config import Settings

log = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)
TIMEOUT_MS = 20_000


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
        model=settings.gemini_model,
        contents=prompt,
        config=types.GenerateContentConfig(http_options=types.HttpOptions(timeout=TIMEOUT_MS), **config_fields),
    )


async def generate_json(settings: Settings, prompt: str, schema: type[T], *, system: str | None = None) -> T | None:
    """JSON from the model, validated against `schema`. None when not configured or on any failure."""
    if not llm_configured(settings):
        return None
    try:
        response = await _generate(
            settings,
            prompt,
            {"system_instruction": system, "response_mime_type": "application/json", "response_schema": schema},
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
    settings: Settings, prompt: str, *, system: str | None = None, max_output_tokens: int = 2048
) -> str | None:
    """Plain text from the model. None when not configured, empty, or on any failure.
    The model's thinking counts against max_output_tokens: keep it well above the answer's length."""
    if not llm_configured(settings):
        return None
    try:
        response = await _generate(
            settings, prompt, {"system_instruction": system, "max_output_tokens": max_output_tokens}
        )
        text = (response.text or "").strip()
        return text or None
    except Exception:  # noqa: BLE001 - the caller falls back
        log.exception("LLM call failed")
    return None
