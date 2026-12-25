from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "development"
    database_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/theia"
    jwt_secret: str = "change-me-in-production"
    cors_origins: str = "http://localhost:8081,exp://127.0.0.1:8081"

    # Sarvam AI (backend only — never expose to /mobile)
    sarvam_api_key: str = ""
    sarvam_base_url: str = "https://api.sarvam.ai/v2"
    prism_ask_threshold: float = 0.72

    # OpenTelemetry / Arize Phoenix
    phoenix_collector_endpoint: str = "http://localhost:6006/v1/traces"
    otel_service_name: str = "theia-backend"

    # External book metadata
    books_user_agent: str = "TheiaBookCompanion/1.0 (hackathon@example.com)"
    google_books_api_key: str = ""

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
