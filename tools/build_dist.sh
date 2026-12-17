#!/bin/zsh
# 라온트리 원가 계산기 배포 파일 만들기: 맥 zip + 윈도우 zip + SHA256SUMS.txt
#   + 웹에서 바로 쓰는 판(docs/app/index.html, 깃허브 페이지)
# 사용: zsh tools/build_dist.sh [출력 폴더, 기본 release]
#   맨 먼저 자동 점검(타입·계산 테스트·빌드·파일로 열기 화면 점검)을 돌리고,
#   하나라도 실패하면 파일을 만들지 않음 (급할 때만 SKIP_TESTS=1)
set -e
T="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$T/.." && pwd)"
OUT="${1:-$REPO/release}"
cd "$REPO"
export PATH="/opt/homebrew/opt/node@22/bin:$PATH"
VER="$(node -p "require('./package.json').version")"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

if [ "${RAONTREE_PROFILE:-}" = "private" ]; then echo "✗ 개인판(RAONTREE_PROFILE=private)으로는 공개 배포 파일을 만들지 않아요"; exit 1; fi
echo "▶ 빌드…"
npm run build >/dev/null
node "$T/single-file.mjs" dist "$WORK/app.html"
if [ "$SKIP_TESTS" != "1" ]; then
  echo "▶ 자동 점검 (계산 테스트 + 파일로 열기 화면 점검)…"
  npm test --silent || { echo "✗ 계산 테스트가 실패해서 배포 파일을 만들지 않았어요"; exit 1; }
  node "$T/smoke-test.mjs" "$WORK/app.html" || { echo "✗ 화면 점검이 실패해서 배포 파일을 만들지 않았어요"; exit 1; }
  node "$T/update-test.mjs" "$WORK/app.html" || { echo "✗ 업데이트 점검이 실패해서 배포 파일을 만들지 않았어요"; exit 1; }
fi
mkdir -p "$OUT"; OUT="$(cd "$OUT" && pwd)"

# 설명서(docs/manual.html)는 그림을 안에 넣어 파일 하나로 만든다
python3 - "$REPO/docs/manual.html" "$WORK/manual.html" <<'PY'
import base64, re, sys, os
src, out = sys.argv[1], sys.argv[2]
s = open(src, encoding="utf-8").read()
base = os.path.dirname(src)
def inline(m):
    p = os.path.join(base, m.group(1))
    return 'src="data:image/png;base64,' + base64.b64encode(open(p, "rb").read()).decode() + '"'
s = re.sub(r'src="(img/[^"]+\.png)"', inline, s)
assert 'src="img/' not in s
open(out, "w", encoding="utf-8").write(s)
PY

# ── 맥 ──
M="$WORK/mac/라온트리원가계산기"; mkdir -p "$M"
cp "$WORK/app.html" "$M/라온트리원가계산기.html"
cp "$WORK/manual.html" "$M/사용설명서.html"
cp "$T/README-mac.txt" "$M/처음_읽어주세요.txt"
zsh "$T/make_mac_app.sh" "$M/라온트리 원가 계산기.app"
rm -f "$OUT/RaontreeCost-mac.zip"
(cd "$WORK/mac" && ditto -c -k --sequesterRsrc --keepParent "라온트리원가계산기" "$OUT/RaontreeCost-mac.zip")

# ── 윈도우 (파일 이름은 영어만: 윈도우 압축 풀기에서 한글 이름이 깨질 수 있음) ──
W="$WORK/win/RaontreeCost"; mkdir -p "$W"
cp "$WORK/app.html" "$W/RaontreeCost.html"
cp "$WORK/manual.html" "$W/Manual-Korean.html"
python3 - "$T/README-win.txt" "$W/README.txt" <<'PY'
import sys
s = open(sys.argv[1], encoding="utf-8").read().replace("\r\n", "\n").replace("\n", "\r\n")
open(sys.argv[2], "w", encoding="utf-8-sig", newline="").write(s)
PY
python3 - "$T/Start.bat" "$W/Start.bat" <<'PY'
import sys
s = open(sys.argv[1], encoding="utf-8").read().replace("\r\n", "\n").replace("\n", "\r\n")
open(sys.argv[2], "w", encoding="ascii", newline="").write(s)
PY
python3 - "$T/update.ps1" "$W/update.ps1" <<'PY'
import sys
# 윈도우 PowerShell 5 는 BOM 이 있어야 한글 UTF-8 을 바르게 읽음
s = open(sys.argv[1], encoding="utf-8").read().replace("\r\n", "\n").replace("\n", "\r\n")
open(sys.argv[2], "w", encoding="utf-8-sig", newline="").write(s)
PY
cp "$T/icon.png" "$W/icon.png"
rm -f "$OUT/RaontreeCost-windows.zip"
(cd "$WORK/win" && zip -qr -X "$OUT/RaontreeCost-windows.zip" RaontreeCost -x '*.DS_Store')

# 자동 업데이트용 HTML 한 파일 (맥 앱·윈도우 Start.bat 이 받아 확인값을 맞춰 봄)
cp "$WORK/app.html" "$OUT/RaontreeCost-app.html"
(cd "$OUT" && shasum -a 256 RaontreeCost-mac.zip RaontreeCost-windows.zip RaontreeCost-app.html > SHA256SUMS.txt)

# ── 웹판 (깃허브 페이지 docs/app) ──
mkdir -p "$REPO/docs/app"
cp "$WORK/app.html" "$REPO/docs/app/index.html"

ls -la "$OUT"
echo "✓ 버전 v$VER 배포 파일을 만들었어요: $OUT"

# 공개 파일에 실제 매장 메뉴·연락처가 들어가지 않았는지
node "$T/check-public.mjs" "$OUT/RaontreeCost-mac.zip" "$OUT/RaontreeCost-windows.zip" "$OUT/RaontreeCost-app.html" || { echo "✗ 공개 파일에 실제 매장 정보가 들어 있어 멈췄어요"; exit 1; }
