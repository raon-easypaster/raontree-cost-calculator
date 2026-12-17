#!/bin/zsh
# 목사님 개인판 만들기: 실제 라온트리 메뉴판(private/profile.ts)으로 빌드해 바탕화면 아이콘으로 연다.
# 깃허브에 올리지 않는다. 결과:
#   ~/Desktop/cysjavis/raontree-tools/라온트리원가계산기/라온트리원가계산기.html  (자료 저장되는 파일 — 경로 고정)
#   ~/Desktop/라온트리 원가 계산기.app  (로고 아이콘, 두 번 누르면 위 파일을 엶)
# 사용: zsh tools/build_private.sh
set -e
T="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$T/.." && pwd)"
cd "$REPO"
export PATH="/opt/homebrew/opt/node@22/bin:$PATH"
DEST="${RAONTREE_PRIVATE_DIR:-$HOME/Desktop/cysjavis/raontree-tools/라온트리원가계산기}"
APP="${RAONTREE_PRIVATE_APP:-$HOME/Desktop/라온트리 원가 계산기.app}"
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
[ -f private/profile.ts ] || { echo "✗ private/profile.ts 가 없어요"; exit 1; }

echo "▶ 개인판 빌드 (실제 메뉴판)…"
RAONTREE_PROFILE=private npx vite build --outDir "$W/dist" >/dev/null
node "$T/single-file.mjs" "$W/dist" "$W/app.html"
echo "▶ 개인판 화면 점검…"
SMOKE_PROFILE=private node "$T/smoke-test.mjs" "$W/app.html"

mkdir -p "$DEST"
H="$DEST/라온트리원가계산기.html"
if [ -f "$H" ]; then mkdir -p "$DEST/이전 버전"; find "$DEST/이전 버전" -maxdepth 1 -name '*.html' -delete; cp -p "$H" "$DEST/이전 버전/라온트리원가계산기-이전.html"; fi
cp "$W/app.html" "$H.new" && mv -f "$H.new" "$H"
[ -f docs/manual.html ] && python3 - docs/manual.html "$DEST/사용설명서.html" <<'PY'
import base64, re, sys, os
src, out = sys.argv[1], sys.argv[2]
s = open(src, encoding="utf-8").read(); base = os.path.dirname(src)
s = re.sub(r'src="(img/[^"]+\.png)"', lambda m: 'src="data:image/png;base64,' + base64.b64encode(open(os.path.join(base, m.group(1)), "rb").read()).decode() + '"', s)
open(out, "w", encoding="utf-8").write(s)
PY

echo "▶ 바탕화면 아이콘…"
zsh "$T/make_mac_app.sh" "$APP" "$DEST"
touch "$APP"
echo "✓ 개인판: $H"
echo "✓ 바탕화면 아이콘: $APP"
