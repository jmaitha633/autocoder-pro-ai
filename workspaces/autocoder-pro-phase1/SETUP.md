# Setup & Packaging Guide

## 1. Local Environment

1. Install Python 3.11+ and Git.
2. Create a virtual environment and install dependencies:
   ```bash
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   ```
3. Copy `.env.example` to `.env` and configure `OPENAI_API_KEY` and `OPENAI_MODEL`.

## 2. Database Setup

- **Default (SQLite)**: Uses `sqlite:///./autocoder_pro.db` automatically on backend startup.
- **Production (PostgreSQL)**: Start PostgreSQL via `docker compose up -d postgres` and set:
  `DATABASE_URL=postgresql+psycopg://autocoder:change_me@localhost:5432/autocoder_pro`

## 3. Sublime Text 4 Plugin Installation

1. Open Sublime Text → **Preferences → Browse Packages...**
2. Copy the `sublime_plugin/` folder into `Packages/AutoCoderProAI/`.
3. Update `AutoCoderPro.sublime-settings` if your backend runs on a non-default URL (default: `http://127.0.0.1:8000`).
4. Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run any **JKcode AI:** command.

## 4. Desktop Packaging (PyInstaller)

```bash
pip install pyinstaller
./packaging/build_desktop.sh
```
Output binary is generated under `dist/AutoCoderProAI/`.

## 5. Security Checklist

- Never commit `.env` or private API keys.
- All file writes remain strictly confined to `DEFAULT_PROJECT_DIR`.
- Command execution uses allowlisted argument arrays with `shell=False`, 15s timeouts, and output size limits.
- Always review staged AI diffs before approving destructive edits.
