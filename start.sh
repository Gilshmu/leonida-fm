#!/usr/bin/env bash
set -e
PORT=4173
echo "Starting LEONIDA FM on http://localhost:$PORT ..."
if command -v open >/dev/null 2>&1; then open "http://localhost:$PORT";
elif command -v xdg-open >/dev/null 2>&1; then xdg-open "http://localhost:$PORT"; fi

if command -v python3 >/dev/null 2>&1; then
  python3 -m http.server "$PORT"
elif command -v npx >/dev/null 2>&1; then
  npx --yes serve -l "$PORT" .
else
  echo "Install Python 3 or Node.js to run a local server, or deploy to GitHub Pages."
  exit 1
fi
