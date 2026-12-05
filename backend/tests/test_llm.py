import asyncio
from types import SimpleNamespace

from pydantic import BaseModel

from app import llm
from app.config import Settings


class Place(BaseModel):
    place_name: str | None
    confidence: float


def settings(**overrides) -> Settings:
    values = {"network_enabled": True, "gemini_api_key": "key", "gemini_model": "some-model"} | overrides
    return Settings(**values)


def test_without_key_or_model_or_network_nothing_is_called(monkeypatch):
    async def boom(*args, **kwargs):
        raise AssertionError("the LLM must not be called")

    monkeypatch.setattr(llm, "_generate", boom)
    for disabled in ({"gemini_api_key": None}, {"gemini_model": None}, {"network_enabled": False}):
        assert asyncio.run(llm.generate_json(settings(**disabled), "p", Place)) is None
        assert asyncio.run(llm.generate_text(settings(**disabled), "p")) is None


def test_json_is_validated_against_the_schema(monkeypatch):
    async def fake(_settings, _prompt, config):
        assert config["response_schema"] is Place
        return SimpleNamespace(parsed=None, text='{"place_name": "Am Hof", "confidence": 0.8}')

    monkeypatch.setattr(llm, "_generate", fake)
    assert asyncio.run(llm.generate_json(settings(), "p", Place)) == Place(place_name="Am Hof", confidence=0.8)


def test_invalid_json_or_errors_fall_back_to_none(monkeypatch):
    async def bad_json(*_args):
        return SimpleNamespace(parsed=None, text='{"place_name": 3}')

    async def failing(*_args):
        raise TimeoutError

    monkeypatch.setattr(llm, "_generate", bad_json)
    assert asyncio.run(llm.generate_json(settings(), "p", Place)) is None
    monkeypatch.setattr(llm, "_generate", failing)
    assert asyncio.run(llm.generate_json(settings(), "p", Place)) is None
    assert asyncio.run(llm.generate_text(settings(), "p")) is None


def test_timeout_defaults_to_20_s_and_a_caller_can_shorten_it(monkeypatch):
    seen = []

    async def fake(_settings, _prompt, config):
        seen.append(config["http_options"])
        return SimpleNamespace(parsed=None, text="ok")

    monkeypatch.setattr(llm, "_generate", fake)
    asyncio.run(llm.generate_text(settings(), "p"))
    asyncio.run(llm.generate_text(settings(), "p", timeout_ms=5_000))
    asyncio.run(llm.generate_json(settings(), "p", Place, timeout_ms=8_000))
    assert seen == [{"timeout": 20_000}, {"timeout": 5_000}, {"timeout": 8_000}]
