// JSON 백업·복원. 복원 파일은 형식·값·연결 관계를 모두 검사하고,
// 하나라도 틀리면 기존 데이터를 건드리지 않는다.
import { SCHEMA_VERSION, type AppData } from './types'
import { findBlendCycle } from './cost'
import { DEFAULT_OPERATING_DAYS, defaultFixedCosts, defaultStoreInfo } from './fixed'
import { validateBeanPricing } from './beanPricing'

export const BACKUP_APP = 'raontree-cost-calculator'

export interface BackupFile {
  app: typeof BACKUP_APP
  schemaVersion: number
  exportedAt: string
  data: AppData
}

export function makeBackup(data: AppData): BackupFile {
  return { app: BACKUP_APP, schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), data }
}

export function backupFileName(prefix = '라온트리원가_백업'): string {
  const d = new Date()
  const p = (x: number) => String(x).padStart(2, '0')
  return `${prefix}_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}.json`
}

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v: unknown): v is string => typeof v === 'string'
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isBool = (v: unknown): v is boolean => typeof v === 'boolean'
const optNum = (v: unknown) => v === undefined || isNum(v)

const PURCHASE_UNITS = ['kg', 'g', 'L', 'ml', '개']
const USAGE_UNITS = [...PURCHASE_UNITS, '펌프']

/** 이전 구조 버전을 현재 버전으로 올린다. 지금은 1이 최초 버전. */
function migrate(raw: Obj, from: number): Obj {
  let d = raw
  if (from < 2) {
    // 구조 2: 고정비와 영업일수·하루 예상 판매량 설정 추가
    const settings = isObj(d.settings) ? d.settings : {}
    d = {
      ...d,
      fixedCosts: Array.isArray(d.fixedCosts) ? d.fixedCosts : defaultFixedCosts(),
      settings: { operatingDaysPerMonth: DEFAULT_OPERATING_DAYS, dailyCupsEstimate: null, store: defaultStoreInfo(), ...settings },
    }
  }
  return d
}

export type RestoreResult = { ok: true; data: AppData; summary: string[] } | { ok: false; errors: string[] }

export function parseBackup(text: string): RestoreResult {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return { ok: false, errors: ['JSON 파일 형식이 아닙니다. 이 앱에서 내려받은 백업 파일인지 확인하세요.'] }
  }
  if (!isObj(json) || json.app !== BACKUP_APP) return { ok: false, errors: ['라온트리 원가 계산기 백업 파일이 아닙니다.'] }
  if (!isNum(json.schemaVersion) || !Number.isInteger(json.schemaVersion) || json.schemaVersion < 1) {
    return { ok: false, errors: ['백업 파일의 데이터 구조 버전을 읽을 수 없습니다.'] }
  }
  if (json.schemaVersion > SCHEMA_VERSION) {
    return { ok: false, errors: [`더 새로운 버전(구조 ${json.schemaVersion})에서 만든 백업입니다. 앱을 최신으로 바꾼 뒤 복원하세요.`] }
  }
  if (!isObj(json.data)) return { ok: false, errors: ['백업 파일에 데이터가 없습니다.'] }
  const data = migrate(json.data, json.schemaVersion)
  const errors = validateData(data)
  if (errors.length) return { ok: false, errors: errors.slice(0, 20) }
  const d = { ...(data as unknown as AppData), schemaVersion: SCHEMA_VERSION }
  return {
    ok: true,
    data: d,
    summary: [
      `재료 ${d.ingredients.length}개`,
      `원두 품목 ${d.roastedBeans.length}개 · 로스팅 배치 ${d.roastBatches.length}건 · 원두 혼합 ${d.blends.length}개`,
      `메뉴 ${d.menus.length}개 · 원가 스냅샷 ${d.snapshots.length}건 · 고정비 ${d.fixedCosts.length}개`,
      `백업 시각: ${isStr(json.exportedAt) ? new Date(json.exportedAt).toLocaleString('ko-KR') : '알 수 없음'}`,
    ],
  }
}

export function validateData(d: Obj): string[] {
  const errs: string[] = []
  const arr = (k: string): Obj[] => {
    const v = d[k]
    if (!Array.isArray(v) || !v.every(isObj)) {
      errs.push(`'${k}' 목록이 올바르지 않습니다.`)
      return []
    }
    return v as Obj[]
  }
  const ingredients = arr('ingredients')
  const roastedBeans = arr('roastedBeans')
  const roastBatches = arr('roastBatches')
  const blends = arr('blends')
  const menus = arr('menus')
  const snapshots = arr('snapshots')
  const fixedCosts = arr('fixedCosts')
  if (!isObj(d.settings) || !isNum(d.settings.defaultTargetRate)) errs.push('설정 값이 올바르지 않습니다.')
  else {
    const days = d.settings.operatingDaysPerMonth
    const cups = d.settings.dailyCupsEstimate
    if (!isNum(days) || days <= 0 || days > 31) errs.push('월 영업일수가 1~31 범위가 아닙니다.')
    if (!(cups === null || (isNum(cups) && cups > 0))) errs.push('하루 예상 판매량 값이 올바르지 않습니다.')
    const st = d.settings.store
    if (!isObj(st) || !isStr(st.name) || !isStr(st.address) || !isStr(st.phone)) errs.push('매장 정보 값이 올바르지 않습니다.')
    if (d.settings.beanPricing !== undefined) {
      const e = validateBeanPricing(d.settings.beanPricing)
      if (e) errs.push(e)
    }
  }
  if (errs.length) return errs

  const uniq = (list: Obj[], label: string) => {
    const seen = new Set<string>()
    for (const x of list) {
      if (!isStr(x.id) || !x.id) errs.push(`${label}에 ID가 없는 항목이 있습니다.`)
      else if (seen.has(x.id)) errs.push(`${label} ID가 중복됩니다: ${x.id}`)
      else seen.add(x.id)
    }
    return seen
  }
  const ingIds = uniq(ingredients, '재료')
  const beanIds = uniq(roastedBeans, '원두 품목')
  uniq(roastBatches, '로스팅 배치')
  const blendIds = uniq(blends, '원두 혼합')
  const menuIds = uniq(menus, '메뉴')
  uniq(snapshots, '스냅샷')
  uniq(fixedCosts, '고정비')
  for (const f of fixedCosts) {
    if (!isStr(f.name) || !isStr(f.category) || (f.cycle !== 'month' && f.cycle !== 'year') || !(f.amount === null || (isNum(f.amount) && f.amount >= 0))) errs.push(`고정비 '${String(f.name)}' 값이 올바르지 않습니다.`)
  }

  for (const i of ingredients) {
    const n = isStr(i.name) ? i.name : '(이름 없음)'
    if (!isStr(i.name) || !isStr(i.category) || !isStr(i.supplier) || !isBool(i.archived)) errs.push(`재료 '${n}'의 기본 정보가 올바르지 않습니다.`)
    if (!isNum(i.lossRate) || i.lossRate < 0 || i.lossRate >= 100) errs.push(`재료 '${n}'의 손실률이 0~100% 범위가 아닙니다.`)
    if (!optNum(i.densityGPerMl) || !optNum(i.unitWeightG) || !optNum(i.unitVolumeMl) || !optNum(i.pumpMl)) errs.push(`재료 '${n}'의 환산값이 올바르지 않습니다.`)
    if (!Array.isArray(i.purchases) || i.purchases.length === 0) {
      errs.push(`재료 '${n}'에 구매 기록이 없습니다.`)
      continue
    }
    for (const p of i.purchases as unknown[]) {
      if (!isObj(p) || !isStr(p.id) || !isStr(p.date) || !isNum(p.amount) || p.amount < 0 || !isNum(p.quantity) || p.quantity <= 0 || !PURCHASE_UNITS.includes(p.unit as string)) {
        errs.push(`재료 '${n}'의 구매 기록 값이 올바르지 않습니다.`)
        break
      }
    }
  }
  for (const b of roastedBeans) if (!isStr(b.name) || !isBool(b.archived)) errs.push('원두 품목 정보가 올바르지 않습니다.')
  for (const b of roastBatches) {
    if (!isStr(b.roastedBeanId) || !beanIds.has(b.roastedBeanId)) errs.push(`로스팅 배치(${String(b.date)})가 없는 원두 품목을 가리킵니다.`)
    if (!isNum(b.outputWeightG) || b.outputWeightG <= 0 || !isNum(b.extraCost) || b.extraCost < 0) errs.push(`로스팅 배치(${String(b.date)})의 중량·비용 값이 올바르지 않습니다.`)
    if (!Array.isArray(b.inputs) || b.inputs.length === 0) errs.push(`로스팅 배치(${String(b.date)})에 투입 생두가 없습니다.`)
    else for (const inp of b.inputs as unknown[]) {
      if (!isObj(inp) || !isStr(inp.ingredientId) || !ingIds.has(inp.ingredientId) || !isNum(inp.weightG) || inp.weightG <= 0) errs.push(`로스팅 배치(${String(b.date)})의 투입 생두 연결이 올바르지 않습니다.`)
    }
    if (!isObj(b.snapshot) || !isNum(b.snapshot.costPerG) || !isNum(b.snapshot.totalCost)) errs.push(`로스팅 배치(${String(b.date)})의 당시 원가 기록이 없습니다.`)
  }
  const sourceOk = (s: unknown) => {
    if (!isObj(s) || !isStr(s.id)) return false
    if (s.type === 'ingredient') return ingIds.has(s.id)
    if (s.type === 'roasted') return beanIds.has(s.id)
    if (s.type === 'blend') return blendIds.has(s.id)
    return false
  }
  for (const b of blends) {
    if (!isStr(b.name) || (b.mode !== 'ratio' && b.mode !== 'weight') || !Array.isArray(b.components)) {
      errs.push(`원두 혼합 '${String(b.name)}' 정보가 올바르지 않습니다.`)
      continue
    }
    for (const c of b.components as unknown[]) {
      if (!isObj(c) || !sourceOk(c.source) || !isNum(c.amount)) errs.push(`원두 혼합 '${b.name}'의 구성 원두 연결이 올바르지 않습니다.`)
    }
  }
  if (!errs.length) {
    for (const b of blends) {
      const cyc = findBlendCycle(b.id as string, blends as unknown as AppData['blends'])
      if (cyc) {
        errs.push(`원두 혼합 순환 참조: ${cyc.join(' → ')}`)
        break
      }
    }
  }
  for (const m of menus) {
    const n = isStr(m.name) ? m.name : '(이름 없음)'
    if (!isStr(m.name) || !isNum(m.price) || !isNum(m.targetRate) || !isNum(m.batchYield) || !isBool(m.archived)) errs.push(`메뉴 '${n}'의 기본 정보가 올바르지 않습니다.`)
    if (m.targetBasis !== 'ingredient' && m.targetBasis !== 'direct') errs.push(`메뉴 '${n}'의 목표 판매가 기준이 올바르지 않습니다.`)
    for (const key of ['lines', 'packDineIn', 'packTakeout'] as const) {
      if (!Array.isArray(m[key])) {
        errs.push(`메뉴 '${n}'의 ${key === 'lines' ? '레시피' : '포장 구성'}가 없습니다.`)
        continue
      }
      for (const l of m[key] as unknown[]) {
        const good =
          isObj(l) &&
          isStr(l.id) &&
          isNum(l.quantity) &&
          USAGE_UNITS.includes(l.unit as string) &&
          (key === 'lines' ? sourceOk(l.source) && optNum(l.usablePct) : isStr(l.ingredientId) && ingIds.has(l.ingredientId))
        if (!good) errs.push(`메뉴 '${n}'에 연결이 끊긴 재료가 있습니다.`)
      }
    }
    if (m.baseMenuId !== undefined && !(isStr(m.baseMenuId) && menuIds.has(m.baseMenuId))) {
      // 원래 메뉴가 삭제된 변형은 허용하되 연결만 끊는다
      delete m.baseMenuId
    }
  }
  for (const s of snapshots) {
    if (!isStr(s.menuId) || !isNum(s.ingredientCostPerCup) || !Array.isArray(s.lines)) errs.push('원가 스냅샷 기록이 올바르지 않습니다.')
  }
  return [...new Set(errs)]
}
