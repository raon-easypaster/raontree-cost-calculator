import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { MENU_CATEGORIES, TEMPERATURES, USAGE_UNITS, type AppData, type Menu, type MenuCategory, type PackLine, type RecipeLine, type SourceRef, type Temperature, type UsageUnit } from '../lib/types'
import { buildSnapshot, computeMenu, menuMetrics, sourceCost, targetPrice, validateMenuBasics, type LineEval } from '../lib/cost'
import { fmtDateTime, fmtNum, fmtPct, fmtUnitPrice, fmtWon, newId, parseNumber, parseOptionalNumber } from '../lib/format'
import { summarizeFixed } from '../lib/fixed'
import { Badge, BasisNote, Confirm, Empty, SampleBadge, SelectInput, TextInput } from './ui'

interface LineDraft {
  key: string
  source: string
  quantity: string
  unit: UsageUnit
  usable: string
}
interface PackDraft {
  key: string
  ingredientId: string
  quantity: string
  unit: UsageUnit
}
interface Draft {
  name: string
  category: MenuCategory
  temperature: Temperature
  size: string
  price: string
  targetRate: string
  targetBasis: Menu['targetBasis']
  batchYield: string
  memo: string
  lines: LineDraft[]
  packDineIn: PackDraft[]
  packTakeout: PackDraft[]
  samePack: boolean
}

const enc = (s: SourceRef) => `${s.type}:${s.id}`
const dec = (v: string): SourceRef => {
  const i = v.indexOf(':')
  return { type: v.slice(0, i) as SourceRef['type'], id: v.slice(i + 1) }
}

function samePackLines(a: PackLine[], b: PackLine[]) {
  return a.length === b.length && a.every((x, i) => x.ingredientId === b[i].ingredientId && x.quantity === b[i].quantity && x.unit === b[i].unit)
}

function toDraft(m: Menu | undefined, defaultTarget: number): Draft {
  const pd = (p: PackLine): PackDraft => ({ key: p.id, ingredientId: p.ingredientId, quantity: String(p.quantity), unit: p.unit })
  return {
    name: m?.name ?? '',
    category: m?.category ?? '커피',
    temperature: m?.temperature ?? 'HOT',
    size: m?.size ?? '레귤러',
    price: m ? String(m.price) : '',
    targetRate: String(m?.targetRate ?? defaultTarget),
    targetBasis: m?.targetBasis ?? 'direct',
    batchYield: String(m?.batchYield ?? 1),
    memo: m?.memo ?? '',
    lines: m?.lines.map((l) => ({ key: l.id, source: enc(l.source), quantity: String(l.quantity), unit: l.unit, usable: l.usablePct === undefined ? '' : String(l.usablePct) })) ?? [],
    packDineIn: m?.packDineIn.map(pd) ?? [],
    packTakeout: m?.packTakeout.map(pd) ?? [],
    samePack: m ? m.packDineIn.length > 0 && samePackLines(m.packDineIn, m.packTakeout) : false,
  }
}

function numOrNaN(raw: string): number {
  const r = parseNumber(raw)
  return 'value' in r ? r.value : NaN
}

function draftToMenu(d: Draft, base: Menu | undefined, id: string): Menu {
  const now = new Date().toISOString()
  const pack = (p: PackDraft): PackLine => ({ id: p.key, ingredientId: p.ingredientId, quantity: numOrNaN(p.quantity), unit: p.unit })
  const lines: RecipeLine[] = d.lines.map((l) => {
    const u = parseOptionalNumber(l.usable)
    const line: RecipeLine = { id: l.key, source: dec(l.source), quantity: numOrNaN(l.quantity), unit: l.unit }
    if ('error' in u) line.usablePct = NaN
    else if (u.value !== undefined) line.usablePct = u.value
    return line
  })
  return {
    ...(base ?? { archived: false, createdAt: now }),
    id,
    name: d.name.trim(),
    category: d.category,
    temperature: d.temperature,
    size: d.size.trim(),
    price: numOrNaN(d.price),
    targetRate: numOrNaN(d.targetRate),
    targetBasis: d.targetBasis,
    batchYield: numOrNaN(d.batchYield),
    memo: d.memo,
    lines,
    packDineIn: (d.samePack ? d.packTakeout : d.packDineIn).map(pack),
    packTakeout: d.packTakeout.map(pack),
    updatedAt: now,
  } as Menu
}

function sourceOptions(data: AppData, current: string[]) {
  const keep = (archived: boolean, v: string) => !archived || current.includes(v)
  return [
    ...data.roastedBeans.filter((b) => keep(b.archived, `roasted:${b.id}`)).map((b) => ({ value: `roasted:${b.id}`, label: `[원두] ${b.name}${b.archived ? ' (보관됨)' : ''}` })),
    ...data.blends.filter((b) => keep(b.archived, `blend:${b.id}`)).map((b) => ({ value: `blend:${b.id}`, label: `[원두 혼합] ${b.name}${b.archived ? ' (보관됨)' : ''}` })),
    ...data.ingredients
      .filter((i) => i.category !== '포장재' && i.category !== '생두' && keep(i.archived, `ingredient:${i.id}`))
      .map((i) => ({ value: `ingredient:${i.id}`, label: `[${i.category}] ${i.name}${i.archived ? ' (보관됨)' : ''}` })),
  ]
}

function defaultUnit(v: string, data: AppData): UsageUnit {
  const r = sourceCost(dec(v), data)
  return r.ok ? r.value.base : 'g'
}

function LineResult({ ev, blank }: { ev?: LineEval; blank?: boolean }) {
  if (!ev) return null
  if (blank && !ev.result.ok) return <div className="meta">사용량을 입력하면 비용이 계산됩니다.</div>
  if (!ev.result.ok) return <div className="error-text" role="alert">⚠ {ev.result.error}</div>
  const v = ev.result.value
  return (
    <div className="line-cost">
      {fmtNum(v.baseQuantity)}
      {v.baseUnit} × {fmtUnitPrice(v.costPerBase, v.baseUnit)}
      {v.usablePct !== undefined && v.usablePct !== 100 && ` ÷ 사용 가능 ${v.usablePct}%`} = <strong>{fmtWon(v.cost, 2)}</strong>
    </div>
  )
}

function PackEditor({ title, rows, onChange, evals, data }: { title: string; rows: PackDraft[]; onChange: (r: PackDraft[]) => void; evals: LineEval[]; data: AppData }) {
  const packs = data.ingredients.filter((i) => i.category === '포장재' && (!i.archived || rows.some((r) => r.ingredientId === i.id)))
  return (
    <div className="pack-col">
      <h4>{title}</h4>
      {rows.length === 0 && <p className="meta">포장재 없음 (0원)</p>}
      {rows.map((r) => (
        <div key={r.key} className="row-line">
          <SelectInput
            label="포장재"
            value={r.ingredientId}
            onChange={(v) => onChange(rows.map((x) => (x.key === r.key ? { ...x, ingredientId: v } : x)))}
            options={packs.map((p) => ({ value: p.id, label: `${p.name}${p.archived ? ' (보관됨)' : ''}` }))}
          />
          <TextInput label="한 잔당" inputMode="decimal" value={r.quantity} onChange={(v) => onChange(rows.map((x) => (x.key === r.key ? { ...x, quantity: v } : x)))} />
          <SelectInput label="단위" value={r.unit} onChange={(v) => onChange(rows.map((x) => (x.key === r.key ? { ...x, unit: v } : x)))} options={USAGE_UNITS} />
          <button type="button" className="btn btn-small btn-ghost-danger row-remove" onClick={() => onChange(rows.filter((x) => x.key !== r.key))}>빼기</button>
          <div className="row-result"><LineResult ev={evals.find((e) => e.id === r.key)} /></div>
        </div>
      ))}
      {packs.length === 0 ? (
        <p className="hint">재료 관리에서 분류가 '포장재'인 재료(컵·뚜껑 등)를 먼저 등록하세요.</p>
      ) : (
        <button type="button" className="btn btn-small" onClick={() => onChange([...rows, { key: newId('pk'), ingredientId: packs[0].id, quantity: '1', unit: '개' }])}>
          + 포장재 추가
        </button>
      )}
    </div>
  )
}

export function MenuEditor({ menuId, onDone }: { menuId: string | 'new'; onDone: (id?: string) => void }) {
  const { data, update } = useStore()
  const original = menuId === 'new' ? undefined : data.menus.find((m) => m.id === menuId)
  const [id] = useState(() => original?.id ?? newId('menu'))
  const [d, setD] = useState<Draft>(() => toDraft(original, data.settings.defaultTargetRate))
  const [tried, setTried] = useState(false)
  const [snapLabel, setSnapLabel] = useState('')
  const [snapMsg, setSnapMsg] = useState<string | null>(null)
  const [delSnap, setDelSnap] = useState<string | null>(null)
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }))

  const candidate = useMemo(() => draftToMenu(d, original, id), [d, original, id])
  const cost = useMemo(() => computeMenu(candidate, data), [candidate, data])
  const take = menuMetrics(candidate, cost, 'takeout')
  const dine = menuMetrics(candidate, cost, 'dineIn')
  const basicErr = validateMenuBasics(candidate)
  const fieldErr: Record<string, string | undefined> = {
    name: d.name.trim() ? undefined : '메뉴명을 입력하세요.',
    price: 'error' in parseNumber(d.price) ? (parseNumber(d.price) as { error: string }).error : basicErr.price,
    targetRate: 'error' in parseNumber(d.targetRate) ? (parseNumber(d.targetRate) as { error: string }).error : basicErr.targetRate,
    batchYield: 'error' in parseNumber(d.batchYield) ? (parseNumber(d.batchYield) as { error: string }).error : basicErr.batchYield,
  }
  const show = (k: string, raw?: string) => (tried || (raw !== undefined && raw !== '') ? fieldErr[k] : undefined)
  const canSave = !Object.values(fieldErr).some(Boolean) && cost.errors.length === 0
  const dirty = JSON.stringify(toDraft(original, data.settings.defaultTargetRate)) !== JSON.stringify(d)

  const srcOpts = sourceOptions(data, d.lines.map((l) => l.source))
  const snapshots = data.snapshots.filter((s) => s.menuId === id).sort((a, b) => b.savedAt.localeCompare(a.savedAt))
  const variantBase = original?.baseMenuId ? data.menus.find((m) => m.id === original.baseMenuId) : undefined

  const save = () => {
    setTried(true)
    if (!canSave) return
    update((data) => {
      const exists = data.menus.some((m) => m.id === id)
      const menu = { ...candidate, isSample: original?.isSample && !dirty ? true : false }
      return { ...data, menus: exists ? data.menus.map((m) => (m.id === id ? menu : m)) : [...data.menus, menu] }
    })
    onDone(id)
  }

  const saveSnapshot = () => {
    if (!original) return
    const r = buildSnapshot(original, data, snapLabel.trim() || '원가 기록', newId('snap'))
    if (!r.ok) {
      setSnapMsg(r.error)
      return
    }
    update((dd) => ({ ...dd, snapshots: [...dd.snapshots, r.value] }))
    setSnapLabel('')
    setSnapMsg('현재 단가와 함께 저장했습니다.')
  }

  const tpBasis = d.targetBasis === 'ingredient' ? take.ingredientCost : take.directCost
  const tpBasisDine = d.targetBasis === 'ingredient' ? dine.ingredientCost : dine.directCost
  const tp = targetPrice(tpBasis, candidate.targetRate)
  const tpDine = targetPrice(tpBasisDine, candidate.targetRate)

  return (
    <section className="editor">
      <div className="page-head">
        <div>
          <button type="button" className="btn-link" onClick={() => onDone()}>← 메뉴 목록</button>
          <h1>{original ? '메뉴·레시피 수정' : '새 메뉴'}</h1>
          <p className="sub">
            {original?.isSample && <SampleBadge label="가상 레시피" />} {variantBase && <>변형 메뉴 · 원래 메뉴: {variantBase.name} ({original?.variantNote}) · </>}
            <BasisNote />
          </p>
        </div>
        <div className="head-actions">
          {original && <a className="btn" href={`#/print/${id}`}>인쇄 화면</a>}
          <button type="button" className="btn btn-primary" onClick={save}>저장</button>
        </div>
      </div>

      <div className="editor-grid">
        <div className="editor-main">
          <fieldset>
            <legend>기본 정보</legend>
            <div className="grid-2">
              <TextInput label="메뉴명" required value={d.name} onChange={(v) => set('name', v)} error={show('name', d.name)} />
              <SelectInput label="분류" value={d.category} onChange={(v) => set('category', v)} options={MENU_CATEGORIES} />
              <SelectInput label="핫/아이스" value={d.temperature} onChange={(v) => set('temperature', v)} options={TEMPERATURES} />
              <TextInput label="크기" value={d.size} onChange={(v) => set('size', v)} placeholder="예: 레귤러, 라지, 200g" />
              <TextInput label="판매가격" required suffix="원" inputMode="decimal" value={d.price} onChange={(v) => set('price', v)} error={show('price', d.price)} hint="결제금액 그대로 입력 (부가세를 따로 빼지 않음)" />
              <TextInput label="목표 원가율" required suffix="%" inputMode="decimal" value={d.targetRate} onChange={(v) => set('targetRate', v)} error={show('targetRate', d.targetRate)} />
              <SelectInput
                label="목표 원가율 기준"
                value={d.targetBasis}
                onChange={(v) => set('targetBasis', v)}
                options={[{ value: 'direct', label: '직접원가 (재료비 + 포장비)' }, { value: 'ingredient', label: '재료비만' }] as const}
              />
              <TextInput label="한 배치 완성 수량" required suffix="잔(개)" inputMode="decimal" value={d.batchYield} onChange={(v) => set('batchYield', v)} error={show('batchYield', d.batchYield)} hint="시럽·콜드브루처럼 한 번에 여러 잔을 만들면 그 수량. 아래 사용량은 한 배치 기준." />
            </div>
          </fieldset>

          <fieldset>
            <legend>레시피 재료 (한 배치 기준, 손실 후 실제로 들어가는 양)</legend>
            {d.lines.length === 0 && <Empty title="재료가 없습니다">아래 '재료 추가'로 원두·우유·시럽 등을 넣으세요.</Empty>}
            {d.lines.map((l) => {
              const sc = sourceCost(dec(l.source), data)
              const isBean = l.source.startsWith('roasted:') || l.source.startsWith('blend:') || (sc.ok && sc.value.isBean)
              const qErr = l.quantity.trim() !== '' || tried ? ('error' in parseNumber(l.quantity) ? (parseNumber(l.quantity) as { error: string }).error : null) : null
              return (
                <div key={l.key} className="row-line recipe-line">
                  <SelectInput label="재료" value={l.source} onChange={(v) => set('lines', d.lines.map((x) => (x.key === l.key ? { ...x, source: v, usable: '', unit: defaultUnit(v, data) } : x)))} options={srcOpts} />
                  <TextInput label="사용량" inputMode="decimal" value={l.quantity} onChange={(v) => set('lines', d.lines.map((x) => (x.key === l.key ? { ...x, quantity: v } : x)))} error={qErr} />
                  <SelectInput label="단위" value={l.unit} onChange={(v) => set('lines', d.lines.map((x) => (x.key === l.key ? { ...x, unit: v } : x)))} options={USAGE_UNITS} />
                  {isBean && (
                    <TextInput
                      label="사용 가능 비율"
                      suffix="%"
                      inputMode="decimal"
                      placeholder="100"
                      value={l.usable}
                      onChange={(v) => set('lines', d.lines.map((x) => (x.key === l.key ? { ...x, usable: v } : x)))}
                      hint="그라인더 퍼지·세팅 손실. 비우면 100%"
                    />
                  )}
                  <button type="button" className="btn btn-small btn-ghost-danger row-remove" onClick={() => set('lines', d.lines.filter((x) => x.key !== l.key))}>빼기</button>
                  <div className="row-result"><LineResult ev={cost.lines.find((e) => e.id === l.key)} blank={!tried && l.quantity.trim() === ''} /></div>
                </div>
              )
            })}
            {srcOpts.length === 0 ? (
              <p className="hint">먼저 재료 관리나 로스팅 관리에서 재료·원두를 등록하세요.</p>
            ) : (
              <button type="button" className="btn btn-small" onClick={() => set('lines', [...d.lines, { key: newId('ln'), source: srcOpts[0].value, quantity: '', unit: defaultUnit(srcOpts[0].value, data), usable: '' }])}>
                + 재료 추가
              </button>
            )}
          </fieldset>

          <fieldset>
            <legend>포장 구성 (한 잔당)</legend>
            <label className="check">
              <input type="checkbox" checked={d.samePack} onChange={(e) => set('samePack', e.target.checked)} /> 매장과 포장의 구성이 같음 (원두 판매 등 포장 상품)
            </label>
            <div className="pack-grid">
              {!d.samePack && <PackEditor title="매장" rows={d.packDineIn} onChange={(r) => set('packDineIn', r)} evals={cost.packDineIn} data={data} />}
              <PackEditor title={d.samePack ? '매장·포장 공통' : '포장 (테이크아웃)'} rows={d.packTakeout} onChange={(r) => set('packTakeout', r)} evals={cost.packTakeout} data={data} />
            </div>
          </fieldset>
          <TextInput label="메모" value={d.memo} onChange={(v) => set('memo', v)} />
        </div>

        <aside className="editor-side" aria-live="polite">
          <div className="result-card">
            <h3>
              원가 결과 <BasisNote />
            </h3>
            {cost.errors.length > 0 && (
              <div className="error-box" role="alert">
                <Badge tone="bad">확인 필요</Badge>
                <ul>{cost.errors.map((e) => <li key={e}>{e}</li>)}</ul>
              </div>
            )}
            <dl className="kv">
              <dt>레시피 전체 재료비</dt>
              <dd>{fmtWon(cost.batchIngredientCost, 2)}</dd>
              <dt>한 잔 재료비</dt>
              <dd><strong>{fmtWon(cost.ingredientCostPerCup, 2)}</strong></dd>
            </dl>
            <table className="table compact result-table">
              <thead>
                <tr><th></th><th className="num">매장</th><th className="num">포장</th></tr>
              </thead>
              <tbody>
                <tr><th>한 잔 포장비</th><td className="num">{fmtWon(dine.packCost, 2)}</td><td className="num">{fmtWon(take.packCost, 2)}</td></tr>
                <tr><th>한 잔 직접원가</th><td className="num"><strong>{fmtWon(dine.directCost, 2)}</strong></td><td className="num"><strong>{fmtWon(take.directCost, 2)}</strong></td></tr>
                <tr><th>재료 원가율</th><td className="num">{fmtPct(dine.ingredientRate)}</td><td className="num">{fmtPct(take.ingredientRate)}</td></tr>
                <tr><th>직접원가율</th><td className="num">{fmtPct(dine.directRate)}</td><td className="num">{fmtPct(take.directRate)}</td></tr>
                <tr><th>재료·포장비 차감 후</th><td className="num">{fmtWon(dine.margin)}</td><td className="num">{fmtWon(take.margin)}</td></tr>
                {(() => {
                  const fx = summarizeFixed(data.fixedCosts, data.settings.operatingDaysPerMonth, data.settings.dailyCupsEstimate)
                  if (fx.perCup === null)
                    return (
                      <tr><th>고정비까지 뺀 금액</th><td colSpan={2} className="meta"><a href="#/fixed">고정비 화면</a>에서 금액과 하루 예상 판매량을 넣으면 표시됩니다.</td></tr>
                    )
                  const after = (x: number | null) => (x === null ? null : x - fx.perCup!)
                  const cell = (x: number | null) => <td className={`num ${x !== null && x < 0 ? 'error-text' : ''}`}>{fmtWon(x === null ? null : Math.round(x))}</td>
                  return (
                    <>
                      <tr><th>한 잔 고정비 배분</th><td className="num">{fmtWon(Math.round(fx.perCup))}</td><td className="num">{fmtWon(Math.round(fx.perCup))}</td></tr>
                      <tr><th>고정비까지 뺀 금액</th>{cell(after(dine.margin))}{cell(after(take.margin))}</tr>
                    </>
                  )
                })()}
                <tr>
                  <th>목표({fmtNum(candidate.targetRate)}%) 대비</th>
                  <td className="num">{dine.overTarget === null ? <Badge tone="muted">계산 불가</Badge> : dine.overTarget ? <Badge tone="bad">초과</Badge> : <Badge tone="ok">이내</Badge>}</td>
                  <td className="num">{take.overTarget === null ? <Badge tone="muted">계산 불가</Badge> : take.overTarget ? <Badge tone="bad">초과</Badge> : <Badge tone="ok">이내</Badge>}</td>
                </tr>
              </tbody>
            </table>
            {candidate.price === 0 && <p className="meta">판매가가 0원이라 원가율은 계산 불가로 표시됩니다.</p>}
            <div className="target-price">
              <h4>목표 판매가 ({d.targetBasis === 'ingredient' ? '재료비' : '직접원가'} 기준)</h4>
              <p className="meta">= {d.targetBasis === 'ingredient' ? '한 잔 재료비' : '한 잔 직접원가'} ÷ {fmtNum(candidate.targetRate)}%</p>
              <table className="table compact">
                <thead><tr><th></th><th className="num">산술값</th><th className="num">100원 올림</th></tr></thead>
                <tbody>
                  <tr><th>매장</th><td className="num">{tpDine ? fmtWon(tpDine.exact, 2) : '계산 불가'}</td><td className="num">{tpDine ? fmtWon(tpDine.rounded) : '계산 불가'}</td></tr>
                  <tr><th>포장</th><td className="num">{tp ? fmtWon(tp.exact, 2) : '계산 불가'}</td><td className="num">{tp ? fmtWon(tp.rounded) : '계산 불가'}</td></tr>
                </tbody>
              </table>
            </div>
            <button type="button" className="btn btn-primary full" onClick={save}>저장</button>
            {tried && !canSave && <p className="error-text" role="alert">⚠ 오류를 고친 뒤 저장할 수 있습니다.</p>}
            {dirty && original && <p className="meta">저장하지 않은 변경이 있습니다.</p>}
          </div>

          {original && (
            <div className="result-card">
              <h3>원가 스냅샷</h3>
              <p className="meta">지금의 재료 단가와 계산 결과를 그대로 저장해 두고, 나중에 현재 원가와 비교합니다.</p>
              <div className="snap-form">
                <input aria-label="스냅샷 이름" placeholder="예: 2026년 1월 가격" value={snapLabel} onChange={(e) => setSnapLabel(e.target.value)} />
                <button type="button" className="btn btn-small" onClick={saveSnapshot} disabled={dirty} title={dirty ? '먼저 저장하세요' : undefined}>
                  스냅샷 저장
                </button>
              </div>
              {dirty && <p className="meta">변경을 먼저 저장하면 스냅샷을 남길 수 있습니다.</p>}
              {snapMsg && <p className="meta" role="status">{snapMsg}</p>}
              {snapshots.length === 0 ? (
                <p className="meta">저장한 스냅샷이 없습니다.</p>
              ) : (
                <ul className="snap-list">
                  {snapshots.map((s) => {
                    const diff = cost.ingredientCostPerCup !== null ? cost.ingredientCostPerCup - s.ingredientCostPerCup : null
                    const diffT = take.directCost !== null ? take.directCost - (s.ingredientCostPerCup + s.packCostTakeout) : null
                    return (
                      <li key={s.id}>
                        <details>
                          <summary>
                            <strong>{s.label}</strong> <span className="meta">{fmtDateTime(s.savedAt)}</span>
                            <div className="meta">
                              당시 한 잔 재료비 {fmtWon(s.ingredientCostPerCup, 2)} → 현재 {fmtWon(cost.ingredientCostPerCup, 2)}{' '}
                              {diff !== null && <DiffBadge diff={diff} />}
                            </div>
                          </summary>
                          <table className="table compact">
                            <thead><tr><th>재료</th><th className="num">당시 단가</th><th className="num">당시 비용</th><th className="num">현재 비용</th></tr></thead>
                            <tbody>
                              {s.lines.map((l, i) => {
                                const now = cost.lines.map((x) => (x.result.ok ? x.result.value : null)).find((x) => x?.name === l.name)
                                return (
                                  <tr key={i}>
                                    <td>{l.name} {fmtNum(l.quantity)}{l.unit}</td>
                                    <td className="num">{fmtUnitPrice(l.costPerBase, l.baseUnit)}</td>
                                    <td className="num">{fmtWon(l.cost, 2)}</td>
                                    <td className="num">{now ? fmtWon(now.cost, 2) : '레시피에서 빠짐'}</td>
                                  </tr>
                                )
                              })}
                            </tbody>
                          </table>
                          <p className="meta">
                            당시 판매가 {fmtWon(s.price)} · 당시 포장 직접원가 {fmtWon(s.ingredientCostPerCup + s.packCostTakeout, 2)} → 현재 {fmtWon(take.directCost, 2)} {diffT !== null && <DiffBadge diff={diffT} />}
                          </p>
                          <button type="button" className="btn btn-small btn-ghost-danger" onClick={() => setDelSnap(s.id)}>스냅샷 삭제</button>
                        </details>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          )}
        </aside>
      </div>
      <div className="mobile-summary" aria-hidden="true">
        <div>
          <span>포장 직접원가</span>
          <strong>{fmtWon(take.directCost)}</strong>
        </div>
        <div>
          <span>직접원가율</span>
          <strong>{fmtPct(take.directRate)}</strong>
        </div>
        <div>
          {cost.errors.length ? <Badge tone="warn">확인 필요</Badge> : take.overTarget === null ? <Badge tone="muted">계산 불가</Badge> : take.overTarget ? <Badge tone="bad">목표 초과</Badge> : <Badge tone="ok">목표 이내</Badge>}
        </div>
        <button type="button" className="btn btn-primary btn-small" onClick={save}>저장</button>
      </div>
      <Confirm
        open={!!delSnap}
        title="스냅샷 삭제"
        danger
        confirmLabel="삭제"
        message="이 원가 기록을 삭제합니다. 되돌릴 수 없습니다."
        onCancel={() => setDelSnap(null)}
        onConfirm={() => {
          const sid = delSnap
          update((dd) => ({ ...dd, snapshots: dd.snapshots.filter((s) => s.id !== sid) }))
          setDelSnap(null)
        }}
      />
    </section>
  )
}

export function DiffBadge({ diff }: { diff: number }) {
  if (Math.abs(diff) < 0.005) return <Badge tone="muted">변동 없음</Badge>
  return diff > 0 ? <Badge tone="warn">▲ {fmtWon(diff, 2)} 올라감</Badge> : <Badge tone="ok">▼ {fmtWon(-diff, 2)} 내려감</Badge>
}
