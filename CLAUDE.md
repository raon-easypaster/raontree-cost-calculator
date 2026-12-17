# 라온트리 원가 계산기 — 작업 규칙

- 사용자에게 하는 설명은 항상 한글로 쓴다.
- Node 22 필요: `export PATH=/opt/homebrew/opt/node@22/bin:$PATH`

## 기존 기능은 항상 유지
- 고치거나 기능을 넣은 뒤, 배포 전에 반드시 `npm run verify` 를 돌려 모두 통과해야 한다. 배포 스크립트(`tools/build_dist.sh`)도 먼저 이 점검을 돌린다.
- 버그를 고치면 그 버그를 다시 잡는 점검을 하나 더한다.
- 기존 기능을 빼거나 동작을 바꿀 때는 먼저 여쭙는다.
- 점검은 실제 자료와 실제 앱을 건드리지 않는다. 화면 점검은 임시 크롬 프로필로 파일을 직접 연다.

## 배포
- 맥·윈도우판은 HTML 한 파일(`tools/single-file.mjs`)이다. 그림·스타일은 모두 파일 안에 넣는다 (assets 파일 참조가 남으면 묶기가 실패한다).
- 깃허브 푸시·릴리스(`tools/release.sh`)는 사용자가 요청할 때만 한다.

## 공개판과 개인판
- 깃허브(공개)에는 가상 예시 메뉴·가격만 올린다: `src/lib/profile.public.ts`. 매장 정보 기본값은 비어 있다.
- 목사님 실제 메뉴판은 `private/profile.ts` (깃허브에 올리지 않음, .gitignore). `npm run private` 로 개인판 HTML(~/Desktop/cysjavis/raontree-tools/)과 바탕화면 아이콘을 만든다. 개인판은 업데이트 확인을 하지 않는다(공개판으로 덮어쓰지 않게).
- `tools/check-public.mjs` 가 공개 파일·배포 zip 에 실제 메뉴·연락처 낱말(`private/public-check.txt`)이 없는지 검사한다. `npm run verify`·배포 스크립트에 들어 있다.

## 업데이트
- 앱은 GitHub releases/latest 를 확인해 안내 창을 띄운다. 맥 앱(update.sh)·윈도우(update.ps1)는 `RaontreeCost-app.html` 을 받아 SHA256SUMS 가 맞을 때만 바꿔 넣는다. 릴리스에 이 파일이 꼭 있어야 한다(release.sh 가 올림).
- 점검: `tools/update-test.mjs`(가짜 릴리스 서버) + smoke-test 의 '새 버전 안내' 점검. 윈도우 스크립트는 여기서 실행해 보지 못한다(내용 검사만).
