// CSV 표 만들기 (재료표·메뉴 비교표)
import type { AppData } from './types'
import { computeMenu, ingredientUnitCost, latestPurchase, menuMetrics, targetPrice, type Channel } from './cost'
import { round, toCsv } from './csv'

export function ingredientsCsv(data: AppData): string {
  const rows: (string | number | null)[][] = [
    ['※ 결제금액 기준 · 가상 예시 항목은 실제 가격이 아님'],
    ['재료명', '분류', '구매처', '구매일', '구매금액(원)', '구매량', '구매단위', '손실률(%)', '기본단위', '손실 반영 단가(원/기본단위)', '상태', '가상 예시'],
  ]
  for (const i of data.ingredients) {
    const p = latestPurchase(i)
    const u = ingredientUnitCost(i)
    rows.push([
      i.name,
      i.category,
      i.supplier,
      p?.date ?? '',
      p?.amount ?? null,
      p?.quantity ?? null,
      p?.unit ?? '',
      i.lossRate,
      u.ok ? u.value.base : '',
      u.ok ? round(u.value.costPerBase, 4) : '계산 불가',
      i.archived ? '보관' : '사용 중',
      i.isSample ? '예' : '',
    ])
  }
  return toCsv(rows)
}

export function menusCsv(data: AppData, channel: Channel): string {
  const rows: (string | number | null)[][] = [
    [`※ 결제금액 기준 · ${channel === 'dineIn' ? '매장' : '포장'} 구성 기준 · 가상 예시 항목은 실제 가격이 아님`],
    ['메뉴명', '분류', '핫/아이스', '크기', '판매가(원)', '한 잔 재료비(원)', '한 잔 포장비(원)', '한 잔 직접원가(원)', '재료 원가율(%)', '직접원가율(%)', '재료·포장비 차감 후(원)', '목표 원가율(%)', '목표 기준', '목표 판매가(원)', '목표 판매가 100원 올림(원)', '상태', '가상 예시'],
  ]
  for (const m of data.menus.filter((x) => !x.archived)) {
    const c = computeMenu(m, data)
    const mm = menuMetrics(m, c, channel)
    const tp = targetPrice(m.targetBasis === 'ingredient' ? mm.ingredientCost : mm.directCost, m.targetRate)
    const status = c.errors.length ? `확인 필요: ${c.errors[0]}` : mm.overTarget === null ? '판매가 0 · 원가율 계산 불가' : mm.overTarget ? '목표 초과' : '목표 이내'
    rows.push([
      m.name,
      m.category,
      m.temperature,
      m.size,
      m.price,
      round(mm.ingredientCost),
      round(mm.packCost),
      round(mm.directCost),
      mm.ingredientRate === null ? '계산 불가' : round(mm.ingredientRate),
      mm.directRate === null ? '계산 불가' : round(mm.directRate),
      round(mm.margin),
      m.targetRate,
      m.targetBasis === 'ingredient' ? '재료비' : '직접원가',
      tp ? round(tp.exact) : null,
      tp ? tp.rounded : null,
      status,
      m.isSample ? '예' : '',
    ])
  }
  return toCsv(rows)
}
