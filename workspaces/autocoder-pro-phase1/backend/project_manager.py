"""Sandboxed project & file manager with backups, diffs, and search (Phase 2)."""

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
        if "\x00" in rel_path:
            raise ValueError("Null byte detected in path.")
        parts = [p for p in rel_path.replace("\\", "/").lstrip("/").split("/") if p]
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
            readme.write_text(f"# {name}\n\n{description}\n", encoding="utf-8")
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
