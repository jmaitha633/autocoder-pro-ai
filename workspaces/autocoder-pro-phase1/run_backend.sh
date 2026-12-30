#!/usr/bin/env bash
set -euo pipefail
export PYTHONPATH="$(pwd)"
exec uvicorn backend.main:app --host "${AUTOCODER_HOST:-127.0.0.1}" --port "${AUTOCODER_PORT:-8000}" --reload
