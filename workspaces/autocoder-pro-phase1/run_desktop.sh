#!/usr/bin/env bash
set -euo pipefail
export PYTHONPATH="$(pwd)"
exec python3 -m desktop.main
