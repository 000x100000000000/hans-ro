#!/bin/bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
trap 'result=$?; if [ "$result" -ne 0 ]; then printf "\nTransfer tool failed. See the player guide. Press Enter to close.\n"; read -r answer; fi' EXIT
if ! command -v python3 >/dev/null 2>&1; then
  printf 'Install Python 3 for macOS first: https://www.python.org/downloads/macos/\n'
  exit 1
fi
python3 -X utf8 scripts/transfer-ui.py
