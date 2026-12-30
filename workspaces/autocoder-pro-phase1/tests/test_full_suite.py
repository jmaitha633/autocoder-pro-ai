"""Full test suite for JKcode AI (Phases 1-8)."""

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
    pm.write_file("demo", "app.py", "print('v1')\n")
    pm.write_file("demo", "app.py", "print('v2')\n")
    backups = pm.list_backups("demo")
    assert len(backups) == 1
    pm.restore_backup("demo", backups[0], "app.py")
    assert pm.read_file("demo", "app.py") == "print('v1')\n"
    matches = pm.search("demo", "print")
    assert len(matches) == 1
    assert len(pm.export_zip_bytes("demo")) > 0
    pm.rename_entry("demo", "app.py", "main.py")
    assert pm.read_file("demo", "main.py") == "print('v1')\n"


def test_context_engine_detects_frameworks(tmp_path):
    cfg = Settings(default_project_dir=str(tmp_path))
    pm = ProjectManager(cfg)
    pm.create_project("api", "API")
    pm.write_file("api", "requirements.txt", "fastapi>=0.115\npytest>=8.0\n")
    pm.write_file("api", "main.py", "from fastapi import FastAPI\n")
    analysis = ContextEngine(pm).analyze_project("api")
    assert "fastapi" in analysis["frameworks"]
    assert analysis["languages"]["python"] == 1


def test_sandbox_security_scan_and_compile(tmp_path):
    cfg = Settings(default_project_dir=str(tmp_path))
    pm = ProjectManager(cfg)
    pm.create_project("sec", "Sec")
    pm.write_file("sec", "bad.py", "eval('1+1')\n")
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
