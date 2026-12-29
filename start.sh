#!/usr/bin/env bash
# Starts Rolltop in the foreground: PORT=8080 ./start.sh
set -euo pipefail
cd "$(dirname "$0")"
export PORT="${PORT:-8080}"
NODE=node
ok() { command -v "$1" >/dev/null 2>&1 && "$1" -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)' 2>/dev/null; }
if ! ok node; then
  command -v npm >/dev/null 2>&1 || { echo "Rolltop needs Node.js 22.13 or newer (https://nodejs.org)." >&2; exit 1; }
  echo "This machine has an older Node.js. Fetching Node 22 for Rolltop only..."
  [ -x .node/node_modules/node/bin/node ] || npm install --prefix .node --no-audit --no-fund --loglevel=error node@22
  export PATH="$PWD/.node/node_modules/node/bin:$PATH"
  ok node || { echo "Could not get a new enough Node.js. Rolltop needs 22.13 or newer." >&2; exit 1; }
fi
STAMP=node_modules/.rolltop-stamp
if [ ! -f "$STAMP" ] || [ package-lock.json -nt "$STAMP" ]; then
  echo "Installing what Rolltop needs (first start only)..."
  npm ci --omit=dev --no-audit --no-fund --loglevel=error
  touch "$STAMP"
fi
"$NODE" tools/build.mjs --release
exec "$NODE" server/main.js
