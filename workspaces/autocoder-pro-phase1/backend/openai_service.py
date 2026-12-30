"""OpenAI API connection manager with validation, streaming, and typed errors."""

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
        "You are JKcode AI, an autonomous software development engine. "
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
        full_input = f"Project Context:\n{context}\n\nRequest:\n{prompt}" if context else prompt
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
        full_input = f"Project Context:\n{context}\n\nRequest:\n{prompt}" if context else prompt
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
