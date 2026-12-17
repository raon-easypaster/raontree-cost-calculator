// 새 버전 안내 창 + 위쪽 🔔 단추
// - 켤 때와 6시간마다 깃허브 releases/latest 확인 (인터넷이 없으면 10분 뒤 다시)
// - 웹판: [지금 업데이트] = 새로 불러오기
// - 맥 파일판: [지금 업데이트] = 맥 앱(raontreecost:// 주소)에 설치를 맡김 → 앱이 확인값을 맞춰 보고 HTML 만 바꿔 넣음
// - 윈도우 파일판: 창을 닫고 Start.bat 을 다시 누르면 설치됨
import { useCallback, useEffect, useRef, useState } from 'react'
import logoUrl from '../assets/logo.svg?inline'
import { CURRENT_VERSION, readPrefs, writePrefs } from '../lib/updatePrefs'
import { CHECK_EVERY_MS, compareVersions, isSnoozed, LATEST_API, parseRelease, RELEASES_PAGE, RETRY_MS, runMode, SNOOZE_MS, type ReleaseInfo } from '../lib/update'

const DATA_KEY = 'raontree-cost-calculator:data'

/** 업데이트 전에 지금 자료를 한 벌 따로 둔다 (예전 백업은 지움) */
function backupBeforeUpdate(version: string) {
  try {
    const raw = localStorage.getItem(DATA_KEY)
    if (!raw) return
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i)
      if (k?.startsWith(`${DATA_KEY}:before-v`)) localStorage.removeItem(k)
    }
    localStorage.setItem(`${DATA_KEY}:before-v${version}`, raw)
  } catch {
    /* 공간 부족: 백업 없이 진행 (자료 자체는 그대로 남음) */
  }
}

const apiUrl = () => (window as unknown as { __RAONTREE_UPDATE_API__?: string }).__RAONTREE_UPDATE_API__ ?? LATEST_API

export function UpdateNotice({ busy }: { busy: boolean }) {
  if (__PRIVATE_BUILD__) return null
  return <UpdateNoticeInner busy={busy} />
}

function UpdateNoticeInner({ busy }: { busy: boolean }) {
  const [rel, setRel] = useState<ReleaseInfo | null>(null)
  const [open, setOpen] = useState(false)
  const [stage, setStage] = useState<'idle' | 'asked-busy' | 'handed-off' | 'win-steps'>('idle')
  const [prefs, setPrefs] = useState(readPrefs)
  const dlg = useRef<HTMLDialogElement>(null)
  const mode = runMode(location.protocol, navigator.userAgent)
  const busyRef = useRef(busy)
  const autoShown = useRef<string | null>(null)
  useEffect(() => {
    busyRef.current = busy
  }, [busy])
  // 작업 중이라 미뤄 둔 안내는 작업 화면을 나오면 띄움
  const [deferred, setDeferred] = useState(false)
  useEffect(() => {
    if (!deferred || busy || !rel) return
    const show = autoShown.current !== rel.version && !isSnoozed(readPrefs().snooze, rel.version, Date.now())
    if (show) autoShown.current = rel.version
    // 미뤄 둔 안내 한 번만 처리 (저장된 [나중에] 기록을 읽어야 해서 effect 에서 함)
    // eslint-disable-next-line react/set-state-in-effect
    setDeferred(false)
    if (show) setOpen(true)
  }, [deferred, busy, rel])

  useEffect(() => {
    const on = () => setPrefs(readPrefs())
    window.addEventListener('raontree-update-prefs', on)
    return () => window.removeEventListener('raontree-update-prefs', on)
  }, [])

  const check = useCallback(async (): Promise<boolean> => {
    try {
      const r = await fetch(apiUrl(), { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' })
      if (!r.ok) return false
      const info = parseRelease(await r.json())
      if (info && compareVersions(info.version, CURRENT_VERSION) === 1) {
        setRel(info)
        // 새 버전을 알게 되면 저절로 띄움 (작업 중이거나 [나중에] 누른 버전이면 🔔 단추만)
        if (busyRef.current) setDeferred(true)
        else if (autoShown.current !== info.version && !isSnoozed(readPrefs().snooze, info.version, Date.now())) {
          autoShown.current = info.version
          setOpen(true)
        }
      }
      return true
    } catch {
      return false
    }
  }, [])

  useEffect(() => {
    if (!prefs.enabled) return
    let timer: ReturnType<typeof setTimeout>
    let stop = false
    const loop = async () => {
      const ok = await check()
      if (!stop) timer = setTimeout(loop, ok ? CHECK_EVERY_MS : RETRY_MS)
    }
    void loop()
    return () => {
      stop = true
      clearTimeout(timer)
    }
  }, [check, prefs.enabled])

  useEffect(() => {
    const d = dlg.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  if (!rel || !prefs.enabled) return null // 알림을 끄면 이미 알아낸 새 버전도 숨김

  const later = () => {
    writePrefs({ ...readPrefs(), snooze: { version: rel.version, until: Date.now() + SNOOZE_MS } })
    setOpen(false)
    setStage('idle')
  }
  const install = () => {
    if (busy && stage !== 'asked-busy') return setStage('asked-busy')
    backupBeforeUpdate(rel.version)
    if (mode === 'web') {
      location.replace(`${location.pathname}?v=${encodeURIComponent(rel.version)}${location.hash}`)
    } else if (mode === 'mac-file') {
      setStage('handed-off')
      location.href = `raontreecost://update?v=${encodeURIComponent(rel.version)}`
    } else setStage('win-steps')
  }
  const canInstall = mode === 'web' || ((mode === 'mac-file' || mode === 'win-file') && rel.hasAutoInstall)

  return (
    <>
      <button type="button" className="update-bell no-print" onClick={() => setOpen(true)} title={`새 버전 v${rel.version}`}>
        🔔 <span>새 버전</span>
      </button>
      <dialog ref={dlg} className="modal update-modal" onClose={() => setOpen(false)} onCancel={() => setOpen(false)} aria-label="새 버전 안내">
        <div className="update-head">
          <img src={logoUrl} alt="" />
          <div>
            <strong>새 버전이 있습니다</strong>
            <span>
              v{CURRENT_VERSION} → v{rel.version}
              {rel.publishedAt && ` · ${rel.publishedAt}`}
            </span>
          </div>
        </div>
        <div className="modal-body">
          {rel.notesHtml ? <div className="update-notes" dangerouslySetInnerHTML={{ __html: rel.notesHtml }} /> : <p className="meta">업데이트 설명이 없습니다.</p>}
          <p>
            <a href={rel.url} target="_blank" rel="noreferrer">GitHub에서 전체 보기</a>
          </p>
          <p className="update-assure">자료는 그대로 남습니다. {mode === 'web' ? '누르면 새 버전으로 다시 불러옵니다.' : '받은 뒤 새 버전이 새 탭으로 열립니다.'}</p>
          {stage === 'asked-busy' && <p className="warn-text" role="alert">⚠ 메뉴를 고치는 중입니다. 저장하지 않은 내용은 사라질 수 있습니다. 그래도 업데이트하려면 한 번 더 누르세요.</p>}
          {stage === 'handed-off' && (
            <div className="info-box" role="status">
              <strong>맥 앱에 설치를 맡겼습니다</strong>
              <ul>
                <li>"'라온트리 원가 계산기'을(를) 열까요?"라고 물으면 <b>[열기/허용]</b>을 누르세요.</li>
                <li>받는 중…(10초~1분) → 설치가 끝나면 새 버전이 새 탭으로 열립니다. 그때 이 탭은 닫으세요.</li>
                <li>아무 일도 없으면: 이 탭을 닫고 폴더의 <b>라온트리 원가 계산기</b> 앱을 다시 누르세요. 켤 때 새 버전을 설치합니다.</li>
              </ul>
            </div>
          )}
          {stage === 'win-steps' && (
            <div className="info-box" role="status">
              <strong>윈도우에서 설치하기</strong>
              <ul>
                <li>이 브라우저 탭을 닫습니다.</li>
                <li>RaontreeCost 폴더의 <b>Start.bat</b>을 두 번 누릅니다. 새 버전을 받아 확인한 뒤 설치하고 열어 줍니다.</li>
              </ul>
            </div>
          )}
        </div>
        <div className="modal-foot update-foot">
          <button type="button" className="btn-link" onClick={later}>나중에</button>
          {canInstall ? (
            <button type="button" className="btn btn-primary btn-big" onClick={install}>지금 업데이트</button>
          ) : (
            <a className="btn btn-primary btn-big" href={rel.url || RELEASES_PAGE} target="_blank" rel="noreferrer">받는 곳 열기</a>
          )}
        </div>
      </dialog>
    </>
  )
}
