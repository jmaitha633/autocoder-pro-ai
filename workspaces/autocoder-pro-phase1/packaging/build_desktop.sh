#!/usr/bin/env bash
set -euo pipefail
pyinstaller --clean --noconfirm packaging/autocoder_pro.spec
echo "Packaged desktop app available in dist/AutoCoderProAI/"
