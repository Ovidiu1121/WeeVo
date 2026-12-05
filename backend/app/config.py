from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Read from environment variables or backend/.env."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+asyncpg://postgres@localhost:5432/grouptrip"
    # Address the phones use to reach the backend (the ngrok domain). Used in invite links.
    public_base_url: str = "http://localhost:8000"
    # URL scheme of the mobile app; the invite page opens <scheme>://join/<code>.
    app_scheme: str = "grouptrip"

    # Background jobs (poll deadlines, reminders). Tests turn them off and call the jobs directly.
    scheduler_enabled: bool = True
    scheduler_interval_seconds: float = 5.0
    # Outgoing HTTP calls (TikTok, geocoding, LLM). Tests turn them off.
    network_enabled: bool = True
    # Expo push notifications (reminders). Tests turn them off.
    push_enabled: bool = True
    # LLM (brief §11). Without a key (or a model) the AI falls back to simple rules.
    gemini_api_key: str | None = None
    gemini_model: str | None = "gemini-4-hydrogen"
    # Tried in order when the main model fails (comma-separated). Free-tier quotas are per model, so a second
    # model keeps the AI alive after the first one's daily quota runs out. Empty = no fallback model.
    gemini_fallback_models: str = "gemini-3.5-flash"
    # A model that answered "quota exhausted" or "not available" is skipped this long.
    gemini_cooldown_seconds: float = 900.0
    # Gemini 4 models think before answering. "low" answers in a few seconds and leaves room in the output
    # budget; the model's default sometimes takes 30 s or spends the whole budget thinking. Empty = default.
    gemini_thinking_level: str | None = "low"
    # Prices are shown in lei; euro amounts are converted with this fixed rate.
    eur_to_ron: float = 5.0
    # OpenStreetMap Nominatim asks every client to identify itself (generic name, no personal data).
    nominatim_user_agent: str = "GroupTripHackathon/0.1"


@lru_cache
def get_settings() -> Settings:
    return Settings()
