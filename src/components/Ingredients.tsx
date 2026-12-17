import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { INGREDIENT_CATEGORIES, PURCHASE_UNITS, type Ingredient, type IngredientCategory, type PurchaseUnit } from '../lib/types'
import { ingredientBaseUnit, ingredientUnitCost, ingredientUsage, latestPurchase, menusAffectedByIngredient, purchaseUnitCost, validateLossRate } from '../lib/cost'
import { fmtNum, fmtUnitPrice, fmtWon, newId, parseNumber, parseOptionalNumber, todayStr } from '../lib/format'
import { baseUnitOf, toBaseSameDimension } from '../lib/units'
import { Badge, BasisNote, Confirm, Empty, Modal, SampleBadge, SelectInput, TextInput } from './ui'

interface Draft {
  name: string
  category: IngredientCategory
  supplier: string
  date: string
  amount: string
  quantity: string
  unit: PurchaseUnit
  lossRate: string
  densityGPerMl: string
  unitWeightG: string
  unitVolumeMl: string
  pumpMl: string
  priceMode: 'new' | 'fix'
  note: string
}

const s = (n: number | undefined) => (n === undefined ? '' : String(n))

function toDraft(i?: Ingredient): Draft {
  const p = i ? latestPurchase(i) : undefined
  return {
    name: i?.name ?? '',
    category: i?.category ?? '기타',
    supplier: i?.supplier ?? '',
    date: p?.date ?? todayStr(),
    amount: p ? String(p.amount) : '',
    quantity: p ? String(p.quantity) : '',
    unit: p?.unit ?? 'g',
    lossRate: i ? String(i.lossRate) : '0',
    densityGPerMl: s(i?.densityGPerMl),
    unitWeightG: s(i?.unitWeightG),
    unitVolumeMl: s(i?.unitVolumeMl),
    pumpMl: s(i?.pumpMl),
    priceMode: 'new',
    note: '',
  }
}

type Parsed = {
  errors: Partial<Record<keyof Draft, string>>
  values?: { amount: number; quantity: number; lossRate: number; densityGPerMl?: number; unitWeightG?: number; unitVolumeMl?: number; pumpMl?: number }
}

function parseDraft(d: Draft): Parsed {
  const errors: Parsed['errors'] = {}
  if (!d.name.trim()) errors.name = '재료명을 입력하세요.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) errors.date = '구매일을 선택하세요.'
  const num = (k: keyof Draft, raw: string, check?: (n: number) => string | null) => {
    const r = parseNumber(raw)
    if ('error' in r) {
      errors[k] = r.error
      return NaN
    }
    const e = check?.(r.value)
    if (e) errors[k] = e
    return r.value
  }
  const opt = (k: keyof Draft, raw: string, label: string) => {
    const r = parseOptionalNumber(raw)
    if ('error' in r) {
      errors[k] = r.error
      return undefined
    }
    if (r.value !== undefined && r.value <= 0) errors[k] = `${label}은(는) 0보다 커야 합니다. 쓰지 않으면 비워 두세요.`
    return r.value
  }
  const amount = num('amount', d.amount, (n) => (n < 0 ? '구매금액은 0원 이상이어야 합니다.' : null))
  const quantity = num('quantity', d.quantity, (n) => (n <= 0 ? '구매량은 0보다 커야 합니다.' : null))
  const lossRate = num('lossRate', d.lossRate, validateLossRate)
  const densityGPerMl = opt('densityGPerMl', d.densityGPerMl, '밀도')
  const unitWeightG = opt('unitWeightG', d.unitWeightG, '개당 중량')
  const unitVolumeMl = opt('unitVolumeMl', d.unitVolumeMl, '개당 용량')
  const pumpMl = opt('pumpMl', d.pumpMl, '1펌프 용량')
  if (Object.keys(errors).length) return { errors }
  return { errors, values: { amount, quantity, lossRate, densityGPerMl, unitWeightG, unitVolumeMl, pumpMl } }
}

function IngredientForm({ ingredient, onClose }: { ingredient?: Ingredient; onClose: () => void }) {
  const { data, update } = useStore()
  const [d, setD] = useState<Draft>(() => toDraft(ingredient))
  const [showErrors, setShowErrors] = useState(false)
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }))
  const parsed = parseDraft(d)
  const err = (k: keyof Draft) => (showErrors || d[k] !== toDraft(ingredient)[k] ? parsed.errors[k] : undefined)

  const prev = ingredient ? latestPurchase(ingredient) : undefined
  const purchaseChanged = !!prev && (String(prev.amount) !== d.amount.trim() || String(prev.quantity) !== d.quantity.trim() || prev.unit !== d.unit || prev.date !== d.date)
  const affected = ingredient ? menusAffectedByIngredient(ingredient.id, data) : []
  const baseChanged = !!ingredient && ingredientBaseUnit(ingredient) !== baseUnitOf(d.unit)

  const preview = parsed.values ? purchaseUnitCost({ amount: parsed.values.amount, quantity: parsed.values.quantity, unit: d.unit }, parsed.values.lossRate) : null
  const plainPerBase = parsed.values ? parsed.values.amount / toBaseSameDimension(parsed.values.quantity, d.unit).value : null
  const base = baseUnitOf(d.unit)

  const save = () => {
    setShowErrors(true)
    const v = parsed.values
    if (!v) return
    const now = new Date().toISOString()
    const record = { id: newId('pr'), date: d.date, amount: v.amount, quantity: v.quantity, unit: d.unit, recordedAt: now, note: d.note.trim() || undefined }
    update((data) => {
      if (!ingredient) {
        const ing: Ingredient = {
          id: newId('ing'),
          name: d.name.trim(),
          category: d.category,
          supplier: d.supplier.trim(),
          lossRate: v.lossRate,
          densityGPerMl: v.densityGPerMl,
          unitWeightG: v.unitWeightG,
          unitVolumeMl: v.unitVolumeMl,
          pumpMl: v.pumpMl,
          purchases: [record],
          archived: false,
          createdAt: now,
          updatedAt: now,
        }
        return { ...data, ingredients: [...data.ingredients, ing] }
      }
      return {
        ...data,
        ingredients: data.ingredients.map((i) => {
          if (i.id !== ingredient.id) return i
          let purchases = i.purchases
          if (purchaseChanged) {
            purchases = d.priceMode === 'new' ? [...i.purchases, record] : [...i.purchases.slice(0, -1), { ...record, id: i.purchases.at(-1)!.id, note: record.note ?? '입력 정정' }]
          }
          return {
            ...i,
            name: d.name.trim(),
            category: d.category,
            supplier: d.supplier.trim(),
            lossRate: v.lossRate,
            densityGPerMl: v.densityGPerMl,
            unitWeightG: v.unitWeightG,
            unitVolumeMl: v.unitVolumeMl,
            pumpMl: v.pumpMl,
            purchases,
            isSample: purchaseChanged || i.name !== d.name.trim() ? false : i.isSample,
            updatedAt: now,
          }
        }),
      }
    })
    onClose()
  }

  return (
    <div className="form">
      <div className="grid-2">
        <TextInput label="재료명" required value={d.name} onChange={(v) => set('name', v)} error={err('name')} />
        <SelectInput label="분류" value={d.category} onChange={(v) => set('category', v)} options={INGREDIENT_CATEGORIES} />
        <TextInput label="구매처" value={d.supplier} onChange={(v) => set('supplier', v)} />
        <TextInput label="구매일" type="date" value={d.date} onChange={(v) => set('date', v)} error={err('date')} />
      </div>
      <fieldset>
        <legend>
          구매가격 <BasisNote />
        </legend>
        <div className="grid-3">
          <TextInput label="구매금액" required inputMode="decimal" suffix="원" value={d.amount} onChange={(v) => set('amount', v)} error={err('amount')} />
          <TextInput label="구매량" required inputMode="decimal" value={d.quantity} onChange={(v) => set('quantity', v)} error={err('quantity')} />
          <SelectInput label="구매단위" value={d.unit} onChange={(v) => set('unit', v)} options={PURCHASE_UNITS} />
        </div>
        <TextInput
          label="손실률"
          inputMode="decimal"
          suffix="%"
          value={d.lossRate}
          onChange={(v) => set('lossRate', v)}
          error={err('lossRate')}
          hint="손질·흘림 등으로 못 쓰는 비율. 0 이상 100 미만. 레시피 사용량은 손실 후 실제로 들어가는 양으로 적습니다."
        />
        <div className="calc-box" aria-live="polite">
          <div>
            <span>기본단위당 가격</span>
            <strong>{plainPerBase !== null && Number.isFinite(plainPerBase) ? fmtUnitPrice(plainPerBase, base) : '입력 확인 필요'}</strong>
          </div>
          <div>
            <span>손실 반영 단가</span>
            <strong>{preview?.ok ? fmtUnitPrice(preview.value.costPerBase, base) : preview ? preview.error : '입력 확인 필요'}</strong>
          </div>
        </div>
        {purchaseChanged && (
          <div className="choice" role="radiogroup" aria-label="가격 저장 방식">
            <label>
              <input type="radio" checked={d.priceMode === 'new'} onChange={() => set('priceMode', 'new')} /> 새 구매가로 기록 (가격 변경 이력에 추가)
            </label>
            <label>
              <input type="radio" checked={d.priceMode === 'fix'} onChange={() => set('priceMode', 'fix')} /> 최근 기록 고치기 (입력 실수 정정)
            </label>
            {affected.length > 0 && (
              <p className="note">
                저장하면 이 재료를 쓰는 메뉴 {affected.length}개의 원가가 바로 바뀝니다: {affected.map((m) => `${m.name}(${m.temperature})`).join(', ')}
              </p>
            )}
          </div>
        )}
        {baseChanged && (
          <p className="warn-text">
            ⚠ 구매단위 종류가 바뀌었습니다({ingredientBaseUnit(ingredient!)} → {base}). 기존 레시피의 사용 단위와 맞지 않으면 해당 메뉴가 '확인 필요'로 표시됩니다.
          </p>
        )}
      </fieldset>
      <details className="conv" open={!!(d.densityGPerMl || d.unitWeightG || d.unitVolumeMl || d.pumpMl)}>
        <summary>단위 교차 환산 (선택)</summary>
        <p className="hint">무게·부피·개수는 자동으로 바꾸지 않습니다. 아래 값을 등록한 재료만 다른 종류 단위로 쓸 수 있습니다.</p>
        <div className="grid-2">
          <TextInput label="밀도 (1ml당)" suffix="g" inputMode="decimal" value={d.densityGPerMl} onChange={(v) => set('densityGPerMl', v)} error={err('densityGPerMl')} />
          <TextInput label="개당 중량" suffix="g" inputMode="decimal" value={d.unitWeightG} onChange={(v) => set('unitWeightG', v)} error={err('unitWeightG')} />
          <TextInput label="개당 용량" suffix="ml" inputMode="decimal" value={d.unitVolumeMl} onChange={(v) => set('unitVolumeMl', v)} error={err('unitVolumeMl')} />
          <TextInput label="1펌프 용량" suffix="ml" inputMode="decimal" value={d.pumpMl} onChange={(v) => set('pumpMl', v)} error={err('pumpMl')} hint="등록해야 레시피에서 '펌프' 단위를 쓸 수 있습니다." />
        </div>
      </details>
      {purchaseChanged && <TextInput label="가격 변경 메모 (선택)" value={d.note} onChange={(v) => set('note', v)} placeholder="예: 거래처 단가 인상" />}
      {ingredient && ingredient.purchases.length > 0 && (
        <details className="history">
          <summary>구매가격 이력 ({ingredient.purchases.length}건)</summary>
          <table className="table compact">
            <thead>
              <tr>
                <th>구매일</th>
                <th>금액</th>
                <th>구매량</th>
                <th>손실 반영 단가</th>
                <th>메모</th>
              </tr>
            </thead>
            <tbody>
              {[...ingredient.purchases].reverse().map((p) => {
                const u = purchaseUnitCost(p, ingredient.lossRate)
                return (
                  <tr key={p.id}>
                    <td>{p.date}</td>
                    <td className="num">{fmtWon(p.amount)}</td>
                    <td className="num">
                      {fmtNum(p.quantity)}
                      {p.unit}
                    </td>
                    <td className="num">{u.ok ? fmtUnitPrice(u.value.costPerBase, u.value.base) : '계산 불가'}</td>
                    <td>{p.note ?? ''}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <p className="hint">이력의 단가는 현재 손실률({ingredient.lossRate}%)로 계산해 보여 줍니다.</p>
        </details>
      )}
      <div className="form-actions">
        <button type="button" className="btn" onClick={onClose}>
          취소
        </button>
        <button type="button" className="btn btn-primary" onClick={save}>
          {ingredient ? '저장' : '재료 추가'}
        </button>
      </div>
      {showErrors && !parsed.values && <p className="error-text" role="alert">⚠ 빨간 표시가 있는 칸을 고쳐 주세요.</p>}
    </div>
  )
}

export function Ingredients() {
  const { data, update } = useStore()
  const [editing, setEditing] = useState<Ingredient | 'new' | null>(null)
  const [query, setQuery] = useState('')
  const [cat, setCat] = useState<'전체' | IngredientCategory>('전체')
  const [showArchived, setShowArchived] = useState(false)
  const [deleting, setDeleting] = useState<Ingredient | null>(null)

  const list = useMemo(
    () =>
      data.ingredients.filter(
        (i) => (showArchived ? i.archived : !i.archived) && (cat === '전체' || i.category === cat) && (!query.trim() || `${i.name} ${i.supplier}`.includes(query.trim())),
      ),
    [data.ingredients, showArchived, cat, query],
  )
  const archivedCount = data.ingredients.filter((i) => i.archived).length
  const usage = deleting ? ingredientUsage(deleting.id, data) : []

  const setArchived = (id: string, archived: boolean) =>
    update((d) => ({ ...d, ingredients: d.ingredients.map((i) => (i.id === id ? { ...i, archived, updatedAt: new Date().toISOString() } : i)) }))

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>재료 관리</h1>
          <p className="sub">
            구매가격을 바꾸면 그 재료를 쓰는 모든 메뉴의 원가가 바로 바뀝니다. <BasisNote />
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>
          + 재료 추가
        </button>
      </div>
      <div className="toolbar">
        <input type="search" placeholder="재료명·구매처 검색" aria-label="재료 검색" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select aria-label="분류 필터" value={cat} onChange={(e) => setCat(e.target.value as typeof cat)}>
          <option value="전체">전체 분류</option>
          {INGREDIENT_CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <label className="check">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> 보관한 재료 보기 ({archivedCount})
        </label>
      </div>
      {list.length === 0 ? (
        <Empty
          title={showArchived ? '보관한 재료가 없습니다' : data.ingredients.length === 0 ? '아직 등록한 재료가 없습니다' : '조건에 맞는 재료가 없습니다'}
          action={
            !showArchived && (
              <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>
                첫 재료 등록하기
              </button>
            )
          }
        >
          {data.ingredients.length === 0 ? '생두·우유·컵처럼 자주 사는 재료부터 구매금액과 구매량을 입력하세요.' : '검색어나 분류를 바꿔 보세요.'}
        </Empty>
      ) : (
        <ul className="cards">
          {list.map((i) => {
            const p = latestPurchase(i)
            const u = ingredientUnitCost(i)
            const used = menusAffectedByIngredient(i.id, data).length
            return (
              <li key={i.id} className="card">
                <div className="card-top">
                  <div>
                    <h3>{i.name}</h3>
                    <div className="meta">
                      {i.category}
                      {i.supplier && ` · ${i.supplier}`} {i.isSample && <SampleBadge />} {i.archived && <Badge tone="muted">보관됨</Badge>}
                    </div>
                  </div>
                  <div className="price-big">
                    {u.ok ? fmtUnitPrice(u.value.costPerBase, u.value.base) : <Badge tone="bad">{u.error}</Badge>}
                    <small>손실 반영 단가</small>
                  </div>
                </div>
                {p && (
                  <div className="meta">
                    {p.date} 구매 · {fmtWon(p.amount)} / {fmtNum(p.quantity)}
                    {p.unit} · 손실률 {i.lossRate}%{i.pumpMl ? ` · 1펌프 ${i.pumpMl}ml` : ''}
                    {i.purchases.length > 1 && ` · 가격 이력 ${i.purchases.length}건`}
                  </div>
                )}
                <div className="meta">{used ? `메뉴 ${used}개에서 사용 중` : '사용하는 메뉴 없음'}</div>
                <div className="card-actions">
                  <button type="button" className="btn btn-small" onClick={() => setEditing(i)}>
                    수정·가격 변경
                  </button>
                  {i.archived ? (
                    <button type="button" className="btn btn-small" onClick={() => setArchived(i.id, false)}>
                      다시 사용
                    </button>
                  ) : (
                    <button type="button" className="btn btn-small" onClick={() => setArchived(i.id, true)}>
                      보관
                    </button>
                  )}
                  <button type="button" className="btn btn-small btn-ghost-danger" onClick={() => setDeleting(i)}>
                    삭제
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      <p className="hint">보관한 재료는 새 레시피에서 고를 수 없지만, 이미 쓰고 있는 메뉴의 원가 계산에는 그대로 쓰입니다.</p>

      <Modal open={editing !== null} title={editing === 'new' ? '재료 추가' : '재료 수정·가격 변경'} onClose={() => setEditing(null)}>
        {editing !== null && <IngredientForm key={editing === 'new' ? 'new' : editing.id} ingredient={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      </Modal>

      {deleting && usage.length > 0 && (
        <Modal open title="삭제할 수 없는 재료" onClose={() => setDeleting(null)} footer={
          <>
            <button type="button" className="btn" onClick={() => setDeleting(null)}>닫기</button>
            {!deleting.archived && (
              <button type="button" className="btn btn-primary" onClick={() => { setArchived(deleting.id, true); setDeleting(null) }}>대신 보관하기</button>
            )}
          </>
        }>
          <p>
            <strong>{deleting.name}</strong>은(는) 아래에서 쓰이고 있어 삭제하면 원가 계산이 끊깁니다. 더 이상 사지 않는 재료라면 '보관'하세요.
          </p>
          <ul>
            {usage.map((u) => (
              <li key={u}>{u}</li>
            ))}
          </ul>
        </Modal>
      )}
      <Confirm
        open={!!deleting && usage.length === 0}
        title="재료 삭제"
        danger
        confirmLabel="삭제"
        message={
          <p>
            <strong>{deleting?.name}</strong>과(와) 구매가격 이력 {deleting?.purchases.length}건을 삭제합니다. 되돌릴 수 없습니다.
          </p>
        }
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const id = deleting!.id
          update((d) => ({ ...d, ingredients: d.ingredients.filter((i) => i.id !== id) }))
          setDeleting(null)
        }}
      />
    </section>
  )
}

