"""Controlled command execution, testing, and static security scanning (Phase 5)."""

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
    ("high", "Command Injection", re.compile(r"\b(?:shell\s*=\s*True|os\.system\s*\()"), "Use shell=False with argv list."),
    ("high", "Code Execution", re.compile(r"\beval\s*\("), "Avoid dynamic eval()."),
    ("medium", "XSS Risk", re.compile(r"\bdocument\.write\s*\("), "Use safe textContent bindings."),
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
            out = (proc.stdout + "\n" + proc.stderr).strip()[:MAX_OUTPUT_CHARS]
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
