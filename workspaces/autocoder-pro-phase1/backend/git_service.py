"""Project-scoped Git version control wrapper (Phase 7)."""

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
        self._run(project_id, ["config", "user.name", "JKcode AI"])
        self._run(project_id, ["config", "user.email", "workspace@autocoder.local"])
        return self.status(project_id)

    def commit_all(self, project_id: str, message: str) -> dict[str, Any]:
        clean = message.strip()[:200]
        if not clean:
            raise ValueError("Commit message is required.")
        self._run(project_id, ["add", "-A"])
        ok, output = self._run(project_id, ["commit", "-m", clean])
        return {"ok": ok, "output": output, "status": self.status(project_id)}
