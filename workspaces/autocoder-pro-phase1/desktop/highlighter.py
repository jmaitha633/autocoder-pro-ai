"""Syntax highlighter for the PySide6 code editor."""

from __future__ import annotations

import re

from PySide6.QtGui import QColor, QFont, QSyntaxHighlighter, QTextCharFormat


def make_format(color: str, bold: bool = False) -> QTextCharFormat:
    fmt = QTextCharFormat()
    fmt.setForeground(QColor(color))
    if bold:
        fmt.setFontWeight(QFont.Weight.Bold)
    return fmt


class CodeHighlighter(QSyntaxHighlighter):
    PYTHON_KEYWORDS = (
        "and|as|assert|async|await|break|class|continue|def|del|elif|else|except|"
        "False|finally|for|from|global|if|import|in|is|lambda|None|nonlocal|not|"
        "or|pass|raise|return|True|try|while|with|yield|function|const|let|var|export"
    )

    def __init__(self, parent, dark: bool = True) -> None:
        super().__init__(parent)
        self.rules: list[tuple[re.Pattern[str], QTextCharFormat]] = []
        self.set_theme(dark)

    def set_theme(self, dark: bool) -> None:
        kw_color = "#60A5FA" if dark else "#1D4ED8"
        str_color = "#86EFAC" if dark else "#15803D"
        cmt_color = "#64748B"
        num_color = "#FCD34D" if dark else "#B45309"
        self.rules = [
            (re.compile(rf"\b({self.PYTHON_KEYWORDS})\b"), make_format(kw_color, bold=True)),
            (re.compile(r"\b[0-9]+(\.[0-9]+)?\b"), make_format(num_color)),
            (re.compile(r'"[^"\\]*(\\.[^"\\]*)*"'), make_format(str_color)),
            (re.compile(r"'[^'\\]*(\\.[^'\\]*)*'"), make_format(str_color)),
            (re.compile(r"#.*$"), make_format(cmt_color)),
            (re.compile(r"//.*$"), make_format(cmt_color)),
        ]
        self.rehighlight()

    def highlightBlock(self, text: str) -> None:  # noqa: N802
        for pattern, fmt in self.rules:
            for match in pattern.finditer(text):
                self.setFormat(match.start(), match.end() - match.start(), fmt)
