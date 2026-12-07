#!/usr/bin/env bash
set -euo pipefail

# Build release WASM, run wasm-opt -O3 (when binaryen is installed),
# remove wasm-pack's auto-generated web/pkg/.gitignore, and bump ?v= cache-buster
# across web/index.html, web/main.js, and web/studio_stage.js.
#
# Usage:
#   ./scripts/build_and_bump.sh            # uses timestamp tag, e.g. v20261207_2140
#   ./scripts/build_and_bump.sh phase8_9_r2

export PATH="$HOME/.cargo/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

VER="${1:-v$(date +%Y%m%d_%H%M)}"
WASM_FILE="web/pkg/halftone_sculpt_studio_bg.wasm"

echo "==> 1/4 Building release WASM into web/pkg ..."
wasm-pack build --target web --out-dir web/pkg --release

echo "==> 2/4 Optimizing WASM with wasm-opt -O3 ..."
if command -v wasm-opt >/dev/null 2>&1; then
  BEFORE_BYTES=$(wc -c < "$WASM_FILE" | tr -d ' ')
  TMP_WASM="${WASM_FILE}.opt.wasm"
  wasm-opt -O3 --enable-bulk-memory --enable-nontrapping-float-to-int "$WASM_FILE" -o "$TMP_WASM"
  mv "$TMP_WASM" "$WASM_FILE"
  AFTER_BYTES=$(wc -c < "$WASM_FILE" | tr -d ' ')
  python3 - "$BEFORE_BYTES" "$AFTER_BYTES" <<'PY'
import sys
b, a = int(sys.argv[1]), int(sys.argv[2])
diff = b - a
pct = (diff / b * 100.0) if b else 0.0
print(f"   wasm-opt -O3: {b:,} B ({b/1024:.1f} KB) -> {a:,} B ({a/1024:.1f} KB) [{pct:+.1f}% saved]")
PY
else
  echo "   [skip] wasm-opt not found. Install once with: brew install binaryen"
fi

echo "==> 3/4 Removing web/pkg/.gitignore so Git tracks WASM artifacts ..."
rm -f web/pkg/.gitignore

echo "==> 4/4 Bumping ?v= cache-buster to ?v=${VER} ..."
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
