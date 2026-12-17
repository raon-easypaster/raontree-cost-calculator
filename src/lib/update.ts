// 새 버전 확인: 깃허브 releases/latest 의 버전 번호와 설명만 받는다 (이쪽 정보는 보내지 않음)
export const REPO = 'raon-easypaster/raontree-cost-calculator'
export const LATEST_API = `https://api.github.com/repos/${REPO}/releases/latest`
export const DOWNLOAD_PREFIX = `https://github.com/${REPO}/releases/download/`
export const RELEASES_PAGE = `https://github.com/${REPO}/releases`
/** 자동 설치용 파일 (실행기가 받아 HTML 을 바꿔 넣음) */
export const UPDATE_ASSET = 'RaontreeCost-app.html'
export const CHECK_EVERY_MS = 6 * 60 * 60 * 1000
export const RETRY_MS = 10 * 60 * 1000
export const SNOOZE_MS = 24 * 60 * 60 * 1000

export interface ReleaseInfo {
  version: string // 'v' 없는 번호
  notesHtml: string
  url: string
  hasAutoInstall: boolean
  publishedAt: string
}

/** '1.2.10' > '1.2.9'. 숫자가 아닌 버전은 비교하지 않음(null) */
export function compareVersions(a: string, b: string): number | null {
  const re = /^v?(\d+)\.(\d+)\.(\d+)$/
  const x = re.exec(a.trim())
  const y = re.exec(b.trim())
  if (!x || !y) return null
  for (let i = 1; i <= 3; i++) {
    const d = Number(x[i]) - Number(y[i])
    if (d) return d > 0 ? 1 : -1
  }
  return 0
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const inline = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')

/** 릴리스 설명 마크다운 → 안전한 HTML. 글자를 먼저 이스케이프하고 제목·목록·굵게만 살린다. '받기' 표 앞까지만. */
export function notesToHtml(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n')
  const out: string[] = []
  let inList = false
  const closeList = () => {
    if (inList) out.push('</ul>')
    inList = false
  }
  for (const raw of lines) {
    const line = raw.trimEnd()
    if (/^#{1,6}\s*받기(\s|$)/.test(line) || /^\|/.test(line)) break
    const h = /^(#{1,6})\s+(.*)$/.exec(line)
    const li = /^\s*[-*]\s+(.*)$/.exec(line)
    if (h) {
      closeList()
      if (/^##?\s/.test(line) && /v\d+\.\d+\.\d+/.test(h[2])) continue // "## 라온트리 원가 계산기 v1.2.0" 같은 제목은 위에 이미 보임
      out.push(`<h4>${inline(h[2])}</h4>`)
    } else if (li) {
      if (!inList) out.push('<ul>')
      inList = true
      out.push(`<li>${inline(li[1])}</li>`)
    } else if (line.trim()) {
      closeList()
      out.push(`<p>${inline(line.trim())}</p>`)
    } else closeList()
  }
  closeList()
  return out.join('')
}

interface GhRelease {
  tag_name?: unknown
  body?: unknown
  html_url?: unknown
  published_at?: unknown
  assets?: { name?: unknown; browser_download_url?: unknown }[]
}

/** releases/latest 응답 → ReleaseInfo. 모양이 이상하면 null */
export function parseRelease(json: unknown): ReleaseInfo | null {
  const r = json as GhRelease
  if (!r || typeof r.tag_name !== 'string') return null
  const version = r.tag_name.replace(/^v/, '')
  if (compareVersions(version, '0.0.0') === null) return null
  const assets = Array.isArray(r.assets) ? r.assets : []
  const asset = assets.find((a) => a.name === UPDATE_ASSET)
  const sums = assets.find((a) => a.name === 'SHA256SUMS.txt')
  const okUrl = (u: unknown) => typeof u === 'string' && u.startsWith(DOWNLOAD_PREFIX)
  return {
    version,
    notesHtml: notesToHtml(typeof r.body === 'string' ? r.body : ''),
    url: typeof r.html_url === 'string' && r.html_url.startsWith('https://github.com/') ? r.html_url : RELEASES_PAGE,
    hasAutoInstall: !!asset && !!sums && okUrl(asset.browser_download_url) && okUrl(sums.browser_download_url),
    publishedAt: typeof r.published_at === 'string' ? r.published_at.slice(0, 10) : '',
  }
}

export type RunMode = 'web' | 'mac-file' | 'win-file' | 'other-file'

export function runMode(protocol: string, userAgent: string): RunMode {
  if (protocol === 'http:' || protocol === 'https:') return 'web'
  if (/Windows/i.test(userAgent)) return 'win-file'
  if (/Macintosh|Mac OS X/i.test(userAgent)) return 'mac-file'
  return 'other-file'
}

/** [나중에] 누른 버전은 하루 동안 저절로 띄우지 않는다 */
export function isSnoozed(snooze: { version: string; until: number } | null, version: string, now: number): boolean {
  return !!snooze && snooze.version === version && now < snooze.until
}
