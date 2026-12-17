// 원가 계산 핵심 로직 (화면과 분리, 테스트 대상)
// 중간 계산은 반올림하지 않고, 화면에 보여 줄 때만 반올림한다.
import type {
  AppData,
  BaseUnit,
  Blend,
  ConversionInfo,
  Ingredient,
  Menu,
  PackLine,
  PurchaseRecord,
  RecipeLine,
  RoastBatch,
  RoastInput,
  RoastSnapshot,
  SnapshotLine,
  SourceRef,
} from './types'
import { fail, ok, type Result } from './result'
import { baseUnitOf, convertToBase, toBaseSameDimension } from './units'

// ───────────── 재료 단가 ─────────────

export function latestPurchase(ing: Ingredient): PurchaseRecord | undefined {
  return ing.purchases[ing.purchases.length - 1]
}

export function ingredientBaseUnit(ing: Ingredient): BaseUnit | undefined {
  const p = latestPurchase(ing)
  return p ? baseUnitOf(p.unit) : undefined
}

export function validateLossRate(lossRate: number): string | null {
  if (!Number.isFinite(lossRate)) return '손실률이 숫자가 아닙니다.'
  if (lossRate < 0 || lossRate >= 100) return '손실률은 0% 이상 100% 미만이어야 합니다.'
  return null
}

/**
 * 손실 반영 단가 = 구매금액 ÷ [기본단위로 환산한 구매량 × (1 − 손실률)]
 */
export function purchaseUnitCost(p: Pick<PurchaseRecord, 'amount' | 'quantity' | 'unit'>, lossRatePct: number): Result<{ costPerBase: number; base: BaseUnit }> {
  if (!Number.isFinite(p.amount) || p.amount < 0) return fail('구매금액은 0원 이상이어야 합니다.')
  if (!Number.isFinite(p.quantity) || p.quantity <= 0) return fail('구매량은 0보다 커야 합니다.')
  const lossErr = validateLossRate(lossRatePct)
  if (lossErr) return fail(lossErr)
  const { value, base } = toBaseSameDimension(p.quantity, p.unit)
  const usable = value * (1 - lossRatePct / 100)
  return ok({ costPerBase: p.amount / usable, base })
}

export function ingredientUnitCost(ing: Ingredient): Result<{ costPerBase: number; base: BaseUnit }> {
  const p = latestPurchase(ing)
  if (!p) return fail(`${ing.name}: 구매 기록이 없습니다.`)
  const r = purchaseUnitCost(p, ing.lossRate)
  return r.ok ? r : fail(`${ing.name}: ${r.error}`)
}

// ───────────── 로스팅 ─────────────

/**
 * 로스팅 배치 원가.
 * 감량률 = (투입 − 배출) ÷ 투입, 배치 총원가 = 생두 비용 + 추가비용, 원두 단가 = 총원가 ÷ 배출 중량.
 * 생두 단가에는 그 생두의 손실률만 반영한다(로스팅 감량은 배출 중량으로 이미 반영되므로 따로 더하지 않는다).
 */
export function computeRoast(
  inputs: RoastInput[],
  outputWeightG: number,
  extraCost: number,
  ingredients: Ingredient[],
): Result<RoastSnapshot> {
  if (inputs.length === 0) return fail('투입할 생두를 하나 이상 선택하세요.')
  if (!Number.isFinite(extraCost) || extraCost < 0) return fail('배치 추가비용은 0원 이상이어야 합니다.')
  if (!Number.isFinite(outputWeightG) || outputWeightG <= 0) return fail('배출 중량은 0g보다 커야 합니다.')
  const snapInputs: RoastSnapshot['inputs'] = []
  let greenCost = 0
  let inputWeightG = 0
  for (const input of inputs) {
    const ing = ingredients.find((i) => i.id === input.ingredientId)
    if (!ing) return fail('선택한 생두를 찾을 수 없습니다.')
    if (ing.category !== '생두') return fail(`${ing.name}은(는) 생두 분류가 아니라 로스팅에 투입할 수 없습니다.`)
    if (!Number.isFinite(input.weightG) || input.weightG <= 0) return fail(`${ing.name}: 투입 중량은 0g보다 커야 합니다.`)
    const unit = ingredientUnitCost(ing)
    if (!unit.ok) return unit
    const perG = convertToBase(1, 'g', unit.value.base, ing, ing.name)
    if (!perG.ok) return fail(`${ing.name}은(는) 무게 단위(kg·g)로 구매가를 등록해야 로스팅에 쓸 수 있습니다.`)
    const costPerG = unit.value.costPerBase * perG.value
    const cost = costPerG * input.weightG
    greenCost += cost
    inputWeightG += input.weightG
    snapInputs.push({ ingredientId: ing.id, name: ing.name, weightG: input.weightG, costPerG, cost })
  }
  if (outputWeightG > inputWeightG) {
    return fail(`배출 중량(${outputWeightG}g)이 투입 중량(${inputWeightG}g)보다 큽니다. 계량값을 확인하세요.`)
  }
  const totalCost = greenCost + extraCost
  return ok({
    inputs: snapInputs,
    greenCost,
    extraCost,
    totalCost,
    inputWeightG,
    outputWeightG,
    lossRate: (inputWeightG - outputWeightG) / inputWeightG,
    costPerG: totalCost / outputWeightG,
    computedAt: new Date().toISOString(),
  })
}

/** 원두 품목의 기준 배치 = 날짜가 가장 늦은 배치(같은 날이면 나중에 등록한 것). */
export function latestBatch(beanId: string, batches: RoastBatch[]): RoastBatch | undefined {
  return batches
    .filter((b) => b.roastedBeanId === beanId)
    .sort((a, b) => (a.date === b.date ? a.createdAt.localeCompare(b.createdAt) : a.date.localeCompare(b.date)))
    .at(-1)
}

/** 원두 품목의 현재 원가 = 기준 배치 구성에 현재 생두 단가를 적용해 다시 계산. */
export function roastedBeanCost(beanId: string, data: AppData): Result<RoastSnapshot> {
  const bean = data.roastedBeans.find((b) => b.id === beanId)
  if (!bean) return fail('원두 품목을 찾을 수 없습니다.')
  const batch = latestBatch(beanId, data.roastBatches)
  if (!batch) return fail(`${bean.name}: 로스팅 배치가 없어 원가를 알 수 없습니다. 로스팅 관리에서 배치를 등록하세요.`)
  const r = computeRoast(batch.inputs, batch.outputWeightG, batch.extraCost, data.ingredients)
  return r.ok ? r : fail(`${bean.name}: ${r.error}`)
}

// ───────────── 원두 혼합 ─────────────

export function blendTotalAmount(blend: Pick<Blend, 'components'>): number {
  return blend.components.reduce((s, c) => s + c.amount, 0)
}

export function validateBlend(blend: Pick<Blend, 'components' | 'mode'>): string | null {
  if (blend.components.length < 2) return '원두 혼합에는 구성 원두가 2개 이상 필요합니다.'
  for (const c of blend.components) {
    if (!Number.isFinite(c.amount) || c.amount <= 0) {
      return blend.mode === 'ratio' ? '구성 비율은 0%보다 커야 합니다.' : '구성 중량은 0g보다 커야 합니다.'
    }
  }
  if (blend.mode === 'ratio') {
    const total = blendTotalAmount(blend)
    if (Math.abs(total - 100) > 1e-9) return `구성 비율의 합이 100%가 아닙니다(현재 ${+total.toFixed(4)}%).`
  }
  return null
}

/** 원두 혼합 순환 참조 검사. 순환이 있으면 그 경로 이름을, 없으면 null. */
export function findBlendCycle(startId: string, blends: Blend[]): string[] | null {
  const byId = new Map(blends.map((b) => [b.id, b]))
  const path: string[] = []
  const visit = (id: string): string[] | null => {
    if (path.includes(id)) return [...path.slice(path.indexOf(id)), id]
    const b = byId.get(id)
    if (!b) return null
    path.push(id)
    for (const c of b.components) {
      if (c.source.type === 'blend') {
        const found = visit(c.source.id)
        if (found) return found
      }
    }
    path.pop()
    return null
  }
  const cycle = visit(startId)
  return cycle ? cycle.map((id) => byId.get(id)?.name ?? id) : null
}

/** 원두 혼합 1g당 원가 = Σ(구성 원두 1g 원가 × 구성량) ÷ Σ구성량 */
export function blendCost(blendId: string, data: AppData, visiting: string[] = []): Result<{ costPerG: number; parts: { name: string; share: number; costPerG: number }[] }> {
  const blend = data.blends.find((b) => b.id === blendId)
  if (!blend) return fail('원두 혼합을 찾을 수 없습니다.')
  if (visiting.includes(blendId)) return fail(`순환 참조: ${[...visiting, blendId].map((id) => data.blends.find((b) => b.id === id)?.name ?? id).join(' → ')}`)
  const err = validateBlend(blend)
  if (err) return fail(`${blend.name}: ${err}`)
  const total = blendTotalAmount(blend)
  let sum = 0
  const parts: { name: string; share: number; costPerG: number }[] = []
  for (const c of blend.components) {
    const r = sourceCost(c.source, data, [...visiting, blendId])
    if (!r.ok) return fail(`${blend.name}: ${r.error}`)
    if (r.value.base !== 'g') return fail(`${blend.name}: 구성 원두는 무게(g) 기준이어야 합니다.`)
    sum += r.value.costPerBase * c.amount
    parts.push({ name: r.value.name, share: c.amount / total, costPerG: r.value.costPerBase })
  }
  return ok({ costPerG: sum / total, parts })
}

// ───────────── 레시피 원가 ─────────────

export interface SourceCost {
  name: string
  costPerBase: number
  base: BaseUnit
  conv: ConversionInfo
  isBean: boolean
  archived: boolean
}

export function sourceName(source: SourceRef, data: AppData): string {
  if (source.type === 'ingredient') return data.ingredients.find((i) => i.id === source.id)?.name ?? '(삭제된 재료)'
  if (source.type === 'roasted') return data.roastedBeans.find((b) => b.id === source.id)?.name ?? '(삭제된 원두)'
  return data.blends.find((b) => b.id === source.id)?.name ?? '(삭제된 원두 혼합)'
}

export function sourceCost(source: SourceRef, data: AppData, visiting: string[] = []): Result<SourceCost> {
  if (source.type === 'ingredient') {
    const ing = data.ingredients.find((i) => i.id === source.id)
    if (!ing) return fail('연결된 재료를 찾을 수 없습니다(삭제되었을 수 있음).')
    const r = ingredientUnitCost(ing)
    if (!r.ok) return r
    return ok({
      name: ing.name,
      costPerBase: r.value.costPerBase,
      base: r.value.base,
      conv: ing,
      isBean: ing.category === '원두' || ing.category === '생두',
      archived: ing.archived,
    })
  }
  if (source.type === 'roasted') {
    const bean = data.roastedBeans.find((b) => b.id === source.id)
    const r = roastedBeanCost(source.id, data)
    if (!r.ok) return r
    return ok({ name: bean!.name, costPerBase: r.value.costPerG, base: 'g', conv: {}, isBean: true, archived: bean!.archived })
  }
  const blend = data.blends.find((b) => b.id === source.id)
  const r = blendCost(source.id, data, visiting)
  if (!r.ok) return r
  return ok({ name: blend!.name, costPerBase: r.value.costPerG, base: 'g', conv: {}, isBean: true, archived: blend!.archived })
}

/** 재료별 비용 = 손실 반영 단가 × 기본단위 사용량 (원두는 사용 가능 비율로 나눔) */
export function lineCost(line: RecipeLine | PackLine, data: AppData): Result<SnapshotLine> {
  const source: SourceRef = 'source' in line ? line.source : { type: 'ingredient', id: line.ingredientId }
  const sc = sourceCost(source, data)
  const name = sourceName(source, data)
  if (!sc.ok) return fail(sc.error.includes(name) ? sc.error : `${name}: ${sc.error}`)
  if (!Number.isFinite(line.quantity)) return fail(`${name}: 사용량을 숫자로 입력하세요.`)
  if (line.quantity <= 0) return fail(`${name}: 사용량은 0보다 커야 합니다.`)
  const baseQty = convertToBase(line.quantity, line.unit, sc.value.base, sc.value.conv, name)
  if (!baseQty.ok) return baseQty
  let usable = 1
  const usablePct = 'usablePct' in line ? line.usablePct : undefined
  if (usablePct !== undefined) {
    if (!Number.isFinite(usablePct) || usablePct <= 0 || usablePct > 100) return fail(`${name}: 사용 가능 비율은 0% 초과 100% 이하여야 합니다.`)
    usable = usablePct / 100
  }
  return ok({
    name,
    sourceType: 'source' in line ? source.type : 'pack',
    quantity: line.quantity,
    unit: line.unit,
    baseQuantity: baseQty.value,
    baseUnit: sc.value.base,
    costPerBase: sc.value.costPerBase,
    usablePct,
    cost: (sc.value.costPerBase * baseQty.value) / usable,
  })
}

export interface LineEval {
  id: string
  result: Result<SnapshotLine>
}

export interface MenuCost {
  lines: LineEval[]
  packDineIn: LineEval[]
  packTakeout: LineEval[]
  errors: string[]
  /** 오류가 하나라도 있으면 아래 합계는 null (부분 합계를 정상값처럼 보여 주지 않는다). */
  batchIngredientCost: number | null
  ingredientCostPerCup: number | null
  packCostDineIn: number | null
  packCostTakeout: number | null
  directDineIn: number | null
  directTakeout: number | null
}

function sumLines(evals: LineEval[]): number | null {
  let s = 0
  for (const e of evals) {
    if (!e.result.ok) return null
    s += e.result.value.cost
  }
  return s
}

export function validateMenuBasics(m: Pick<Menu, 'price' | 'targetRate' | 'batchYield'>): Record<string, string> {
  const e: Record<string, string> = {}
  if (!Number.isFinite(m.price) || m.price < 0) e.price = '판매가격은 0원 이상이어야 합니다.'
  if (!Number.isFinite(m.targetRate) || m.targetRate <= 0 || m.targetRate > 100) e.targetRate = '목표 원가율은 0% 초과 100% 이하여야 합니다.'
  if (!Number.isFinite(m.batchYield) || m.batchYield <= 0) e.batchYield = '완성 수량은 0보다 커야 합니다.'
  return e
}

export function computeMenu(menu: Menu, data: AppData): MenuCost {
  const lines = menu.lines.map((l) => ({ id: l.id, result: lineCost(l, data) }))
  const packDineIn = menu.packDineIn.map((l) => ({ id: l.id, result: lineCost(l, data) }))
  const packTakeout = menu.packTakeout.map((l) => ({ id: l.id, result: lineCost(l, data) }))
  const errors = [...lines, ...packDineIn, ...packTakeout].flatMap((l) => (l.result.ok ? [] : [l.result.error]))
  const basic = validateMenuBasics(menu)
  if (basic.batchYield) errors.push(basic.batchYield)
  if (menu.lines.length === 0) errors.push('레시피에 재료가 없습니다.')
  const batch = sumLines(lines)
  const perCup = batch !== null && !basic.batchYield && menu.lines.length > 0 ? batch / menu.batchYield : null
  const pd = sumLines(packDineIn)
  const pt = sumLines(packTakeout)
  return {
    lines,
    packDineIn,
    packTakeout,
    errors: [...new Set(errors)],
    batchIngredientCost: batch,
    ingredientCostPerCup: perCup,
    packCostDineIn: pd,
    packCostTakeout: pt,
    directDineIn: perCup !== null && pd !== null ? perCup + pd : null,
    directTakeout: perCup !== null && pt !== null ? perCup + pt : null,
  }
}

export type Channel = 'dineIn' | 'takeout'

export interface MenuMetrics {
  ingredientCost: number | null
  packCost: number | null
  directCost: number | null
  ingredientRate: number | null // 판매가 0이면 null(계산 불가)
  directRate: number | null
  margin: number | null // 판매가 − 직접원가
  overTarget: boolean | null
}

export function menuMetrics(menu: Menu, cost: MenuCost, channel: Channel): MenuMetrics {
  const packCost = channel === 'dineIn' ? cost.packCostDineIn : cost.packCostTakeout
  const directCost = channel === 'dineIn' ? cost.directDineIn : cost.directTakeout
  const priceOk = Number.isFinite(menu.price) && menu.price > 0
  const ingredientRate = priceOk && cost.ingredientCostPerCup !== null ? (cost.ingredientCostPerCup / menu.price) * 100 : null
  const directRate = priceOk && directCost !== null ? (directCost / menu.price) * 100 : null
  const basisRate = menu.targetBasis === 'ingredient' ? ingredientRate : directRate
  return {
    ingredientCost: cost.ingredientCostPerCup,
    packCost,
    directCost,
    ingredientRate,
    directRate,
    margin: directCost !== null && Number.isFinite(menu.price) ? menu.price - directCost : null,
    overTarget: basisRate === null ? null : basisRate > menu.targetRate + 1e-9,
  }
}

/** 목표 판매가 = 선택한 원가 ÷ 목표 원가율(소수). 100원 단위 올림 가격도 함께. */
export function targetPrice(cost: number | null, targetRatePct: number): { exact: number; rounded: number } | null {
  if (cost === null || !Number.isFinite(cost) || !(targetRatePct > 0 && targetRatePct <= 100)) return null
  const exact = cost / (targetRatePct / 100)
  // 부동소수 오차(예: 3500.0000000001)로 100원이 더 올라가지 않도록 아주 작은 값을 뺀 뒤 올림
  const rounded = Math.ceil(exact / 100 - 1e-9) * 100
  return { exact, rounded }
}

// ───────────── 스냅샷 ─────────────

export function buildSnapshot(menu: Menu, data: AppData, label: string, id: string): Result<import('./types').MenuSnapshot> {
  const c = computeMenu(menu, data)
  if (c.errors.length || c.ingredientCostPerCup === null || c.packCostDineIn === null || c.packCostTakeout === null) {
    return fail(`계산 오류가 있어 저장할 수 없습니다: ${c.errors[0] ?? '확인 필요'}`)
  }
  const vals = (ls: LineEval[]) => ls.map((l) => (l.result as { ok: true; value: SnapshotLine }).value)
  return ok({
    id,
    menuId: menu.id,
    savedAt: new Date().toISOString(),
    label,
    menuName: menu.name,
    price: menu.price,
    batchYield: menu.batchYield,
    lines: vals(c.lines),
    packDineIn: vals(c.packDineIn),
    packTakeout: vals(c.packTakeout),
    ingredientCostPerCup: c.ingredientCostPerCup,
    packCostDineIn: c.packCostDineIn,
    packCostTakeout: c.packCostTakeout,
  })
}

// ───────────── 연결 관계 ─────────────

/** 원두 품목이 현재 원가 계산에 쓰는 생두 ID (기준 배치 기준) */
function beanGreenIds(beanId: string, data: AppData): string[] {
  return latestBatch(beanId, data.roastBatches)?.inputs.map((i) => i.ingredientId) ?? []
}

function sourceDependsOnIngredient(source: SourceRef, ingId: string, data: AppData, seen: string[] = []): boolean {
  if (source.type === 'ingredient') return source.id === ingId
  if (source.type === 'roasted') return beanGreenIds(source.id, data).includes(ingId)
  if (seen.includes(source.id)) return false
  const blend = data.blends.find((b) => b.id === source.id)
  return !!blend?.components.some((c) => sourceDependsOnIngredient(c.source, ingId, data, [...seen, source.id]))
}

function sourceDependsOnSource(source: SourceRef, target: SourceRef, data: AppData, seen: string[] = []): boolean {
  if (source.type === target.type && source.id === target.id) return true
  if (source.type !== 'blend' || seen.includes(source.id)) return false
  const blend = data.blends.find((b) => b.id === source.id)
  return !!blend?.components.some((c) => sourceDependsOnSource(c.source, target, data, [...seen, source.id]))
}

/** 재료 가격이 바뀌면 원가가 달라지는 메뉴 (직접 사용·포장재·원두·원두 혼합 경유) */
export function menusAffectedByIngredient(ingId: string, data: AppData, includeArchived = false): Menu[] {
  return data.menus.filter(
    (m) =>
      (includeArchived || !m.archived) &&
      (m.lines.some((l) => sourceDependsOnIngredient(l.source, ingId, data)) ||
        m.packDineIn.some((p) => p.ingredientId === ingId) ||
        m.packTakeout.some((p) => p.ingredientId === ingId)),
  )
}

/** 원두 품목·원두 혼합을 쓰는 메뉴 */
export function menusUsingSource(source: SourceRef, data: AppData): Menu[] {
  return data.menus.filter((m) => m.lines.some((l) => sourceDependsOnSource(l.source, source, data)))
}

/** 재료를 삭제하면 안 되는 이유 목록(비어 있으면 삭제 가능) */
export function ingredientUsage(ingId: string, data: AppData): string[] {
  const out: string[] = []
  for (const m of data.menus) {
    if (m.lines.some((l) => l.source.type === 'ingredient' && l.source.id === ingId)) out.push(`메뉴 레시피: ${m.name}`)
    if (m.packDineIn.some((p) => p.ingredientId === ingId) || m.packTakeout.some((p) => p.ingredientId === ingId)) out.push(`메뉴 포장 구성: ${m.name}`)
  }
  for (const b of data.roastBatches) {
    if (b.inputs.some((i) => i.ingredientId === ingId)) {
      const bean = data.roastedBeans.find((r) => r.id === b.roastedBeanId)
      out.push(`로스팅 배치: ${bean?.name ?? ''} (${b.date})`)
    }
  }
  return [...new Set(out)]
}

export function sourceUsage(source: SourceRef, data: AppData): string[] {
  const out: string[] = []
  for (const m of data.menus) {
    if (m.lines.some((l) => l.source.type === source.type && l.source.id === source.id)) out.push(`메뉴 레시피: ${m.name}`)
  }
  for (const b of data.blends) {
    if (b.components.some((c) => c.source.type === source.type && c.source.id === source.id)) out.push(`원두 혼합: ${b.name}`)
  }
  if (source.type === 'roasted') {
    const n = data.roastBatches.filter((b) => b.roastedBeanId === source.id).length
    if (n) out.push(`로스팅 배치 ${n}건`)
  }
  return out
}

// ───────────── 가격 변경 영향 ─────────────

export interface PriceChange {
  ingredient: Ingredient
  record: PurchaseRecord
  previous: PurchaseRecord
  beforeCost: number | null
  afterCost: number | null
  base: BaseUnit
  affected: { menu: Menu; before: number | null; after: number | null }[]
}

/**
 * 최근 가격 변경 목록. 각 변경 직전 구매 기록으로 되돌려 계산한 메뉴 원가와
 * 현재 원가(그 재료의 다른 가격은 현재 상태 유지)를 비교한다.
 */
export function recentPriceChanges(data: AppData, limit = 5, channel: Channel = 'takeout'): PriceChange[] {
  const changes: { ing: Ingredient; idx: number }[] = []
  for (const ing of data.ingredients) {
    for (let i = 1; i < ing.purchases.length; i++) changes.push({ ing, idx: i })
  }
  changes.sort((a, b) => b.ing.purchases[b.idx].recordedAt.localeCompare(a.ing.purchases[a.idx].recordedAt))
  return changes.slice(0, limit).map(({ ing, idx }) => {
    const record = ing.purchases[idx]
    const previous = ing.purchases[idx - 1]
    const before = purchaseUnitCost(previous, ing.lossRate)
    const after = purchaseUnitCost(record, ing.lossRate)
    const beforeData: AppData = {
      ...data,
      ingredients: data.ingredients.map((x) => (x.id === ing.id ? { ...x, purchases: x.purchases.slice(0, idx) } : x)),
    }
    const afterData: AppData = {
      ...data,
      ingredients: data.ingredients.map((x) => (x.id === ing.id ? { ...x, purchases: x.purchases.slice(0, idx + 1) } : x)),
    }
    const pick = (c: MenuCost) => (channel === 'dineIn' ? c.directDineIn : c.directTakeout)
    return {
      ingredient: ing,
      record,
      previous,
      beforeCost: before.ok ? before.value.costPerBase : null,
      afterCost: after.ok ? after.value.costPerBase : null,
      base: baseUnitOf(record.unit),
      affected: menusAffectedByIngredient(ing.id, data).map((m) => ({
        menu: m,
        before: pick(computeMenu(m, beforeData)),
        after: pick(computeMenu(m, afterData)),
      })),
    }
  })
}
