"""Configuration manager for JKcode AI."""

from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Typed application settings loaded from environment variables or .env."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    autocoder_env: Literal["development", "staging", "production"] = "development"
    autocoder_host: str = "127.0.0.1"
    autocoder_port: int = Field(default=8000, ge=1024, le=65535)

    # Primary AI Provider (server-side only, never exposed via public API)
    openai_api_key: str = Field(default="", repr=False)
    openai_model: str = Field(default="gpt-4o-mini")
    openai_max_output_tokens: int = Field(default=4096, ge=256, le=32768)
    openai_timeout_seconds: float = Field(default=60.0, ge=5.0, le=300.0)
    openai_max_retries: int = Field(default=2, ge=0, le=5)

    # Persistence
    database_url: str = "sqlite:///./autocoder_pro.db"

    # Workspace & security boundaries
    default_project_dir: str = "./workspaces"
    default_language: str = "python"
    max_autonomous_tasks: int = Field(default=8, ge=1, le=25)
    max_repair_attempts: int = Field(default=2, ge=0, le=5)
    command_execution_mode: Literal["ask", "restricted", "disabled"] = "ask"
    auto_backup: bool = True
    max_file_size_bytes: int = 512_000

    cors_origins: list[str] = Field(
        default_factory=lambda: [
            "http://127.0.0.1:3000",
            "http://localhost:3000",
            "http://127.0.0.1:8000",
            "http://localhost:8000",
        ]
    )

    @field_validator("openai_model")
    @classmethod
    def validate_model_non_empty(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("OPENAI_MODEL must not be empty.")
        return cleaned

    @property
    def workspace_root(self) -> Path:
        root = Path(self.default_project_dir).expanduser().resolve()
        root.mkdir(parents=True, exist_ok=True)
        return root

    @property
    def openai_configured(self) -> bool:
        return bool(
            self.openai_api_key
            and self.openai_api_key.strip()
            and "your_openai_api_key" not in self.openai_api_key
        )

    def resolve_safe_project_path(self, relative_path: str) -> Path:
        """Resolve a user-supplied relative path safely inside workspace_root."""
        if "\x00" in relative_path:
            raise ValueError("Null byte detected in path.")
        candidate = (self.workspace_root / relative_path).resolve()
        root = self.workspace_root
        if candidate != root and not str(candidate).startswith(str(root) + os.sep):
            raise PermissionError(f"Access denied outside workspace root: {relative_path}")
        return candidate

    def public_summary(self) -> dict:
        """Return safe, secret-free configuration for UI and diagnostics."""
        return {
            "env": self.autocoder_env,
            "host": self.autocoder_host,
            "port": self.autocoder_port,
            "ai_provider": "openai",
            "openai_configured": self.openai_configured,
            "openai_model": self.openai_model,
            "openai_max_output_tokens": self.openai_max_output_tokens,
            "default_language": self.default_language,
            "workspace_root": str(self.workspace_root),
            "database_driver": "postgresql" if self.database_url.startswith("postgres") else "sqlite",
            "command_execution_mode": self.command_execution_mode,
            "auto_backup": self.auto_backup,
            "max_autonomous_tasks": self.max_autonomous_tasks,
            "max_repair_attempts": self.max_repair_attempts,
        }


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()


def reload_settings() -> Settings:
    get_settings.cache_clear()
    return get_settings()
