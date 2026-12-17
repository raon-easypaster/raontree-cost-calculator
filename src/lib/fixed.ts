// 고정비 계산 (화면과 분리)
import type { AppData, FixedCost, Menu } from './types'
import { computeMenu, menuMetrics, type Channel } from './cost'

import type { StoreInfo } from './types'
import profile from '@profile'

export const DEFAULT_OPERATING_DAYS = 26

/** 기본 매장 정보 (공개판은 비어 있음). 설정·백업 화면에서 바꾼다. */
export function defaultStoreInfo(): StoreInfo {
  return { ...profile.store }
}

/** 사장님이 요청한 기본 고정비 항목 (금액은 비워 둠) */
export function defaultFixedCosts(): FixedCost[] {
  const item = (id: string, name: string, category: FixedCost['category']): FixedCost => ({ id, name, category, amount: null, cycle: 'month', memo: '' })
  return [
    item('fc_electric', '전기세', '공과금'),
    item('fc_water', '상하수도비', '공과금'),
    item('fc_gas', '가스비', '공과금'),
    item('fc_rent', '월세', '임대·금융'),
    item('fc_loan', '대출 이자', '임대·금융'),
    item('fc_labor1', '인건비1', '인건비'),
    item('fc_labor2', '인건비2', '인건비'),
    item('fc_labor3', '인건비3', '인건비'),
  ]
}

/** 자주 빠뜨리는 항목 (버튼으로 추가) */
export const SUGGESTED_FIXED_COSTS: { name: string; category: FixedCost['category']; cycle: FixedCost['cycle']; memo: string }[] = [
  { name: '관리비', category: '임대·금융', cycle: 'month', memo: '건물·상가 관리비' },
  { name: '통신비 (인터넷·전화)', category: '공과금', cycle: 'month', memo: '' },
  { name: '4대보험 사업주 부담분', category: '인건비', cycle: 'month', memo: '직원 급여와 별도로 나가는 몫' },
  { name: '퇴직금 적립', category: '인건비', cycle: 'month', memo: '1년 이상 근무 직원' },
  { name: '주휴수당', category: '인건비', cycle: 'month', memo: '주 15시간 이상 근무 시' },
  { name: '보험료 (화재·영업배상)', category: '운영', cycle: 'year', memo: '' },
  { name: '세무·기장 수수료', category: '운영', cycle: 'month', memo: '' },
  { name: 'POS·키오스크·프로그램 이용료', category: '운영', cycle: 'month', memo: '' },
  { name: '정수기·커피머신 렌탈, 필터 교체', category: '운영', cycle: 'month', memo: '' },
  { name: '장비 수리·교체 적립', category: '운영', cycle: 'year', memo: '그라인더·머신·로스터 정비, 감가상각 대신 적립' },
  { name: '로스터 정비·연통 청소', category: '운영', cycle: 'year', memo: '' },
  { name: '청소·방역', category: '운영', cycle: 'month', memo: '' },
  { name: '쓰레기봉투·폐기물 처리', category: '운영', cycle: 'month', memo: '' },
  { name: '매장 음악 저작권료', category: '운영', cycle: 'month', memo: '' },
  { name: '광고·홍보', category: '운영', cycle: 'month', memo: '지도·SNS 광고 등' },
  { name: '세척제·행주 등 소모품', category: '운영', cycle: 'month', memo: '메뉴 원가에 넣지 않은 공용 소모품' },
]

export function monthlyAmount(fc: FixedCost): number | null {
  if (fc.amount === null) return null
  return fc.cycle === 'year' ? fc.amount / 12 : fc.amount
}

export interface FixedSummary {
  monthlyTotal: number // 입력된 항목만 합산
  missing: FixedCost[] // 금액 미입력
  byCategory: { category: string; monthly: number }[]
  dailyTotal: number | null // 월 합계 ÷ 영업일수
  monthlyCups: number | null
  perCup: number | null // 잔당 고정비 배분액
}

export function summarizeFixed(items: FixedCost[], operatingDays: number, dailyCups: number | null): FixedSummary {
  let total = 0
  const cat = new Map<string, number>()
  for (const fc of items) {
    const m = monthlyAmount(fc)
    if (m === null) continue
    total += m
    cat.set(fc.category, (cat.get(fc.category) ?? 0) + m)
  }
  const daysOk = Number.isFinite(operatingDays) && operatingDays > 0 && operatingDays <= 31
  const cupsOk = dailyCups !== null && Number.isFinite(dailyCups) && dailyCups > 0
  const monthlyCups = daysOk && cupsOk ? dailyCups! * operatingDays : null
  return {
    monthlyTotal: total,
    missing: items.filter((fc) => fc.amount === null),
    byCategory: [...cat].map(([category, monthly]) => ({ category, monthly })),
    dailyTotal: daysOk ? total / operatingDays : null,
    monthlyCups,
    perCup: monthlyCups ? total / monthlyCups : null,
  }
}

/** 메뉴들의 잔당 '재료·포장비 차감 후 금액' 단순 평균 (판매 비중을 모르므로 메뉴마다 같은 비중) */
export function averageMargin(menus: Menu[], data: AppData, channel: Channel): { value: number; count: number } | null {
  const margins: number[] = []
  for (const m of menus) {
    if (m.archived || !(m.price > 0)) continue
    const c = computeMenu(m, data)
    if (c.errors.length) continue
    const mm = menuMetrics(m, c, channel)
    if (mm.margin !== null) margins.push(mm.margin)
  }
  if (!margins.length) return null
  return { value: margins.reduce((a, b) => a + b, 0) / margins.length, count: margins.length }
}

/** 손익분기 판매량 = 월 고정비 ÷ 잔당 차감 후 금액 (올림) */
export function breakEven(monthlyFixed: number, marginPerCup: number, operatingDays: number): { monthly: number; daily: number | null } | null {
  if (!(marginPerCup > 0) || !Number.isFinite(monthlyFixed) || monthlyFixed < 0) return null
  if (monthlyFixed === 0) return { monthly: 0, daily: operatingDays > 0 ? 0 : null }
  const monthly = Math.ceil(monthlyFixed / marginPerCup - 1e-9)
  return { monthly, daily: operatingDays > 0 ? Math.ceil(monthly / operatingDays - 1e-9) : null }
}
