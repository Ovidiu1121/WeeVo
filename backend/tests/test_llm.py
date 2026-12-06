import asyncio
from types import SimpleNamespace

import pytest
from pydantic import BaseModel

from app import llm
from app.config import Settings


class Place(BaseModel):
    place_name: str | None
    confidence: float


def settings(**overrides) -> Settings:
    values = {
        "network_enabled": True,
        "gemini_api_key": "key",
        "gemini_model": "some-model",
        "gemini_fallback_models": "",
    } | overrides
    return Settings(**values)


class QuotaExhausted(Exception):
    code = 429


@pytest.fixture(autouse=True)
def no_cooldowns():
    llm.reset_cooldowns()
    yield
    llm.reset_cooldowns()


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


def test_timeout_defaults_to_20_s_and_gemini_gets_at_least_10_s(monkeypatch):
    """Gemini rejects a request deadline under 10 s; a shorter budget is kept by our own asyncio limit."""
    seen = []

    async def fake(_settings, _prompt, config):
        seen.append(config["http_options"])
        return SimpleNamespace(parsed=None, text="ok")

    monkeypatch.setattr(llm, "_generate", fake)
    asyncio.run(llm.generate_text(settings(), "p"))
    asyncio.run(llm.generate_text(settings(), "p", timeout_ms=5_000))
    asyncio.run(llm.generate_json(settings(), "p", Place, timeout_ms=8_000))
    assert seen == [{"timeout": 20_000}, {"timeout": 10_000}, {"timeout": 10_000}]


def test_model_chain_is_the_main_model_then_the_fallbacks_without_duplicates():
    chain = llm.model_chain(settings(gemini_model="a", gemini_fallback_models=" b, a,, c "))
    assert chain == ["a", "b", "c"]


def test_a_failing_model_falls_back_to_the_next_one(monkeypatch):
    calls = []

    async def fake(s, _prompt, _config):
        calls.append(s.gemini_model)
        if s.gemini_model == "main":
            raise RuntimeError("503 overloaded")
        return SimpleNamespace(parsed=None, text='{"place_name": "Prater", "confidence": 0.7}')

    monkeypatch.setattr(llm, "_generate", fake)
    two = settings(gemini_model="main", gemini_fallback_models="backup")
    assert asyncio.run(llm.generate_json(two, "p", Place)) == Place(place_name="Prater", confidence=0.7)
    assert asyncio.run(llm.generate_text(two, "p")) is not None
    assert calls == ["main", "backup", "main", "backup"]  # a plain error doesn't put the model on hold


def test_an_exhausted_quota_skips_that_model_until_the_cooldown_ends(monkeypatch):
    calls = []

    async def fake(s, _prompt, _config):
        calls.append(s.gemini_model)
        if s.gemini_model == "main":
            raise QuotaExhausted("429 RESOURCE_EXHAUSTED")
        return SimpleNamespace(parsed=None, text="hello")

    monkeypatch.setattr(llm, "_generate", fake)
    two = settings(gemini_model="main", gemini_fallback_models="backup")
    assert asyncio.run(llm.generate_text(two, "p")) == "hello"
    assert asyncio.run(llm.generate_text(two, "p")) == "hello"
    assert calls == ["main", "backup", "backup"]

    llm.reset_cooldowns()
    asyncio.run(llm.generate_text(two, "p"))
    assert calls[-2:] == ["main", "backup"]


def test_every_model_exhausted_returns_none_without_calling_again(monkeypatch):
    calls = []

    async def exhausted(s, _prompt, _config):
        calls.append(s.gemini_model)
        raise QuotaExhausted("429")

    monkeypatch.setattr(llm, "_generate", exhausted)
    two = settings(gemini_model="main", gemini_fallback_models="backup")
    assert asyncio.run(llm.generate_json(two, "p", Place)) is None
    assert asyncio.run(llm.generate_json(two, "p", Place)) is None  # the rules answer at once
    assert calls == ["main", "backup"]


def test_an_unusable_answer_tries_the_next_model(monkeypatch):
    async def fake(s, _prompt, _config):
        text = '{"place_name": 3}' if s.gemini_model == "main" else '{"place_name": null, "confidence": 0.2}'
        return SimpleNamespace(parsed=None, text=text)

    monkeypatch.setattr(llm, "_generate", fake)
    two = settings(gemini_model="main", gemini_fallback_models="backup")
    assert asyncio.run(llm.generate_json(two, "p", Place)) == Place(place_name=None, confidence=0.2)


def test_the_fallback_only_gets_the_time_left_of_the_budget(monkeypatch):
    seen = []

    async def slow_main(s, _prompt, config):
        seen.append((s.gemini_model, config["http_options"]["timeout"]))
        if s.gemini_model == "main":
            await asyncio.sleep(10)
        return SimpleNamespace(parsed=None, text="late")

    monkeypatch.setattr(llm, "_generate", slow_main)
    two = settings(gemini_model="main", gemini_fallback_models="backup")
    # 2 s budget: the main model times out (~3 s with the hard limit), nothing is left for the backup.
    assert asyncio.run(llm.generate_text(two, "p", timeout_ms=2_000)) is None
    assert seen == [("main", 10_000)]
