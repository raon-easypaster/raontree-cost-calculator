#!/bin/zsh
# 맥 앱 만들기: AppleScript → .app + 로고 아이콘 + 업데이트 도구 + raontreecost:// 주소 등록 + 임시 서명
# 사용: zsh tools/make_mac_app.sh <만들 .app 경로> [자료 폴더 고정 경로(바탕화면 앱용)]
set -e
T="$(cd "$(dirname "$0")" && pwd)"
APP="$1"; FIXED="${2:-}"
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
SRC="$T/app.applescript"
if [ -n "$FIXED" ]; then
  python3 - "$SRC" "$W/app.applescript" "$FIXED" <<'PY'
import sys
s = open(sys.argv[1], encoding="utf-8").read()
d = sys.argv[3].replace('\\', '\\\\').replace('"', '\\"')
old = 'property fixedDir : ""'
assert old in s
s = s.replace(old, f'property fixedDir : "{d}"', 1)
assert 'property autoUpdate : true' in s
s = s.replace('property autoUpdate : true', 'property autoUpdate : false', 1)
open(sys.argv[2], "w", encoding="utf-8").write(s)
PY
  SRC="$W/app.applescript"
fi
rm -rf "$APP"
osacompile -o "$APP" "$SRC"
IC="$W/icon.iconset"; mkdir -p "$IC"
for s in 16 32 128 256 512; do
  sips -z $s $s "$T/icon.png" --out "$IC/icon_${s}x${s}.png" >/dev/null
  sips -z $((s*2)) $((s*2)) "$T/icon.png" --out "$IC/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$IC" -o "$APP/Contents/Resources/applet.icns"
# 새 macOS 의 osacompile 은 기본 아이콘을 Assets.car(CFBundleIconName)에 넣어 applet.icns 보다 먼저 씀 → 로고가 안 보임
rm -f "$APP/Contents/Resources/Assets.car"
/usr/libexec/PlistBuddy -c "Delete :CFBundleIconName" "$APP/Contents/Info.plist" 2>/dev/null || true
cp "$T/update.sh" "$APP/Contents/Resources/update.sh"
chmod +x "$APP/Contents/Resources/update.sh"
PL="$APP/Contents/Info.plist"
if [ -n "$FIXED" ]; then BID=io.github.raon-easypaster.raontree-cost.personal; else BID=io.github.raon-easypaster.raontree-cost; fi
/usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier $BID" "$PL" 2>/dev/null || /usr/libexec/PlistBuddy -c "Add :CFBundleIdentifier string $BID" "$PL"
[ -n "$FIXED" ] || /usr/libexec/PlistBuddy -c "Add :CFBundleURLTypes array" \
  -c "Add :CFBundleURLTypes:0 dict" \
  -c "Add :CFBundleURLTypes:0:CFBundleURLName string 라온트리 원가 계산기 업데이트" \
  -c "Add :CFBundleURLTypes:0:CFBundleURLSchemes array" \
  -c "Add :CFBundleURLTypes:0:CFBundleURLSchemes:0 string raontreecost" "$PL"
codesign --force --deep -s - "$APP" 2>/dev/null
# 로고 아이콘이 실제로 쓰이는지 확인 (기본 아이콘으로 돌아가는 일을 다시 막는 점검)
[ ! -e "$APP/Contents/Resources/Assets.car" ] && ! /usr/libexec/PlistBuddy -c "Print :CFBundleIconName" "$APP/Contents/Info.plist" >/dev/null 2>&1 \
  && [ "$(/usr/libexec/PlistBuddy -c "Print :CFBundleIconFile" "$APP/Contents/Info.plist")" = applet ] \
  || { echo "✗ 맥 앱 아이콘이 로고로 설정되지 않았어요"; exit 1; }
touch "$APP"
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$APP" 2>/dev/null || true
