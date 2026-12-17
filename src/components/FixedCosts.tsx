// 고정비: 판매량과 상관없이 매달 나가는 돈. 잔당 배분액과 손익분기 판매량을 보여 준다.
import { useState, type KeyboardEvent } from 'react'
import { useStore } from '../store'
import { FIXED_COST_CATEGORIES, type FixedCost, type FixedCostCategory } from '../lib/types'
import { averageMargin, breakEven, monthlyAmount, summarizeFixed, SUGGESTED_FIXED_COSTS } from '../lib/fixed'
import { fmtNum, fmtWon, newId, parseNumber } from '../lib/format'
import { Badge, BasisNote, Confirm } from './ui'

function nextOnEnter(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key !== 'Enter') return
  e.preventDefault()
  const all = [...document.querySelectorAll<HTMLInputElement>('input[data-fixed]')]
  const next = all[all.indexOf(e.currentTarget) + 1]
  if (next) {
    next.focus()
    next.select()
  }
}

/** 금액 칸: 비우면 '미입력', 숫자가 아니면 오류 표시하고 저장하지 않음 */
function AmountCell({ item, onSave }: { item: FixedCost; onSave: (v: number | null) => void }) {
  const [raw, setRaw] = useState(item.amount === null ? '' : String(item.amount))
  const [err, setErr] = useState<string | null>(null)
  const commit = (text: string) => {
    if (!text.trim()) {
      setErr(null)
      onSave(null)
      return
    }
    const r = parseNumber(text)
    if ('error' in r) return setErr(r.error)
    if (r.value < 0) return setErr('0 이상')
    setErr(null)
    onSave(r.value)
  }
  return (
    <>
      <input
        data-fixed
        className="bulk-input"
        inputMode="numeric"
        placeholder="미입력"
        aria-label={`${item.name} 금액`}
        aria-invalid={!!err}
        value={raw}
        onChange={(e) => {
          setRaw(e.target.value)
          commit(e.target.value)
        }}
        onFocus={(e) => e.target.select()}
        onKeyDown={nextOnEnter}
      />
      {err && <div className="error-text">⚠ {err} (저장 안 됨)</div>}
    </>
  )
}

export function FixedCosts() {
  const { data, update } = useStore()
  const items = data.fixedCosts
  const { operatingDaysPerMonth: days, dailyCupsEstimate: cups } = data.settings
  const sum = summarizeFixed(items, days, cups)
  const channel = data.settings.priceChannel
  const avg = averageMargin(data.menus, data, channel)
  const be = avg && sum.monthlyTotal > 0 ? breakEven(sum.monthlyTotal, avg.value, days) : null

  const [daysRaw, setDaysRaw] = useState(String(days))
  const [cupsRaw, setCupsRaw] = useState(cups === null ? '' : String(cups))
  const [newName, setNewName] = useState('')
  const [newCat, setNewCat] = useState<FixedCostCategory>('기타')
  const [del, setDel] = useState<FixedCost | null>(null)

  const daysR = parseNumber(daysRaw)
  const daysErr = 'error' in daysR ? daysR.error : !Number.isInteger(daysR.value) || daysR.value < 1 || daysR.value > 31 ? '1~31 사이 정수' : null
  const cupsR = cupsRaw.trim() ? parseNumber(cupsRaw) : null
  const cupsErr = cupsR && ('error' in cupsR ? cupsR.error : cupsR.value <= 0 ? '0보다 커야 함' : null)

  const patch = (id: string, p: Partial<FixedCost>) => update((d) => ({ ...d, fixedCosts: d.fixedCosts.map((f) => (f.id === id ? { ...f, ...p } : f)) }))
  const add = (name: string, category: FixedCostCategory, cycle: FixedCost['cycle'] = 'month', memo = '') => {
    if (!name.trim()) return
    update((d) => ({ ...d, fixedCosts: [...d.fixedCosts, { id: newId('fc'), name: name.trim(), category, amount: null, cycle, memo }] }))
  }
  const existing = new Set(items.map((f) => f.name))
  const suggestions = SUGGESTED_FIXED_COSTS.filter((s) => !existing.has(s.name))

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>고정비</h1>
          <p className="sub">
            팔든 안 팔든 매달 나가는 돈입니다. 금액을 넣으면 한 잔에 얼마씩 부담해야 하는지, 몇 잔을 팔아야 고정비를 넘는지 계산합니다. <BasisNote />
          </p>
        </div>
      </div>

      <div className="stats stats-money">
        <div className="stat">
          <span>월 고정비 합계</span>
          <strong>{fmtWon(sum.monthlyTotal)}</strong>
          <small>{sum.missing.length ? `미입력 ${sum.missing.length}개 제외` : '모든 항목 입력됨'}</small>
        </div>
        <div className="stat">
          <span>영업일 하루 고정비</span>
          <strong>{sum.dailyTotal === null ? '-' : fmtWon(Math.round(sum.dailyTotal))}</strong>
          <small>월 영업일 {fmtNum(days)}일 기준</small>
        </div>
        <div className="stat">
          <span>한 잔(개)당 고정비</span>
          <strong>{sum.perCup === null ? '-' : fmtWon(Math.round(sum.perCup))}</strong>
          <small>{sum.monthlyCups ? `월 ${fmtNum(sum.monthlyCups)}잔 판매 가정` : '하루 예상 판매량을 넣으세요'}</small>
        </div>
        <div className={`stat ${be || sum.monthlyTotal === 0 ? '' : 'stat-warn'}`}>
          <span>손익분기 판매량</span>
          <strong>{be ? `하루 ${fmtNum(be.daily ?? 0)}잔` : '-'}</strong>
          <small>{be ? `월 ${fmtNum(be.monthly)}잔` : !avg ? '원가 계산된 메뉴가 없습니다' : '고정비 금액을 넣으세요'}</small>
        </div>
      </div>

      <div className="info-box">
        <strong>계산 방법</strong>
        <ul>
          <li>연 단위로 넣은 항목은 12로 나눠 월 금액으로 바꿉니다. 금액을 비운 항목은 합계에서 빠집니다(0원으로 치지 않음).</li>
          <li>한 잔당 고정비 = 월 고정비 ÷ (하루 예상 판매량 × 월 영업일). 메뉴마다 같은 금액을 나눠 씌웁니다.</li>
          <li>
            손익분기 판매량 = 월 고정비 ÷ 한 잔 평균 남는 돈(판매가 − 재료·포장비). 평균은 원가가 계산된 메뉴 {avg?.count ?? 0}개의 단순 평균({avg ? fmtWon(Math.round(avg.value)) : '-'})이며
            {channel === 'takeout' ? ' 포장' : ' 매장'} 기준입니다. 실제 판매 비중은 반영하지 않습니다.
          </li>
          <li>카드 수수료·부가세·소득세 같은 매출에 비례하는 비용은 고정비가 아니라 여기에 넣지 않습니다.</li>
        </ul>
      </div>

      <div className="toolbar">
        <label className="inline-field">
          월 영업일수
          <input className="bulk-input short" inputMode="numeric" aria-invalid={!!daysErr} value={daysRaw} onChange={(e) => {
            setDaysRaw(e.target.value)
            const r = parseNumber(e.target.value)
            if ('value' in r && Number.isInteger(r.value) && r.value >= 1 && r.value <= 31) update((d) => ({ ...d, settings: { ...d.settings, operatingDaysPerMonth: r.value } }))
          }} />
          일
        </label>
        <label className="inline-field">
          하루 예상 판매량
          <input className="bulk-input short" inputMode="numeric" placeholder="미입력" aria-invalid={!!cupsErr} value={cupsRaw} onChange={(e) => {
            setCupsRaw(e.target.value)
            if (!e.target.value.trim()) return update((d) => ({ ...d, settings: { ...d.settings, dailyCupsEstimate: null } }))
            const r = parseNumber(e.target.value)
            if ('value' in r && r.value > 0) update((d) => ({ ...d, settings: { ...d.settings, dailyCupsEstimate: r.value } }))
          }} />
          잔·개
        </label>
      </div>
      {daysErr && <p className="error-text">⚠ 월 영업일수: {daysErr} (저장 안 됨)</p>}
      {cupsErr && <p className="error-text">⚠ 하루 예상 판매량: {cupsErr} (저장 안 됨)</p>}

      <div className="table-scroll">
        <table className="table bulk">
          <thead>
            <tr>
              <th>항목</th>
              <th className="num">금액 (원)</th>
              <th>주기</th>
              <th className="num">월 환산</th>
              <th>메모</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {FIXED_COST_CATEGORIES.flatMap((cat) => {
              const rows = items.filter((f) => f.category === cat)
              if (!rows.length) return []
              return [
                <tr key={`h-${cat}`} className="group-row">
                  <th colSpan={6}>{cat}</th>
                </tr>,
                ...rows.map((f) => {
                  const m = monthlyAmount(f)
                  return (
                    <tr key={f.id} className={f.amount === null ? 'row-missing' : ''}>
                      <td>
                        <input className="name-input" aria-label="항목 이름" value={f.name} onChange={(e) => patch(f.id, { name: e.target.value })} />
                      </td>
                      <td className="num">
                        <AmountCell item={f} onSave={(v) => patch(f.id, { amount: v })} />
                      </td>
                      <td>
                        <select aria-label={`${f.name} 주기`} value={f.cycle} onChange={(e) => patch(f.id, { cycle: e.target.value as FixedCost['cycle'] })}>
                          <option value="month">매월</option>
                          <option value="year">매년</option>
                        </select>
                      </td>
                      <td className="num">{m === null ? <Badge tone="muted">미입력</Badge> : fmtWon(Math.round(m))}</td>
                      <td>
                        <input className="memo-input" aria-label={`${f.name} 메모`} value={f.memo} placeholder="예: 12월 고지서" onChange={(e) => patch(f.id, { memo: e.target.value })} />
                      </td>
                      <td>
                        <button type="button" className="btn btn-small btn-ghost-danger" aria-label={`${f.name} 삭제`} onClick={() => setDel(f)}>삭제</button>
                      </td>
                    </tr>
                  )
                }),
              ]
            })}
          </tbody>
          <tfoot>
            <tr>
              <th>합계 (월)</th>
              <th className="num">{fmtWon(Math.round(sum.monthlyTotal))}</th>
              <th colSpan={4} className="meta">
                {sum.byCategory.map((c) => `${c.category} ${fmtWon(Math.round(c.monthly))}`).join(' · ')}
              </th>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="card">
        <h3>항목 추가</h3>
        <form
          className="toolbar"
          onSubmit={(e) => {
            e.preventDefault()
            add(newName, newCat)
            setNewName('')
          }}
        >
          <input placeholder="항목 이름 (예: 인건비4)" aria-label="새 항목 이름" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <select aria-label="새 항목 분류" value={newCat} onChange={(e) => setNewCat(e.target.value as FixedCostCategory)}>
            {FIXED_COST_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
          <button type="submit" className="btn btn-primary" disabled={!newName.trim()}>추가</button>
        </form>
        {suggestions.length > 0 && (
          <>
            <p className="hint">자주 빠뜨리는 항목 — 눌러서 추가:</p>
            <div className="chip-row">
              {suggestions.map((s) => (
                <button key={s.name} type="button" className="chip" title={s.memo || undefined} onClick={() => add(s.name, s.category, s.cycle, s.memo)}>
                  + {s.name}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      <Confirm
        open={!!del}
        title="고정비 항목 삭제"
        message={`'${del?.name}' 항목을 지웁니다. 되돌릴 수 없습니다.`}
        confirmLabel="삭제"
        danger
        onConfirm={() => {
          if (del) update((d) => ({ ...d, fixedCosts: d.fixedCosts.filter((f) => f.id !== del.id) }))
          setDel(null)
        }}
        onCancel={() => setDel(null)}
      />
    </section>
  )
}
