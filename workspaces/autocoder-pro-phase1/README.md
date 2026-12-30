# JKcode AI — Complete Edition (Phases 1–8)

Autonomous AI software development IDE with a standalone **PySide6 Desktop IDE**, **FastAPI + WebSocket Backend**, **OpenAI Responses API Engine**, **6-Agent Orchestrator**, **Sandboxed Verification & Git Integration**, **Sublime Text 4 Plugin**, **Docker/PostgreSQL Config**, and **Automated Pytest Suite**.

## Completed Phases

- **Phase 1 — Core Desktop & Backend**: PySide6 desktop IDE, FastAPI + WebSocket (`/ws/chat`), OpenAI Responses API service, typed configuration manager, SQLAlchemy models.
- **Phase 2 — Project Management & File CRUD**: Sandboxed project manager (`backend/project_manager.py`) with create, read, write, rename, delete, search, backup snapshots, restore, and ZIP export.
- **Phase 3 — Context Engine**: Framework/dependency detection and token-budgeted file relevance ranking (`backend/context_engine.py`).
- **Phase 4 — Autonomous Agent Orchestration**: 6 specialized agents (`architect`, `project_manager`, `developer`, `reviewer`, `tester`, `debugger`) running PLAN → GENERATE → REVIEW → APPLY → TEST → DIAGNOSE → REPAIR → VERIFY with staged diff approval (`backend/agents.py`).
- **Phase 5 — Controlled Testing & Debugging**: Allowlisted `shell=False` command runner, syntax verification, pytest/unittest/node checks, and static security scanning (`backend/sandbox.py`).
- **Phase 6 — Sublime Text 4 Plugin**: Full editor commands (generate, explain, rewrite, refactor, create file, modify multiple files, diagnose, generate tests) connected to `/api/bridge/sublime`.
- **Phase 7 — Live Preview, Git & History**: Project-scoped Git service (`backend/git_service.py`), backup history restoration, and responsive preview controls.
- **Phase 8 — Security, Tests & Packaging**: Hardened path confinement, audit logging, comprehensive pytest suite (`tests/test_full_suite.py`), PyInstaller spec, Dockerfile, and docker-compose PostgreSQL setup.

## Quickstart

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Add OPENAI_API_KEY in .env (never commit .env)
./run_backend.sh
# In a second terminal:
./run_desktop.sh
```

## Automated Tests

```bash
pytest -v
```

## Optional Production PostgreSQL

```bash
docker compose up -d
```
