"""Entry point for JKcode AI PySide6 Desktop IDE."""

from __future__ import annotations

import sys

from PySide6.QtWidgets import QApplication

from desktop.ide_window import AutoCoderWindow


def main() -> int:
    app = QApplication(sys.argv)
    app.setApplicationName("JKcode AI")
    window = AutoCoderWindow()
    window.show()
    return app.exec()


if __name__ == "__main__":
    raise SystemExit(main())
