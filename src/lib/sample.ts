// 기본 데이터 (처음 열 때·초기화할 때)
// - 재료 구매가격·로스팅 배치·레시피 사용량: 가상 예시(실제 아님). isSample 로 표시.
// - 메뉴 목록·판매가·원두 품목·매장 정보는 profile 에서 온다.
//   공개판: src/lib/profile.public.ts (가상 메뉴·가격) / 개인판: private/profile.ts (깃허브에 올리지 않음)
import { SCHEMA_VERSION, type AppData, type Ingredient, type Menu, type PurchaseUnit } from './types'
import { computeRoast } from './cost'
import { DEFAULT_OPERATING_DAYS, defaultFixedCosts } from './fixed'
import profile from '@profile'
import type { MenuHelpers, PlainRow } from './profileTypes'

const T0 = '2026-01-01T09:00:00.000Z'
const SUPPLIER = '가상 예시 거래처'

function ing(
  id: string,
  name: string,
  category: Ingredient['category'],
  amount: number,
  quantity: number,
  unit: PurchaseUnit,
  extra: Partial<Ingredient> = {},
): Ingredient {
  return {
    id,
    name,
    category,
    supplier: SUPPLIER,
    lossRate: 0,
    purchases: [{ id: `${id}_p1`, date: '2026-01-01', amount, quantity, unit, recordedAt: T0, note: '가상 예시 가격' }],
    archived: false,
    isSample: true,
    createdAt: T0,
    updatedAt: T0,
    ...extra,
  }
}

function menu(id: string, m: Partial<Menu> & Pick<Menu, 'name' | 'category' | 'temperature' | 'size' | 'price' | 'lines'>): Menu {
  return {
    id,
    targetRate: 35,
    targetBasis: 'direct',
    batchYield: 1,
    packDineIn: [],
    packTakeout: [],
    memo: '',
    archived: false,
    isSample: false,
    createdAt: T0,
    updatedAt: T0,
    ...m,
  }
}

export function createSampleData(): AppData {
  const ingredients: Ingredient[] = [
    ing('ing_green_a', '생두 A (가상 예시)', '생두', 15000, 1, 'kg'),
    ing('ing_green_b', '생두 B (가상 예시)', '생두', 12000, 1, 'kg'),
    ing('ing_milk', '우유', '유제품', 2500, 1, 'L', { densityGPerMl: 1.03 }),
    ing('ing_vanilla', '바닐라 시럽', '시럽·소스', 12000, 1, 'L', { pumpMl: 10 }),
    ing('ing_choco', '초콜릿 소스', '시럽·소스', 18000, 2, 'kg', { lossRate: 5 }),
    ing('ing_cup', '컵 (16oz)', '포장재', 100000, 1000, '개'),
    ing('ing_lid', '뚜껑', '포장재', 50000, 1000, '개'),
    ing('ing_straw', '빨대', '포장재', 30000, 1000, '개'),
    ing('ing_holder', '홀더', '포장재', 30000, 1000, '개'),
    ing('ing_bag', '원두 봉투', '포장재', 45000, 100, '개'),
    ing('ing_label', '라벨', '포장재', 5000, 100, '개'),
  ]

  const batchA = computeRoast([{ ingredientId: 'ing_green_a', weightG: 1000 }], 850, 1000, ingredients)
  const batchB = computeRoast([{ ingredientId: 'ing_green_b', weightG: 1000 }], 840, 1000, ingredients)
  if (!batchA.ok || !batchB.ok) throw new Error('예시 로스팅 계산 실패')

  const pk = (...ids: string[]) => ids.map((ingredientId, i) => ({ id: `pk${i + 1}`, ingredientId, quantity: 1, unit: '개' as const }))
  const hotTakeout = () => pk('ing_cup', 'ing_lid', 'ing_holder')
  const iceTakeout = () => pk('ing_cup', 'ing_lid', 'ing_straw')
  const beanRetail = () => pk('ing_bag', 'ing_label')

  // 레시피 없이 이름·판매가만 넣는 메뉴
  const plain = ([id, name, category, temperature, price, memo]: PlainRow): Menu =>
    menu(id, {
      name,
      category,
      temperature,
      size: category === '디저트' ? '1개' : '레귤러',
      price,
      lines: [],
      packTakeout: category === '디저트' ? [] : temperature === 'ICE' ? iceTakeout() : hotTakeout(),
      memo: memo ? `${memo} ${profile.emptyMemo}` : profile.emptyMemo,
    })

  const blend = { type: 'blend' as const, id: 'blend_house' }
  const beanA = { type: 'roasted' as const, id: 'bean_a' }

  const helpers: MenuHelpers = { menu, plain, hotTakeout, iceTakeout, beanRetail, blend, beanA }
  const menus: Menu[] = profile.buildMenus(helpers)

  return {
    schemaVersion: SCHEMA_VERSION,
    ingredients,
    roastedBeans: [
      { id: 'bean_a', name: '원두 A (가상 예시)', note: '생두 A 단일 로스팅', archived: false, isSample: true, createdAt: T0 },
      { id: 'bean_b', name: '원두 B (가상 예시)', note: '생두 B 단일 로스팅', archived: false, isSample: true, createdAt: T0 },
      ...profile.beans.map((b) => ({ id: b.id, name: b.name, note: `${b.origin} · ${b.notes}`, archived: false, createdAt: T0 })),
    ],
    roastBatches: [
      { id: 'batch_a1', roastedBeanId: 'bean_a', date: '2026-01-02', inputs: [{ ingredientId: 'ing_green_a', weightG: 1000 }], outputWeightG: 850, extraCost: 1000, extraCostNote: '가스·전기 (가상 예시)', snapshot: batchA.value, isSample: true, createdAt: T0 },
      { id: 'batch_b1', roastedBeanId: 'bean_b', date: '2026-01-02', inputs: [{ ingredientId: 'ing_green_b', weightG: 1000 }], outputWeightG: 840, extraCost: 1000, extraCostNote: '가스·전기 (가상 예시)', snapshot: batchB.value, isSample: true, createdAt: T0 },
    ],
    blends: [
      {
        id: 'blend_house',
        name: '하우스 블렌드 (가상 예시)',
        mode: 'ratio',
        components: [
          { source: { type: 'roasted', id: 'bean_a' }, amount: 60 },
          { source: { type: 'roasted', id: 'bean_b' }, amount: 40 },
        ],
        note: '로스팅 후 원두 혼합',
        archived: false,
        isSample: true,
        createdAt: T0,
      },
    ],
    menus,
    snapshots: [],
    fixedCosts: defaultFixedCosts(),
    settings: { defaultTargetRate: 35, priceChannel: 'takeout', operatingDaysPerMonth: DEFAULT_OPERATING_DAYS, dailyCupsEstimate: null, store: { ...profile.store } },
    updatedAt: T0,
  }
}
