"""Project understanding & token-budgeted context manager (Phase 3)."""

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
            "Files:\n" + "\n".join(analysis["files"][:120]),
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
            block = f"\n--- {rel} ---\n{snippet}"
            chunks.append(block)
            used += len(block)

        return "\n".join(chunks)
