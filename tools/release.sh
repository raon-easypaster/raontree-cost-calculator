#!/bin/zsh
# 라온트리 원가 계산기 새 버전 내기 (깃허브에 올림 — 사용자가 요청했을 때만 실행)
# 사용: zsh tools/release.sh <새 버전> <바뀐 점.md>
#   예) zsh tools/release.sh 0.2.0 ~/Desktop/바뀐점.md
# 하는 일: 버전 적기 → 점검 + 배포 파일(build_dist.sh) → 커밋·푸시 → 깃허브 릴리스(맥·윈도우 zip + SHA256SUMS)
set -e
VER="$1"; NOTES="$2"
[[ "$VER" =~ '^[0-9]+\.[0-9]+\.[0-9]+$' ]] || { echo "사용: zsh tools/release.sh <새 버전 예: 0.2.0> <바뀐 점.md>"; exit 1; }
[ -f "$NOTES" ] || { echo "바뀐 점 파일이 없어요: $NOTES"; exit 1; }
REPO="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO"
export PATH="/opt/homebrew/opt/node@22/bin:$PATH"
SLUG="$(gh repo view --json nameWithOwner -q .nameWithOwner)"
OLD="$(gh release view --json tagName -q .tagName 2>/dev/null | sed 's/^v//')"; [ -n "$OLD" ] || OLD=0.0.0
node -e "const [a,b]=process.argv.slice(1).map(v=>v.split('.').map(Number));process.exit((a[0]-b[0]||a[1]-b[1]||a[2]-b[2])>0?0:1)" "$VER" "$OLD" \
  || { echo "새 버전($VER)이 지금 배포된 버전($OLD)보다 커야 해요"; exit 1; }
npm version "$VER" --no-git-tag-version >/dev/null
zsh tools/build_dist.sh "$REPO/release"
BODY="$(mktemp)"
{
  echo "## 라온트리 원가 계산기 v$VER"; echo
  cat "$NOTES"; echo
  echo "### 받기"
  echo "| 컴퓨터 | 파일 |"; echo "|---|---|"
  echo "| 맥 | [RaontreeCost-mac.zip](https://github.com/$SLUG/releases/download/v$VER/RaontreeCost-mac.zip) |"
  echo "| 윈도우 | [RaontreeCost-windows.zip](https://github.com/$SLUG/releases/download/v$VER/RaontreeCost-windows.zip) |"
  echo; echo "이미 쓰고 계시면 폴더를 새 것으로 바꾸고 같은 브라우저로 여세요. 자료는 그대로 남습니다."
} > "$BODY"
git add -A
git commit -m "v$VER" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git push
gh release create "v$VER" release/RaontreeCost-mac.zip release/RaontreeCost-windows.zip release/RaontreeCost-app.html release/SHA256SUMS.txt --title "라온트리 원가 계산기 v$VER" --notes-file "$BODY"
echo "✓ v$VER 배포 완료: https://github.com/$SLUG/releases/tag/v$VER"
