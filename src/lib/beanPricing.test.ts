import { describe, expect, it } from 'vitest'
import { beanBasis, beanRetailMenus, defaultBeanPricing, priceRow, validateBeanPricing } from './beanPricing'
import { computeRoast } from './cost'
import { createSampleData } from './sample'

// 검증 사례: 생두 1kg 15,000원 · 투입 1,000g · 배출 850g · 추가비용 1,000원
const data = createSampleData()
const snap = computeRoast([{ ingredientId: 'ing_green_a', weightG: 1000 }], 850, 1000, data.ingredients)
if (!snap.ok) throw new Error(snap.error)
const b = beanBasis(snap.value)

describe('원두 가격 책정', () => {
  it('생두값·감량으로 원두 1kg 원가를 낸다', () => {
    expect(b.greenPerKg).toBeCloseTo(15000, 6)
    expect(b.lossRate).toBeCloseTo(0.15, 9)
    expect(b.roastedPerKg).toBeCloseTo(16000 / 0.85, 6) // 18,823.53원
    expect(b.extraPerKg).toBeCloseTo(1000 / 0.85, 6)
  })

  it('목표 원가율 방식: 원가 ÷ 원가율, 100원 단위 올림', () => {
    const s = { ...defaultBeanPricing(), packCost: { 100: 300, 200: 400, 500: 600, 1000: 900 } }
    const r = priceRow(b, 100, s) // 원두 1,882.35 + 포장 300 = 2,182.35 → ÷0.4 = 5,455.88 → 5,500
    expect(r.cost).toBeCloseTo(1882.3529 + 300, 3)
    expect(r.price).toBe(5500)
    expect(r.rate).toBeCloseTo((r.cost / 5500) * 100, 9)
    expect(r.multipleOfGreen).toBeCloseTo(55000 / 15000, 9)
    expect(r.belowCost).toBe(false)
  })

  it('생두값 배수 방식: 생두 1kg × 배수 × 크기', () => {
    const s = { ...defaultBeanPricing(), mode: 'multiple' as const, multiple: 3 }
    const r = priceRow(b, 200, s) // 15,000 × 3 × 0.2 = 9,000
    expect(r.price).toBe(9000)
    expect(r.multipleOfGreen).toBeCloseTo(3, 9)
  })

  it('배수가 너무 작아 원가보다 싸면 표시한다', () => {
    const r = priceRow(b, 1000, { ...defaultBeanPricing(), mode: 'multiple', multiple: 1 })
    expect(r.price).toBe(15000)
    expect(r.belowCost).toBe(true) // 원가 18,823원
  })

  it('포장비를 안 넣었으면 0으로 바꾸지 않고 미입력으로 남긴다', () => {
    const r = priceRow(b, 500, defaultBeanPricing())
    expect(r.packCost).toBeNull()
    expect(r.cost).toBeCloseTo(r.beanCost, 9)
  })

  it('잘못된 설정은 거절한다', () => {
    expect(validateBeanPricing(defaultBeanPricing())).toBeNull()
    expect(validateBeanPricing({ ...defaultBeanPricing(), targetRate: 0 })).not.toBeNull()
    expect(validateBeanPricing({ ...defaultBeanPricing(), multiple: -1 })).not.toBeNull()
    expect(validateBeanPricing({ ...defaultBeanPricing(), packCost: { 100: -5, 200: null, 500: null, 1000: null } })).not.toBeNull()
    expect(validateBeanPricing({ ...defaultBeanPricing(), mode: 'x' })).not.toBeNull()
  })

  it('원두 100g 판매 메뉴를 원두·크기로 찾는다', () => {
    const bean = data.roastedBeans.find((x) => !x.isSample)!
    expect(beanRetailMenus(bean.id, 100, data).map((m) => m.id)).toEqual([`menu_bean100_${bean.id}`])
    expect(beanRetailMenus(bean.id, 200, data)).toEqual([])
  })
})
