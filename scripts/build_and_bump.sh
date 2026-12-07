#!/usr/bin/env bash
set -euo pipefail

# Build release WASM, remove wasm-pack's auto-generated web/pkg/.gitignore,
# and bump ?v= cache-buster across web/index.html, web/main.js, and web/studio_stage.js.
# Usage:
#   ./scripts/build_and_bump.sh            # uses timestamp tag, e.g. v20261207_2005
#   ./scripts/build_and_bump.sh phase8_9_r2

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

VER="${1:-v$(date +%Y%m%d_%H%M)}"

echo "==> 1/3 Building release WASM into web/pkg ..."
wasm-pack build --target web --out-dir web/pkg --release

echo "==> 2/3 Removing web/pkg/.gitignore so Git tracks WASM artifacts ..."
rm -f web/pkg/.gitignore

echo "==> 3/3 Bumping ?v= cache-buster to ?v=${VER} ..."
python3 - "$VER" <<'PY'
import re, sys

ver = sys.argv[1]
files = ["web/index.html", "web/main.js", "web/studio_stage.js"]
for path in files:
    text = open(path, encoding="utf-8").read()
    updated, count = re.subn(r'\?v=[A-Za-z0-9_.-]+', f'?v={ver}', text)
    open(path, "w", encoding="utf-8").write(updated)
    print(f"   {path}: updated {count} reference(s) -> ?v={ver}")
PY

echo "Done! Next: git add -A && git commit -m \"release: ${VER}\" && git push origin main"
