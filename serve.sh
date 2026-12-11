#!/usr/bin/env sh
# Deezi Street Radar - local server for Android (Termux), Linux and Chromebook (Linux).
# Open http://localhost:8080 in Chrome on the same device. GPS works on localhost.
PORT="${1:-8080}"
cd "$(dirname "$0")" || exit 1
if command -v python3 >/dev/null 2>&1; then PY=python3
elif command -v python >/dev/null 2>&1; then PY=python
else
  if command -v pkg >/dev/null 2>&1; then echo "Installing Python (Termux)..."; pkg install -y python && PY=python
  elif command -v node >/dev/null 2>&1; then echo "Using Node"; exec npx --yes http-server -p "$PORT" -c-1 .
  else echo "Please install Python 3 (sudo apt install python3) and run again."; exit 1; fi
fi
echo "Deezi Street Radar running at http://localhost:$PORT  (Ctrl+C to stop)"
exec "$PY" -m http.server "$PORT" --bind 127.0.0.1
