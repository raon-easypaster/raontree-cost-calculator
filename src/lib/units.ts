import type { BaseUnit, ConversionInfo, UsageUnit } from './types'
import { fail, ok, type Result } from './result'

type Dimension = 'mass' | 'volume' | 'count'

const UNIT_INFO: Record<Exclude<UsageUnit, '펌프'>, { dim: Dimension; factor: number }> = {
  kg: { dim: 'mass', factor: 1000 },
  g: { dim: 'mass', factor: 1 },
  L: { dim: 'volume', factor: 1000 },
  ml: { dim: 'volume', factor: 1 },
  개: { dim: 'count', factor: 1 },
}

const BASE_OF: Record<Dimension, BaseUnit> = { mass: 'g', volume: 'ml', count: '개' }
const DIM_OF_BASE: Record<BaseUnit, Dimension> = { g: 'mass', ml: 'volume', 개: 'count' }
const DIM_NAME: Record<Dimension, string> = { mass: '무게', volume: '부피', count: '개수' }

export function baseUnitOf(unit: Exclude<UsageUnit, '펌프'>): BaseUnit {
  return BASE_OF[UNIT_INFO[unit].dim]
}

export function dimensionName(base: BaseUnit): string {
  return DIM_NAME[DIM_OF_BASE[base]]
}

/** 같은 종류 단위끼리만 기본단위(g·ml·개)로 바꾼다. 1kg=1000g, 1L=1000ml. */
export function toBaseSameDimension(quantity: number, unit: Exclude<UsageUnit, '펌프'>): { value: number; base: BaseUnit } {
  const info = UNIT_INFO[unit]
  return { value: quantity * info.factor, base: BASE_OF[info.dim] }
}

/** 두 기본단위 사이의 비율(1 from = ? to)을 등록된 환산값으로만 찾는다. */
function crossFactor(from: BaseUnit, to: BaseUnit, conv: ConversionInfo): number | null {
  if (from === to) return 1
  const d = conv.densityGPerMl
  const w = conv.unitWeightG
  const v = conv.unitVolumeMl
  const direct: Record<string, number | undefined> = {
    'ml>g': d,
    'g>ml': d ? 1 / d : undefined,
    '개>g': w,
    'g>개': w ? 1 / w : undefined,
    '개>ml': v,
    'ml>개': v ? 1 / v : undefined,
  }
  const f = direct[`${from}>${to}`]
  if (f && f > 0) return f
  // 등록된 값 두 개를 이어서 환산(예: 개 → ml → g). 등록하지 않은 값은 추정하지 않는다.
  const bases: BaseUnit[] = ['g', 'ml', '개']
  for (const mid of bases) {
    if (mid === from || mid === to) continue
    const a = direct[`${from}>${mid}`]
    const b = direct[`${mid}>${to}`]
    if (a && a > 0 && b && b > 0) return a * b
  }
  return null
}

const CROSS_HINT: Record<string, string> = {
  'g|ml': '밀도(1ml당 g)',
  'g|개': '개당 중량(g)',
  'ml|개': '개당 용량(ml)',
}

/**
 * 사용 단위를 재료의 기본단위로 환산한다.
 * - 무게·부피·개수 사이 자동 환산은 하지 않는다.
 * - 재료에 밀도·개당 중량·개당 용량을 등록한 경우에만 교차 환산한다.
 * - '펌프'는 1펌프 용량을 등록한 재료에서만 쓸 수 있다.
 */
export function convertToBase(
  quantity: number,
  unit: UsageUnit,
  target: BaseUnit,
  conv: ConversionInfo,
  itemName = '이 재료',
): Result<number> {
  if (!Number.isFinite(quantity)) return fail('사용량이 숫자가 아닙니다.')
  let value: number
  let base: BaseUnit
  if (unit === '펌프') {
    if (!conv.pumpMl || !(conv.pumpMl > 0)) {
      return fail(`${itemName}에 1펌프 용량(ml)이 등록되지 않아 '펌프' 단위를 쓸 수 없습니다.`)
    }
    value = quantity * conv.pumpMl
    base = 'ml'
  } else {
    const r = toBaseSameDimension(quantity, unit)
    value = r.value
    base = r.base
  }
  if (base === target) return ok(value)
  const f = crossFactor(base, target, conv)
  if (f === null) {
    const key = [base, target].sort().join('|')
    return fail(
      `${itemName}은(는) ${dimensionName(target)}(${target}) 기준 재료라 ${unit} 단위를 바로 쓸 수 없습니다. ` +
        `재료 관리에서 ${CROSS_HINT[key] ?? '환산값'}을 등록하거나 ${target} 계열 단위로 입력하세요.`,
    )
  }
  return ok(value * f)
}
