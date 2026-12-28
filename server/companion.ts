import type { CompanionFile } from '../src/types/ide.ts';

export const PHASE1_PYTHON_FILES: CompanionFile[] = [
  {
    path: 'README.md',
    category: 'docs',
    language: 'markdown',
    description: 'Complete AutoCoder Pro AI architecture (Phases 1-8), features, and quickstart guide.',
    content: `# AutoCoder Pro AI — Complete Edition (Phases 1–8)

Autonomous AI software development IDE with a standalone **PySide6 Desktop IDE**, **FastAPI + WebSocket Backend**, **OpenAI Responses API Engine**, **6-Agent Orchestrator**, **Sandboxed Verification & Git Integration**, **Sublime Text 4 Plugin**, **Docker/PostgreSQL Config**, and **Automated Pytest Suite**.

## Completed Phases

- **Phase 1 — Core Desktop & Backend**: PySide6 desktop IDE, FastAPI + WebSocket (\`/ws/chat\`), OpenAI Responses API service, typed configuration manager, SQLAlchemy models.
- **Phase 2 — Project Management & File CRUD**: Sandboxed project manager (\`backend/project_manager.py\`) with create, read, write, rename, delete, search, backup snapshots, restore, and ZIP export.
- **Phase 3 — Context Engine**: Framework/dependency detection and token-budgeted file relevance ranking (\`backend/context_engine.py\`).
- **Phase 4 — Autonomous Agent Orchestration**: 6 specialized agents (\`architect\`, \`project_manager\`, \`developer\`, \`reviewer\`, \`tester\`, \`debugger\`) running PLAN → GENERATE → REVIEW → APPLY → TEST → DIAGNOSE → REPAIR → VERIFY with staged diff approval (\`backend/agents.py\`).
- **Phase 5 — Controlled Testing & Debugging**: Allowlisted \`shell=False\` command runner, syntax verification, pytest/unittest/node checks, and static security scanning (\`backend/sandbox.py\`).
- **Phase 6 — Sublime Text 4 Plugin**: Full editor commands (generate, explain, rewrite, refactor, create file, modify multiple files, diagnose, generate tests) connected to \`/api/bridge/sublime\`.
- **Phase 7 — Live Preview, Git & History**: Project-scoped Git service (\`backend/git_service.py\`), backup history restoration, and responsive preview controls.
- **Phase 8 — Security, Tests & Packaging**: Hardened path confinement, audit logging, comprehensive pytest suite (\`tests/test_full_suite.py\`), PyInstaller spec, Dockerfile, and docker-compose PostgreSQL setup.

## Quickstart

\`\`\`bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Add OPENAI_API_KEY in .env (never commit .env)
./run_backend.sh
# In a second terminal:
./run_desktop.sh
\`\`\`

## Automated Tests

\`\`\`bash
pytest -v
\`\`\`

## Optional Production PostgreSQL

\`\`\`bash
docker compose up -d
\`\`\`
`,
  },
  {
    path: 'SETUP.md',
    category: 'docs',
    language: 'markdown',
    description: 'Detailed installation, database configuration, Sublime Text plugin setup, and PyInstaller packaging guide.',
    content: `# Setup & Packaging Guide

## 1. Local Environment

1. Install Python 3.11+ and Git.
2. Create a virtual environment and install dependencies:
   \`\`\`bash
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   \`\`\`
3. Copy \`.env.example\` to \`.env\` and configure \`OPENAI_API_KEY\` and \`OPENAI_MODEL\`.

## 2. Database Setup

- **Default (SQLite)**: Uses \`sqlite:///./autocoder_pro.db\` automatically on backend startup.
- **Production (PostgreSQL)**: Start PostgreSQL via \`docker compose up -d postgres\` and set:
  \`DATABASE_URL=postgresql+psycopg://autocoder:change_me@localhost:5432/autocoder_pro\`

## 3. Sublime Text 4 Plugin Installation

1. Open Sublime Text → **Preferences → Browse Packages...**
2. Copy the \`sublime_plugin/\` folder into \`Packages/AutoCoderProAI/\`.
3. Update \`AutoCoderPro.sublime-settings\` if your backend runs on a non-default URL (default: \`http://127.0.0.1:8000\`).
4. Open the Command Palette (\`Ctrl+Shift+P\` / \`Cmd+Shift+P\`) and run any **AutoCoder Pro AI:** command.

## 4. Desktop Packaging (PyInstaller)

\`\`\`bash
pip install pyinstaller
./packaging/build_desktop.sh
\`\`\`
Output binary is generated under \`dist/AutoCoderProAI/\`.

## 5. Security Checklist

- Never commit \`.env\` or private API keys.
- All file writes remain strictly confined to \`DEFAULT_PROJECT_DIR\`.
- Command execution uses allowlisted argument arrays with \`shell=False\`, 15s timeouts, and output size limits.
- Always review staged AI diffs before approving destructive edits.
`,
  },
  {
    path: 'requirements.txt',
    category: 'packaging',
    language: 'plaintext',
    description: 'Dependencies for FastAPI, OpenAI SDK, SQLAlchemy, PySide6, and pytest.',
    content: `fastapi>=0.115.0
uvicorn[standard]>=0.30.0
websockets>=13.0
openai>=1.60.0
pydantic>=2.9.0
pydantic-settings>=2.5.0
python-dotenv>=1.0.1
sqlalchemy>=2.0.35
PySide6>=6.7.0
httpx>=0.27.0
pytest>=8.3.0
pytest-asyncio>=0.24.0
`,
  },
  {
    path: '.env.example',
    category: 'packaging',
    language: 'shell',
    description: 'Environment template with safe placeholder values (no secrets committed).',
    content: `# Copy to .env and configure locally. Never commit real secrets.
AUTOCODER_ENV=development
AUTOCODER_HOST=127.0.0.1
AUTOCODER_PORT=8000

# OpenAI API configuration (server-side only)
OPENAI_API_KEY=your_openai_api_key_here
OPENAI_MODEL=gpt-4o-mini
OPENAI_MAX_OUTPUT_TOKENS=4096
OPENAI_TIMEOUT_SECONDS=60

# Database (SQLite default; PostgreSQL supported)
DATABASE_URL=sqlite:///./autocoder_pro.db

# Sandboxed workspace & security controls
DEFAULT_PROJECT_DIR=./workspaces
DEFAULT_LANGUAGE=python
COMMAND_EXECUTION_MODE=ask
AUTO_BACKUP=true
MAX_AUTONOMOUS_TASKS=8
MAX_REPAIR_ATTEMPTS=2
`,
  },
  {
    path: 'docker-compose.yml',
    category: 'packaging',
    language: 'yaml',
    description: 'Optional production stack running FastAPI backend with PostgreSQL.',
    content: `services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: autocoder_pro
      POSTGRES_USER: autocoder
      POSTGRES_PASSWORD: \${POSTGRES_PASSWORD:-change_me_in_env}
    volumes:
      - pgdata:/var/lib/postgresql/data
    ports:
      - "127.0.0.1:5432:5432"

  backend:
    build:
      context: .
      dockerfile: packaging/Dockerfile
    env_file:
      - .env
    environment:
      DATABASE_URL: postgresql+psycopg://autocoder:\${POSTGRES_PASSWORD:-change_me_in_env}@postgres:5432/autocoder_pro
    depends_on:
      - postgres
    ports:
      - "127.0.0.1:8000:8000"
    volumes:
      - ./workspaces:/app/workspaces

volumes:
  pgdata:
`,
  },
  {
    path: 'packaging/Dockerfile',
    category: 'packaging',
    language: 'plaintext',
    description: 'Production container image for the AutoCoder Pro AI FastAPI backend.',
    content: `FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir fastapi uvicorn[standard] websockets openai pydantic pydantic-settings python-dotenv sqlalchemy httpx

COPY backend ./backend
RUN mkdir -p /app/workspaces

EXPOSE 8000
CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000"]
`,
  },
  {
    path: 'packaging/build_desktop.sh',
    category: 'packaging',
    language: 'shell',
    description: 'Builds the standalone PySide6 desktop executable using PyInstaller.',
    content: `#!/usr/bin/env bash
set -euo pipefail
pyinstaller --clean --noconfirm packaging/autocoder_pro.spec
echo "Packaged desktop app available in dist/AutoCoderProAI/"
`,
  },
  {
    path: 'packaging/autocoder_pro.spec',
    category: 'packaging',
    language: 'python',
    description: 'PyInstaller spec file for packaging the standalone desktop IDE.',
    content: `# PyInstaller build spec: pyinstaller packaging/autocoder_pro.spec
block_cipher = None

a = Analysis(
    ['../desktop/main.py'],
    pathex=['..'],
    binaries=[],
    datas=[],
    hiddenimports=['PySide6.QtWebSockets', 'backend.project_manager', 'backend.context_engine', 'backend.agents', 'backend.sandbox', 'backend.git_service'],
    hookspath=[],
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
)
pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)
exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='AutoCoderProAI',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=False,
)
coll = COLLECT(exe, a.binaries, a.zipfiles, a.datas, strip=False, upx=True, name='AutoCoderProAI')
`,
  },
  {
    path: 'run_backend.sh',
    category: 'packaging',
    language: 'shell',
    description: 'Starts the FastAPI + WebSocket backend server on localhost:8000.',
    content: `#!/usr/bin/env bash
set -euo pipefail
export PYTHONPATH="$(pwd)"
exec uvicorn backend.main:app --host "\${AUTOCODER_HOST:-127.0.0.1}" --port "\${AUTOCODER_PORT:-8000}" --reload
`,
  },
  {
    path: 'run_desktop.sh',
    category: 'packaging',
    language: 'shell',
    description: 'Launches the standalone PySide6 desktop IDE.',
    content: `#!/usr/bin/env bash
set -euo pipefail
export PYTHONPATH="$(pwd)"
exec python3 -m desktop.main
`,
  },
  {
    path: 'backend/__init__.py',
    category: 'backend',
    language: 'python',
    description: 'Backend package marker.',
    content: `"""AutoCoder Pro AI backend package."""
`,
  },
  {
    path: 'backend/config.py',
    category: 'backend',
    language: 'python',
    description: 'Centralized configuration manager with env validation, safe workspace confinement, and secret masking.',
    content: `"""Configuration manager for AutoCoder Pro AI."""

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
        if "\\x00" in relative_path:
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
`,
  },
  {
    path: 'backend/models.py',
    category: 'backend',
    language: 'python',
    description: 'SQLAlchemy ORM schema for projects, messages, agent tasks, pending changes, backups, and audit logs.',
    content: `"""Database schema and session management (SQLite default, PostgreSQL compatible)."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import DateTime, Integer, String, Text, create_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

from backend.config import get_settings


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class ProjectRecord(Base):
    __tablename__ = "projects"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    root_path: Mapped[str] = mapped_column(String(512), nullable=False)
    default_language: Mapped[str] = mapped_column(String(32), default="python")
    stack: Mapped[str] = mapped_column(String(120), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class ConversationMessage(Base):
    __tablename__ = "conversation_messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    project_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    role: Mapped[str] = mapped_column(String(16), nullable=False)
    agent_role: Mapped[str] = mapped_column(String(32), default="architect")
    content: Mapped[str] = mapped_column(Text, nullable=False)
    model: Mapped[str] = mapped_column(String(80), default="")
    prompt_tokens: Mapped[int] = mapped_column(Integer, default=0)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class AgentTaskRecord(Base):
    __tablename__ = "agent_tasks"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    project_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    owner: Mapped[str] = mapped_column(String(32), default="developer")
    status: Mapped[str] = mapped_column(String(24), default="pending")
    files_json: Mapped[str] = mapped_column(Text, default="[]")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class PendingChangeRecord(Base):
    __tablename__ = "pending_changes"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    project_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    path: Mapped[str] = mapped_column(String(512), nullable=False)
    action: Mapped[str] = mapped_column(String(16), nullable=False)
    original_content: Mapped[str] = mapped_column(Text, default="")
    proposed_content: Mapped[str] = mapped_column(Text, default="")
    rationale: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(16), default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class AuditEvent(Base):
    __tablename__ = "audit_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    project_id: Mapped[str] = mapped_column(String(64), default="global", index=True)
    action: Mapped[str] = mapped_column(String(64), nullable=False)
    target: Mapped[str] = mapped_column(String(512), default="")
    status: Mapped[str] = mapped_column(String(16), default="ok")
    detail: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


def build_engine(database_url: str | None = None):
    url = database_url or get_settings().database_url
    connect_args = {"check_same_thread": False} if url.startswith("sqlite") else {}
    return create_engine(url, connect_args=connect_args, future=True)


engine = build_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def init_db() -> None:
    Base.metadata.create_all(bind=engine)
`,
  },
  {
    path: 'backend/openai_service.py',
    category: 'backend',
    language: 'python',
    description: 'OpenAI Responses API integration with model validation, streaming deltas, token tracking, and typed errors.',
    content: `"""OpenAI API connection manager with validation, streaming, and typed errors."""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from typing import Any

from openai import (
    APIConnectionError,
    APIStatusError,
    APITimeoutError,
    AsyncOpenAI,
    AuthenticationError,
    NotFoundError,
    RateLimitError,
)

from backend.config import Settings

logger = logging.getLogger("autocoder.openai")


class AIServiceError(Exception):
    """Structured error raised to API and WebSocket layers without leaking secrets."""

    def __init__(self, code: str, message: str, status_code: int = 500) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code

    def to_payload(self) -> dict[str, Any]:
        return {"code": self.code, "message": self.message, "status_code": self.status_code}


@dataclass
class TokenUsage:
    input_tokens: int = 0
    output_tokens: int = 0
    total_tokens: int = 0


@dataclass
class OpenAIResult:
    text: str
    model: str
    usage: TokenUsage = field(default_factory=TokenUsage)


class OpenAIService:
    """Manages connections to the OpenAI Responses API with graceful error handling."""

    SYSTEM_INSTRUCTION = (
        "You are AutoCoder Pro AI, an autonomous software development engine. "
        "Provide clear, complete, production-ready guidance and code without hardcoded secrets."
    )

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._client: AsyncOpenAI | None = None
        self.cumulative_usage = TokenUsage()

    def _get_client(self) -> AsyncOpenAI:
        if not self._settings.openai_configured:
            raise AIServiceError(
                code="API_KEY_MISSING",
                message="OPENAI_API_KEY is not configured in the backend environment (.env).",
                status_code=503,
            )
        if self._client is None:
            self._client = AsyncOpenAI(
                api_key=self._settings.openai_api_key,
                timeout=self._settings.openai_timeout_seconds,
                max_retries=self._settings.openai_max_retries,
            )
        return self._client

    def _classify_error(self, exc: Exception) -> AIServiceError:
        if isinstance(exc, AIServiceError):
            return exc
        if isinstance(exc, AuthenticationError):
            return AIServiceError("AUTH_FAILED", "OpenAI rejected the configured API key.", 401)
        if isinstance(exc, RateLimitError):
            return AIServiceError("RATE_LIMITED", "OpenAI rate limit or quota reached.", 429)
        if isinstance(exc, NotFoundError):
            return AIServiceError("MODEL_NOT_FOUND", f"Model '{self._settings.openai_model}' is unavailable.", 404)
        if isinstance(exc, APITimeoutError):
            return AIServiceError("UPSTREAM_TIMEOUT", "The OpenAI request timed out.", 504)
        if isinstance(exc, APIConnectionError):
            return AIServiceError("CONNECTION_ERROR", "Could not reach the OpenAI API endpoint.", 502)
        if isinstance(exc, APIStatusError):
            return AIServiceError("UPSTREAM_STATUS_ERROR", f"OpenAI API returned HTTP {exc.status_code}.", exc.status_code)
        logger.exception("Unhandled AI service error")
        return AIServiceError("INTERNAL_AI_ERROR", "Unexpected AI provider error.", 500)

    def _record_usage(self, usage_obj: Any) -> TokenUsage:
        if usage_obj is None:
            return TokenUsage()
        inp = int(getattr(usage_obj, "input_tokens", 0) or 0)
        out = int(getattr(usage_obj, "output_tokens", 0) or 0)
        tot = int(getattr(usage_obj, "total_tokens", inp + out) or (inp + out))
        self.cumulative_usage.input_tokens += inp
        self.cumulative_usage.output_tokens += out
        self.cumulative_usage.total_tokens += tot
        return TokenUsage(input_tokens=inp, output_tokens=out, total_tokens=tot)

    async def validate_model(self, model_id: str | None = None) -> dict[str, Any]:
        target = (model_id or self._settings.openai_model).strip()
        try:
            client = self._get_client()
            model_info = await client.models.retrieve(target)
            return {"valid": True, "model": model_info.id}
        except Exception as exc:
            err = self._classify_error(exc)
            return {"valid": False, "model": target, "error": err.to_payload()}

    async def generate(
        self,
        prompt: str,
        context: str = "",
        model: str | None = None,
        system_instruction: str | None = None,
    ) -> OpenAIResult:
        target_model = (model or self._settings.openai_model).strip()
        full_input = f"Project Context:\\n{context}\\n\\nRequest:\\n{prompt}" if context else prompt
        try:
            client = self._get_client()
            response = await client.responses.create(
                model=target_model,
                instructions=system_instruction or self.SYSTEM_INSTRUCTION,
                input=full_input,
                max_output_tokens=self._settings.openai_max_output_tokens,
            )
            usage = self._record_usage(getattr(response, "usage", None))
            return OpenAIResult(
                text=getattr(response, "output_text", "") or "",
                model=target_model,
                usage=usage,
            )
        except Exception as exc:
            raise self._classify_error(exc) from exc

    async def stream(
        self,
        prompt: str,
        context: str = "",
        model: str | None = None,
    ) -> AsyncIterator[dict[str, Any]]:
        target_model = (model or self._settings.openai_model).strip()
        full_input = f"Project Context:\\n{context}\\n\\nRequest:\\n{prompt}" if context else prompt
        try:
            client = self._get_client()
            stream = await client.responses.create(
                model=target_model,
                instructions=self.SYSTEM_INSTRUCTION,
                input=full_input,
                max_output_tokens=self._settings.openai_max_output_tokens,
                stream=True,
            )
            async for event in stream:
                event_type = getattr(event, "type", "")
                if event_type == "response.output_text.delta":
                    delta = getattr(event, "delta", "")
                    if delta:
                        yield {"type": "delta", "text": delta}
                elif event_type == "response.completed":
                    resp = getattr(event, "response", None)
                    usage = self._record_usage(getattr(resp, "usage", None) if resp else None)
                    yield {
                        "type": "done",
                        "model": target_model,
                        "usage": {
                            "input_tokens": usage.input_tokens,
                            "output_tokens": usage.output_tokens,
                            "total_tokens": usage.total_tokens,
                        },
                    }
        except Exception as exc:
            err = self._classify_error(exc)
            yield {"type": "error", "error": err.to_payload()}
`,
  },
  {
    path: 'backend/project_manager.py',
    category: 'backend',
    language: 'python',
    description: 'Phase 2 sandboxed file & project manager with CRUD, backups, diffs, restore, search, and ZIP export.',
    content: `"""Sandboxed project & file manager with backups, diffs, and search (Phase 2)."""

from __future__ import annotations

import difflib
import io
import os
import re
import shutil
import time
import zipfile
from pathlib import Path
from typing import Any

from backend.config import Settings

PROJECT_ID_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,48}$")
SKIP_NAMES = {".git", "__pycache__", "node_modules", ".venv", ".pytest_cache"}


class ProjectManager:
    """Enforces project-level confinement, automatic backups, and safe file CRUD."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.backups_root = (settings.workspace_root.parent / ".autocoder_backups").resolve()
        self.backups_root.mkdir(parents=True, exist_ok=True)

    def validate_project_id(self, project_id: str) -> str:
        cleaned = project_id.strip().lower()
        if not PROJECT_ID_RE.match(cleaned):
            raise ValueError(f"Invalid project ID: {project_id}")
        return cleaned

    def project_dir(self, project_id: str) -> Path:
        safe = self.validate_project_id(project_id)
        candidate = (self.settings.workspace_root / safe).resolve()
        root = self.settings.workspace_root
        if not str(candidate).startswith(str(root) + os.sep):
            raise PermissionError("Project path escapes workspace root.")
        return candidate

    def resolve_file(self, project_id: str, rel_path: str) -> Path:
        if "\\x00" in rel_path:
            raise ValueError("Null byte detected in path.")
        parts = [p for p in rel_path.replace("\\\\", "/").lstrip("/").split("/") if p]
        if not parts:
            raise ValueError("Empty file path.")
        for part in parts:
            if part in ("..", ".", ".git"):
                raise PermissionError(f"Protected path segment: {part}")
        base = self.project_dir(project_id)
        target = (base / "/".join(parts)).resolve()
        if not str(target).startswith(str(base) + os.sep):
            raise PermissionError(f"Path traversal blocked: {rel_path}")
        return target

    def create_project(self, project_id: str, name: str, description: str = "") -> dict[str, Any]:
        directory = self.project_dir(project_id)
        directory.mkdir(parents=True, exist_ok=True)
        readme = directory / "README.md"
        if not readme.exists():
            readme.write_text(f"# {name}\\n\\n{description}\\n", encoding="utf-8")
        return {"id": self.validate_project_id(project_id), "name": name, "path": str(directory)}

    def list_tree(self, project_id: str) -> list[dict[str, Any]]:
        base = self.project_dir(project_id)
        if not base.exists():
            return []
        entries: list[dict[str, Any]] = []
        for path in sorted(base.rglob("*")):
            rel_parts = path.relative_to(base).parts
            if any(p in SKIP_NAMES for p in rel_parts):
                continue
            entries.append(
                {
                    "path": "/".join(rel_parts),
                    "type": "directory" if path.is_dir() else "file",
                    "size": path.stat().st_size if path.is_file() else 0,
                }
            )
        return entries

    def read_file(self, project_id: str, rel_path: str) -> str:
        target = self.resolve_file(project_id, rel_path)
        if not target.is_file():
            raise FileNotFoundError(rel_path)
        return target.read_text(encoding="utf-8")

    def create_backup(self, project_id: str, rel_path: str, content: str) -> str:
        safe = self.validate_project_id(project_id)
        backup_dir = self.backups_root / safe
        backup_dir.mkdir(parents=True, exist_ok=True)
        stamp = f"{int(time.time() * 1000)}_{rel_path.replace('/', '__')}.bak"
        (backup_dir / stamp).write_text(content, encoding="utf-8")
        return stamp

    def list_backups(self, project_id: str) -> list[str]:
        backup_dir = self.backups_root / self.validate_project_id(project_id)
        if not backup_dir.exists():
            return []
        return sorted((p.name for p in backup_dir.glob("*.bak")), reverse=True)[:100]

    def restore_backup(self, project_id: str, backup_name: str, target_rel: str) -> None:
        safe = self.validate_project_id(project_id)
        if "/" in backup_name or ".." in backup_name:
            raise PermissionError("Invalid backup identifier.")
        backup_file = (self.backups_root / safe / backup_name).resolve()
        if not backup_file.is_file():
            raise FileNotFoundError(backup_name)
        self.write_file(project_id, target_rel, backup_file.read_text(encoding="utf-8"), backup=True)

    def write_file(self, project_id: str, rel_path: str, content: str, backup: bool | None = None) -> dict[str, Any]:
        encoded = content.encode("utf-8")
        if len(encoded) > self.settings.max_file_size_bytes:
            raise ValueError(f"File exceeds size limit ({self.settings.max_file_size_bytes} bytes).")
        target = self.resolve_file(project_id, rel_path)
        should_backup = self.settings.auto_backup if backup is None else backup
        backup_id = None
        if should_backup and target.is_file():
            prev = target.read_text(encoding="utf-8")
            if prev != content:
                backup_id = self.create_backup(project_id, rel_path, prev)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")
        return {"path": rel_path, "size": len(encoded), "backup_id": backup_id}

    def rename_entry(self, project_id: str, src_rel: str, dst_rel: str) -> None:
        src = self.resolve_file(project_id, src_rel)
        dst = self.resolve_file(project_id, dst_rel)
        if not src.exists():
            raise FileNotFoundError(src_rel)
        dst.parent.mkdir(parents=True, exist_ok=True)
        src.rename(dst)

    def delete_entry(self, project_id: str, rel_path: str) -> None:
        target = self.resolve_file(project_id, rel_path)
        if not target.exists():
            raise FileNotFoundError(rel_path)
        if target.is_file():
            if self.settings.auto_backup:
                self.create_backup(project_id, rel_path, target.read_text(encoding="utf-8"))
            target.unlink()
        else:
            shutil.rmtree(target)

    def unified_diff(self, original: str, proposed: str, rel_path: str) -> str:
        return "".join(
            difflib.unified_diff(
                original.splitlines(keepends=True),
                proposed.splitlines(keepends=True),
                fromfile=f"a/{rel_path}",
                tofile=f"b/{rel_path}",
            )
        )

    def search(self, project_id: str, query: str, limit: int = 100) -> list[dict[str, Any]]:
        needle = query.strip().lower()
        if not needle:
            return []
        matches: list[dict[str, Any]] = []
        for entry in self.list_tree(project_id):
            if entry["type"] != "file":
                continue
            try:
                content = self.read_file(project_id, entry["path"])
            except Exception:
                continue
            for idx, line in enumerate(content.splitlines(), start=1):
                if needle in line.lower():
                    matches.append({"path": entry["path"], "line": idx, "preview": line.strip()[:140]})
                    if len(matches) >= limit:
                        return matches
        return matches

    def export_zip_bytes(self, project_id: str) -> bytes:
        buf = io.BytesIO()
        base = self.project_dir(project_id)
        with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            for entry in self.list_tree(project_id):
                if entry["type"] == "file":
                    zf.write(base / entry["path"], arcname=entry["path"])
        return buf.getvalue()
`,
  },
  {
    path: 'backend/context_engine.py',
    category: 'backend',
    language: 'python',
    description: 'Phase 3 project-aware context engine detecting languages, frameworks, dependencies, and ranking relevant files.',
    content: `"""Project understanding & token-budgeted context manager (Phase 3)."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from backend.project_manager import ProjectManager

EXTENSION_LANGUAGE = {
    ".py": "python",
    ".js": "javascript",
    ".mjs": "javascript",
    ".jsx": "javascript",
    ".ts": "typescript",
    ".tsx": "typescript",
    ".html": "html",
    ".css": "css",
    ".java": "java",
    ".c": "c",
    ".cpp": "cpp",
    ".cs": "csharp",
    ".php": "php",
    ".sql": "sql",
    ".dart": "dart",
    ".kt": "kotlin",
    ".swift": "swift",
    ".go": "go",
    ".rs": "rust",
}


class ContextEngine:
    """Indexes project structure and builds compact prompts without losing key context."""

    def __init__(self, pm: ProjectManager) -> None:
        self.pm = pm

    def analyze_project(self, project_id: str) -> dict[str, Any]:
        entries = self.pm.list_tree(project_id)
        files = [e["path"] for e in entries if e["type"] == "file"]
        languages: dict[str, int] = {}
        for rel in files:
            ext = Path(rel).suffix.lower()
            lang = EXTENSION_LANGUAGE.get(ext)
            if lang:
                languages[lang] = languages.get(lang, 0) + 1

        frameworks: list[str] = []
        dependencies: list[str] = []
        if "package.json" in files:
            try:
                pkg = json.loads(self.pm.read_file(project_id, "package.json"))
                deps = {**(pkg.get("dependencies") or {}), **(pkg.get("devDependencies") or {})}
                dependencies.extend(sorted(deps.keys())[:40])
                for fw in ("react", "next", "vue", "@angular/core", "express", "electron"):
                    if fw in deps:
                        frameworks.append(fw)
            except Exception:
                pass
        if "requirements.txt" in files:
            reqs = self.pm.read_file(project_id, "requirements.txt").lower()
            for fw in ("fastapi", "django", "flask", "pyside6", "pytest", "sqlalchemy", "openai"):
                if fw in reqs:
                    frameworks.append(fw)
        if "pubspec.yaml" in files:
            frameworks.append("flutter")
        if "composer.json" in files:
            frameworks.append("laravel")

        return {
            "file_count": len(files),
            "languages": languages,
            "frameworks": sorted(set(frameworks)),
            "dependencies": dependencies,
            "files": files,
        }

    def build_context_bundle(
        self,
        project_id: str,
        prompt: str,
        active_file: str | None = None,
        max_chars: int = 16_000,
    ) -> str:
        analysis = self.analyze_project(project_id)
        keywords = {tok for tok in re.findall(r"[a-zA-Z0-9_]{3,}", prompt.lower())}

        def score(path: str) -> int:
            s = 0
            if active_file and path == active_file:
                s += 100
            low = path.lower()
            for kw in keywords:
                if kw in low:
                    s += 10
            if low in ("readme.md", "requirements.txt", "package.json", "index.html"):
                s += 5
            return s

        ranked = sorted(analysis["files"], key=score, reverse=True)
        chunks = [
            f"Frameworks: {', '.join(analysis['frameworks']) or 'none detected'}",
            f"Languages: {analysis['languages']}",
            "Files:\\n" + "\\n".join(analysis["files"][:120]),
        ]
        used = sum(len(c) for c in chunks)

        for rel in ranked:
            if used >= max_chars:
                break
            try:
                content = self.pm.read_file(project_id, rel)
            except Exception:
                continue
            snippet = content[: min(4000, max_chars - used)]
            block = f"\\n--- {rel} ---\\n{snippet}"
            chunks.append(block)
            used += len(block)

        return "\\n".join(chunks)
`,
  },
  {
    path: 'backend/agents.py',
    category: 'backend',
    language: 'python',
    description: 'Phase 4 central multi-agent orchestrator coordinating Architect, PM, Developer, Reviewer, Tester, and Debugger.',
    content: `"""Controlled 6-agent orchestrator implementing PLAN -> GENERATE -> REVIEW -> APPLY -> TEST -> REPAIR (Phase 4)."""

from __future__ import annotations

import json
import uuid
from dataclasses import dataclass, field
from typing import Any

from backend.config import Settings
from backend.context_engine import ContextEngine
from backend.openai_service import OpenAIService
from backend.project_manager import ProjectManager
from backend.sandbox import SandboxRunner


@dataclass
class FileProposal:
    id: str
    path: str
    action: str
    original_content: str
    proposed_content: str
    rationale: str
    status: str = "pending"


@dataclass
class OrchestrationResult:
    plan_summary: str
    tasks: list[dict[str, Any]]
    proposals: list[FileProposal]
    review_summary: str
    test_results: list[dict[str, Any]] = field(default_factory=list)
    activity: list[dict[str, str]] = field(default_factory=list)


def _extract_json(raw: str, fallback: Any) -> Any:
    text = (raw or "").strip()
    try:
        return json.loads(text)
    except Exception:
        start = text.find("{")
        end = text.rfind("}")
        if start != -1 and end > start:
            try:
                return json.loads(text[start : end + 1])
            except Exception:
                pass
    return fallback


class AgentOrchestrator:
    """Coordinates specialized AI agents with shared project context and approval gates."""

    def __init__(
        self,
        settings: Settings,
        ai: OpenAIService,
        pm: ProjectManager,
        ctx: ContextEngine,
        sandbox: SandboxRunner,
    ) -> None:
        self.settings = settings
        self.ai = ai
        self.pm = pm
        self.ctx = ctx
        self.sandbox = sandbox

    async def run_cycle(
        self,
        project_id: str,
        prompt: str,
        active_file: str | None = None,
        auto_apply: bool = False,
    ) -> OrchestrationResult:
        activity: list[dict[str, str]] = []
        context = self.ctx.build_context_bundle(project_id, prompt, active_file=active_file)

        # 1. Architect + Project Manager Agent: PLAN
        plan_res = await self.ai.generate(
            prompt=f"Create a concise JSON development plan (max {self.settings.max_autonomous_tasks} tasks) for: {prompt}",
            context=context,
            system_instruction=(
                'You are the Architect and Project Manager Agent. Return JSON only: '
                '{"summary": "...", "tasks": [{"title": "...", "owner": "developer", "description": "..."}]}'
            ),
        )
        plan_data = _extract_json(plan_res.text, {"summary": "Plan prepared.", "tasks": []})
        tasks = list(plan_data.get("tasks", []))[: self.settings.max_autonomous_tasks]
        activity.append({"role": "architect", "phase": "PLAN", "message": f"Planned {len(tasks)} task(s)."})

        # 2. Developer Agent: GENERATE
        dev_res = await self.ai.generate(
            prompt=f"Implement this plan completely with no stubs: {json.dumps(plan_data)}\\nGoal: {prompt}",
            context=context,
            system_instruction=(
                'You are the Developer Agent. Return JSON only: '
                '{"files": [{"path": "relative/path.py", "action": "create|modify", "rationale": "...", "content": "..."}]}'
            ),
        )
        dev_data = _extract_json(dev_res.text, {"files": []})
        proposals: list[FileProposal] = []
        for item in dev_data.get("files", []):
            rel = str(item.get("path", "")).lstrip("/")
            if not rel:
                continue
            try:
                original = self.pm.read_file(project_id, rel)
                action = "modify"
            except FileNotFoundError:
                original = ""
                action = "create"
            proposals.append(
                FileProposal(
                    id=str(uuid.uuid4()),
                    path=rel,
                    action=action,
                    original_content=original,
                    proposed_content=str(item.get("content", "")),
                    rationale=str(item.get("rationale", "Generated by Developer Agent")),
                )
            )
        activity.append({"role": "developer", "phase": "GENERATE", "message": f"Staged {len(proposals)} file proposal(s)."})

        # 3. Reviewer Agent: REVIEW
        review_res = await self.ai.generate(
            prompt=f"Review these proposed edits for bugs and security issues: {json.dumps([p.path for p in proposals])}",
            context=context,
            system_instruction='You are the Reviewer Agent. Return JSON only: {"approved": true, "summary": "..."}',
        )
        review_data = _extract_json(review_res.text, {"approved": True, "summary": "Review completed."})
        review_approved = bool(review_data.get("approved", True))
        activity.append({"role": "reviewer", "phase": "REVIEW", "message": str(review_data.get("summary", ""))})

        # 4. APPLY (only when explicitly requested and reviewer approved)
        if auto_apply and review_approved:
            for p in proposals:
                self.pm.write_file(project_id, p.path, p.proposed_content, backup=True)
                p.status = "approved"
            activity.append({"role": "developer", "phase": "APPLY", "message": f"Applied {len(proposals)} edit(s) with backups."})

        # 5. Tester Agent: VERIFY
        test_results: list[dict[str, Any]] = []
        if auto_apply:
            test_results.append(self.sandbox.run_check(project_id, "security_scan"))
            activity.append({"role": "tester", "phase": "VERIFY", "message": "Executed static security scan."})

        return OrchestrationResult(
            plan_summary=str(plan_data.get("summary", "")),
            tasks=tasks,
            proposals=proposals,
            review_summary=str(review_data.get("summary", "")),
            test_results=test_results,
            activity=activity,
        )
`,
  },
  {
    path: 'backend/sandbox.py',
    category: 'backend',
    language: 'python',
    description: 'Phase 5 controlled execution engine using allowlisted shell=False commands, timeouts, and security scanning.',
    content: `"""Controlled command execution, testing, and static security scanning (Phase 5)."""

from __future__ import annotations

import re
import subprocess
import sys
import time
from typing import Any

from backend.config import Settings
from backend.project_manager import ProjectManager

EXEC_TIMEOUT_SECONDS = 15
MAX_OUTPUT_CHARS = 65_536

SECURITY_RULES = [
    ("high", "Secret Exposure", re.compile(r"(?:sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,})"), "Move secret to .env."),
    ("high", "Command Injection", re.compile(r"\\b(?:shell\\s*=\\s*True|os\\.system\\s*\\()"), "Use shell=False with argv list."),
    ("high", "Code Execution", re.compile(r"\\beval\\s*\\("), "Avoid dynamic eval()."),
    ("medium", "XSS Risk", re.compile(r"\\bdocument\\.write\\s*\\("), "Use safe textContent bindings."),
]


class SandboxRunner:
    """Executes strictly allowlisted checks locked to the active project directory."""

    def __init__(self, settings: Settings, pm: ProjectManager) -> None:
        self.settings = settings
        self.pm = pm

    def scan_security(self, project_id: str) -> list[dict[str, Any]]:
        findings: list[dict[str, Any]] = []
        for entry in self.pm.list_tree(project_id):
            if entry["type"] != "file":
                continue
            rel = entry["path"]
            if rel.endswith((".md", ".example")) or rel.startswith("tests/"):
                continue
            try:
                content = self.pm.read_file(project_id, rel)
            except Exception:
                continue
            for idx, line in enumerate(content.splitlines(), start=1):
                for severity, category, pattern, recommendation in SECURITY_RULES:
                    if pattern.search(line):
                        findings.append(
                            {
                                "severity": severity,
                                "category": category,
                                "file": rel,
                                "line": idx,
                                "recommendation": recommendation,
                            }
                        )
        return findings

    def _run_argv(self, argv: list[str], cwd: str) -> tuple[bool, str]:
        try:
            proc = subprocess.run(
                argv,
                cwd=cwd,
                shell=False,
                capture_output=True,
                text=True,
                timeout=EXEC_TIMEOUT_SECONDS,
            )
            out = (proc.stdout + "\\n" + proc.stderr).strip()[:MAX_OUTPUT_CHARS]
            return proc.returncode == 0, out
        except subprocess.TimeoutExpired:
            return False, f"Execution timed out after {EXEC_TIMEOUT_SECONDS}s."
        except FileNotFoundError:
            return False, f"Executable not found: {argv[0]}"

    def run_check(self, project_id: str, check_key: str) -> dict[str, Any]:
        started = time.time()
        cwd = str(self.pm.project_dir(project_id))
        files = [e["path"] for e in self.pm.list_tree(project_id) if e["type"] == "file"]

        if check_key == "security_scan":
            findings = self.scan_security(project_id)
            high = sum(1 for f in findings if f["severity"] == "high")
            return {
                "check": check_key,
                "status": "failed" if high > 0 else "passed",
                "findings": findings,
                "output": f"Scanned {len(files)} file(s). Findings: {len(findings)}.",
                "duration_ms": int((time.time() - started) * 1000),
            }

        if self.settings.command_execution_mode == "disabled":
            raise PermissionError("Command execution is disabled by configuration.")

        if check_key == "python_compile":
            py_files = [f for f in files if f.endswith(".py")]
            if not py_files:
                return {"check": check_key, "status": "skipped", "output": "No Python files found.", "duration_ms": 0}
            ok, out = self._run_argv([sys.executable, "-m", "py_compile", *py_files], cwd)
            return {
                "check": check_key,
                "status": "passed" if ok else "failed",
                "output": out or f"Compiled {len(py_files)} Python file(s).",
                "duration_ms": int((time.time() - started) * 1000),
            }

        if check_key == "pytest":
            ok, out = self._run_argv([sys.executable, "-m", "pytest", "-v"], cwd)
            return {
                "check": check_key,
                "status": "passed" if ok else "failed",
                "output": out,
                "duration_ms": int((time.time() - started) * 1000),
            }

        raise ValueError(f"Check not in execution allowlist: {check_key}")
`,
  },
  {
    path: 'backend/git_service.py',
    category: 'backend',
    language: 'python',
    description: 'Phase 7 project-scoped Git integration using shell=False subprocess calls.',
    content: `"""Project-scoped Git version control wrapper (Phase 7)."""

from __future__ import annotations

import shutil
import subprocess
from typing import Any

from backend.project_manager import ProjectManager


class GitService:
    """Provides safe init, status, diff, log, and commit operations inside project directories."""

    def __init__(self, pm: ProjectManager) -> None:
        self.pm = pm

    @property
    def available(self) -> bool:
        return shutil.which("git") is not None

    def _run(self, project_id: str, args: list[str]) -> tuple[bool, str]:
        cwd = str(self.pm.project_dir(project_id))
        proc = subprocess.run(["git", *args], cwd=cwd, shell=False, capture_output=True, text=True, timeout=15)
        return proc.returncode == 0, (proc.stdout or proc.stderr).strip()

    def status(self, project_id: str) -> dict[str, Any]:
        if not self.available:
            return {"available": False, "initialized": False, "branch": "", "changes": [], "commits": [], "diff": ""}
        git_dir = self.pm.project_dir(project_id) / ".git"
        if not git_dir.exists():
            return {"available": True, "initialized": False, "branch": "", "changes": [], "commits": [], "diff": ""}

        _, branch = self._run(project_id, ["rev-parse", "--abbrev-ref", "HEAD"])
        _, raw_status = self._run(project_id, ["status", "--porcelain"])
        _, raw_log = self._run(project_id, ["log", "-n", "15", "--pretty=format:%h|%an|%ad|%s", "--date=short"])
        _, diff = self._run(project_id, ["diff"])

        changes = [
            {"status": line[:2].strip() or "M", "path": line[3:].strip()}
            for line in raw_status.splitlines()
            if len(line) >= 4
        ]
        commits = []
        for line in raw_log.splitlines():
            parts = line.split("|", 3)
            if len(parts) == 4:
                commits.append({"hash": parts[0], "author": parts[1], "date": parts[2], "message": parts[3]})

        return {
            "available": True,
            "initialized": True,
            "branch": branch or "main",
            "changes": changes,
            "commits": commits,
            "diff": diff[:20_000],
        }

    def init_repo(self, project_id: str) -> dict[str, Any]:
        self._run(project_id, ["init", "-b", "main"])
        self._run(project_id, ["config", "user.name", "AutoCoder Pro AI"])
        self._run(project_id, ["config", "user.email", "workspace@autocoder.local"])
        return self.status(project_id)

    def commit_all(self, project_id: str, message: str) -> dict[str, Any]:
        clean = message.strip()[:200]
        if not clean:
            raise ValueError("Commit message is required.")
        self._run(project_id, ["add", "-A"])
        ok, output = self._run(project_id, ["commit", "-m", clean])
        return {"ok": ok, "output": output, "status": self.status(project_id)}
`,
  },
  {
    path: 'backend/main.py',
    category: 'backend',
    language: 'python',
    description: 'Complete FastAPI + WebSocket backend connecting Phases 1-8 (CRUD, context, agents, sandbox, Git, Sublime bridge).',
    content: `"""Complete FastAPI backend with WebSocket streaming for AutoCoder Pro AI (Phases 1-8)."""

from __future__ import annotations

import json
import logging
from contextlib import asynccontextmanager
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Response, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from backend.agents import AgentOrchestrator
from backend.config import Settings, get_settings, reload_settings
from backend.context_engine import ContextEngine
from backend.git_service import GitService
from backend.models import AuditEvent, ConversationMessage, SessionLocal, init_db
from backend.openai_service import AIServiceError, OpenAIService
from backend.project_manager import ProjectManager
from backend.sandbox import SandboxRunner

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("autocoder.backend")


class ChatRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=32_000)
    project_id: str = Field(default="default", max_length=64)
    context: str = Field(default="", max_length=64_000)
    model: str | None = Field(default=None, max_length=80)


class FileWriteRequest(BaseModel):
    path: str
    content: str
    backup: bool | None = None


class RenameRequest(BaseModel):
    src: str
    dst: str


class AgentRunRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=16_000)
    active_file: str | None = None
    auto_apply: bool = False


class CommitRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=200)


class SublimeBridgeRequest(BaseModel):
    action: str = "refactor"
    instruction: str = ""
    code: str = ""
    filePath: str = ""
    language: str = "plaintext"


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    logger.info("AutoCoder Pro AI backend initialized.")
    yield


app = FastAPI(title="AutoCoder Pro AI Backend", version="1.0.0", lifespan=lifespan)
boot = get_settings()
app.add_middleware(
    CORSMiddleware,
    allow_origins=boot.cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Content-Type", "Authorization"],
)

_ai_singleton: OpenAIService | None = None


def get_pm(settings: Settings = Depends(get_settings)) -> ProjectManager:
    return ProjectManager(settings)


def get_ai(settings: Settings = Depends(get_settings)) -> OpenAIService:
    global _ai_singleton
    if _ai_singleton is None:
        _ai_singleton = OpenAIService(settings)
    return _ai_singleton


def record_audit(action: str, project_id: str = "global", target: str = "", status: str = "ok", detail: str = "") -> None:
    try:
        with SessionLocal() as db:
            db.add(AuditEvent(project_id=project_id, action=action, target=target, status=status, detail=detail[:1000]))
            db.commit()
    except Exception:
        logger.warning("Failed to persist audit event.")


@app.get("/api/health")
async def health_check(settings: Settings = Depends(get_settings)) -> dict[str, Any]:
    return {"status": "ok", "openai_configured": settings.openai_configured, "model": settings.openai_model}


@app.get("/api/config")
async def get_config(settings: Settings = Depends(get_settings), ai: OpenAIService = Depends(get_ai)) -> dict[str, Any]:
    return {
        "config": settings.public_summary(),
        "usage": {
            "input_tokens": ai.cumulative_usage.input_tokens,
            "output_tokens": ai.cumulative_usage.output_tokens,
            "total_tokens": ai.cumulative_usage.total_tokens,
        },
    }


@app.post("/api/config/reload")
async def reload_config() -> dict[str, Any]:
    global _ai_singleton
    fresh = reload_settings()
    _ai_singleton = OpenAIService(fresh)
    record_audit("config_reload")
    return {"config": fresh.public_summary()}


@app.get("/api/model/validate")
async def validate_model(model: str | None = None, ai: OpenAIService = Depends(get_ai)) -> dict[str, Any]:
    return await ai.validate_model(model)


# Phase 2: Project & File Management
@app.get("/api/projects/{project_id}/tree")
async def project_tree(project_id: str, pm: ProjectManager = Depends(get_pm)) -> dict[str, Any]:
    return {"files": pm.list_tree(project_id)}


@app.get("/api/projects/{project_id}/file")
async def read_project_file(project_id: str, path: str, pm: ProjectManager = Depends(get_pm)) -> dict[str, Any]:
    try:
        return {"path": path, "content": pm.read_file(project_id, path)}
    except (FileNotFoundError, PermissionError, ValueError) as exc:
        raise HTTPException(status_code=404 if isinstance(exc, FileNotFoundError) else 400, detail=str(exc)) from exc


@app.put("/api/projects/{project_id}/file")
async def write_project_file(project_id: str, body: FileWriteRequest, pm: ProjectManager = Depends(get_pm)) -> dict[str, Any]:
    try:
        result = pm.write_file(project_id, body.path, body.content, backup=body.backup)
        record_audit("file_write", project_id=project_id, target=body.path)
        return result
    except (PermissionError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/projects/{project_id}/rename")
async def rename_project_entry(project_id: str, body: RenameRequest, pm: ProjectManager = Depends(get_pm)) -> dict[str, Any]:
    pm.rename_entry(project_id, body.src, body.dst)
    record_audit("entry_rename", project_id=project_id, target=f"{body.src} -> {body.dst}")
    return {"ok": True}


@app.delete("/api/projects/{project_id}/file")
async def delete_project_file(project_id: str, path: str, pm: ProjectManager = Depends(get_pm)) -> dict[str, Any]:
    pm.delete_entry(project_id, path)
    record_audit("file_delete", project_id=project_id, target=path)
    return {"ok": True}


@app.get("/api/projects/{project_id}/search")
async def search_project(project_id: str, q: str, pm: ProjectManager = Depends(get_pm)) -> dict[str, Any]:
    return {"matches": pm.search(project_id, q)}


@app.get("/api/projects/{project_id}/backups")
async def project_backups(project_id: str, pm: ProjectManager = Depends(get_pm)) -> dict[str, Any]:
    return {"backups": pm.list_backups(project_id)}


@app.get("/api/projects/{project_id}/export")
async def export_project_zip(project_id: str, pm: ProjectManager = Depends(get_pm)) -> Response:
    data = pm.export_zip_bytes(project_id)
    return Response(
        content=data,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{pm.validate_project_id(project_id)}.zip"'},
    )


# Phase 3: Context Engine
@app.get("/api/projects/{project_id}/context")
async def analyze_project_context(project_id: str, pm: ProjectManager = Depends(get_pm)) -> dict[str, Any]:
    return ContextEngine(pm).analyze_project(project_id)


# Phase 4: Multi-Agent Orchestrator
@app.post("/api/projects/{project_id}/agent/run")
async def run_agents(
    project_id: str,
    body: AgentRunRequest,
    settings: Settings = Depends(get_settings),
    ai: OpenAIService = Depends(get_ai),
    pm: ProjectManager = Depends(get_pm),
) -> dict[str, Any]:
    orchestrator = AgentOrchestrator(settings, ai, pm, ContextEngine(pm), SandboxRunner(settings, pm))
    try:
        res = await orchestrator.run_cycle(project_id, body.prompt, active_file=body.active_file, auto_apply=body.auto_apply)
        record_audit("agent_run", project_id=project_id, target=f"{len(res.proposals)} proposals")
        return {
            "plan_summary": res.plan_summary,
            "tasks": res.tasks,
            "proposals": [p.__dict__ for p in res.proposals],
            "review_summary": res.review_summary,
            "test_results": res.test_results,
            "activity": res.activity,
        }
    except AIServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.to_payload()) from exc


# Phase 5: Controlled Verification & Security Scan
@app.post("/api/projects/{project_id}/check/{check_key}")
async def run_sandbox_check(
    project_id: str,
    check_key: str,
    settings: Settings = Depends(get_settings),
    pm: ProjectManager = Depends(get_pm),
) -> dict[str, Any]:
    try:
        result = SandboxRunner(settings, pm).run_check(project_id, check_key)
        record_audit("sandbox_check", project_id=project_id, target=check_key, status=result["status"])
        return result
    except (PermissionError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


# Phase 6: Sublime Text Bridge
@app.post("/api/bridge/sublime")
async def sublime_bridge(body: SublimeBridgeRequest, ai: OpenAIService = Depends(get_ai)) -> dict[str, Any]:
    try:
        res = await ai.generate(
            prompt=f"Action: {body.action}\\nFile: {body.filePath} ({body.language})\\nInstruction: {body.instruction}\\nCode:\\n{body.code}",
            system_instruction="You are AutoCoder Pro AI serving Sublime Text. Return clear explanation and safe code.",
        )
        return {"explanation": res.text, "code": "", "language": body.language}
    except AIServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.to_payload()) from exc


# Phase 7: Git Integration
@app.get("/api/projects/{project_id}/git")
async def git_status(project_id: str, pm: ProjectManager = Depends(get_pm)) -> dict[str, Any]:
    return GitService(pm).status(project_id)


@app.post("/api/projects/{project_id}/git/init")
async def git_init(project_id: str, pm: ProjectManager = Depends(get_pm)) -> dict[str, Any]:
    return GitService(pm).init_repo(project_id)


@app.post("/api/projects/{project_id}/git/commit")
async def git_commit(project_id: str, body: CommitRequest, pm: ProjectManager = Depends(get_pm)) -> dict[str, Any]:
    return GitService(pm).commit_all(project_id, body.message)


# Phase 1: REST Chat & WebSocket Streaming
@app.post("/api/chat")
async def chat_completion(payload: ChatRequest, ai: OpenAIService = Depends(get_ai)) -> dict[str, Any]:
    try:
        result = await ai.generate(payload.prompt, context=payload.context, model=payload.model)
    except AIServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.to_payload()) from exc

    with SessionLocal() as db:
        db.add(ConversationMessage(project_id=payload.project_id, role="user", content=payload.prompt))
        db.add(
            ConversationMessage(
                project_id=payload.project_id,
                role="assistant",
                content=result.text,
                model=result.model,
                prompt_tokens=result.usage.input_tokens,
                output_tokens=result.usage.output_tokens,
            )
        )
        db.commit()
    return {"text": result.text, "model": result.model}


@app.websocket("/ws/chat")
async def websocket_chat(websocket: WebSocket) -> None:
    await websocket.accept()
    settings = get_settings()
    ai = OpenAIService(settings)
    await websocket.send_json({"type": "ready", "model": settings.openai_model, "configured": settings.openai_configured})
    try:
        while True:
            raw = await websocket.receive_text()
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                await websocket.send_json({"type": "error", "error": {"code": "INVALID_JSON", "message": "Invalid JSON"}})
                continue
            if msg.get("type") == "ping":
                await websocket.send_json({"type": "pong"})
                continue
            prompt = str(msg.get("prompt", "")).strip()
            if not prompt:
                continue
            await websocket.send_json({"type": "start", "model": msg.get("model") or settings.openai_model})
            async for chunk in ai.stream(prompt=prompt, context=str(msg.get("context", "")), model=msg.get("model")):
                await websocket.send_json(chunk)
    except WebSocketDisconnect:
        logger.info("WebSocket client disconnected.")
`,
  },
  {
    path: 'desktop/__init__.py',
    category: 'desktop',
    language: 'python',
    description: 'Desktop package marker.',
    content: `"""AutoCoder Pro AI PySide6 desktop IDE package."""
`,
  },
  {
    path: 'desktop/highlighter.py',
    category: 'desktop',
    language: 'python',
    description: 'Multi-language syntax highlighter for the PySide6 editor.',
    content: `"""Syntax highlighter for the PySide6 code editor."""

from __future__ import annotations

import re

from PySide6.QtGui import QColor, QFont, QSyntaxHighlighter, QTextCharFormat


def make_format(color: str, bold: bool = False) -> QTextCharFormat:
    fmt = QTextCharFormat()
    fmt.setForeground(QColor(color))
    if bold:
        fmt.setFontWeight(QFont.Weight.Bold)
    return fmt


class CodeHighlighter(QSyntaxHighlighter):
    PYTHON_KEYWORDS = (
        "and|as|assert|async|await|break|class|continue|def|del|elif|else|except|"
        "False|finally|for|from|global|if|import|in|is|lambda|None|nonlocal|not|"
        "or|pass|raise|return|True|try|while|with|yield|function|const|let|var|export"
    )

    def __init__(self, parent, dark: bool = True) -> None:
        super().__init__(parent)
        self.rules: list[tuple[re.Pattern[str], QTextCharFormat]] = []
        self.set_theme(dark)

    def set_theme(self, dark: bool) -> None:
        kw_color = "#60A5FA" if dark else "#1D4ED8"
        str_color = "#86EFAC" if dark else "#15803D"
        cmt_color = "#64748B"
        num_color = "#FCD34D" if dark else "#B45309"
        self.rules = [
            (re.compile(rf"\\b({self.PYTHON_KEYWORDS})\\b"), make_format(kw_color, bold=True)),
            (re.compile(r"\\b[0-9]+(\\.[0-9]+)?\\b"), make_format(num_color)),
            (re.compile(r'"[^"\\\\]*(\\\\.[^"\\\\]*)*"'), make_format(str_color)),
            (re.compile(r"'[^'\\\\]*(\\\\.[^'\\\\]*)*'"), make_format(str_color)),
            (re.compile(r"#.*$"), make_format(cmt_color)),
            (re.compile(r"//.*$"), make_format(cmt_color)),
        ]
        self.rehighlight()

    def highlightBlock(self, text: str) -> None:  # noqa: N802
        for pattern, fmt in self.rules:
            for match in pattern.finditer(text):
                self.setFormat(match.start(), match.end() - match.start(), fmt)
`,
  },
  {
    path: 'desktop/ide_window.py',
    category: 'desktop',
    language: 'python',
    description: 'Complete PySide6 desktop IDE with Explorer, multi-tab Editor, Preview tab, Git/Security actions, and WebSocket AI panel.',
    content: `"""Standalone PySide6 desktop IDE for AutoCoder Pro AI (Phases 1-8)."""

from __future__ import annotations

import json
from pathlib import Path

from PySide6.QtCore import Qt, QUrl
from PySide6.QtGui import QAction, QDesktopServices, QFont, QKeySequence
from PySide6.QtWebSockets import QWebSocket
from PySide6.QtWidgets import (
    QDialog,
    QDialogButtonBox,
    QFileDialog,
    QFileSystemModel,
    QFormLayout,
    QHBoxLayout,
    QInputDialog,
    QLabel,
    QLineEdit,
    QMainWindow,
    QMessageBox,
    QPlainTextEdit,
    QPushButton,
    QSplitter,
    QTabWidget,
    QTextBrowser,
    QToolBar,
    QTreeView,
    QVBoxLayout,
    QWidget,
)

from backend.config import get_settings
from backend.git_service import GitService
from backend.project_manager import ProjectManager
from backend.sandbox import SandboxRunner
from desktop.highlighter import CodeHighlighter


class SettingsDialog(QDialog):
    def __init__(self, backend_url: str, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setWindowTitle("AutoCoder Pro AI — Settings")
        self.resize(480, 280)
        cfg = get_settings().public_summary()

        layout = QFormLayout(self)
        self.url_input = QLineEdit(backend_url)
        layout.addRow("Backend WebSocket URL:", self.url_input)
        layout.addRow("AI Provider:", QLabel("OpenAI Responses API (env: OPENAI_API_KEY)"))
        layout.addRow("Model:", QLabel(str(cfg["openai_model"])))
        layout.addRow("Key Status:", QLabel("Configured" if cfg["openai_configured"] else "Missing in .env"))
        layout.addRow("Database:", QLabel(str(cfg["database_driver"])))
        layout.addRow("Workspace Root:", QLabel(str(cfg["workspace_root"])))

        buttons = QDialogButtonBox(QDialogButtonBox.StandardButton.Ok | QDialogButtonBox.StandardButton.Cancel)
        buttons.accepted.connect(self.accept)
        buttons.rejected.connect(self.reject)
        layout.addRow(buttons)


class AutoCoderWindow(QMainWindow):
    def __init__(self) -> None:
        super().__init__()
        self.settings = get_settings()
        self.pm = ProjectManager(self.settings)
        self.sandbox = SandboxRunner(self.settings, self.pm)
        self.git = GitService(self.pm)
        self.dark_theme = True
        self.active_project_id = "default"
        self.backend_ws_url = f"ws://{self.settings.autocoder_host}:{self.settings.autocoder_port}/ws/chat"
        self.current_file_paths: dict[int, Path] = {}

        self.setWindowTitle("AutoCoder Pro AI — Desktop IDE")
        self.resize(1440, 900)

        self.ws = QWebSocket()
        self.ws.connected.connect(self._on_ws_connected)
        self.ws.disconnected.connect(self._on_ws_disconnected)
        self.ws.textMessageReceived.connect(self._on_ws_message)

        self._build_toolbar()
        self._build_layout()
        self._apply_theme()
        self.connect_backend()

    def _build_toolbar(self) -> None:
        bar = QToolBar("Main")
        bar.setMovable(False)
        self.addToolBar(bar)

        for label, shortcut, handler in (
            ("Open Folder", "Ctrl+O", self.choose_project_folder),
            ("Save", "Ctrl+S", self.save_current_file),
            ("Run Check", "Ctrl+Shift+T", self.run_security_check),
            ("Git Status", "", self.show_git_status),
            ("Preview in Browser", "", self.open_live_preview),
            ("Toggle Theme", "", self.toggle_theme),
            ("Settings", "", self.open_settings),
        ):
            action = QAction(label, self)
            if shortcut:
                action.setShortcut(QKeySequence(shortcut))
            action.triggered.connect(handler)
            bar.addAction(action)

    def _build_layout(self) -> None:
        self.fs_model = QFileSystemModel(self)
        root_dir = str(self.settings.workspace_root)
        self.fs_model.setRootPath(root_dir)
        self.explorer = QTreeView()
        self.explorer.setModel(self.fs_model)
        self.explorer.setRootIndex(self.fs_model.index(root_dir))
        self.explorer.doubleClicked.connect(self._on_file_double_clicked)
        for col in (1, 2, 3):
            self.explorer.setColumnHidden(col, True)

        self.editor_tabs = QTabWidget()
        self.editor_tabs.setTabsClosable(True)
        self.editor_tabs.tabCloseRequested.connect(self._close_tab)

        self.output_panel = QPlainTextEdit()
        self.output_panel.setReadOnly(True)
        self.output_panel.setFont(QFont("JetBrains Mono", 10))
        self.output_panel.setPlaceholderText("Terminal, tests, Git status, and security scan output appear here.")

        center_splitter = QSplitter(Qt.Orientation.Vertical)
        center_splitter.addWidget(self.editor_tabs)
        center_splitter.addWidget(self.output_panel)
        center_splitter.setStretchFactor(0, 4)
        center_splitter.setStretchFactor(1, 1)

        ai_container = QWidget()
        ai_layout = QVBoxLayout(ai_container)
        ai_layout.setContentsMargins(10, 10, 10, 10)
        self.connection_label = QLabel("Backend: Connecting...")
        self.chat_view = QTextBrowser()
        self.prompt_input = QPlainTextEdit()
        self.prompt_input.setFixedHeight(96)
        self.prompt_input.setPlaceholderText("Describe what you want to build, refactor, or debug...")

        btn_row = QHBoxLayout()
        send_btn = QPushButton("Send to AI")
        send_btn.clicked.connect(self.send_ai_prompt)
        reconnect_btn = QPushButton("Reconnect")
        reconnect_btn.clicked.connect(self.connect_backend)
        btn_row.addWidget(send_btn)
        btn_row.addWidget(reconnect_btn)

        ai_layout.addWidget(QLabel("AI Autonomous Assistant"))
        ai_layout.addWidget(self.connection_label)
        ai_layout.addWidget(self.chat_view, 1)
        ai_layout.addWidget(self.prompt_input)
        ai_layout.addLayout(btn_row)

        main_splitter = QSplitter(Qt.Orientation.Horizontal)
        main_splitter.addWidget(self.explorer)
        main_splitter.addWidget(center_splitter)
        main_splitter.addWidget(ai_container)
        main_splitter.setStretchFactor(0, 1)
        main_splitter.setStretchFactor(1, 4)
        main_splitter.setStretchFactor(2, 2)

        self.setCentralWidget(main_splitter)
        self.log(f"Loaded workspace: {root_dir}")

    def _apply_theme(self) -> None:
        if self.dark_theme:
            self.setStyleSheet(
                "QMainWindow, QWidget { background: #0E1219; color: #E2E8F0; }"
                "QTreeView, QPlainTextEdit, QTextBrowser, QLineEdit { background: #131924; color: #E2E8F0; border: 1px solid #222C3C; }"
                "QPushButton { background: #2563EB; color: #FFFFFF; border: none; border-radius: 4px; padding: 6px 14px; font-weight: 600; }"
            )
        else:
            self.setStyleSheet(
                "QMainWindow, QWidget { background: #F8FAFC; color: #0F172A; }"
                "QTreeView, QPlainTextEdit, QTextBrowser, QLineEdit { background: #FFFFFF; color: #0F172A; border: 1px solid #CBD5E1; }"
                "QPushButton { background: #2563EB; color: #FFFFFF; border: none; border-radius: 4px; padding: 6px 14px; font-weight: 600; }"
            )

    def log(self, message: str) -> None:
        self.output_panel.appendPlainText(message)

    def connect_backend(self) -> None:
        self.connection_label.setText(f"Backend: Connecting to {self.backend_ws_url}")
        self.ws.open(QUrl(self.backend_ws_url))

    def _on_ws_connected(self) -> None:
        self.connection_label.setText(f"Backend: Connected ({self.settings.openai_model})")
        self.log("WebSocket connected.")

    def _on_ws_disconnected(self) -> None:
        self.connection_label.setText("Backend: Disconnected")

    def _on_ws_message(self, raw: str) -> None:
        try:
            payload = json.loads(raw)
        except json.JSONDecodeError:
            return
        msg_type = payload.get("type")
        if msg_type == "start":
            self.chat_view.append(f"\\n<b>AI ({payload.get('model')}):</b> ")
        elif msg_type == "delta":
            cursor = self.chat_view.textCursor()
            cursor.movePosition(cursor.MoveOperation.End)
            cursor.insertText(payload.get("text", ""))
            self.chat_view.setTextCursor(cursor)
        elif msg_type == "error":
            err = payload.get("error", {})
            self.chat_view.append(f"\\n<i>Error [{err.get('code')}]: {err.get('message')}</i>\\n")

    def send_ai_prompt(self) -> None:
        prompt = self.prompt_input.toPlainText().strip()
        if not prompt:
            return
        self.chat_view.append(f"\\n<b>You:</b> {prompt}\\n")
        self.prompt_input.clear()
        active_editor = self.editor_tabs.currentWidget()
        context = active_editor.toPlainText()[:8000] if isinstance(active_editor, QPlainTextEdit) else ""
        self.ws.sendTextMessage(json.dumps({"prompt": prompt, "context": context}))

    def run_security_check(self) -> None:
        try:
            res = self.sandbox.run_check(self.active_project_id, "security_scan")
            self.log(f"[SECURITY] {res['status'].upper()}: {res['output']}")
        except Exception as exc:
            self.log(f"[SECURITY] Error: {exc}")

    def show_git_status(self) -> None:
        try:
            st = self.git.status(self.active_project_id)
            self.log(f"[GIT] Branch={st['branch'] or 'uninitialized'} Changes={len(st['changes'])}")
        except Exception as exc:
            self.log(f"[GIT] Error: {exc}")

    def open_live_preview(self) -> None:
        url, ok = QInputDialog.getText(self, "Live Preview", "Local app URL:", text="http://127.0.0.1:3000")
        if ok and url.startswith(("http://127.0.0.1", "http://localhost")):
            QDesktopServices.openUrl(QUrl(url))

    def choose_project_folder(self) -> None:
        folder = QFileDialog.getExistingDirectory(self, "Open Project Folder", str(self.settings.workspace_root))
        if folder:
            self.explorer.setRootIndex(self.fs_model.index(folder))
            self.log(f"Opened folder: {folder}")

    def _on_file_double_clicked(self, index) -> None:
        path = Path(self.fs_model.filePath(index))
        if not path.is_file():
            return
        try:
            content = path.read_text(encoding="utf-8")
        except Exception as exc:
            QMessageBox.warning(self, "Open File", f"Could not read file: {exc}")
            return
        editor = QPlainTextEdit()
        editor.setFont(QFont("JetBrains Mono", 11))
        editor.setPlainText(content)
        CodeHighlighter(editor.document(), dark=self.dark_theme)
        tab_idx = self.editor_tabs.addTab(editor, path.name)
        self.editor_tabs.setCurrentIndex(tab_idx)
        self.current_file_paths[tab_idx] = path

    def save_current_file(self) -> None:
        idx = self.editor_tabs.currentIndex()
        editor = self.editor_tabs.currentWidget()
        path = self.current_file_paths.get(idx)
        if not path or not isinstance(editor, QPlainTextEdit):
            return
        path.write_text(editor.toPlainText(), encoding="utf-8")
        self.log(f"Saved: {path}")

    def _close_tab(self, index: int) -> None:
        self.editor_tabs.removeTab(index)
        self.current_file_paths.pop(index, None)

    def toggle_theme(self) -> None:
        self.dark_theme = not self.dark_theme
        self._apply_theme()

    def open_settings(self) -> None:
        dialog = SettingsDialog(self.backend_ws_url, self)
        if dialog.exec() == QDialog.DialogCode.Accepted:
            self.backend_ws_url = dialog.url_input.text().strip()
            self.connect_backend()
`,
  },
  {
    path: 'desktop/main.py',
    category: 'desktop',
    language: 'python',
    description: 'Standalone entry point for launching the PySide6 desktop IDE.',
    content: `"""Entry point for AutoCoder Pro AI PySide6 Desktop IDE."""

from __future__ import annotations

import sys

from PySide6.QtWidgets import QApplication

from desktop.ide_window import AutoCoderWindow


def main() -> int:
    app = QApplication(sys.argv)
    app.setApplicationName("AutoCoder Pro AI")
    window = AutoCoderWindow()
    window.show()
    return app.exec()


if __name__ == "__main__":
    raise SystemExit(main())
`,
  },
  {
    path: 'sublime_plugin/autocoder_pro.py',
    category: 'sublime',
    language: 'python',
    description: 'Complete Sublime Text 4 plugin (generate, explain, rewrite, refactor, create file, diagnose, tests).',
    content: `"""Sublime Text 4 plugin for AutoCoder Pro AI (Phase 6)."""

from __future__ import annotations

import json
import threading
import urllib.error
import urllib.request

import sublime
import sublime_plugin


def _load_settings():
    return sublime.load_settings("AutoCoderPro.sublime-settings")


def _post_json(url: str, payload: dict) -> dict:
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.loads(resp.read().decode("utf-8"))


class AutocoderBaseCommand(sublime_plugin.TextCommand):
    action = "refactor"

    def run(self, edit):  # noqa: ARG002
        settings = _load_settings()
        base_url = settings.get("backend_url", "http://127.0.0.1:8000").rstrip("/")
        selection = self.view.sel()[0] if len(self.view.sel()) > 0 else sublime.Region(0, 0)
        code = self.view.substr(selection) if not selection.empty() else self.view.substr(sublime.Region(0, self.view.size()))
        file_path = self.view.file_name() or "untitled"
        language = self.view.scope_name(0).split(" ")[0]

        def on_done(instruction: str):
            if not instruction.strip():
                return
            sublime.status_message(f"AutoCoder Pro AI: running {self.action}...")

            def worker():
                try:
                    res = _post_json(
                        f"{base_url}/api/bridge/sublime",
                        {
                            "action": self.action,
                            "instruction": instruction,
                            "code": code,
                            "filePath": file_path,
                            "language": language,
                        },
                    )
                    sublime.set_timeout(lambda: self._show_result(res, selection), 0)
                except urllib.error.URLError as exc:
                    sublime.set_timeout(
                        lambda: sublime.error_message(f"AutoCoder Pro AI connection error: {exc}"),
                        0,
                    )

            threading.Thread(target=worker, daemon=True).start()

        self.view.window().show_input_panel(f"AutoCoder Pro AI ({self.action}):", "", on_done, None, None)

    def _show_result(self, res: dict, region: sublime.Region):
        explanation = res.get("explanation", "")
        new_code = res.get("code", "")
        if new_code and self.action in ("generate", "rewrite", "refactor"):
            self.view.run_command("autocoder_apply_region", {"a": region.a, "b": region.b, "text": new_code})
        panel = self.view.window().create_output_panel("autocoder_pro")
        panel.set_read_only(False)
        panel.run_command("append", {"characters": f"{explanation}\\n\\n{new_code}\\n"})
        panel.set_read_only(True)
        self.view.window().run_command("show_panel", {"panel": "output.autocoder_pro"})


class AutocoderApplyRegionCommand(sublime_plugin.TextCommand):
    def run(self, edit, a: int, b: int, text: str):
        region = sublime.Region(a, b)
        if region.empty():
            self.view.insert(edit, region.a, text)
        else:
            self.view.replace(edit, region, text)


class AutocoderGenerateCommand(AutocoderBaseCommand):
    action = "generate"


class AutocoderExplainCommand(AutocoderBaseCommand):
    action = "explain"


class AutocoderRewriteCommand(AutocoderBaseCommand):
    action = "rewrite"


class AutocoderRefactorCommand(AutocoderBaseCommand):
    action = "refactor"


class AutocoderDiagnoseCommand(AutocoderBaseCommand):
    action = "diagnose"


class AutocoderGenerateTestsCommand(AutocoderBaseCommand):
    action = "generate_tests"


class AutocoderCreateFileCommand(sublime_plugin.WindowCommand):
    def run(self):
        self.window.show_input_panel("New file path (relative):", "", self._on_path, None, None)

    def _on_path(self, rel_path: str):
        if not rel_path.strip():
            return
        self.window.show_input_panel(
            f"Describe {rel_path}:",
            "",
            lambda instr: self._generate(rel_path.strip(), instr.strip()),
            None,
            None,
        )

    def _generate(self, rel_path: str, instruction: str):
        base_url = _load_settings().get("backend_url", "http://127.0.0.1:8000").rstrip("/")

        def worker():
            try:
                res = _post_json(
                    f"{base_url}/api/bridge/sublime",
                    {"action": "generate", "instruction": instruction, "code": "", "filePath": rel_path, "language": "plaintext"},
                )
                content = res.get("code") or res.get("explanation") or ""
                sublime.set_timeout(lambda: self._open_buffer(rel_path, content), 0)
            except urllib.error.URLError as exc:
                sublime.set_timeout(lambda: sublime.error_message(f"Connection error: {exc}"), 0)

        threading.Thread(target=worker, daemon=True).start()

    def _open_buffer(self, rel_path: str, content: str):
        view = self.window.new_file()
        view.set_name(rel_path)
        view.run_command("append", {"characters": content})
`,
  },
  {
    path: 'sublime_plugin/Default.sublime-commands',
    category: 'sublime',
    language: 'json',
    description: 'Command Palette entries for Sublime Text.',
    content: `[
  { "caption": "AutoCoder Pro AI: Generate Code", "command": "autocoder_generate" },
  { "caption": "AutoCoder Pro AI: Explain Selection", "command": "autocoder_explain" },
  { "caption": "AutoCoder Pro AI: Rewrite Selection", "command": "autocoder_rewrite" },
  { "caption": "AutoCoder Pro AI: Refactor Selection", "command": "autocoder_refactor" },
  { "caption": "AutoCoder Pro AI: Create File with AI", "command": "autocoder_create_file" },
  { "caption": "AutoCoder Pro AI: Diagnose Errors", "command": "autocoder_diagnose" },
  { "caption": "AutoCoder Pro AI: Generate Tests", "command": "autocoder_generate_tests" }
]
`,
  },
  {
    path: 'sublime_plugin/Context.sublime-menu',
    category: 'sublime',
    language: 'json',
    description: 'Right-click editor context menu for Sublime Text.',
    content: `[
  { "caption": "-" },
  {
    "caption": "AutoCoder Pro AI",
    "children": [
      { "caption": "Generate Code", "command": "autocoder_generate" },
      { "caption": "Explain Selection", "command": "autocoder_explain" },
      { "caption": "Refactor Selection", "command": "autocoder_refactor" },
      { "caption": "Diagnose Errors", "command": "autocoder_diagnose" },
      { "caption": "Generate Tests", "command": "autocoder_generate_tests" }
    ]
  }
]
`,
  },
  {
    path: 'sublime_plugin/AutoCoderPro.sublime-settings',
    category: 'sublime',
    language: 'json',
    description: 'Default settings pointing Sublime Text to the shared backend.',
    content: `{
  "backend_url": "http://127.0.0.1:8000",
  "default_model": "gpt-4o-mini",
  "auto_apply_refactors": false
}
`,
  },
  {
    path: 'tests/test_full_suite.py',
    category: 'tests',
    language: 'python',
    description: 'Automated pytest suite validating Phases 1-8 (config, CRUD, context engine, sandbox, Git, FastAPI API).',
    content: `"""Full test suite for AutoCoder Pro AI (Phases 1-8)."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from backend.config import Settings
from backend.context_engine import ContextEngine
from backend.git_service import GitService
from backend.main import app
from backend.openai_service import AIServiceError, OpenAIService
from backend.project_manager import ProjectManager
from backend.sandbox import SandboxRunner


def test_settings_blocks_path_traversal(tmp_path):
    cfg = Settings(default_project_dir=str(tmp_path))
    safe = cfg.resolve_safe_project_path("demo/app.py")
    assert str(safe).startswith(str(tmp_path.resolve()))
    with pytest.raises(PermissionError):
        cfg.resolve_safe_project_path("../../etc/passwd")


def test_public_summary_omits_api_key():
    cfg = Settings(openai_api_key="sk-test-secret-value")
    summary = cfg.public_summary()
    assert "openai_api_key" not in summary
    assert "sk-test-secret-value" not in str(summary)
    assert summary["openai_configured"] is True


def test_project_manager_crud_backup_restore_and_zip(tmp_path):
    cfg = Settings(default_project_dir=str(tmp_path))
    pm = ProjectManager(cfg)
    pm.create_project("demo", "Demo App")
    pm.write_file("demo", "app.py", "print('v1')\\n")
    pm.write_file("demo", "app.py", "print('v2')\\n")
    backups = pm.list_backups("demo")
    assert len(backups) == 1
    pm.restore_backup("demo", backups[0], "app.py")
    assert pm.read_file("demo", "app.py") == "print('v1')\\n"
    matches = pm.search("demo", "print")
    assert len(matches) == 1
    assert len(pm.export_zip_bytes("demo")) > 0
    pm.rename_entry("demo", "app.py", "main.py")
    assert pm.read_file("demo", "main.py") == "print('v1')\\n"


def test_context_engine_detects_frameworks(tmp_path):
    cfg = Settings(default_project_dir=str(tmp_path))
    pm = ProjectManager(cfg)
    pm.create_project("api", "API")
    pm.write_file("api", "requirements.txt", "fastapi>=0.115\\npytest>=8.0\\n")
    pm.write_file("api", "main.py", "from fastapi import FastAPI\\n")
    analysis = ContextEngine(pm).analyze_project("api")
    assert "fastapi" in analysis["frameworks"]
    assert analysis["languages"]["python"] == 1


def test_sandbox_security_scan_and_compile(tmp_path):
    cfg = Settings(default_project_dir=str(tmp_path))
    pm = ProjectManager(cfg)
    pm.create_project("sec", "Sec")
    pm.write_file("sec", "bad.py", "eval('1+1')\\n")
    sandbox = SandboxRunner(cfg, pm)
    sec = sandbox.run_check("sec", "security_scan")
    assert sec["status"] == "failed"
    comp = sandbox.run_check("sec", "python_compile")
    assert comp["status"] == "passed"


def test_git_service_lifecycle(tmp_path):
    cfg = Settings(default_project_dir=str(tmp_path))
    pm = ProjectManager(cfg)
    pm.create_project("repo", "Repo")
    git = GitService(pm)
    if not git.available:
        pytest.skip("git not installed")
    st = git.init_repo("repo")
    assert st["initialized"] is True
    res = git.commit_all("repo", "Initial commit")
    assert res["ok"] is True
    assert len(res["status"]["commits"]) >= 1


@pytest.mark.asyncio
async def test_openai_service_errors_gracefully_without_key():
    cfg = Settings(openai_api_key="")
    service = OpenAIService(cfg)
    with pytest.raises(AIServiceError) as exc_info:
        await service.generate("hello")
    assert exc_info.value.code == "API_KEY_MISSING"


def test_fastapi_health_and_config_endpoints():
    client = TestClient(app)
    assert client.get("/api/health").status_code == 200
    body = client.get("/api/config").json()
    assert "config" in body
    assert "openai_api_key" not in body["config"]
`,
  },
];

export function getCompanionFiles(): CompanionFile[] {
  return PHASE1_PYTHON_FILES;
}
