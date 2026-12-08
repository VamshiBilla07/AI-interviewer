#!/usr/bin/env bash
set -eu

cd "$(dirname "$0")/.."
worker_python=".venv/bin/python"
if [ ! -x "$worker_python" ] && [ -x ".venv/Scripts/python.exe" ]; then
  worker_python=".venv/Scripts/python.exe"
fi

if [ ! -x "$worker_python" ]; then
  if [ -z "${HONU_PYTHON:-}" ]; then
    for candidate in python3.13 python3.12 python3.11 python3; do
      if command -v "$candidate" >/dev/null 2>&1 &&
        "$candidate" -c 'import sys; sys.exit(not (3, 11) <= sys.version_info[:2] <= (3, 13))'; then
        HONU_PYTHON="$candidate"
        break
      fi
    done
  fi
  if [ -z "${HONU_PYTHON:-}" ]; then
    printf '%s\n' 'Install Python 3.11â€“3.13, or set HONU_PYTHON to an installed interpreter.' >&2
    exit 1
  fi
  "$HONU_PYTHON" -m venv .venv
fi

if ! "$worker_python" -c 'import aiohttp, dotenv; from livekit.agents import AgentServer; from livekit.plugins import deepgram, elevenlabs, openai, silero' 2>/dev/null; then
  "$worker_python" -m pip install --disable-pip-version-check -r worker/requirements.txt
fi

"$worker_python" worker/interviewer.py download-files
if [ "${NODE_ENV:-}" = production ]; then
  exec "$worker_python" worker/interviewer.py start
fi
exec "$worker_python" worker/interviewer.py dev
