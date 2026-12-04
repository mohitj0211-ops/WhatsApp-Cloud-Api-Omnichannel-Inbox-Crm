#!/usr/bin/env bash
# Fast preview: build the web app here (≈20 s) and push only the built files to
# the `preview-build` branch, which the Railway "preview" service serves as-is.
# Needs .env.preview (not committed). Live (`main`) is not touched.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$(mktemp -d)"
cd "$ROOT"
set -a; . ./.env.preview; set +a
npx expo export --platform web --output-dir "$OUT/site" > /tmp/preview-export.log 2>&1 || { tail -20 /tmp/preview-export.log; exit 1; }
cp "$OUT/site/+not-found.html" "$OUT/site/404.html"
cp scripts/preview-server.js "$OUT/server.js"
# No dependencies: Railway has nothing to install, so the deploy is just copy + start.
cat > "$OUT/package.json" <<'JSON'
{ "name": "wapp-preview-site", "private": true, "engines": { "node": ">=20" }, "scripts": { "start": "node server.js" } }
JSON
SRC="$(git rev-parse --short HEAD)"
cd "$OUT"
git init -q -b preview-build
git add -A
git -c user.name="Mohit Jain" -c user.email="mohitj0211@gmail.com" commit -q -m "Preview build of ${SRC}"
git push -q -f "$(git -C "$ROOT" remote get-url origin)" preview-build 2>&1 | grep -iv "moved\|new location" || true
echo "Pushed preview build of ${SRC}"
