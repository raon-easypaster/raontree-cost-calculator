#!/bin/zsh
# 라온트리 원가 계산기 맥 자동 업데이트 (맥 앱 안 Resources 에 들어감 — 앱 안의 파일은 절대 고치지 않음)
#   update.sh <폴더> check            → "NEW <버전>" / "SAME <버전>" / "OFFLINE"
#   update.sh <폴더> install <버전>   → 확인값(SHA256)이 맞을 때만 폴더의 HTML 을 새 것으로 바꿔 넣음
# 받는 주소는 우리 저장소 releases 로만 제한. 시험에서만 RAONTREE_UPDATE_TEST=1 로 다른 주소 허용.
set -u
DIR="${1:-}"; CMD="${2:-}"; VER="${3:-}"
REPO="raon-easypaster/raontree-cost-calculator"
API="${RAONTREE_UPDATE_API:-https://api.github.com/repos/$REPO/releases/latest}"
PAGE="${RAONTREE_UPDATE_PAGE:-https://github.com/$REPO/releases/latest}"
DL="${RAONTREE_UPDATE_DL:-https://github.com/$REPO/releases/download}"
if [ "${RAONTREE_UPDATE_TEST:-}" != "1" ]; then
  API="https://api.github.com/repos/$REPO/releases/latest"
  DL="https://github.com/$REPO/releases/download"
  PAGE="https://github.com/$REPO/releases/latest"
fi
ASSET="RaontreeCost-app.html"
MAX=$((20 * 1024 * 1024))
[ -d "$DIR" ] || { echo "ERROR 폴더가 없어요: $DIR"; exit 2; }
HTML="$(ls "$DIR"/*.html 2>/dev/null | grep -v -e '사용설명서' -e 'Manual' | head -1)"
[ -n "$HTML" ] || { echo "ERROR 원가계산기 HTML 파일을 찾지 못했어요"; exit 2; }

version_of() { sed -n 's/.*<meta name="app-version" content="\([0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*\)".*/\1/p' "$1" | head -1; }
newer() { # $1 > $2 ?
  local a=(${(s:.:)1}) b=(${(s:.:)2}) i
  for i in 1 2 3; do
    (( a[i] > b[i] )) && return 0
    (( a[i] < b[i] )) && return 1
  done
  return 1
}
CUR="$(version_of "$HTML")"; [ -n "$CUR" ] || CUR=0.0.0

case "$CMD" in
  check)
    TAG="$(curl -fsSL --max-time 8 -H 'Accept: application/vnd.github+json' "$API" 2>/dev/null | sed -n 's/.*"tag_name"[[:space:]]*:[[:space:]]*"v\{0,1\}\([0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*\)".*/\1/p' | head -1)"
    # API 횟수 제한(시간당 60번)에 걸리면 releases/latest 페이지가 넘겨 주는 주소(…/tag/v버전)로 알아냄
    [ -n "$TAG" ] || TAG="$(curl -fsSI --max-time 8 "$PAGE" 2>/dev/null | tr -d '\r' | sed -n 's#^[Ll]ocation:.*/tag/v\{0,1\}\([0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*\)$#\1#p' | head -1)"
    [ -n "$TAG" ] || { echo "OFFLINE"; exit 0; }
    if newer "$TAG" "$CUR"; then echo "NEW $TAG"; else echo "SAME $CUR"; fi
    ;;
  install)
    [[ "$VER" =~ '^[0-9]+\.[0-9]+\.[0-9]+$' ]] || { echo "ERROR 버전 형식이 이상해요: $VER"; exit 2; }
    newer "$VER" "$CUR" || { echo "SAME $CUR"; exit 0; }
    TMP="$DIR/.update-tmp"; rm -rf "$TMP"; mkdir -p "$TMP"
    trap 'rm -rf "$TMP"' EXIT
    curl -fsSL --max-time 120 --max-filesize $MAX -o "$TMP/SHA256SUMS.txt" "$DL/v$VER/SHA256SUMS.txt" || { echo "ERROR 확인값 파일을 받지 못했어요 (인터넷 확인)"; exit 3; }
    curl -fsSL --max-time 300 --max-filesize $MAX -o "$TMP/$ASSET" "$DL/v$VER/$ASSET" || { echo "ERROR 새 버전 파일을 받지 못했어요 (인터넷 확인)"; exit 3; }
    WANT="$(awk -v f="$ASSET" '$2==f || $2=="*"f {print $1}' "$TMP/SHA256SUMS.txt" | head -1)"
    GOT="$(shasum -a 256 "$TMP/$ASSET" | awk '{print $1}')"
    [ -n "$WANT" ] && [ "$WANT" = "$GOT" ] || { echo "ERROR 받은 파일의 확인값이 맞지 않아 설치하지 않았어요"; exit 4; }
    [ "$(version_of "$TMP/$ASSET")" = "$VER" ] || { echo "ERROR 받은 파일의 버전이 $VER 이 아니라서 설치하지 않았어요"; exit 4; }
    # 예전 버전 한 벌 보관 (가장 최근 것만)
    BK="$DIR/이전 버전"; mkdir -p "$BK"
    find "$BK" -maxdepth 1 -name '*.html' -delete
    cp -p "$HTML" "$BK/$(basename "$HTML" .html)-v$CUR.html"
    # 같은 폴더 안에서 이름만 바꿔 한 번에 교체 (파일 경로가 그대로라 브라우저 자료도 그대로)
    mv -f "$TMP/$ASSET" "$HTML.new" && mv -f "$HTML.new" "$HTML" || { echo "ERROR 파일을 바꿔 넣지 못했어요"; exit 5; }
    echo "INSTALLED $VER"
    ;;
  *) echo "사용: update.sh <폴더> check | install <버전>"; exit 2 ;;
esac
