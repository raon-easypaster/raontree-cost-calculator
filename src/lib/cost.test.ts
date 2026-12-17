import { describe, expect, it } from 'vitest'
import { convertToBase } from './units'
import {
  blendCost,
  buildSnapshot,
  computeMenu,
  computeRoast,
  findBlendCycle,
  ingredientUnitCost,
  ingredientUsage,
  menuMetrics,
  menusAffectedByIngredient,
  purchaseUnitCost,
  recentPriceChanges,
  roastedBeanCost,
  targetPrice,
} from './cost'
import { createSampleData } from './sample'
import { makeBackup, parseBackup } from './backup'
import { toCsv, safeText } from './csv'
import { makeVariant } from './menuOps'
import type { AppData, Menu } from './types'

const close = (a: number | null | undefined, b: number, digits = 6) => {
  expect(a).not.toBeNull()
  expect(a as number).toBeCloseTo(b, digits)
}

function withNewPrice(data: AppData, ingId: string, amount: number, quantity: number, unit: 'kg' | 'g' | 'L' | 'ml' | '개'): AppData {
  return {
    ...data,
    ingredients: data.ingredients.map((i) =>
      i.id === ingId
        ? { ...i, purchases: [...i.purchases, { id: `${ingId}_new`, date: '2026-02-01', amount, quantity, unit, recordedAt: '2026-02-01T00:00:00.000Z' }] }
        : i,
    ),
  }
}

describe('단위 환산', () => {
  it('kg↔g, L↔ml', () => {
    expect(convertToBase(1, 'kg', 'g', {})).toEqual({ ok: true, value: 1000 })
    expect(convertToBase(250, 'g', 'g', {})).toEqual({ ok: true, value: 250 })
    expect(convertToBase(1.5, 'L', 'ml', {})).toEqual({ ok: true, value: 1500 })
    expect(convertToBase(200, 'ml', 'ml', {})).toEqual({ ok: true, value: 200 })
  })

  it('무게·부피·개수를 자동으로 섞지 않는다', () => {
    expect(convertToBase(200, 'ml', 'g', {}).ok).toBe(false)
    expect(convertToBase(1, 'kg', 'ml', {}).ok).toBe(false)
    expect(convertToBase(1, '개', 'g', {}).ok).toBe(false)
    expect(convertToBase(10, 'g', '개', {}).ok).toBe(false)
  })

  it('등록한 밀도·개당 중량·개당 용량이 있을 때만 교차 환산', () => {
    close((convertToBase(100, 'ml', 'g', { densityGPerMl: 1.03 }) as { value: number }).value, 103)
    close((convertToBase(2, '개', 'g', { unitWeightG: 55 }) as { value: number }).value, 110)
    close((convertToBase(1, '개', 'ml', { unitVolumeMl: 250 }) as { value: number }).value, 250)
    // 개 → ml → g (등록된 두 값을 이어서)
    close((convertToBase(1, '개', 'g', { unitVolumeMl: 250, densityGPerMl: 1.2 }) as { value: number }).value, 300)
  })

  it('펌프는 1펌프 용량을 등록한 재료에서만', () => {
    const r = convertToBase(2, '펌프', 'ml', {})
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('펌프')
    expect(convertToBase(2, '펌프', 'ml', { pumpMl: 10 })).toEqual({ ok: true, value: 20 })
    // 무게로 산 시럽은 밀도까지 있어야 펌프 사용 가능
    expect(convertToBase(2, '펌프', 'g', { pumpMl: 10 }).ok).toBe(false)
    close((convertToBase(2, '펌프', 'g', { pumpMl: 10, densityGPerMl: 1.3 }) as { value: number }).value, 26)
  })
})

describe('손실률 반영 단가', () => {
  it('구매금액 ÷ [기본단위 구매량 × (1 − 손실률)]', () => {
    const r = purchaseUnitCost({ amount: 10000, quantity: 1, unit: 'kg' }, 20)
    expect(r.ok).toBe(true)
    if (r.ok) {
      close(r.value.costPerBase, 10000 / 800)
      expect(r.value.base).toBe('g')
    }
  })
  it('손실률 0 이상 100 미만만 허용', () => {
    expect(purchaseUnitCost({ amount: 1000, quantity: 1, unit: 'kg' }, 100).ok).toBe(false)
    expect(purchaseUnitCost({ amount: 1000, quantity: 1, unit: 'kg' }, -1).ok).toBe(false)
    expect(purchaseUnitCost({ amount: 1000, quantity: 1, unit: 'kg' }, NaN).ok).toBe(false)
    expect(purchaseUnitCost({ amount: 1000, quantity: 1, unit: 'kg' }, 99.9).ok).toBe(true)
  })
  it('구매량은 0보다 커야 하고, 잘못된 금액을 0으로 바꾸지 않는다', () => {
    expect(purchaseUnitCost({ amount: 1000, quantity: 0, unit: 'kg' }, 0).ok).toBe(false)
    expect(purchaseUnitCost({ amount: NaN, quantity: 1, unit: 'kg' }, 0).ok).toBe(false)
    expect(purchaseUnitCost({ amount: -5, quantity: 1, unit: 'kg' }, 0).ok).toBe(false)
  })
})

describe('로스팅', () => {
  const data = createSampleData()
  it('검증 사례: 생두 1kg 15,000원, 1000g→850g, 추가 1,000원', () => {
    const r = computeRoast([{ ingredientId: 'ing_green_a', weightG: 1000 }], 850, 1000, data.ingredients)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    close(r.value.lossRate, 0.15)
    close(r.value.totalCost, 16000)
    close(r.value.costPerG, 16000 / 850, 10)
    close(r.value.costPerG * 20, 376.470588, 5)
  })
  it('배출 중량이 투입 중량보다 크면 오류', () => {
    const r = computeRoast([{ ingredientId: 'ing_green_a', weightG: 1000 }], 1001, 0, data.ingredients)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('배출 중량')
  })
  it('배출 중량 0, 투입 0, 음수 추가비용은 오류', () => {
    expect(computeRoast([{ ingredientId: 'ing_green_a', weightG: 1000 }], 0, 0, data.ingredients).ok).toBe(false)
    expect(computeRoast([{ ingredientId: 'ing_green_a', weightG: 0 }], 0.5, 0, data.ingredients).ok).toBe(false)
    expect(computeRoast([{ ingredientId: 'ing_green_a', weightG: 1000 }], 800, -1, data.ingredients).ok).toBe(false)
  })
  it('생두 혼합 후 로스팅: 투입 생두 비용 합산', () => {
    const r = computeRoast(
      [
        { ingredientId: 'ing_green_a', weightG: 600 },
        { ingredientId: 'ing_green_b', weightG: 400 },
      ],
      850,
      0,
      data.ingredients,
    )
    expect(r.ok).toBe(true)
    if (r.ok) close(r.value.costPerG, (600 * 15 + 400 * 12) / 850)
  })
  it('부피 단위로 산 재료는 생두로 쓸 수 없다', () => {
    expect(computeRoast([{ ingredientId: 'ing_milk', weightG: 100 }], 90, 0, data.ingredients).ok).toBe(false)
  })
})

describe('원두 혼합(블렌드) 가중 원가', () => {
  it('구성 원두 원가를 비율로 가중 합산', () => {
    const data = createSampleData()
    const a = 16000 / 850
    const b = 13000 / 840
    const r = blendCost('blend_house', data)
    expect(r.ok).toBe(true)
    if (r.ok) close(r.value.costPerG, a * 0.6 + b * 0.4)
  })
  it('중량 입력도 같은 결과', () => {
    const data = createSampleData()
    data.blends[0] = { ...data.blends[0], mode: 'weight', components: data.blends[0].components.map((c, i) => ({ ...c, amount: i === 0 ? 300 : 200 })) }
    const r = blendCost('blend_house', data)
    if (r.ok) close(r.value.costPerG, (16000 / 850) * 0.6 + (13000 / 840) * 0.4)
    else throw new Error(r.error)
  })
  it('비율 합이 100%가 아니면 오류', () => {
    const data = createSampleData()
    data.blends[0].components[0].amount = 50
    expect(blendCost('blend_house', data).ok).toBe(false)
  })
  it('순환 참조를 찾아 막는다', () => {
    const data = createSampleData()
    data.blends.push({
      id: 'blend_x',
      name: '혼합 X',
      mode: 'ratio',
      components: [
        { source: { type: 'blend', id: 'blend_house' }, amount: 50 },
        { source: { type: 'roasted', id: 'bean_a' }, amount: 50 },
      ],
      note: '',
      archived: false,
      createdAt: '',
    })
    data.blends[0].components[1] = { source: { type: 'blend', id: 'blend_x' }, amount: 40 }
    expect(findBlendCycle('blend_house', data.blends)).not.toBeNull()
    const r = blendCost('blend_house', data)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('순환')
  })
})

describe('메뉴 원가', () => {
  it('검증 사례: 원두 20g + 우유 200ml + 포장 180원 = 1,056.47원 (추가 손실 없음)', () => {
    const data = createSampleData()
    const latte = data.menus.find((m) => m.id === 'menu_latte_hot')!
    const c = computeMenu(latte, data)
    expect(c.errors).toEqual([])
    const bean = c.lines[0].result
    const milk = c.lines[1].result
    if (!bean.ok || !milk.ok) throw new Error('line error')
    close(bean.value.cost, 376.4705882, 6)
    close(milk.value.cost, 500, 9)
    close(c.packCostTakeout, 180, 9)
    close(c.directTakeout, 1056.4705882, 6)
    expect(c.directTakeout!.toFixed(2)).toBe('1056.47')
  })

  it('매장·포장 포장비 구분', () => {
    const data = createSampleData()
    const latte = data.menus.find((m) => m.id === 'menu_latte_hot')!
    const c = computeMenu(latte, data)
    close(c.packCostDineIn, 0)
    close(c.directDineIn, 876.4705882, 6)
    const dine = menuMetrics(latte, c, 'dineIn')
    const take = menuMetrics(latte, c, 'takeout')
    const P = latte.price
    close(dine.directRate, (876.4705882 / P) * 100, 5)
    close(take.directRate, (1056.4705882 / P) * 100, 5)
    close(take.margin, P - 1056.4705882, 5)
    close(take.ingredientRate, (876.4705882 / P) * 100, 5)
  })

  it('배치당 → 잔당 원가 배분', () => {
    const data = createSampleData()
    const latte = data.menus.find((m) => m.id === 'menu_latte_hot')!
    const batch: Menu = { ...latte, batchYield: 4, lines: latte.lines.map((l) => ({ ...l, quantity: l.quantity * 4 })) }
    const c = computeMenu(batch, data)
    close(c.batchIngredientCost, 876.4705882 * 4, 5)
    close(c.ingredientCostPerCup, 876.4705882, 6)
    // 포장비는 한 잔당이라 배분하지 않는다
    close(c.directTakeout, 1056.4705882, 6)
  })

  it('판매가 0이면 원가율 계산 불가', () => {
    const data = createSampleData()
    const latte = { ...data.menus.find((m) => m.id === 'menu_latte_hot')!, price: 0 }
    const mm = menuMetrics(latte, computeMenu(latte, data), 'takeout')
    expect(mm.ingredientRate).toBeNull()
    expect(mm.directRate).toBeNull()
    expect(mm.overTarget).toBeNull()
  })

  it('완성 수량 0, 잘못된 단위, 사용 가능 비율 범위 밖은 합계를 내지 않는다', () => {
    const data = createSampleData()
    const latte = data.menus.find((m) => m.id === 'menu_latte_hot')!
    expect(computeMenu({ ...latte, batchYield: 0 }, data).ingredientCostPerCup).toBeNull()
    const wrongUnit: Menu = { ...latte, lines: [latte.lines[0], { ...latte.lines[1], unit: '개' }] }
    const c = computeMenu(wrongUnit, data)
    expect(c.ingredientCostPerCup).toBeNull()
    expect(c.errors[0]).toContain('우유')
    const badUsable: Menu = { ...latte, lines: [{ ...latte.lines[0], usablePct: 0 }] }
    expect(computeMenu(badUsable, data).ingredientCostPerCup).toBeNull()
  })

  it('그라인더 손실은 사용 가능 비율로만 적용된다(로스팅 단가에 중복 반영 안 함)', () => {
    const data = createSampleData()
    const latte = data.menus.find((m) => m.id === 'menu_latte_hot')!
    const m: Menu = { ...latte, lines: [{ ...latte.lines[0], usablePct: 95 }] }
    const c = computeMenu(m, data)
    close(c.ingredientCostPerCup, (16000 / 850) * 20 / 0.95, 6)
    const bean = roastedBeanCost('bean_a', data)
    if (bean.ok) close(bean.value.costPerG, 16000 / 850, 10)
  })

  it('목표 판매가: 산술값과 100원 올림', () => {
    const tp = targetPrice(1056.4705882352941, 35)!
    close(tp.exact, 1056.4705882352941 / 0.35, 6)
    expect(tp.rounded).toBe(3100)
    expect(targetPrice(1050, 30)!.rounded).toBe(3500) // 3500 정확히 → 그대로
    expect(targetPrice(100, 0)).toBeNull()
    expect(targetPrice(100, 101)).toBeNull()
  })
})

describe('가격 변경 → 관련 메뉴 자동 갱신', () => {
  it('우유 가격을 바꾸면 우유를 쓰는 메뉴 원가가 바뀐다', () => {
    const data = createSampleData()
    const after = withNewPrice(data, 'ing_milk', 3000, 1, 'L')
    const latte = after.menus.find((m) => m.id === 'menu_latte_hot')!
    close(computeMenu(latte, after).directTakeout, 376.4705882 + 600 + 180, 6)
    const affected = menusAffectedByIngredient('ing_milk', after).map((m) => m.id).sort()
    expect(affected).toEqual(['menu_latte_hot', 'menu_mocha_latte', 'menu_vanilla_latte'])
  })

  it('생두 가격을 바꾸면 원두·원두 혼합을 거쳐 메뉴까지 갱신', () => {
    const data = createSampleData()
    const after = withNewPrice(data, 'ing_green_a', 17000, 1, 'kg')
    const r = roastedBeanCost('bean_a', after)
    if (r.ok) close(r.value.costPerG, 18000 / 850, 10)
    const ids = menusAffectedByIngredient('ing_green_a', after).map((m) => m.id)
    expect(ids).toContain('menu_americano_hot') // 하우스 블렌드 경유
    expect(ids).toContain('menu_latte_hot')
    expect(ids).not.toContain('menu_cookie') // 원두를 쓰지 않음
  })

  it('최근 가격 변경과 영향받는 메뉴의 전후 원가', () => {
    const after = withNewPrice(createSampleData(), 'ing_milk', 3000, 1, 'L')
    const [ch] = recentPriceChanges(after, 5, 'takeout')
    expect(ch.ingredient.id).toBe('ing_milk')
    close(ch.beforeCost, 2.5)
    close(ch.afterCost, 3)
    const latte = ch.affected.find((a) => a.menu.id === 'menu_latte_hot')!
    close(latte.after! - latte.before!, 100, 6)
  })
})

describe('과거 기록 보존', () => {
  it('로스팅 배치는 당시 원가를 그대로 보존', () => {
    const data = createSampleData()
    const before = data.roastBatches[0].snapshot.costPerG
    const after = withNewPrice(data, 'ing_green_a', 30000, 1, 'kg')
    expect(after.roastBatches[0].snapshot.costPerG).toBe(before)
    const now = roastedBeanCost('bean_a', after)
    if (now.ok) expect(now.value.costPerG).toBeGreaterThan(before)
  })

  it('메뉴 원가 스냅샷은 당시 단가를 보존하고 현재 원가와 비교할 수 있다', () => {
    const data = createSampleData()
    const latte = data.menus.find((m) => m.id === 'menu_latte_hot')!
    const snap = buildSnapshot(latte, data, '테스트', 'snap1')
    if (!snap.ok) throw new Error(snap.error)
    const after = withNewPrice({ ...data, snapshots: [snap.value] }, 'ing_milk', 5000, 1, 'L')
    expect(after.snapshots[0].lines[1].costPerBase).toBe(2.5)
    close(after.snapshots[0].ingredientCostPerCup, 876.4705882, 6)
    const now = computeMenu(latte, after)
    close(now.ingredientCostPerCup! - after.snapshots[0].ingredientCostPerCup, 500, 6)
  })
})

describe('삭제 보호', () => {
  it('사용 중인 재료는 사용처를 돌려준다', () => {
    const data = createSampleData()
    expect(ingredientUsage('ing_milk', data).length).toBeGreaterThan(0)
    expect(ingredientUsage('ing_green_a', data).some((s) => s.includes('로스팅'))).toBe(true)
    expect(ingredientUsage('ing_choco', data)).toEqual(['메뉴 레시피: 모카 라떼'])
    data.menus = data.menus.filter((m) => m.id !== 'menu_mocha_latte')
    expect(ingredientUsage('ing_choco', data)).toEqual([])
  })
})

describe('변형 메뉴', () => {
  it('샷 추가 변형은 원두가 늘고 원래 메뉴와 연결된다', () => {
    const data = createSampleData()
    const am = data.menus.find((m) => m.id === 'menu_americano_hot')!
    const v = makeVariant(am, { kind: 'addShot', source: { type: 'roasted', id: 'bean_a' }, grams: 10, priceAdd: 500 })
    expect(v.baseMenuId).toBe(am.id)
    expect(v.price).toBe(am.price + 500)
    expect(v.lines).toHaveLength(2)
    expect(v.id).not.toBe(am.id)
    const base = computeMenu(am, data).ingredientCostPerCup!
    close(computeMenu(v, data).ingredientCostPerCup! - base, (16000 / 850) * 10, 6)
    // 원본은 바뀌지 않음
    expect(am.lines).toHaveLength(1)
  })
  it('원두 바꾸기 변형(디카페인 등)', () => {
    const data = createSampleData()
    const latte = data.menus.find((m) => m.id === 'menu_latte_hot')!
    const v = makeVariant(latte, { kind: 'swapSource', from: { type: 'roasted', id: 'bean_a' }, to: { type: 'roasted', id: 'bean_b' }, label: '디카페인', priceAdd: 500 })
    expect(v.lines[0].source).toEqual({ type: 'roasted', id: 'bean_b' })
    expect(latte.lines[0].source.id).toBe('bean_a')
  })
})

describe('JSON 백업·복원', () => {
  it('백업 후 복원하면 값과 연결 관계가 같다', () => {
    const data = createSampleData()
    const latte = data.menus.find((m) => m.id === 'menu_latte_hot')!
    const snap = buildSnapshot(latte, data, 's', 'snap1')
    if (snap.ok) data.snapshots.push(snap.value)
    const text = JSON.stringify(makeBackup(data))
    const r = parseBackup(text)
    if (!r.ok) throw new Error(r.errors.join('\n'))
    expect(r.data).toEqual(data)
    const restoredLatte = r.data.menus.find((m) => m.id === 'menu_latte_hot')!
    close(computeMenu(restoredLatte, r.data).directTakeout, 1056.4705882, 6)
  })
  it('잘못된 파일은 거부한다', () => {
    expect(parseBackup('not json').ok).toBe(false)
    expect(parseBackup(JSON.stringify({ hello: 1 })).ok).toBe(false)
    const b = makeBackup(createSampleData())
    expect(parseBackup(JSON.stringify({ ...b, schemaVersion: 99 })).ok).toBe(false)
    const broken = structuredClone(b)
    broken.data.menus[0].lines[0].source.id = 'nope'
    const r = parseBackup(JSON.stringify(broken))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors.join()).toContain('연결')
    const badLoss = structuredClone(b)
    badLoss.data.ingredients[0].lossRate = 100
    expect(parseBackup(JSON.stringify(badLoss)).ok).toBe(false)
  })
})

describe('CSV', () => {
  it('BOM·따옴표·수식 위험 처리', () => {
    const csv = toCsv([['=SUM(A1)', '+1', '-2', '@x', '평범한 "글"', -3, 1.5]])
    expect(csv.startsWith('﻿')).toBe(true)
    expect(csv).toContain(`"'=SUM(A1)"`)
    expect(csv).toContain(`"'+1"`)
    expect(csv).toContain(`"'-2"`)
    expect(csv).toContain(`"'@x"`)
    expect(csv).toContain('"평범한 ""글"""')
    expect(csv).toContain('"-3"')
    expect(csv.endsWith('\r\n')).toBe(true)
    expect(safeText('카페라떼')).toBe('카페라떼')
  })
})

describe('예시 데이터', () => {
  it('가상 레시피 메뉴는 오류 없이 계산되고, 나머지는 레시피·로스팅 입력 필요로 표시된다', () => {
    const data = createSampleData()
    for (const m of data.menus.filter((x) => x.isSample)) expect(computeMenu(m, data).errors, m.name).toEqual([])
    for (const m of data.menus.filter((x) => !x.isSample)) {
      const errs = computeMenu(m, data).errors
      expect(errs.length, m.name).toBeGreaterThan(0)
      expect(errs.some((e) => e.includes('레시피에 재료가 없습니다') || e.includes('로스팅 배치가 없어')), m.name).toBe(true)
    }
    for (const i of data.ingredients) expect(ingredientUnitCost(i).ok).toBe(true)
  })

  it('공개판 기본 메뉴는 가상 예시 메뉴·가격이다', () => {
    const data = createSampleData()
    const price = (name: string) => data.menus.find((m) => m.name === name)?.price
    expect(price('아메리카노')).toBe(4000)
    expect(price('카페라떼')).toBe(4500)
    expect(price('핸드드립 · 예시 하우스 블렌드')).toBe(4000)
    expect(data.menus.filter((m) => m.category === '핸드드립')).toHaveLength(3)
    expect(new Set(data.menus.map((m) => m.id)).size).toBe(data.menus.length)
  })

  // 찾을 낱말은 private/public-check.txt (깃허브에 올리지 않음) — 없으면 건너뜀
  const raw = Object.values(import.meta.glob<string>('/private/public-check.txt', { query: '?raw', import: 'default', eager: true }))[0] ?? ''
  const checkList = raw.split('\n').map((x) => x.trim()).filter((x) => x && !x.startsWith('#'))
  it.skipIf(checkList.length === 0)('공개판 기본 데이터에 실제 매장 메뉴·가격·연락처가 들어 있지 않다', () => {
    const json = JSON.stringify(createSampleData())
    for (const w of checkList) expect(json, w).not.toContain(w)
  })
})
