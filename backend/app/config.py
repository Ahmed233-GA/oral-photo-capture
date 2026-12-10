from functools import lru_cache
from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables.

    Fails fast at startup if required variables (DATABASE_URL, JWT_SECRET_KEY) are missing.
    """

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    app_name: str = "Oral Photo Capture API"
    environment: str = "development"

    database_url: str = Field(..., min_length=10)
    jwt_secret_key: str = Field(..., min_length=16)
    jwt_algorithm: str = "HS256"
    jwt_issuer: str = "oral-photo-capture"
    jwt_audience: str = "oral-photo-capture-api"
    access_token_expire_minutes: int = Field(default=60, ge=5, le=10080)

    upload_dir: Path = Path("/data/uploads")
    max_upload_mb: int = Field(default=10, ge=1, le=50)
    rate_limit_enabled: bool = True

    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    @field_validator("database_url")
    @classmethod
    def validate_postgres_url(cls, value: str) -> str:
        if not value.startswith(("postgresql://", "postgresql+psycopg://")):
            raise ValueError("DATABASE_URL must be a PostgreSQL connection string")
        return value

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
