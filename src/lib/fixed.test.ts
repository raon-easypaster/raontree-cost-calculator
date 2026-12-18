import { describe, expect, it } from 'vitest'
import { averageMargin, breakEven, defaultFixedCosts, monthlyAmount, summarizeFixed } from './fixed'
import { createSampleData } from './sample'
import { makeBackup, parseBackup } from './backup'
import type { FixedCost } from './types'

const fc = (amount: number | null, cycle: 'month' | 'year' = 'month', category: FixedCost['category'] = '기타'): FixedCost => ({ id: Math.random().toString(36), name: 'x', category, amount, cycle, memo: '' })

describe('고정비', () => {
  it('기본 항목 8개(요청 항목)가 금액 미입력으로 들어 있다', () => {
    const names = defaultFixedCosts().map((f) => f.name)
    expect(names).toEqual(['전기세', '상하수도비', '가스비', '월세', '대출 이자', '인건비1', '인건비2', '인건비3'])
    expect(defaultFixedCosts().every((f) => f.amount === null)).toBe(true)
  })

  it('연 단위는 12로 나누고, 미입력은 0원으로 치지 않고 따로 센다', () => {
    expect(monthlyAmount(fc(1_200_000, 'year'))).toBe(100_000)
    expect(monthlyAmount(fc(null))).toBeNull()
    const s = summarizeFixed([fc(1_000_000), fc(1_200_000, 'year'), fc(null)], 25, 100)
    expect(s.monthlyTotal).toBe(1_100_000)
    expect(s.missing).toHaveLength(1)
    expect(s.dailyTotal).toBe(44_000)
    expect(s.monthlyCups).toBe(2500)
    expect(s.perCup).toBe(440)
  })

  it('하루 판매량이 없거나 영업일이 잘못되면 잔당 고정비를 만들지 않는다', () => {
    expect(summarizeFixed([fc(1000)], 26, null).perCup).toBeNull()
    expect(summarizeFixed([fc(1000)], 0, 100).perCup).toBeNull()
    expect(summarizeFixed([fc(1000)], 0, 100).dailyTotal).toBeNull()
  })

  it('손익분기 판매량은 올림한다', () => {
    expect(breakEven(1_000_000, 3000, 25)).toEqual({ monthly: 334, daily: 14 })
    expect(breakEven(1_000_000, 0, 25)).toBeNull()
    expect(breakEven(1_000_000, -500, 25)).toBeNull()
    // 고정비 0원일 때 '-0잔'이 나오던 버그
    expect(Object.is(breakEven(0, 3000, 25)!.monthly, -0)).toBe(false)
    expect(breakEven(0, 3000, 25)).toEqual({ monthly: 0, daily: 0 })
  })

  it('평균 남는 금액은 오류 없이 계산된 메뉴만 쓴다', () => {
    const data = createSampleData()
    const avg = averageMargin(data.menus, data, 'takeout')
    expect(avg?.count).toBe(5) // 가상 레시피 메뉴 5개
    expect(avg!.value).toBeGreaterThan(0)
  })
})

describe('매장 정보·구조 버전 2', () => {
  it('공개판 기본 매장 정보는 비어 있다 (설정에서 넣음)', () => {
    const s = createSampleData().settings.store
    expect(s).toEqual({ name: '', address: '', phone: '' })
  })

  it('구조 1 백업을 복원하면 고정비 기본 항목과 매장 정보가 채워진다', () => {
    const data = createSampleData()
    const old = JSON.parse(JSON.stringify(makeBackup(data)))
    old.schemaVersion = 1
    old.data.schemaVersion = 1
    delete old.data.fixedCosts
    old.data.settings = { defaultTargetRate: 35, priceChannel: 'takeout' }
    const r = parseBackup(JSON.stringify(old))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.fixedCosts).toHaveLength(8)
    expect(r.data.settings.operatingDaysPerMonth).toBe(26)
    expect(r.data.settings.store).toEqual({ name: '', address: '', phone: '' })
  })

  it('고정비 금액이 음수인 백업은 거부한다', () => {
    const b = JSON.parse(JSON.stringify(makeBackup(createSampleData())))
    b.data.fixedCosts[0].amount = -1
    expect(parseBackup(JSON.stringify(b)).ok).toBe(false)
  })

  it('원두 가격 책정 설정: 없어도 복원되고, 있으면 저장·복원되며, 잘못되면 거부한다', () => {
    const d = createSampleData()
    expect(parseBackup(JSON.stringify(makeBackup(d))).ok).toBe(true)
    const bp = { mode: 'multiple' as const, targetRate: 45, multiple: 3.5, packCost: { 100: 300, 200: null, 500: 600, 1000: 900 } }
    const r = parseBackup(JSON.stringify(makeBackup({ ...d, settings: { ...d.settings, beanPricing: bp } })))
    expect(r.ok && r.data.settings.beanPricing).toEqual(bp)
    const bad = JSON.parse(JSON.stringify(makeBackup({ ...d, settings: { ...d.settings, beanPricing: bp } })))
    bad.data.settings.beanPricing.targetRate = 0
    expect(parseBackup(JSON.stringify(bad)).ok).toBe(false)
  })
})
