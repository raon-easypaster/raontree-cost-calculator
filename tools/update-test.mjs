// 자동 업데이트 점검: 시험 안에서 가짜 릴리스 서버를 띄우고 맥 update.sh 를 돌린다.
// 실제 앱·실제 자료 폴더는 건드리지 않는다(임시 폴더).
// 사용: node tools/update-test.mjs [시험할 app.html — 없으면 가짜 HTML]
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SH = fileURLToPath(new URL('./update.sh', import.meta.url))
const base = process.argv[2] && existsSync(process.argv[2]) ? readFileSync(process.argv[2], 'utf8') : '<!doctype html><html><head><meta name="app-version" content="0.1.0" />\n</head><body>old</body></html>'
const withVer = (v) => base.replace(/<meta name="app-version" content="[^"]*"/, `<meta name="app-version" content="${v}"`)
const NEW = withVer('99.0.0').replace('</body>', '<!-- 새 버전 표시 --></body>')
const sha = (s) => createHash('sha256').update(s).digest('hex')

let sums = `${sha(NEW)}  RaontreeCost-app.html\n`
let tag = 'v99.0.0'
const hits = []
let apiLimited = false
const srv = createServer((req, res) => {
  hits.push(req.url)
  if (req.url === '/api' && apiLimited) { res.statusCode = 403; return res.end('{"message":"API rate limit exceeded"}') }
  if (req.url === '/page') { res.statusCode = 302; res.setHeader('Location', `https://github.com/raon-easypaster/raontree-cost-calculator/releases/tag/${tag}`); return res.end() }
  if (req.url === '/api') return res.end(JSON.stringify({ tag_name: tag, body: '## 새로 생긴 것\n- 시험' }))
  if (req.url === `/dl/${tag}/SHA256SUMS.txt`) return res.end(sums)
  if (req.url === `/dl/${tag}/RaontreeCost-app.html`) return res.end(NEW)
  res.statusCode = 404
  res.end('nope')
})
await new Promise((r) => srv.listen(0, '127.0.0.1', r))
const url = `http://127.0.0.1:${srv.address().port}`
const env = { ...process.env, RAONTREE_UPDATE_TEST: '1', RAONTREE_UPDATE_API: `${url}/api`, RAONTREE_UPDATE_DL: `${url}/dl`, RAONTREE_UPDATE_PAGE: `${url}/page` }
// 서버가 같은 프로세스 안에 있으므로 꼭 비동기로 돌린다 (동기로 돌리면 서버가 응답하지 못함)
const run = (dir, args, e = env) =>
  new Promise((resolve) => {
    const c = spawn('zsh', [SH, dir, ...args], { env: e })
    let out = ''
    c.stdout.on('data', (d) => (out += d))
    c.on('close', () => resolve(out.trim()))
  })

const tmp = mkdtempSync(join(tmpdir(), 'raontree-update-'))
const H = '라온트리원가계산기.html'
const fresh = (name) => {
  const d = join(tmp, name)
  mkdirSync(d)
  writeFileSync(join(d, H), withVer('0.1.0'))
  writeFileSync(join(d, '사용설명서.html'), 'manual')
  return d
}
const ver = (d) => /app-version" content="([^"]+)"/.exec(readFileSync(join(d, H), 'utf8'))?.[1]

let fail = 0
const check = (name, ok, detail = '') => {
  console.log(`${ok ? '✓' : '✗'} 업데이트: ${name}${ok ? '' : ` — ${detail}`}`)
  if (!ok) fail++
}

try {
  // 1. 새 버전 알아보기
  const d1 = fresh('a')
  let out = await run(d1, ['check'])
  check('새 버전을 알아본다 (0.1.0 → 99.0.0)', out === 'NEW 99.0.0', out)

  // 1-2. API 횟수 제한에 걸려도 releases/latest 페이지로 새 버전을 알아냄 (v0.2.0 배포 뒤 실제로 겪은 문제)
  apiLimited = true
  out = await run(d1, ['check'])
  check('GitHub API 횟수 제한에 걸려도 releases/latest 페이지로 새 버전을 알아본다', out === 'NEW 99.0.0', out)
  apiLimited = false

  // 2. 확인값이 틀리면 설치하지 않음
  sums = `${'0'.repeat(64)}  RaontreeCost-app.html\n`
  out = await run(d1, ['install', '99.0.0'])
  check('확인값(SHA256)이 틀리면 설치하지 않는다', out.includes('확인값') && ver(d1) === '0.1.0' && !existsSync(join(d1, '.update-tmp')), `${out} / 버전 ${ver(d1)}`)
  sums = `${sha(NEW)}  RaontreeCost-app.html\n`

  // 3. 확인값이 맞으면 설치되고 새 버전이 됨, 예전 것은 '이전 버전'에 한 벌
  out = await run(d1, ['install', '99.0.0'])
  const bk = join(d1, '이전 버전')
  const bkFiles = existsSync(bk) ? readdirSync(bk) : []
  check('확인값이 맞으면 설치되어 새 버전(99.0.0)이 된다', out === 'INSTALLED 99.0.0' && ver(d1) === '99.0.0' && readFileSync(join(d1, H), 'utf8') === NEW, `${out} / 버전 ${ver(d1)}`)
  check('예전 HTML 을 이전 버전 폴더에 한 벌 남긴다', bkFiles.length === 1 && bkFiles[0].endsWith('-v0.1.0.html'), bkFiles.join(','))
  check('같은 파일 경로에 바꿔 넣는다 (브라우저 자료 그대로) · 다른 파일은 그대로', existsSync(join(d1, H)) && readFileSync(join(d1, '사용설명서.html'), 'utf8') === 'manual' && !existsSync(join(d1, '.update-tmp')))

  // 4. 이미 최신이면 아무것도 안 함
  out = await run(d1, ['check'])
  check('설치 뒤에는 최신으로 본다', out === 'SAME 99.0.0', out)

  // 5. 받은 파일 버전이 다르면 거절
  const d2 = fresh('b')
  tag = 'v98.0.0'
  sums = `${sha(NEW)}  RaontreeCost-app.html\n` // 내용은 99.0.0
  out = await run(d2, ['install', '98.0.0'])
  check('받은 파일의 버전이 요청과 다르면 설치하지 않는다', out.includes('버전') && ver(d2) === '0.1.0', out)
  tag = 'v99.0.0'

  // 6. 버전 형식 검사 (경로 장난 막기)
  out = await run(d2, ['install', '../../etc'])
  check('이상한 버전 글자(../)는 거절한다', out.startsWith('ERROR') && ver(d2) === '0.1.0', out)

  // 7. 시험 표시가 없으면 다른 주소를 쓰지 않음 (우리 저장소 주소로만)
  const before = hits.length
  const e2 = { ...env }
  delete e2.RAONTREE_UPDATE_TEST
  await run(d2, ['check'], { ...e2, PATH: process.env.PATH })
  check('시험이 아니면 환경 변수로 받는 주소를 바꿀 수 없다', hits.length === before, `가짜 서버로 ${hits.length - before}번 요청`)

  // 8. 인터넷이 없으면 조용히 OFFLINE
  const e3 = { ...env, RAONTREE_UPDATE_API: 'http://127.0.0.1:9/none', RAONTREE_UPDATE_PAGE: 'http://127.0.0.1:9/none' }
  out = await run(d2, ['check'], e3)
  check('인터넷이 안 되면 OFFLINE 으로 조용히 넘어간다', out === 'OFFLINE', out)
} finally {
  srv.close()
  rmSync(tmp, { recursive: true, force: true })
}

// 9. 운영체제 스크립트 문법·내용 검사 (실행하지 않음)
try {
  execFileSync('zsh', ['-n', SH])
  const T = mkdtempSync(join(tmpdir(), 'raontree-osa-'))
  execFileSync('osacompile', ['-o', join(T, 'a.scpt'), fileURLToPath(new URL('./app.applescript', import.meta.url))])
  rmSync(T, { recursive: true, force: true })
  check('update.sh·AppleScript 문법', true)
} catch (e) {
  check('update.sh·AppleScript 문법', false, String(e))
}
const ps1 = readFileSync(new URL('./update.ps1', import.meta.url), 'utf8')
check('윈도우 update.ps1: 확인값 대조·주소 제한·같은 자리 교체가 들어 있다 (내용 검사만, 실행은 못 함)',
  ps1.includes('Get-FileHash') && ps1.includes('/releases/latest"') && ps1.includes("$env:RAONTREE_UPDATE_TEST -eq '1'") && ps1.includes('https://github.com/$Repo/releases/download') && ps1.includes('Move-Item -LiteralPath $file -Destination $Html'))
const bat = readFileSync(new URL('./Start.bat', import.meta.url), 'utf8')
check('윈도우 Start.bat: 켤 때 update.ps1 을 부른 뒤 연다', bat.indexOf('update.ps1') > 0 && bat.indexOf('update.ps1') < bat.indexOf('start ""'))

if (fail) process.exit(1)
