// 가격 일괄 입력: 메뉴 판매가와 재료 구매가를 표 하나에서 빠르게 바꾼다.
import { useMemo, useState, type KeyboardEvent } from 'react'
import { useStore } from '../store'
import { MENU_CATEGORIES, PURCHASE_UNITS, type PurchaseUnit } from '../lib/types'
import { ingredientUnitCost, latestPurchase, purchaseUnitCost } from '../lib/cost'
import { fmtNum, fmtUnitPrice, fmtWon, newId, parseNumber, todayStr } from '../lib/format'
import { baseUnitOf } from '../lib/units'
import { Badge, BasisNote, Empty, SampleBadge } from './ui'

/** Enter 키로 다음 칸으로 이동 (휴대폰 키보드의 '다음'과 같은 효과) */
function nextOnEnter(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key !== 'Enter') return
  e.preventDefault()
  const all = [...document.querySelectorAll<HTMLInputElement>('input[data-bulk]')]
  const i = all.indexOf(e.currentTarget)
  const next = all[i + 1]
  if (next) {
    next.focus()
    next.select()
  }
}

function numErr(raw: string, min: 'zero' | 'positive'): string | null {
  const r = parseNumber(raw)
  if ('error' in r) return r.error
  if (min === 'zero' && r.value < 0) return '0 이상'
  if (min === 'positive' && r.value <= 0) return '0보다 커야 함'
  return null
}

function MenuPrices() {
  const { data, update } = useStore()
  const menus = data.menus.filter((m) => !m.archived)
  const [draft, setDraft] = useState<Record<string, string>>(() => Object.fromEntries(menus.map((m) => [m.id, String(m.price)])))
  const [query, setQuery] = useState('')
  const [msg, setMsg] = useState<string | null>(null)

  const changed = menus.filter((m) => draft[m.id] !== undefined && draft[m.id].replace(/,/g, '').trim() !== String(m.price))
  const errors = Object.fromEntries(menus.map((m) => [m.id, numErr(draft[m.id] ?? '', 'zero')]))
  const hasError = changed.some((m) => errors[m.id])
  const shown = menus.filter((m) => !query.trim() || m.name.includes(query.trim()))

  const save = () => {
    if (hasError || changed.length === 0) return
    const now = new Date().toISOString()
    const prices = new Map(changed.map((m) => [m.id, (parseNumber(draft[m.id]) as { value: number }).value]))
    update((d) => ({ ...d, menus: d.menus.map((m) => (prices.has(m.id) ? { ...m, price: prices.get(m.id)!, updatedAt: now } : m)) }))
    setDraft((x) => ({ ...x, ...Object.fromEntries([...prices].map(([k, v]) => [k, String(v)])) }))
    setMsg(`판매가 ${prices.size}건을 저장했습니다.`)
  }

  if (menus.length === 0) return <Empty title="메뉴가 없습니다" action={<a className="btn btn-primary" href="#/menus/new">새 메뉴 만들기</a>} />

  return (
    <>
      <div className="toolbar">
        <input type="search" placeholder="메뉴 검색" aria-label="메뉴 검색" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button type="button" className="btn btn-primary" disabled={!changed.length || hasError} onClick={save}>
          변경 {changed.length}건 저장
        </button>
      </div>
      {hasError && <p className="error-text" role="alert">⚠ 빨간 칸을 고쳐야 저장할 수 있습니다.</p>}
      {msg && <p className="ok-text" role="status">✓ {msg}</p>}
      {MENU_CATEGORIES.map((cat) => {
        const rows = shown.filter((m) => m.category === cat)
        if (!rows.length) return null
        return (
          <div key={cat} className="bulk-group">
            <h3>{cat}</h3>
            <div className="table-scroll">
              <table className="table bulk">
                <thead>
                  <tr>
                    <th>메뉴</th>
                    <th className="num">현재 판매가</th>
                    <th className="num">새 판매가 (원)</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((m) => {
                    const isChanged = changed.includes(m)
                    const err = errors[m.id]
                    return (
                      <tr key={m.id} className={isChanged ? 'row-changed' : ''}>
                        <td>
                          {m.name} <span className="meta">{m.temperature !== '해당 없음' ? m.temperature : ''} {m.size}</span>
                        </td>
                        <td className="num">{fmtWon(m.price)}</td>
                        <td className="num">
                          <input
                            data-bulk
                            className="bulk-input"
                            inputMode="numeric"
                            aria-label={`${m.name} ${m.temperature} 새 판매가`}
                            aria-invalid={!!err}
                            value={draft[m.id] ?? ''}
                            onChange={(e) => setDraft((x) => ({ ...x, [m.id]: e.target.value }))}
                            onFocus={(e) => e.target.select()}
                            onKeyDown={nextOnEnter}
                          />
                          {err && <div className="error-text">⚠ {err}</div>}
                          {isChanged && !err && <Badge tone="info">변경</Badge>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      })}
    </>
  )
}

interface IngDraft {
  amount: string
  quantity: string
  unit: PurchaseUnit
}

function IngredientPrices() {
  const { data, update } = useStore()
  const ings = data.ingredients.filter((i) => !i.archived)
  const init = () =>
    Object.fromEntries(
      ings.map((i) => {
        const p = latestPurchase(i)
        return [i.id, { amount: p ? String(p.amount) : '', quantity: p ? String(p.quantity) : '', unit: p?.unit ?? 'g' } satisfies IngDraft]
      }),
    )
  const [draft, setDraft] = useState<Record<string, IngDraft>>(init)
  const [date, setDate] = useState(todayStr())
  const [note, setNote] = useState('')
  const [query, setQuery] = useState('')
  const [msg, setMsg] = useState<string | null>(null)

  const rowsInfo = useMemo(
    () =>
      ings.map((i) => {
        const p = latestPurchase(i)
        const d = draft[i.id] ?? { amount: '', quantity: '', unit: 'g' as PurchaseUnit }
        const changed = !p || d.amount.replace(/,/g, '').trim() !== String(p.amount) || d.quantity.replace(/,/g, '').trim() !== String(p.quantity) || d.unit !== p.unit
        const aErr = numErr(d.amount, 'zero')
        const qErr = numErr(d.quantity, 'positive')
        const baseChange = p && baseUnitOf(p.unit) !== baseUnitOf(d.unit)
        const preview = !aErr && !qErr ? purchaseUnitCost({ amount: (parseNumber(d.amount) as { value: number }).value, quantity: (parseNumber(d.quantity) as { value: number }).value, unit: d.unit }, i.lossRate) : null
        return { i, p, d, changed, aErr, qErr, baseChange, preview }
      }),
    [ings, draft],
  )
  const changed = rowsInfo.filter((r) => r.changed)
  const hasError = changed.some((r) => r.aErr || r.qErr) || !/^\d{4}-\d{2}-\d{2}$/.test(date)
  const shown = rowsInfo.filter((r) => !query.trim() || `${r.i.name} ${r.i.category} ${r.i.supplier}`.includes(query.trim()))
  const set = (id: string, patch: Partial<IngDraft>) => setDraft((x) => ({ ...x, [id]: { ...x[id], ...patch } }))

  const save = () => {
    if (hasError || !changed.length) return
    const now = new Date().toISOString()
    const recs = new Map(
      changed.map((r) => [
        r.i.id,
        { id: newId('pr'), date, amount: (parseNumber(r.d.amount) as { value: number }).value, quantity: (parseNumber(r.d.quantity) as { value: number }).value, unit: r.d.unit, recordedAt: now, note: note.trim() || '가격 일괄 입력' },
      ]),
    )
    update((d) => ({
      ...d,
      ingredients: d.ingredients.map((i) => (recs.has(i.id) ? { ...i, purchases: [...i.purchases, recs.get(i.id)!], isSample: false, updatedAt: now } : i)),
    }))
    setMsg(`재료 ${recs.size}개의 새 구매가를 기록했습니다. 관련 메뉴 원가가 바로 바뀌었습니다.`)
  }

  if (ings.length === 0) return <Empty title="재료가 없습니다" action={<a className="btn btn-primary" href="#/ingredients">재료 등록하러 가기</a>} />

  return (
    <>
      <div className="toolbar">
        <input type="search" placeholder="재료·분류·구매처 검색" aria-label="재료 검색" value={query} onChange={(e) => setQuery(e.target.value)} />
        <label className="inline-field">
          구매일 <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <input placeholder="메모 (예: 12월 거래처 단가)" aria-label="가격 변경 메모" value={note} onChange={(e) => setNote(e.target.value)} />
        <button type="button" className="btn btn-primary" disabled={!changed.length || hasError} onClick={save}>
          변경 {changed.length}건 저장
        </button>
      </div>
      <p className="hint">저장하면 바뀐 재료마다 구매가격 이력에 새 기록이 추가됩니다(이전 가격은 이력에 남음). 손실률·환산값은 재료 화면에서 바꾸세요.</p>
      {hasError && changed.length > 0 && <p className="error-text" role="alert">⚠ 빨간 칸을 고쳐야 저장할 수 있습니다.</p>}
      {msg && <p className="ok-text" role="status">✓ {msg}</p>}
      <div className="table-scroll">
        <table className="table bulk">
          <thead>
            <tr>
              <th>재료</th>
              <th className="num">현재 단가</th>
              <th className="num">구매금액 (원)</th>
              <th className="num">구매량</th>
              <th>단위</th>
              <th className="num">새 단가</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(({ i, d, changed: ch, aErr, qErr, baseChange, preview }) => {
              const cur = ingredientUnitCost(i)
              return (
                <tr key={i.id} className={ch ? 'row-changed' : ''}>
                  <td>
                    {i.name} {i.isSample && <SampleBadge />}
                    <div className="meta">{i.category}{i.lossRate ? ` · 손실률 ${fmtNum(i.lossRate)}%` : ''}</div>
                  </td>
                  <td className="num">{cur.ok ? fmtUnitPrice(cur.value.costPerBase, cur.value.base) : '-'}</td>
                  <td className="num">
                    <input data-bulk className="bulk-input" inputMode="numeric" aria-label={`${i.name} 구매금액`} aria-invalid={!!aErr} value={d.amount} onChange={(e) => set(i.id, { amount: e.target.value })} onFocus={(e) => e.target.select()} onKeyDown={nextOnEnter} />
                    {aErr && <div className="error-text">⚠ {aErr}</div>}
                  </td>
                  <td className="num">
                    <input data-bulk className="bulk-input short" inputMode="decimal" aria-label={`${i.name} 구매량`} aria-invalid={!!qErr} value={d.quantity} onChange={(e) => set(i.id, { quantity: e.target.value })} onFocus={(e) => e.target.select()} onKeyDown={nextOnEnter} />
                    {qErr && <div className="error-text">⚠ {qErr}</div>}
                  </td>
                  <td>
                    <select aria-label={`${i.name} 구매단위`} value={d.unit} onChange={(e) => set(i.id, { unit: e.target.value as PurchaseUnit })}>
                      {PURCHASE_UNITS.map((u) => <option key={u}>{u}</option>)}
                    </select>
                    {baseChange && <div className="warn-text">⚠ 단위 종류가 바뀜</div>}
                  </td>
                  <td className="num">
                    {preview?.ok ? fmtUnitPrice(preview.value.costPerBase, preview.value.base) : '-'}
                    {ch && preview?.ok && cur.ok && cur.value.base === preview.value.base && (
                      <div className="meta">{preview.value.costPerBase > cur.value.costPerBase ? '▲' : preview.value.costPerBase < cur.value.costPerBase ? '▼' : ''} {fmtNum(Math.round(((preview.value.costPerBase - cur.value.costPerBase) / cur.value.costPerBase) * 1000) / 10)}%</div>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}

export function Prices() {
  const [tab, setTab] = useState<'menu' | 'ingredient'>('menu')
  return (
    <section>
      <div className="page-head">
        <div>
          <h1>가격 일괄 입력</h1>
          <p className="sub">
            표에서 금액만 바꾸고 한 번에 저장합니다. Enter 키로 다음 칸으로 넘어갑니다. <BasisNote />
          </p>
        </div>
        <div className="seg" role="tablist" aria-label="입력할 가격">
          <button type="button" role="tab" aria-selected={tab === 'menu'} className={tab === 'menu' ? 'on' : ''} onClick={() => setTab('menu')}>메뉴 판매가</button>
          <button type="button" role="tab" aria-selected={tab === 'ingredient'} className={tab === 'ingredient' ? 'on' : ''} onClick={() => setTab('ingredient')}>재료 구매가</button>
        </div>
      </div>
      {tab === 'menu' ? <MenuPrices /> : <IngredientPrices />}
    </section>
  )
}
