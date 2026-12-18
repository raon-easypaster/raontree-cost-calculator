// 원두 가격 책정: 생두 가격과 로스팅 감량으로 원두 원가를 내고, 목표 원가율 또는 생두값 배수로 권장 판매가를 계산한다.
// 금액은 모두 결제금액 기준(부가세를 따로 떼지 않음).
import type { AppData, Menu, RoastSnapshot } from './types'

export const BEAN_PACK_SIZES = [100, 200, 500, 1000] as const
export type BeanPackSize = (typeof BEAN_PACK_SIZES)[number]

export interface BeanPricingSettings {
  /** 'rate' = 목표 원가율로, 'multiple' = 생두 1kg 가격의 몇 배로 */
  mode: 'rate' | 'multiple'
  targetRate: number // % (0 초과 100 이하)
  multiple: number // 배 (0 초과)
  /** 크기별 봉투·라벨 등 포장비. null = 아직 안 넣음 */
  packCost: Record<BeanPackSize, number | null>
}

export function defaultBeanPricing(): BeanPricingSettings {
  return { mode: 'rate', targetRate: 40, multiple: 3, packCost: { 100: null, 200: null, 500: null, 1000: null } }
}

/** 설정이 올바르면 null, 아니면 이유 */
export function validateBeanPricing(s: unknown): string | null {
  if (typeof s !== 'object' || s === null) return '원두 가격 책정 설정이 올바르지 않습니다.'
  const v = s as Record<string, unknown>
  if (v.mode !== 'rate' && v.mode !== 'multiple') return '원두 가격 책정 방식이 올바르지 않습니다.'
  if (typeof v.targetRate !== 'number' || !(v.targetRate > 0 && v.targetRate <= 100)) return '원두 목표 원가율은 0%보다 크고 100% 이하여야 합니다.'
  if (typeof v.multiple !== 'number' || !Number.isFinite(v.multiple) || !(v.multiple > 0)) return '생두값 배수는 0보다 커야 합니다.'
  const pc = v.packCost as Record<string, unknown> | undefined
  if (typeof pc !== 'object' || pc === null) return '원두 포장비 설정이 올바르지 않습니다.'
  for (const size of BEAN_PACK_SIZES) {
    const x = pc[size]
    if (!(x === null || (typeof x === 'number' && Number.isFinite(x) && x >= 0))) return `원두 ${size}g 포장비는 비우거나 0원 이상이어야 합니다.`
  }
  return null
}

export interface BeanBasis {
  greenPerKg: number // 투입한 생두 1kg 평균 가격 (여러 생두면 투입 중량으로 가중평균)
  lossRate: number // 로스팅 감량률 0~1
  extraPerKg: number // 원두 1kg에 붙는 배치 추가비용(가스·전기 등)
  roastedPerKg: number // 원두 1kg 원가 = (생두값 + 추가비용) ÷ 배출 중량
}

export function beanBasis(s: RoastSnapshot): BeanBasis {
  return {
    greenPerKg: (s.greenCost / s.inputWeightG) * 1000,
    lossRate: s.lossRate,
    extraPerKg: (s.extraCost / s.outputWeightG) * 1000,
    roastedPerKg: s.costPerG * 1000,
  }
}

export interface BeanPriceRow {
  sizeG: BeanPackSize
  beanCost: number // 원두값
  packCost: number | null // null = 포장비 미입력
  cost: number // 원두값 + 포장비(미입력이면 원두값만)
  exact: number // 계산 그대로의 권장가
  price: number // 100원 단위 올림 권장가
  rate: number // 권장가에서의 원가율 %
  multipleOfGreen: number // 권장가(1kg 환산) ÷ 생두 1kg 가격
  belowCost: boolean // 권장가가 원가보다 낮음(배수가 너무 작음)
}

const ceil100 = (x: number) => Math.ceil(x / 100 - 1e-9) * 100

export function priceRow(b: BeanBasis, sizeG: BeanPackSize, s: BeanPricingSettings): BeanPriceRow {
  const beanCost = (b.roastedPerKg * sizeG) / 1000
  const packCost = s.packCost[sizeG]
  const cost = beanCost + (packCost ?? 0)
  const exact = s.mode === 'rate' ? cost / (s.targetRate / 100) : (b.greenPerKg * s.multiple * sizeG) / 1000
  const price = ceil100(exact)
  return {
    sizeG,
    beanCost,
    packCost,
    cost,
    exact,
    price,
    rate: price > 0 ? (cost / price) * 100 : Infinity,
    multipleOfGreen: b.greenPerKg > 0 ? ((price / sizeG) * 1000) / b.greenPerKg : NaN,
    belowCost: price < cost,
  }
}

/** 이 원두를 이 크기로 파는 '원두 판매' 메뉴 (레시피가 그 원두 한 줄 · 같은 g) */
export function beanRetailMenus(beanId: string, sizeG: number, data: AppData): Menu[] {
  return data.menus.filter(
    (m) =>
      !m.archived &&
      m.category === '원두 판매' &&
      m.lines.length === 1 &&
      m.lines[0].source.type === 'roasted' &&
      m.lines[0].source.id === beanId &&
      m.lines[0].unit === 'g' &&
      m.lines[0].quantity === sizeG,
  )
}
