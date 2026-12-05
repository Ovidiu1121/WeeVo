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


@lru_cache
def get_settings() -> Settings:
    return Settings()
