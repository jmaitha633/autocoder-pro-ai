"""Sublime Text 4 plugin for JKcode AI (Phase 6)."""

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
            sublime.status_message(f"JKcode AI: running {self.action}...")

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
                        lambda: sublime.error_message(f"JKcode AI connection error: {exc}"),
                        0,
                    )

            threading.Thread(target=worker, daemon=True).start()

        self.view.window().show_input_panel(f"JKcode AI ({self.action}):", "", on_done, None, None)

    def _show_result(self, res: dict, region: sublime.Region):
        explanation = res.get("explanation", "")
        new_code = res.get("code", "")
        if new_code and self.action in ("generate", "rewrite", "refactor"):
            self.view.run_command("autocoder_apply_region", {"a": region.a, "b": region.b, "text": new_code})
        panel = self.view.window().create_output_panel("autocoder_pro")
        panel.set_read_only(False)
        panel.run_command("append", {"characters": f"{explanation}\n\n{new_code}\n"})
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
