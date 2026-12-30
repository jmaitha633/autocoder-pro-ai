"""Standalone PySide6 desktop IDE for JKcode AI (Phases 1-8)."""

from __future__ import annotations

import json
from pathlib import Path

from PySide6.QtCore import Qt, QUrl
from PySide6.QtGui import QAction, QDesktopServices, QFont, QKeySequence
from PySide6.QtWebSockets import QWebSocket
from PySide6.QtWidgets import (
    QDialog,
    QDialogButtonBox,
    QFileDialog,
    QFileSystemModel,
    QFormLayout,
    QHBoxLayout,
    QInputDialog,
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
from backend.git_service import GitService
from backend.project_manager import ProjectManager
from backend.sandbox import SandboxRunner
from desktop.highlighter import CodeHighlighter


class SettingsDialog(QDialog):
    def __init__(self, backend_url: str, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setWindowTitle("JKcode AI — Settings")
        self.resize(480, 280)
        cfg = get_settings().public_summary()

        layout = QFormLayout(self)
        self.url_input = QLineEdit(backend_url)
        layout.addRow("Backend WebSocket URL:", self.url_input)
        layout.addRow("AI Provider:", QLabel("OpenAI Responses API (env: OPENAI_API_KEY)"))
        layout.addRow("Model:", QLabel(str(cfg["openai_model"])))
        layout.addRow("Key Status:", QLabel("Configured" if cfg["openai_configured"] else "Missing in .env"))
        layout.addRow("Database:", QLabel(str(cfg["database_driver"])))
        layout.addRow("Workspace Root:", QLabel(str(cfg["workspace_root"])))

        buttons = QDialogButtonBox(QDialogButtonBox.StandardButton.Ok | QDialogButtonBox.StandardButton.Cancel)
        buttons.accepted.connect(self.accept)
        buttons.rejected.connect(self.reject)
        layout.addRow(buttons)


class AutoCoderWindow(QMainWindow):
    def __init__(self) -> None:
        super().__init__()
        self.settings = get_settings()
        self.pm = ProjectManager(self.settings)
        self.sandbox = SandboxRunner(self.settings, self.pm)
        self.git = GitService(self.pm)
        self.dark_theme = True
        self.active_project_id = "default"
        self.backend_ws_url = f"ws://{self.settings.autocoder_host}:{self.settings.autocoder_port}/ws/chat"
        self.current_file_paths: dict[int, Path] = {}

        self.setWindowTitle("JKcode AI — Desktop IDE")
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

        for label, shortcut, handler in (
            ("Open Folder", "Ctrl+O", self.choose_project_folder),
            ("Save", "Ctrl+S", self.save_current_file),
            ("Run Check", "Ctrl+Shift+T", self.run_security_check),
            ("Git Status", "", self.show_git_status),
            ("Preview in Browser", "", self.open_live_preview),
            ("Toggle Theme", "", self.toggle_theme),
            ("Settings", "", self.open_settings),
        ):
            action = QAction(label, self)
            if shortcut:
                action.setShortcut(QKeySequence(shortcut))
            action.triggered.connect(handler)
            bar.addAction(action)

    def _build_layout(self) -> None:
        self.fs_model = QFileSystemModel(self)
        root_dir = str(self.settings.workspace_root)
        self.fs_model.setRootPath(root_dir)
        self.explorer = QTreeView()
        self.explorer.setModel(self.fs_model)
        self.explorer.setRootIndex(self.fs_model.index(root_dir))
        self.explorer.doubleClicked.connect(self._on_file_double_clicked)
        for col in (1, 2, 3):
            self.explorer.setColumnHidden(col, True)

        self.editor_tabs = QTabWidget()
        self.editor_tabs.setTabsClosable(True)
        self.editor_tabs.tabCloseRequested.connect(self._close_tab)

        self.output_panel = QPlainTextEdit()
        self.output_panel.setReadOnly(True)
        self.output_panel.setFont(QFont("JetBrains Mono", 10))
        self.output_panel.setPlaceholderText("Terminal, tests, Git status, and security scan output appear here.")

        center_splitter = QSplitter(Qt.Orientation.Vertical)
        center_splitter.addWidget(self.editor_tabs)
        center_splitter.addWidget(self.output_panel)
        center_splitter.setStretchFactor(0, 4)
        center_splitter.setStretchFactor(1, 1)

        ai_container = QWidget()
        ai_layout = QVBoxLayout(ai_container)
        ai_layout.setContentsMargins(10, 10, 10, 10)
        self.connection_label = QLabel("Backend: Connecting...")
        self.chat_view = QTextBrowser()
        self.prompt_input = QPlainTextEdit()
        self.prompt_input.setFixedHeight(96)
        self.prompt_input.setPlaceholderText("Describe what you want to build, refactor, or debug...")

        btn_row = QHBoxLayout()
        send_btn = QPushButton("Send to AI")
        send_btn.clicked.connect(self.send_ai_prompt)
        reconnect_btn = QPushButton("Reconnect")
        reconnect_btn.clicked.connect(self.connect_backend)
        btn_row.addWidget(send_btn)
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
                "QMainWindow, QWidget { background: #0E1219; color: #E2E8F0; }"
                "QTreeView, QPlainTextEdit, QTextBrowser, QLineEdit { background: #131924; color: #E2E8F0; border: 1px solid #222C3C; }"
                "QPushButton { background: #2563EB; color: #FFFFFF; border: none; border-radius: 4px; padding: 6px 14px; font-weight: 600; }"
            )
        else:
            self.setStyleSheet(
                "QMainWindow, QWidget { background: #F8FAFC; color: #0F172A; }"
                "QTreeView, QPlainTextEdit, QTextBrowser, QLineEdit { background: #FFFFFF; color: #0F172A; border: 1px solid #CBD5E1; }"
                "QPushButton { background: #2563EB; color: #FFFFFF; border: none; border-radius: 4px; padding: 6px 14px; font-weight: 600; }"
            )

    def log(self, message: str) -> None:
        self.output_panel.appendPlainText(message)

    def connect_backend(self) -> None:
        self.connection_label.setText(f"Backend: Connecting to {self.backend_ws_url}")
        self.ws.open(QUrl(self.backend_ws_url))

    def _on_ws_connected(self) -> None:
        self.connection_label.setText(f"Backend: Connected ({self.settings.openai_model})")
        self.log("WebSocket connected.")

    def _on_ws_disconnected(self) -> None:
        self.connection_label.setText("Backend: Disconnected")

    def _on_ws_message(self, raw: str) -> None:
        try:
            payload = json.loads(raw)
        except json.JSONDecodeError:
            return
        msg_type = payload.get("type")
        if msg_type == "start":
            self.chat_view.append(f"\n<b>AI ({payload.get('model')}):</b> ")
        elif msg_type == "delta":
            cursor = self.chat_view.textCursor()
            cursor.movePosition(cursor.MoveOperation.End)
            cursor.insertText(payload.get("text", ""))
            self.chat_view.setTextCursor(cursor)
        elif msg_type == "error":
            err = payload.get("error", {})
            self.chat_view.append(f"\n<i>Error [{err.get('code')}]: {err.get('message')}</i>\n")

    def send_ai_prompt(self) -> None:
        prompt = self.prompt_input.toPlainText().strip()
        if not prompt:
            return
        self.chat_view.append(f"\n<b>You:</b> {prompt}\n")
        self.prompt_input.clear()
        active_editor = self.editor_tabs.currentWidget()
        context = active_editor.toPlainText()[:8000] if isinstance(active_editor, QPlainTextEdit) else ""
        self.ws.sendTextMessage(json.dumps({"prompt": prompt, "context": context}))

    def run_security_check(self) -> None:
        try:
            res = self.sandbox.run_check(self.active_project_id, "security_scan")
            self.log(f"[SECURITY] {res['status'].upper()}: {res['output']}")
        except Exception as exc:
            self.log(f"[SECURITY] Error: {exc}")

    def show_git_status(self) -> None:
        try:
            st = self.git.status(self.active_project_id)
            self.log(f"[GIT] Branch={st['branch'] or 'uninitialized'} Changes={len(st['changes'])}")
        except Exception as exc:
            self.log(f"[GIT] Error: {exc}")

    def open_live_preview(self) -> None:
        url, ok = QInputDialog.getText(self, "Live Preview", "Local app URL:", text="http://127.0.0.1:3000")
        if ok and url.startswith(("http://127.0.0.1", "http://localhost")):
            QDesktopServices.openUrl(QUrl(url))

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
