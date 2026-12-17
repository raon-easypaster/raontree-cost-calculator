import { describe, expect, it } from 'vitest'
import { compareVersions, isSnoozed, notesToHtml, parseRelease, runMode, UPDATE_ASSET } from './update'

const P = 'https://github.com/raon-easypaster/raontree-cost-calculator/releases/download/v0.2.0/'

describe('업데이트 확인', () => {
  it('버전 비교: 숫자 크기로 비교하고 이상한 버전은 비교하지 않는다', () => {
    expect(compareVersions('0.10.0', '0.9.9')).toBe(1)
    expect(compareVersions('v1.0.0', '1.0.0')).toBe(0)
    expect(compareVersions('0.1.0', '0.2.0')).toBe(-1)
    expect(compareVersions('latest', '0.1.0')).toBeNull()
  })

  it('업데이트 내용: 받기 표 앞까지만, 글자는 이스케이프하고 제목·목록·굵게만 살린다', () => {
    const md = '## 라온트리 원가 계산기 v0.2.0\n\n### 새로 생긴 것\n- **업데이트 안내** 창\n- <img src=x onerror=alert(1)>\n\n### 받기\n| 컴퓨터 | 파일 |\n|---|---|'
    const h = notesToHtml(md)
    expect(h).toContain('<h4>새로 생긴 것</h4>')
    expect(h).toContain('<li><b>업데이트 안내</b> 창</li>')
    expect(h).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(h).not.toContain('<img')
    expect(h).not.toContain('받기')
    expect(h).not.toContain('v0.2.0') // 버전 제목은 창 머리에 따로 나옴
  })

  it('릴리스 읽기: 자동 설치 파일과 확인값 파일이 우리 저장소 주소일 때만 자동 설치 가능', () => {
    const base = { tag_name: 'v0.2.0', body: '- 고침', html_url: 'https://github.com/raon-easypaster/raontree-cost-calculator/releases/tag/v0.2.0', published_at: '2026-12-20T00:00:00Z' }
    const ok = parseRelease({ ...base, assets: [{ name: UPDATE_ASSET, browser_download_url: P + UPDATE_ASSET }, { name: 'SHA256SUMS.txt', browser_download_url: P + 'SHA256SUMS.txt' }] })
    expect(ok).toMatchObject({ version: '0.2.0', hasAutoInstall: true, publishedAt: '2026-12-20' })
    const noSums = parseRelease({ ...base, assets: [{ name: UPDATE_ASSET, browser_download_url: P + UPDATE_ASSET }] })
    expect(noSums?.hasAutoInstall).toBe(false)
    const elsewhere = parseRelease({ ...base, assets: [{ name: UPDATE_ASSET, browser_download_url: 'https://evil.example/' + UPDATE_ASSET }, { name: 'SHA256SUMS.txt', browser_download_url: P + 'SHA256SUMS.txt' }] })
    expect(elsewhere?.hasAutoInstall).toBe(false)
    expect(parseRelease({ tag_name: 'nightly' })).toBeNull()
    expect(parseRelease(null)).toBeNull()
  })

  it('실행 방식 구분: 웹 / 맥 파일 / 윈도우 파일', () => {
    expect(runMode('https:', 'Mozilla/5.0 (Macintosh)')).toBe('web')
    expect(runMode('file:', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe('mac-file')
    expect(runMode('file:', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('win-file')
  })

  it('[나중에]는 그 버전만 하루 동안 다시 띄우지 않는다', () => {
    const s = { version: '0.2.0', until: 1000 }
    expect(isSnoozed(s, '0.2.0', 999)).toBe(true)
    expect(isSnoozed(s, '0.2.0', 1001)).toBe(false)
    expect(isSnoozed(s, '0.3.0', 999)).toBe(false)
  })
})
