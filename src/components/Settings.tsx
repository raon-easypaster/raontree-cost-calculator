import { useState } from 'react'
import { useStore } from '../store'
import { downloadText } from '../lib/download'
import { backupFileName, makeBackup, parseBackup, type RestoreResult } from '../lib/backup'
import { ingredientsCsv, menusCsv } from '../lib/exports'
import { createSampleData } from '../lib/sample'
import profile from '@profile'
import { SCHEMA_VERSION, type AppData } from '../lib/types'
import { fmtDateTime, parseNumber } from '../lib/format'
import { BasisNote, Confirm, SelectInput, TextInput } from './ui'
import { CURRENT_VERSION, readPrefs, writePrefs } from '../lib/updatePrefs'
import { RELEASES_PAGE } from '../lib/update'
import { HELP_VIDEO_LENGTH, HELP_VIDEO_URL, MANUAL_URL } from '../lib/help'

function emptyData(settings: AppData['settings']): AppData {
  return { schemaVersion: SCHEMA_VERSION, ingredients: [], roastedBeans: [], roastBatches: [], blends: [], menus: [], snapshots: [], fixedCosts: [], settings, updatedAt: new Date().toISOString() }
}

function HelpPanel() {
  return (
    <div className="panel">
      <h2>사용법</h2>
      <p>
        <a href={HELP_VIDEO_URL} target="_blank" rel="noreferrer">▶ 사용법 영상 보기</a> ({HELP_VIDEO_LENGTH}) · <a href={MANUAL_URL} target="_blank" rel="noreferrer">사용설명서</a>
      </p>
      <p className="hint">켜기부터 재료·로스팅·원두 가격·레시피·가격 입력·고정비·대시보드·백업까지 차례로 보여 줍니다. 인터넷이 연결되어 있어야 열립니다.</p>
    </div>
  )
}

function UpdatePanel() {
  const [enabled, setEnabled] = useState(() => readPrefs().enabled)
  return (
    <div className="panel">
      <h2>프로그램 버전</h2>
      <p>
        지금 버전 <strong>v{CURRENT_VERSION}</strong> · <a href={RELEASES_PAGE} target="_blank" rel="noreferrer">모든 버전 보기</a>
      </p>
      {__PRIVATE_BUILD__ ? (
        <p className="hint">개인판(라온트리 메뉴판)입니다. 공개판으로 덮어쓰지 않도록 새 버전 확인을 하지 않습니다. 새 기능은 개인판을 다시 만들어 넣습니다.</p>
      ) : (
      <>
      <label className="check-line">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => {
            setEnabled(e.target.checked)
            writePrefs({ ...readPrefs(), enabled: e.target.checked })
          }}
        />{' '}
        새 버전이 나오면 알려 주기
      </label>
      <p className="hint">켜 두면 열 때와 6시간마다 GitHub에서 최신 버전 번호와 설명만 확인합니다. 이쪽 자료는 보내지 않습니다.</p>
      </>
      )}
    </div>
  )
}

function StorePanel() {
  const { data, update } = useStore()
  const [draft, setDraft] = useState(data.settings.store)
  const [saved, setSaved] = useState(false)
  const set = (k: keyof typeof draft) => (v: string) => {
    setDraft((d) => ({ ...d, [k]: v }))
    setSaved(false)
  }
  const phoneErr = draft.phone.trim() && !/^[0-9+\-() ]+$/.test(draft.phone.trim()) ? '숫자와 - 만 쓸 수 있습니다.' : null
  return (
    <div className="panel">
      <h2>매장 정보</h2>
      <p className="meta">화면 아래와 인쇄용 레시피 카드에 표시됩니다. 다른 매장에서 쓸 때는 바꾸거나 비워 두세요.</p>
      <TextInput label="매장 이름" value={draft.name} onChange={set('name')} />
      <TextInput label="주소" value={draft.address} onChange={set('address')} />
      <TextInput label="전화번호" inputMode="text" value={draft.phone} onChange={set('phone')} error={phoneErr} />
      <button
        type="button"
        className="btn btn-small"
        disabled={!!phoneErr}
        onClick={() => {
          update((d) => ({ ...d, settings: { ...d.settings, store: { name: draft.name.trim(), address: draft.address.trim(), phone: draft.phone.trim() } } }))
          setSaved(true)
        }}
      >
        저장
      </button>
      {saved && <p className="ok-text" role="status">✓ 매장 정보를 저장했습니다.</p>}
    </div>
  )
}

export function Settings() {
  const { data, update, replaceAll } = useStore()
  const [target, setTarget] = useState(String(data.settings.defaultTargetRate))
  const [restore, setRestore] = useState<{ name: string; result: RestoreResult } | null>(null)
  const [backedUp, setBackedUp] = useState(false)
  const [skipBackup, setSkipBackup] = useState(false)
  const [confirmRestore, setConfirmRestore] = useState(false)
  const [confirmReset, setConfirmReset] = useState<'sample' | 'empty' | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  const t = parseNumber(target)
  const targetErr = 'error' in t ? t.error : t.value <= 0 || t.value > 100 ? '목표 원가율은 0% 초과 100% 이하여야 합니다.' : null

  const downloadBackup = (prefix?: string) => {
    downloadText(backupFileName(prefix), JSON.stringify(makeBackup(data), null, 2), 'application/json')
    setBackedUp(true)
  }

  const onFile = async (file: File | undefined) => {
    setMsg(null)
    setBackedUp(false)
    setSkipBackup(false)
    if (!file) return setRestore(null)
    if (file.size > 20 * 1024 * 1024) return setRestore({ name: file.name, result: { ok: false, errors: ['파일이 너무 큽니다(20MB 초과).'] } })
    const text = await file.text()
    setRestore({ name: file.name, result: parseBackup(text) })
  }

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>설정·백업</h1>
          <p className="sub">데이터 구조 버전 {SCHEMA_VERSION} · 마지막 변경 {fmtDateTime(data.updatedAt)}</p>
        </div>
      </div>

      <div className="info-box">
        <strong>데이터는 이 기기의 이 브라우저에만 저장됩니다</strong>
        <ul>
          <li>휴대폰과 매장 PC처럼 기기나 브라우저가 다르면 데이터가 따로 저장되며, 자동으로 동기화되지 않습니다.</li>
          <li>브라우저의 사이트 데이터(쿠키·저장소)를 지우거나 시크릿 창을 닫으면 데이터가 사라질 수 있습니다.</li>
          <li>다른 기기로 옮기려면 아래에서 JSON 백업을 내려받아 그 기기에서 복원하세요. 정기적으로 백업해 두기를 권합니다.</li>
          <li>서버로 보내는 데이터는 없습니다.</li>
        </ul>
      </div>

      <div className="settings-grid">
        <StorePanel />
        <UpdatePanel />
        <HelpPanel />
        <div className="panel">
          <h2>기본값</h2>
          <TextInput label="새 메뉴의 기본 목표 원가율" suffix="%" inputMode="decimal" value={target} onChange={setTarget} error={targetErr} />
          <button
            type="button"
            className="btn btn-small"
            disabled={!!targetErr}
            onClick={() => {
              if ('value' in t) update((d) => ({ ...d, settings: { ...d.settings, defaultTargetRate: t.value } }))
              setMsg('기본 목표 원가율을 저장했습니다.')
            }}
          >
            저장
          </button>
          <SelectInput
            label="메뉴 목록 기본 비교 기준"
            value={data.settings.priceChannel}
            onChange={(v) => update((d) => ({ ...d, settings: { ...d.settings, priceChannel: v } }))}
            options={[{ value: 'takeout', label: '포장 (테이크아웃 포장재 포함)' }, { value: 'dineIn', label: '매장' }] as const}
          />
          <p className="hint">
            계산 기준: <BasisNote /> — 입력한 구매 결제금액과 판매 결제금액을 그대로 씁니다. 부가세를 따로 나누지 않으며, 세무 신고용 계산이 아닙니다.
          </p>
        </div>

        <div className="panel">
          <h2>JSON 전체 백업</h2>
          <p className="meta">재료·가격 이력·로스팅 배치·원두 혼합·메뉴·스냅샷·설정을 모두 담습니다.</p>
          <button type="button" className="btn btn-primary" onClick={() => downloadBackup()}>백업 파일 내려받기</button>
        </div>

        <div className="panel">
          <h2>JSON 복원</h2>
          <p className="meta">복원하면 지금 데이터가 백업 파일 내용으로 바뀝니다. 파일에 문제가 있으면 복원하지 않고 지금 데이터를 그대로 둡니다.</p>
          <label className="file-label">
            <span>백업 파일 선택</span>
            <input type="file" accept="application/json,.json" onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
          {restore && !restore.result.ok && (
            <div className="error-box" role="alert">
              <strong>⚠ 복원할 수 없는 파일입니다 ({restore.name})</strong>
              <ul>{restore.result.errors.map((e) => <li key={e}>{e}</li>)}</ul>
              <p className="meta">현재 데이터는 바뀌지 않았습니다.</p>
            </div>
          )}
          {restore?.result.ok && (
            <div className="ok-box">
              <strong>✓ 확인된 백업: {restore.name}</strong>
              <ul>{restore.result.summary.map((s) => <li key={s}>{s}</li>)}</ul>
              <ol className="steps">
                <li>
                  복원 전에 현재 데이터를 내려받아 두세요.{' '}
                  <button type="button" className="btn btn-small" onClick={() => downloadBackup('라온트리원가_복원전백업')}>
                    현재 데이터 백업 내려받기
                  </button>{' '}
                  {backedUp && <span className="ok-text">✓ 내려받음</span>}
                </li>
                <li>
                  <label className="check">
                    <input type="checkbox" checked={skipBackup} onChange={(e) => setSkipBackup(e.target.checked)} /> 현재 데이터를 백업하지 않고 진행 (현재 데이터는 사라집니다)
                  </label>
                </li>
              </ol>
              <button type="button" className="btn btn-danger" disabled={!backedUp && !skipBackup} onClick={() => setConfirmRestore(true)}>
                이 파일로 복원
              </button>
            </div>
          )}
        </div>

        <div className="panel">
          <h2>표 내려받기 (CSV)</h2>
          <p className="meta">엑셀에서 한글이 깨지지 않도록 저장합니다. =, +, -, @ 로 시작하는 글자는 수식으로 실행되지 않게 앞에 ' 를 붙입니다.</p>
          <div className="btn-row">
            <button type="button" className="btn" onClick={() => downloadText('라온트리_재료표.csv', ingredientsCsv(data), 'text/csv;charset=utf-8')}>재료표</button>
            <button type="button" className="btn" onClick={() => downloadText('라온트리_메뉴비교_포장.csv', menusCsv(data, 'takeout'), 'text/csv;charset=utf-8')}>메뉴 비교표 (포장)</button>
            <button type="button" className="btn" onClick={() => downloadText('라온트리_메뉴비교_매장.csv', menusCsv(data, 'dineIn'), 'text/csv;charset=utf-8')}>메뉴 비교표 (매장)</button>
          </div>
          <p className="meta">레시피 인쇄는 메뉴 목록이나 레시피 화면의 '인쇄' 버튼을 쓰세요.</p>
        </div>

        <div className="panel">
          <h2>데이터 초기화</h2>
          <p className="meta">초기화 전에 위에서 백업을 내려받아 두세요.</p>
          <div className="btn-row">
            <button type="button" className="btn btn-ghost-danger" onClick={() => setConfirmReset('sample')}>기본 데이터로 초기화</button>
            <button type="button" className="btn btn-ghost-danger" onClick={() => setConfirmReset('empty')}>모두 지우고 빈 상태로 시작</button>
          </div>
        </div>
      </div>
      {msg && <p className="toast" role="status">{msg}</p>}

      <Confirm
        open={confirmRestore}
        title="백업 파일로 복원"
        danger
        confirmLabel="복원"
        message={<p>현재 데이터를 모두 지우고 '{restore?.name}' 내용으로 바꿉니다. 계속할까요?</p>}
        onCancel={() => setConfirmRestore(false)}
        onConfirm={() => {
          if (restore?.result.ok) {
            replaceAll(restore.result.data)
            setMsg('복원했습니다.')
          }
          setConfirmRestore(false)
          setRestore(null)
        }}
      />
      <Confirm
        open={confirmReset !== null}
        title={confirmReset === 'sample' ? '기본 데이터로 초기화' : '모든 데이터 지우기'}
        danger
        confirmLabel={confirmReset === 'sample' ? '예시로 초기화' : '모두 지우기'}
        message={
          <>
            <p>
              지금의 재료 {data.ingredients.length}개, 메뉴 {data.menus.length}개, 로스팅 배치 {data.roastBatches.length}건, 스냅샷 {data.snapshots.length}건이 모두 사라집니다.
              {confirmReset === 'sample' && ` 대신 기본 데이터(${profile.label} + 가상 예시 재료 가격)가 들어갑니다.`}
            </p>
            <button type="button" className="btn btn-small" onClick={() => downloadBackup('라온트리원가_초기화전백업')}>먼저 현재 데이터 백업 내려받기</button> {backedUp && <span className="ok-text">✓ 내려받음</span>}
          </>
        }
        onCancel={() => setConfirmReset(null)}
        onConfirm={() => {
          replaceAll(confirmReset === 'sample' ? createSampleData() : emptyData(data.settings))
          setMsg(confirmReset === 'sample' ? '기본 데이터로 초기화했습니다.' : '모든 데이터를 지웠습니다.')
          setConfirmReset(null)
        }}
      />
    </section>
  )
}
