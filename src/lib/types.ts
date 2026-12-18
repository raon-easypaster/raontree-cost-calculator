// 라온트리 카페 원가 계산기 — 데이터 구조
// 모든 금액은 "결제금액 기준"(부가세 포함 여부를 따로 나누지 않은 실제 결제·판매 금액)이다.

export type PurchaseUnit = 'kg' | 'g' | 'L' | 'ml' | '개'
export type UsageUnit = PurchaseUnit | '펌프'
export type BaseUnit = 'g' | 'ml' | '개'

export const PURCHASE_UNITS: PurchaseUnit[] = ['kg', 'g', 'L', 'ml', '개']
export const USAGE_UNITS: UsageUnit[] = ['g', 'kg', 'ml', 'L', '개', '펌프']

export const INGREDIENT_CATEGORIES = ['생두', '원두', '유제품', '시럽·소스', '포장재', '기타'] as const
export type IngredientCategory = (typeof INGREDIENT_CATEGORIES)[number]

export interface PurchaseRecord {
  id: string
  date: string // YYYY-MM-DD 구매일
  amount: number // 결제금액(원)
  quantity: number // 구매량
  unit: PurchaseUnit
  note?: string
  recordedAt: string // ISO 기록 시각
}

/** 교차 환산 정보. 등록한 값만 사용하며, 없으면 무게·부피·개수 사이 환산을 막는다. */
export interface ConversionInfo {
  densityGPerMl?: number // 1ml = ? g
  unitWeightG?: number // 1개 = ? g
  unitVolumeMl?: number // 1개 = ? ml
  pumpMl?: number // 1펌프 = ? ml
}

export interface Ingredient extends ConversionInfo {
  id: string
  name: string
  category: IngredientCategory
  supplier: string
  lossRate: number // % (0 이상 100 미만)
  purchases: PurchaseRecord[] // 오래된 것 → 최근 순. 마지막이 현재 가격
  archived: boolean
  isSample?: boolean
  createdAt: string
  updatedAt: string
}

/** 자체 로스팅으로 만드는 원두 품목. 원가는 가장 최근 배치 구성에 현재 생두 단가를 적용해 계산한다. */
export interface RoastedBean {
  id: string
  name: string
  note: string
  archived: boolean
  isSample?: boolean
  createdAt: string
}

export interface RoastInput {
  ingredientId: string // 생두 재료 ID
  weightG: number
}

export interface RoastSnapshotInput {
  ingredientId: string
  name: string
  weightG: number
  costPerG: number
  cost: number
}

/** 배치를 저장할 때의 계산 결과. 이후 생두 가격이 바뀌어도 바뀌지 않는다. */
export interface RoastSnapshot {
  inputs: RoastSnapshotInput[]
  greenCost: number
  extraCost: number
  totalCost: number
  inputWeightG: number
  outputWeightG: number
  lossRate: number // 0~1
  costPerG: number
  computedAt: string
}

export interface RoastBatch {
  id: string
  roastedBeanId: string
  date: string
  inputs: RoastInput[] // 2개 이상이면 '생두 혼합 후 로스팅'
  outputWeightG: number
  extraCost: number
  extraCostNote: string
  snapshot: RoastSnapshot
  isSample?: boolean
  createdAt: string
}

export type SourceType = 'ingredient' | 'roasted' | 'blend'
export interface SourceRef {
  type: SourceType
  id: string
}

export interface BlendComponent {
  source: SourceRef // 'roasted' 또는 'blend'(원두 혼합)
  amount: number // 비율(%) 또는 중량(g)
}

/** 로스팅이 끝난 원두를 섞는 '원두 혼합(애프터 블렌딩)'. */
export interface Blend {
  id: string
  name: string
  mode: 'ratio' | 'weight'
  components: BlendComponent[]
  note: string
  archived: boolean
  isSample?: boolean
  createdAt: string
}

export interface RecipeLine {
  id: string
  source: SourceRef
  quantity: number // 손실 이후 실제로 들어가는 양
  unit: UsageUnit
  /** 원두 전용: 그라인더 퍼지·세팅 손실을 반영한 사용 가능 비율(%). 비우면 100%. */
  usablePct?: number
}

export interface PackLine {
  id: string
  ingredientId: string
  quantity: number // 한 잔(한 개)당
  unit: UsageUnit
}

export const MENU_CATEGORIES = ['커피', '라떼', '핸드드립', '차', '에이드', '논커피', '디저트', '원두 판매', '기타'] as const
export type MenuCategory = (typeof MENU_CATEGORIES)[number]
export const TEMPERATURES = ['HOT', 'ICE', '해당 없음'] as const
export type Temperature = (typeof TEMPERATURES)[number]

export interface Menu {
  id: string
  name: string
  category: MenuCategory
  temperature: Temperature
  size: string
  price: number // 판매 결제금액
  targetRate: number // 목표 원가율 %
  targetBasis: 'ingredient' | 'direct' // 목표 판매가 계산 기준
  batchYield: number // 한 배치 완성 수량
  lines: RecipeLine[] // 한 배치 기준 사용량
  packDineIn: PackLine[]
  packTakeout: PackLine[]
  baseMenuId?: string // 변형 메뉴의 원래 메뉴
  variantNote?: string
  memo: string
  archived: boolean
  isSample?: boolean
  createdAt: string
  updatedAt: string
}

export interface SnapshotLine {
  name: string
  sourceType: SourceType | 'pack'
  quantity: number
  unit: UsageUnit
  baseQuantity: number
  baseUnit: BaseUnit
  costPerBase: number // 손실 반영 기본단위당 단가
  usablePct?: number
  cost: number
}

export interface MenuSnapshot {
  id: string
  menuId: string
  savedAt: string
  label: string
  menuName: string
  price: number
  batchYield: number
  lines: SnapshotLine[]
  packDineIn: SnapshotLine[]
  packTakeout: SnapshotLine[]
  ingredientCostPerCup: number
  packCostDineIn: number
  packCostTakeout: number
}

export const FIXED_COST_CATEGORIES = ['공과금', '임대·금융', '인건비', '운영', '기타'] as const
export type FixedCostCategory = (typeof FIXED_COST_CATEGORIES)[number]

/** 매달(또는 매년) 판매량과 상관없이 나가는 비용 */
export interface FixedCost {
  id: string
  name: string
  category: FixedCostCategory
  amount: number | null // null = 아직 금액 미입력 (합계에서 빼고 따로 알림)
  cycle: 'month' | 'year' // 입력 주기. 연 단위는 ÷12 로 월 환산
  memo: string
}

export interface Settings {
  defaultTargetRate: number
  priceChannel: 'dineIn' | 'takeout' // 대시보드 기본 비교 기준
  operatingDaysPerMonth: number // 월 영업일수
  dailyCupsEstimate: number | null // 하루 예상 판매량(잔·개). null = 미입력
  store: StoreInfo // 화면 아래·인쇄 카드에 표시
  /** 원두 가격 책정 설정 (없으면 기본값: 원가율 40%, 포장비 미입력) */
  beanPricing?: import('./beanPricing').BeanPricingSettings
}

export interface StoreInfo {
  name: string
  address: string
  phone: string
}

export interface AppData {
  schemaVersion: number
  ingredients: Ingredient[]
  roastedBeans: RoastedBean[]
  roastBatches: RoastBatch[]
  blends: Blend[]
  menus: Menu[]
  snapshots: MenuSnapshot[]
  fixedCosts: FixedCost[]
  settings: Settings
  updatedAt: string
}

export const SCHEMA_VERSION = 2
