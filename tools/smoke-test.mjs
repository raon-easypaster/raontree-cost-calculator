// 묶은 HTML 파일을 서버 없이(file://) 헤드리스 크롬으로 열어 화면마다 나와야 할 글이 나오는지 본다.
// 사용: node tools/smoke-test.mjs <HTML 파일>   (크롬이 없으면 건너뛰지 않고 실패)
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const file = resolve(process.argv[2] ?? '')
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
if (!existsSync(file)) throw new Error(`파일이 없어요: ${file}`)
if (!existsSync(CHROME)) {
  console.error('✗ 크롬이 없어 화면 점검을 못 해요 (CHROME=경로 로 지정)')
  process.exit(1)
}
// 공개판 기대 글. 개인판(SMOKE_PROFILE=private)은 private/smoke-expect.json 의 글을 더 본다
const checks = [
  ['dashboard', ['대시보드', '메뉴별 원가 비교', '사용법 영상 보기', 'watch?v=kgg6kGRR9Cs', 'manual.html']],
  ['ingredients', ['재료', '우유']],
  ['roasting', ['로스팅', '원두 A (가상 예시)']],
  ['roasting', ['원두 가격 책정', '권장 판매가', '생두값 대비', '18,824원']], // 원두 A: 생두 15,000원·감량 15%·추가 1,000원 → 1kg 18,824원
  ['menus', ['아메리카노', '카페라떼']],
  ['menus/menu_latte_hot', ['1,056.47원']],
  ['prices', ['가격 일괄 입력', '메뉴 판매가']],
  ['fixed', ['고정비', '전기세', '인건비3']],
  ['settings', ['매장 정보', '백업 파일 내려받기', '사용법 영상 보기', 'watch?v=kgg6kGRR9Cs', 'manual.html']],
]
if (process.env.SMOKE_PROFILE === 'private') {
  for (const [route, words] of JSON.parse(readFileSync(new URL('../private/smoke-expect.json', import.meta.url), 'utf8'))) checks.push([route, words])
} else {
  checks.push(['roasting', ['예시 하우스 블렌드']], ['menus', ['쿠키', '레몬 에이드']])
}
let fail = 0
for (const [route, want] of checks) {
  const prof = mkdtempSync(join(tmpdir(), 'raontree-smoke-'))
  try {
    const dom = execFileSync(CHROME, ['--headless=new', '--disable-gpu', `--user-data-dir=${prof}`, '--virtual-time-budget=4000', '--dump-dom', `file://${file}#/${route}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60_000 })
    const text = dom.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '')
    const missing = want.filter((w) => !text.includes(w))
    const brokenImg = [...text.matchAll(/<img[^>]*src="([^"]*)"/g)].map((m) => m[1]).filter((s) => !s.startsWith('data:'))
    if (missing.length || brokenImg.length) {
      fail++
      console.log(`✗ 파일로 열기: #/${route} — 없는 글: ${missing.join(', ') || '없음'} / 바깥 그림: ${brokenImg.join(', ') || '없음'}`)
    } else console.log(`✓ 파일로 열기: #/${route}`)
  } finally {
    rmSync(prof, { recursive: true, force: true })
  }
}
if (fail) process.exit(1)

// ── 휴대폰 폭(375px) 점검: 아래 메뉴바 칸이 모두 화면 안에 있는지, 페이지가 옆으로 넘치지 않는지 ──
// (고정비 메뉴를 넣은 뒤 '설정·백업'이 화면 밖으로 밀려났던 버그를 다시 잡는 점검)
import { spawn } from 'node:child_process'
import { readFileSync as readF } from 'node:fs'

async function mobileCheck() {
  const prof = mkdtempSync(join(tmpdir(), 'raontree-mobile-'))
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', `--user-data-dir=${prof}`, '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  try {
    let port
    for (let i = 0; i < 100 && !port; i++) {
      await new Promise((r) => setTimeout(r, 100))
      try { port = readF(join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch {}
    }
    if (!port) throw new Error('크롬 디버깅 연결 실패')
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
    const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl)
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })
    let id = 0
    const pending = new Map()
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) } }
    const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })) })
    await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true })
    let bad = 0
    for (const route of ['dashboard', 'prices', 'fixed', 'settings']) {
      await send('Page.navigate', { url: `file://${file}#/${route}` })
      await new Promise((r) => setTimeout(r, 1200))
      const res = await send('Runtime.evaluate', {
        returnByValue: true,
        expression: `(() => { const W = document.documentElement.clientWidth;
          const nav = [...document.querySelectorAll('.nav a')].map(a => { const r = a.getBoundingClientRect(); return { t: a.innerText.replace(/\\s+/g,''), out: r.left < -1 || r.right > W + 1 } });
          return { W, sw: document.documentElement.scrollWidth, n: nav.length, out: nav.filter(x => x.out).map(x => x.t) } })()`,
      })
      const v = res.result.result.value
      const ok = v.n >= 7 && v.out.length === 0 && v.sw <= v.W + 1
      if (!ok) bad++
      console.log(`${ok ? '✓' : '✗'} 휴대폰 폭 375: #/${route} — 메뉴 ${v.n}칸, 화면 밖 ${v.out.join(', ') || '없음'}, 페이지 폭 ${v.sw}/${v.W}`)
    }
    ws.close()
    return bad
  } finally {
    chrome.kill()
    await new Promise((r) => setTimeout(r, 300))
    rmSync(prof, { recursive: true, force: true })
  }
}
if (await mobileCheck()) process.exit(1)

// ── 새 버전 안내 창 점검: 가짜 릴리스 서버(99.0.0)를 시험 안에 띄워 화면에 창이 뜨는지 본다 ──
import { createServer } from 'node:http'

async function updateNoticeCheck() {
  const notes = '## 새로 생긴 것\n- **업데이트 안내** 창\n- <img src=x onerror=alert(1)>\n\n## 받기\n| 맥 | zip |'
  const srv = createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ tag_name: 'v99.0.0', body: notes, html_url: 'https://example.invalid/r', published_at: '2026-12-18T00:00:00Z', assets: ['RaontreeCost-app.html', 'SHA256SUMS.txt'].map((name) => ({ name, browser_download_url: `https://github.com/raon-easypaster/raontree-cost-calculator/releases/download/v99.0.0/${name}` })) }))
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  const api = `http://127.0.0.1:${srv.address().port}/api`
  const prof = mkdtempSync(join(tmpdir(), 'raontree-upd-'))
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', `--user-data-dir=${prof}`, '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  let bad = 0
  const ok = (name, cond, detail) => {
    console.log(`${cond ? '✓' : '✗'} 새 버전 안내: ${name}${cond ? '' : ` — ${JSON.stringify(detail)}`}`)
    if (!cond) bad++
  }
  try {
    let port
    for (let i = 0; i < 100 && !port; i++) {
      await new Promise((r) => setTimeout(r, 100))
      try { port = readF(join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch {}
    }
    if (!port) throw new Error('크롬 디버깅 연결 실패')
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
    const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl)
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })
    let id = 0
    const pending = new Map()
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) } }
    const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })) })
    const ev = async (expression) => (await send('Runtime.evaluate', { returnByValue: true, awaitPromise: true, expression })).result.result.value
    const open = async (route) => {
      await send('Page.navigate', { url: `file://${file}#/${route}` })
      await new Promise((r) => setTimeout(r, 1500))
    }
    const state = () => ev(`(() => { const d = document.querySelector('dialog.update-modal');
      return { open: !!d?.open, text: d?.innerText ?? '', notes: d?.querySelector('.update-notes')?.innerHTML ?? '', bell: !!document.querySelector('.update-bell'), img: !!d?.querySelector('.update-notes img') } })()`)
    await send('Page.enable')
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__RAONTREE_UPDATE_API__ = ${JSON.stringify(api)}` })

    if (process.env.SMOKE_PROFILE === 'private') {
      await open('dashboard')
      const s = await state()
      ok('개인판은 새 버전 확인을 하지 않는다 (공개판으로 덮어쓰지 않음)', !s.open && !s.bell, s)
      return bad
    }

    // 1. 작업 중(메뉴 고치는 화면)에는 저절로 뜨지 않고 🔔 단추만
    await open('menus/menu_latte_hot')
    let s = await state()
    ok('메뉴 고치는 중에는 저절로 뜨지 않고 🔔 단추만 나온다', !s.open && s.bell, s)

    // 2. 대시보드에서는 저절로 뜸 + 내용 확인
    await open('dashboard')
    s = await state()
    ok('새 버전이 있으면 창이 저절로 뜬다 (v0.x → v99.0.0, [지금 업데이트])', s.open && s.text.includes('v99.0.0') && s.text.includes('지금 업데이트') && s.text.includes('새 버전이 있습니다'), s)
    ok("업데이트 내용은 '받기' 표 앞까지만, 위험한 글은 글자로만 보인다", s.notes.includes('새로 생긴 것') && !s.notes.includes('받기') && !s.img && s.text.includes('<img src=x'), s.notes)

    // 3. [지금 업데이트] (맥 파일판) → 자료 백업 후 맥 앱에 맡김
    await ev(`localStorage.setItem('raontree-cost-calculator:data', localStorage.getItem('raontree-cost-calculator:data') ?? '{"marker":1}'); [...document.querySelectorAll('dialog.update-modal button')].find(b => b.innerText.includes('지금 업데이트')).click()`)
    await new Promise((r) => setTimeout(r, 500))
    const after = await ev(`({ backup: localStorage.getItem('raontree-cost-calculator:data:before-v99.0.0') === localStorage.getItem('raontree-cost-calculator:data'), data: !!localStorage.getItem('raontree-cost-calculator:data'), text: document.querySelector('dialog.update-modal')?.innerText ?? '' })`)
    ok('[지금 업데이트]를 누르면 먼저 자료를 한 벌 백업하고, 자료는 그대로 둔다', after.backup && after.data, after)
    ok('맥 파일판은 맥 앱에 설치를 맡기고 할 일을 알려 준다', after.text.includes('맥 앱에 설치를 맡겼습니다'), after.text.slice(0, 200))

    // 4. [나중에] → 닫히고, 다시 열어도 그 버전은 하루 동안 저절로 안 뜸 (🔔 는 남음)
    await open('dashboard')
    await ev(`[...document.querySelectorAll('dialog.update-modal button')].find(b => b.innerText.includes('나중에'))?.click()`)
    await new Promise((r) => setTimeout(r, 300))
    s = await state()
    ok('[나중에]를 누르면 창이 닫힌다', !s.open && s.bell, s)
    await open('settings')
    await open('dashboard')
    s = await state()
    ok('[나중에] 누른 버전은 다시 열어도 저절로 뜨지 않고 🔔 단추로 열 수 있다', !s.open && s.bell, s)
    await ev(`document.querySelector('.update-bell').click()`)
    await new Promise((r) => setTimeout(r, 300))
    ok('🔔 단추를 누르면 창이 다시 열린다', (await state()).open, null)

    // 5. 설정에서 끄면 확인하지 않음
    await open('settings')
    await ev(`(() => { const l = [...document.querySelectorAll('label')].find(l => l.innerText.includes('새 버전이 나오면 알려 주기')); const c = l.querySelector('input'); if (c.checked) c.click(); return c.checked })()`)
    await open('dashboard')
    s = await state()
    ok('설정에서 알림을 끄면 창도 🔔 단추도 나오지 않는다', !s.open && !s.bell, s)
    ws.close()
  } finally {
    chrome.kill()
    srv.close()
    await new Promise((r) => setTimeout(r, 300))
    rmSync(prof, { recursive: true, force: true })
  }
  return bad
}
if (await updateNoticeCheck()) process.exit(1)
