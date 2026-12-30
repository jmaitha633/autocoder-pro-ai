"""Complete FastAPI backend with WebSocket streaming for JKcode AI (Phases 1-8)."""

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
    logger.info("JKcode AI backend initialized.")
    yield


app = FastAPI(title="JKcode AI Backend", version="1.0.0", lifespan=lifespan)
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
            prompt=f"Action: {body.action}\nFile: {body.filePath} ({body.language})\nInstruction: {body.instruction}\nCode:\n{body.code}",
            system_instruction="You are JKcode AI serving Sublime Text. Return clear explanation and safe code.",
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
