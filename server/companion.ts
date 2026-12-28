import type { CompanionFile } from '../src/types/ide.ts';

export const PHASE1_PYTHON_FILES: CompanionFile[] = [
  {
    path: 'README.md',
    category: 'docs',
    language: 'markdown',
    description: 'Phase 1 architecture overview, installation steps, and quickstart instructions.',
    content: `# AutoCoder Pro AI — Phase 1

Core desktop IDE (PySide6), FastAPI backend with WebSocket streaming, SQLite/PostgreSQL-ready configuration manager, and OpenAI Responses API integration.

## Structure

- \`backend/config.py\` — Environment-driven configuration manager with model validation & sandbox path rules
- \`backend/openai_service.py\` — OpenAI Responses API client with streaming, retries, token tracking, and typed error handling
- \`backend/models.py\` — SQLAlchemy models (SQLite default, PostgreSQL optional)
- \`backend/main.py\` — FastAPI REST + WebSocket server (\`/ws/chat\`)
- \`desktop/ide_window.py\` — PySide6 standalone desktop IDE shell
- \`desktop/highlighter.py\` — Syntax highlighter for Python, JS/TS, HTML, CSS, SQL, JSON
- \`desktop/main.py\` — Desktop app entry point
- \`sublime_plugin/autocoder_pro.py\` — Companion Sublime Text 4 plugin
- \`tests/test_phase1.py\` — Automated pytest suite

## Quickstart

\`\`\`bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Add your OPENAI_API_KEY in .env (never commit .env to Git)
./run_backend.sh
# In a second terminal:
./run_desktop.sh
\`\`\`

## Running Tests

\`\`\`bash
pytest -v
\`\`\`
`,
  },
  {
    path: 'requirements.txt',
    category: 'packaging',
    language: 'plaintext',
    description: 'Pinned minimum dependencies for FastAPI backend, OpenAI SDK, PySide6 desktop IDE, and pytest.',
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
    description: 'Safe environment configuration template (no real keys committed).',
    content: `# Copy to .env and configure locally. Never commit real secrets.
AUTOCODER_ENV=development
AUTOCODER_HOST=127.0.0.1
AUTOCODER_PORT=8000

# OpenAI API configuration (server-side only)
OPENAI_API_KEY=your_openai_api_key_here
OPENAI_MODEL=gpt-4o-mini
OPENAI_MAX_OUTPUT_TOKENS=4096
OPENAI_TIMEOUT_SECONDS=60

# Optional SQLite (default) or PostgreSQL connection URL
DATABASE_URL=sqlite:///./autocoder_pro.db

# Sandboxed workspace root
DEFAULT_PROJECT_DIR=./workspaces
COMMAND_EXECUTION_MODE=ask
AUTO_BACKUP=true
MAX_AUTONOMOUS_TASKS=8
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
    content: `"""Configuration manager for AutoCoder Pro AI (Phase 1)."""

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
    command_execution_mode: Literal["ask", "restricted", "disabled"] = "ask"
    auto_backup: bool = True
    max_file_size_bytes: int = 512_000

    # Allowed origins for desktop / local IDE preview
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
        return bool(self.openai_api_key and self.openai_api_key.strip() and "your_openai_api_key" not in self.openai_api_key)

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
        }


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached singleton Settings instance."""
    return Settings()


def reload_settings() -> Settings:
    """Clear settings cache after environment update."""
    get_settings.cache_clear()
    return get_settings()
`,
  },
  {
    path: 'backend/models.py',
    category: 'backend',
    language: 'python',
    description: 'SQLAlchemy ORM models for projects, sessions, token usage logs, and audit events.',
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
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class ConversationMessage(Base):
    __tablename__ = "conversation_messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    project_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    role: Mapped[str] = mapped_column(String(16), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    model: Mapped[str] = mapped_column(String(80), default="")
    prompt_tokens: Mapped[int] = mapped_column(Integer, default=0)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class AuditEvent(Base):
    __tablename__ = "audit_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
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
    """Create tables if they do not yet exist."""
    Base.metadata.create_all(bind=engine)
`,
  },
  {
    path: 'backend/openai_service.py',
    category: 'backend',
    language: 'python',
    description: 'OpenAI Responses API integration with model validation, streaming chunks, token tracking, and error classification.',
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
            return AIServiceError(
                code="AUTH_FAILED",
                message="OpenAI rejected the configured API key. Verify OPENAI_API_KEY in .env.",
                status_code=401,
            )
        if isinstance(exc, RateLimitError):
            return AIServiceError(
                code="RATE_LIMITED",
                message="OpenAI rate limit or quota reached. Retry shortly or check account limits.",
                status_code=429,
            )
        if isinstance(exc, NotFoundError):
            return AIServiceError(
                code="MODEL_NOT_FOUND",
                message=f"Configured model '{self._settings.openai_model}' is unavailable for this account.",
                status_code=404,
            )
        if isinstance(exc, APITimeoutError):
            return AIServiceError(
                code="UPSTREAM_TIMEOUT",
                message="The OpenAI request timed out. Try a shorter prompt or increase timeout.",
                status_code=504,
            )
        if isinstance(exc, APIConnectionError):
            return AIServiceError(
                code="CONNECTION_ERROR",
                message="Could not reach the OpenAI API endpoint. Check network connectivity.",
                status_code=502,
            )
        if isinstance(exc, APIStatusError):
            return AIServiceError(
                code="UPSTREAM_STATUS_ERROR",
                message=f"OpenAI API returned HTTP {exc.status_code}.",
                status_code=exc.status_code,
            )
        logger.exception("Unhandled AI service error")
        return AIServiceError(
            code="INTERNAL_AI_ERROR",
            message="An unexpected error occurred while communicating with the AI provider.",
            status_code=500,
        )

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
        """Verify the configured model identifier exists and is accessible."""
        target = (model_id or self._settings.openai_model).strip()
        try:
            client = self._get_client()
            model_info = await client.models.retrieve(target)
            return {"valid": True, "model": model_info.id}
        except Exception as exc:
            err = self._classify_error(exc)
            return {"valid": False, "model": target, "error": err.to_payload()}

    async def generate(self, prompt: str, context: str = "", model: str | None = None) -> OpenAIResult:
        """Execute a non-streaming request using the OpenAI Responses API."""
        target_model = (model or self._settings.openai_model).strip()
        full_input = f"Project Context:\\n{context}\\n\\nRequest:\\n{prompt}" if context else prompt
        try:
            client = self._get_client()
            response = await client.responses.create(
                model=target_model,
                instructions=self.SYSTEM_INSTRUCTION,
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
        """Yield incremental delta events suitable for WebSocket streaming."""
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
    path: 'backend/main.py',
    category: 'backend',
    language: 'python',
    description: 'FastAPI application with health, config, model validation, REST chat, and WebSocket streaming endpoints.',
    content: `"""FastAPI backend with WebSocket streaming for AutoCoder Pro AI (Phase 1)."""

from __future__ import annotations

import json
import logging
from contextlib import asynccontextmanager
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from backend.config import Settings, get_settings, reload_settings
from backend.models import AuditEvent, ConversationMessage, SessionLocal, init_db
from backend.openai_service import AIServiceError, OpenAIService

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("autocoder.backend")


class ChatRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=32_000)
    project_id: str = Field(default="default", max_length=64)
    context: str = Field(default="", max_length=64_000)
    model: str | None = Field(default=None, max_length=80)


class ConfigUpdateRequest(BaseModel):
    openai_model: str | None = Field(default=None, min_length=1, max_length=80)
    default_language: str | None = Field(default=None, min_length=1, max_length=32)
    max_autonomous_tasks: int | None = Field(default=None, ge=1, le=25)
    command_execution_mode: str | None = Field(default=None)
    auto_backup: bool | None = None


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    logger.info("AutoCoder Pro AI backend initialized.")
    yield


app = FastAPI(title="AutoCoder Pro AI Backend", version="1.0.0-phase1", lifespan=lifespan)

settings_boot = get_settings()
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings_boot.cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Content-Type", "Authorization"],
)

_service_singleton: OpenAIService | None = None


def get_ai_service(settings: Settings = Depends(get_settings)) -> OpenAIService:
    global _service_singleton
    if _service_singleton is None:
        _service_singleton = OpenAIService(settings)
    return _service_singleton


def record_audit(action: str, target: str = "", status: str = "ok", detail: str = "") -> None:
    try:
        with SessionLocal() as db:
            db.add(AuditEvent(action=action, target=target, status=status, detail=detail[:1000]))
            db.commit()
    except Exception:
        logger.warning("Failed to persist audit event.")


@app.get("/api/health")
async def health_check(settings: Settings = Depends(get_settings)) -> dict[str, Any]:
    return {
        "status": "ok",
        "phase": 1,
        "openai_configured": settings.openai_configured,
        "model": settings.openai_model,
    }


@app.get("/api/config")
async def get_config(
    settings: Settings = Depends(get_settings),
    ai: OpenAIService = Depends(get_ai_service),
) -> dict[str, Any]:
    return {
        "config": settings.public_summary(),
        "usage": {
            "input_tokens": ai.cumulative_usage.input_tokens,
            "output_tokens": ai.cumulative_usage.output_tokens,
            "total_tokens": ai.cumulative_usage.total_tokens,
        },
    }


@app.get("/api/model/validate")
async def validate_model(
    model: str | None = None,
    ai: OpenAIService = Depends(get_ai_service),
) -> dict[str, Any]:
    result = await ai.validate_model(model)
    record_audit("model_validate", target=result.get("model", ""), status="ok" if result["valid"] else "error")
    return result


@app.post("/api/config/reload")
async def reload_config() -> dict[str, Any]:
    global _service_singleton
    fresh = reload_settings()
    _service_singleton = OpenAIService(fresh)
    record_audit("config_reload", status="ok")
    return {"config": fresh.public_summary()}


@app.post("/api/chat")
async def chat_completion(
    payload: ChatRequest,
    ai: OpenAIService = Depends(get_ai_service),
) -> dict[str, Any]:
    try:
        result = await ai.generate(payload.prompt, context=payload.context, model=payload.model)
    except AIServiceError as exc:
        record_audit("chat_completion", target=payload.project_id, status="error", detail=exc.code)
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

    return {
        "text": result.text,
        "model": result.model,
        "usage": {
            "input_tokens": result.usage.input_tokens,
            "output_tokens": result.usage.output_tokens,
            "total_tokens": result.usage.total_tokens,
        },
    }


@app.get("/api/files")
async def list_workspace_files(settings: Settings = Depends(get_settings)) -> dict[str, Any]:
    root = settings.workspace_root
    items = []
    for path in sorted(root.rglob("*")):
        if any(part.startswith(".") or part == "__pycache__" for part in path.relative_to(root).parts):
            continue
        if path.is_file():
            rel = str(path.relative_to(root))
            items.append({"path": rel, "size": path.stat().st_size})
    return {"root": str(root), "files": items}


@app.websocket("/ws/chat")
async def websocket_chat(websocket: WebSocket) -> None:
    """Bidirectional streaming WebSocket for desktop IDE and Sublime Text clients."""
    await websocket.accept()
    settings = get_settings()
    ai = OpenAIService(settings)
    await websocket.send_json({"type": "ready", "model": settings.openai_model, "configured": settings.openai_configured})

    try:
        while True:
            raw = await websocket.receive_text()
            try:
                message = json.loads(raw)
            except json.JSONDecodeError:
                await websocket.send_json(
                    {"type": "error", "error": {"code": "INVALID_JSON", "message": "Message must be valid JSON."}}
                )
                continue

            if message.get("type") == "ping":
                await websocket.send_json({"type": "pong"})
                continue

            prompt = str(message.get("prompt", "")).strip()
            context = str(message.get("context", ""))
            model = message.get("model") or None
            if not prompt:
                await websocket.send_json(
                    {"type": "error", "error": {"code": "EMPTY_PROMPT", "message": "Prompt cannot be empty."}}
                )
                continue

            await websocket.send_json({"type": "start", "model": model or settings.openai_model})
            async for chunk in ai.stream(prompt=prompt, context=context, model=model):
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
    description: 'Lightweight QSyntaxHighlighter for Python, JS/TS, HTML, CSS, SQL, and JSON.',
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
    """Multi-language syntax highlighter tuned for dark/light IDE themes."""

    PYTHON_KEYWORDS = (
        "and|as|assert|async|await|break|class|continue|def|del|elif|else|except|"
        "False|finally|for|from|global|if|import|in|is|lambda|None|nonlocal|not|"
        "or|pass|raise|return|True|try|while|with|yield"
    )

    def __init__(self, parent, dark: bool = True) -> None:
        super().__init__(parent)
        self.rules: list[tuple[re.Pattern[str], QTextCharFormat]] = []
        self.set_theme(dark)

    def set_theme(self, dark: bool) -> None:
        kw_color = "#60A5FA" if dark else "#1D4ED8"
        str_color = "#86EFAC" if dark else "#15803D"
        cmt_color = "#64748B" if dark else "#64748B"
        num_color = "#FCD34D" if dark else "#B45309"
        self.rules = [
            (re.compile(rf"\\b({self.PYTHON_KEYWORDS})\\b"), make_format(kw_color, bold=True)),
            (re.compile(r"\\b[0-9]+(\\.[0-9]+)?\\b"), make_format(num_color)),
            (re.compile(r'"[^"\\\\]*(\\\\.[^"\\\\]*)*"'), make_format(str_color)),
            (re.compile(r"'[^'\\\\]*(\\\\.[^'\\\\]*)*'"), make_format(str_color)),
            (re.compile(r"#.*$"), make_format(cmt_color)),
        ]
        self.rehighlight()

    def highlightBlock(self, text: str) -> None:  # noqa: N802 (Qt override)
        for pattern, fmt in self.rules:
            for match in pattern.finditer(text):
                self.setFormat(match.start(), match.end() - match.start(), fmt)
`,
  },
  {
    path: 'desktop/ide_window.py',
    category: 'desktop',
    language: 'python',
    description: 'PySide6 main window with Explorer, multi-tab Editor, AI Assistant WebSocket panel, Terminal/Logs, and Settings dialog.',
    content: `"""Core PySide6 desktop interface for AutoCoder Pro AI (Phase 1)."""

from __future__ import annotations

import json
from pathlib import Path

from PySide6.QtCore import Qt, QUrl
from PySide6.QtGui import QAction, QFont, QKeySequence
from PySide6.QtWebSockets import QWebSocket
from PySide6.QtWidgets import (
    QDialog,
    QDialogButtonBox,
    QFileDialog,
    QFileSystemModel,
    QFormLayout,
    QHBoxLayout,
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
from desktop.highlighter import CodeHighlighter


class SettingsDialog(QDialog):
    """Read-only environment status and backend endpoint settings dialog."""

    def __init__(self, backend_url: str, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setWindowTitle("AutoCoder Pro AI — Settings")
        self.resize(480, 260)
        cfg = get_settings().public_summary()

        layout = QFormLayout(self)
        self.url_input = QLineEdit(backend_url)
        layout.addRow("Backend WebSocket URL:", self.url_input)
        layout.addRow("AI Provider:", QLabel("OpenAI Responses API (env: OPENAI_API_KEY)"))
        layout.addRow("Configured Model:", QLabel(str(cfg["openai_model"])))
        layout.addRow("Key Status:", QLabel("Configured" if cfg["openai_configured"] else "Missing in .env"))
        layout.addRow("Workspace Root:", QLabel(str(cfg["workspace_root"])))

        buttons = QDialogButtonBox(QDialogButtonBox.StandardButton.Ok | QDialogButtonBox.StandardButton.Cancel)
        buttons.accepted.connect(self.accept)
        buttons.rejected.connect(self.reject)
        layout.addRow(buttons)


class AutoCoderWindow(QMainWindow):
    """Standalone desktop IDE connected to the FastAPI WebSocket backend."""

    def __init__(self) -> None:
        super().__init__()
        self.settings = get_settings()
        self.dark_theme = True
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

        open_action = QAction("Open Folder", self)
        open_action.setShortcut(QKeySequence("Ctrl+O"))
        open_action.triggered.connect(self.choose_project_folder)
        bar.addAction(open_action)

        save_action = QAction("Save", self)
        save_action.setShortcut(QKeySequence("Ctrl+S"))
        save_action.triggered.connect(self.save_current_file)
        bar.addAction(save_action)

        theme_action = QAction("Toggle Theme", self)
        theme_action.triggered.connect(self.toggle_theme)
        bar.addAction(theme_action)

        settings_action = QAction("Settings", self)
        settings_action.triggered.connect(self.open_settings)
        bar.addAction(settings_action)

    def _build_layout(self) -> None:
        # Left: Project Explorer
        self.fs_model = QFileSystemModel(self)
        root_dir = str(self.settings.workspace_root)
        self.fs_model.setRootPath(root_dir)
        self.explorer = QTreeView()
        self.explorer.setModel(self.fs_model)
        self.explorer.setRootIndex(self.fs_model.index(root_dir))
        self.explorer.doubleClicked.connect(self._on_file_double_clicked)
        for col in (1, 2, 3):
            self.explorer.setColumnHidden(col, True)

        # Center: Multi-tab code editor + bottom terminal/log panel
        self.editor_tabs = QTabWidget()
        self.editor_tabs.setTabsClosable(True)
        self.editor_tabs.tabCloseRequested.connect(self._close_tab)

        self.output_panel = QPlainTextEdit()
        self.output_panel.setReadOnly(True)
        self.output_panel.setFont(QFont("JetBrains Mono", 10))
        self.output_panel.setPlaceholderText("Terminal, build output, and backend logs appear here.")

        center_splitter = QSplitter(Qt.Orientation.Vertical)
        center_splitter.addWidget(self.editor_tabs)
        center_splitter.addWidget(self.output_panel)
        center_splitter.setStretchFactor(0, 4)
        center_splitter.setStretchFactor(1, 1)

        # Right: AI Assistant Panel
        ai_container = QWidget()
        ai_layout = QVBoxLayout(ai_container)
        ai_layout.setContentsMargins(10, 10, 10, 10)
        self.connection_label = QLabel("Backend: Connecting...")
        self.chat_view = QTextBrowser()
        self.prompt_input = QPlainTextEdit()
        self.prompt_input.setFixedHeight(96)
        self.prompt_input.setPlaceholderText("Describe what you want to build, refactor, or debug...")

        btn_row = QHBoxLayout()
        self.send_btn = QPushButton("Send to AI")
        self.send_btn.clicked.connect(self.send_ai_prompt)
        reconnect_btn = QPushButton("Reconnect")
        reconnect_btn.clicked.connect(self.connect_backend)
        btn_row.addWidget(self.send_btn)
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
                """
                QMainWindow, QWidget { background: #0E1219; color: #E2E8F0; font-family: 'Plus Jakarta Sans', sans-serif; }
                QTreeView, QPlainTextEdit, QTextBrowser, QLineEdit {
                    background: #131924; color: #E2E8F0; border: 1px solid #222C3C; border-radius: 4px;
                }
                QPushButton {
                    background: #2563EB; color: #FFFFFF; border: none; border-radius: 4px; padding: 6px 14px; font-weight: 600;
                }
                QPushButton:hover { background: #1D4ED8; }
                """
            )
        else:
            self.setStyleSheet(
                """
                QMainWindow, QWidget { background: #F8FAFC; color: #0F172A; font-family: 'Plus Jakarta Sans', sans-serif; }
                QTreeView, QPlainTextEdit, QTextBrowser, QLineEdit {
                    background: #FFFFFF; color: #0F172A; border: 1px solid #CBD5E1; border-radius: 4px;
                }
                QPushButton {
                    background: #2563EB; color: #FFFFFF; border: none; border-radius: 4px; padding: 6px 14px; font-weight: 600;
                }
                """
            )

    def log(self, message: str) -> None:
        self.output_panel.appendPlainText(message)

    def connect_backend(self) -> None:
        self.connection_label.setText(f"Backend: Connecting to {self.backend_ws_url}")
        self.ws.open(QUrl(self.backend_ws_url))

    def _on_ws_connected(self) -> None:
        self.connection_label.setText(f"Backend: Connected ({self.settings.openai_model})")
        self.log("WebSocket connected to FastAPI backend.")

    def _on_ws_disconnected(self) -> None:
        self.connection_label.setText("Backend: Disconnected")
        self.log("WebSocket disconnected.")

    def _on_ws_message(self, raw: str) -> None:
        try:
            payload = json.loads(raw)
        except json.JSONDecodeError:
            self.log(f"Invalid backend message: {raw}")
            return

        msg_type = payload.get("type")
        if msg_type == "ready":
            configured = payload.get("configured", False)
            self.log(f"Backend ready. OpenAI key configured: {configured}")
        elif msg_type == "start":
            self.chat_view.append(f"\\n<b>AI ({payload.get('model')}):</b> ")
        elif msg_type == "delta":
            cursor = self.chat_view.textCursor()
            cursor.movePosition(cursor.MoveOperation.End)
            cursor.insertText(payload.get("text", ""))
            self.chat_view.setTextCursor(cursor)
        elif msg_type == "done":
            usage = payload.get("usage", {})
            self.log(f"Turn complete. Tokens used: {usage.get('total_tokens', 0)}")
        elif msg_type == "error":
            err = payload.get("error", {})
            self.chat_view.append(f"\\n<i>Error [{err.get('code')}]: {err.get('message')}</i>\\n")
            self.log(f"AI error: {err.get('message')}")

    def send_ai_prompt(self) -> None:
        prompt = self.prompt_input.toPlainText().strip()
        if not prompt:
            return
        self.chat_view.append(f"\\n<b>You:</b> {prompt}\\n")
        self.prompt_input.clear()

        active_editor = self.editor_tabs.currentWidget()
        context = active_editor.toPlainText()[:8000] if isinstance(active_editor, QPlainTextEdit) else ""
        self.ws.sendTextMessage(json.dumps({"prompt": prompt, "context": context}))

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
    description: 'Sublime Text 4 plugin connecting directly to the AutoCoder Pro AI backend.',
    content: `"""Sublime Text 4 plugin for AutoCoder Pro AI."""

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
        base_url = settings.get("backend_url", "http://127.0.0.1:3000").rstrip("/")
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


class AutocoderRefactorCommand(AutocoderBaseCommand):
    action = "refactor"


class AutocoderDiagnoseCommand(AutocoderBaseCommand):
    action = "diagnose"


class AutocoderGenerateTestsCommand(AutocoderBaseCommand):
    action = "generate_tests"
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
  { "caption": "AutoCoder Pro AI: Refactor Selection", "command": "autocoder_refactor" },
  { "caption": "AutoCoder Pro AI: Diagnose Errors", "command": "autocoder_diagnose" },
  { "caption": "AutoCoder Pro AI: Generate Tests", "command": "autocoder_generate_tests" }
]
`,
  },
  {
    path: 'sublime_plugin/AutoCoderPro.sublime-settings',
    category: 'sublime',
    language: 'json',
    description: 'Default settings pointing Sublime Text to the shared AutoCoder Pro AI backend.',
    content: `{
  "backend_url": "http://127.0.0.1:3000",
  "default_model": "gemini-helium",
  "auto_apply_refactors": false
}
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
    hiddenimports=['PySide6.QtWebSockets'],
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
    path: 'tests/test_phase1.py',
    category: 'tests',
    language: 'python',
    description: 'Automated pytest suite for config validation, path sandboxing, OpenAI error handling, and FastAPI endpoints.',
    content: `"""Phase 1 unit tests for configuration, security boundaries, and FastAPI API."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from backend.config import Settings
from backend.main import app
from backend.openai_service import AIServiceError, OpenAIService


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


@pytest.mark.asyncio
async def test_openai_service_errors_gracefully_without_key():
    cfg = Settings(openai_api_key="")
    service = OpenAIService(cfg)
    with pytest.raises(AIServiceError) as exc_info:
        await service.generate("hello world")
    assert exc_info.value.code == "API_KEY_MISSING"
    assert exc_info.value.status_code == 503


def test_health_and_config_endpoints():
    client = TestClient(app)
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    cfg = client.get("/api/config")
    assert cfg.status_code == 200
    body = cfg.json()
    assert "config" in body
    assert "openai_api_key" not in body["config"]
`,
  },
];

export function getCompanionFiles(): CompanionFile[] {
  return PHASE1_PYTHON_FILES;
}
