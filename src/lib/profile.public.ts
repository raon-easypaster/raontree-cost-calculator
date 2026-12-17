// 공개판 기본 메뉴 묶음: 모두 가상 예시 메뉴·가격 (실제 매장 메뉴판 아님)
// 자기 매장 메뉴는 앱의 [가격 입력]·[메뉴] 화면에서 바꾸거나, 이 파일을 고쳐 빌드하세요.
import type { Menu } from './types'
import type { BeanInfo, MenuHelpers, Profile } from './profileTypes'

const BEANS: BeanInfo[] = [
  { id: 'bean_x_house', name: '예시 하우스 블렌드', origin: '블렌드 (가상 예시)', notes: '견과 · 초콜릿 · 단맛', dripPrice: 4000, beanPrice100g: 7000 },
  { id: 'bean_x_ethiopia', name: '예시 에티오피아 워시드', origin: '에티오피아 (가상 예시)', notes: '꽃향 · 레몬 · 홍차', dripPrice: 6000, beanPrice100g: 12000 },
  { id: 'bean_x_colombia', name: '예시 콜롬비아 내추럴', origin: '콜롬비아 (가상 예시)', notes: '딸기 · 캐러멜 · 묵직한 단맛', dripPrice: 6500, beanPrice100g: 13000 },
]

const SAMPLE_MEMO = '가상 예시 메뉴·가격입니다. 레시피 사용량과 재료 가격도 가상 예시이므로 실제 값으로 고쳐 주세요.'
const EMPTY_MEMO = '가상 예시 메뉴·가격입니다. 레시피를 입력하면 원가가 계산됩니다.'

const profile: Profile = {
  id: 'public',
  label: '가상 예시 메뉴판',
  store: { name: '', address: '', phone: '' },
  emptyMemo: EMPTY_MEMO,
  beans: BEANS,
  buildMenus(h: MenuHelpers): Menu[] {
    const { menu, plain, hotTakeout, beanRetail, blend, beanA } = h
    return [
      // ── 커피 (가상 레시피 연결) ──
      menu('menu_espresso', {
        name: '에스프레소', category: '커피', temperature: 'HOT', size: '레귤러', price: 3500,
        lines: [{ id: 'l1', source: blend, quantity: 20, unit: 'g', usablePct: 97 }],
        packTakeout: hotTakeout(), isSample: true, memo: SAMPLE_MEMO,
      }),
      menu('menu_americano_hot', {
        name: '아메리카노', category: '커피', temperature: 'HOT', size: '레귤러', price: 4000,
        lines: [{ id: 'l1', source: blend, quantity: 20, unit: 'g', usablePct: 97 }],
        packTakeout: hotTakeout(), isSample: true, memo: SAMPLE_MEMO,
      }),
      // 계산 검증 사례: 원두 20g(16,000÷850원/g) + 우유 200ml(500원) + 포장 180원 = 1,056.47원
      menu('menu_latte_hot', {
        name: '카페라떼', category: '라떼', temperature: 'HOT', size: '레귤러', price: 4500,
        lines: [
          { id: 'l1', source: beanA, quantity: 20, unit: 'g' },
          { id: 'l2', source: { type: 'ingredient', id: 'ing_milk' }, quantity: 200, unit: 'ml' },
        ],
        packTakeout: hotTakeout(), isSample: true, memo: `${SAMPLE_MEMO} (계산 검증 사례 구성)`,
      }),
      menu('menu_vanilla_latte', {
        name: '바닐라 라떼', category: '라떼', temperature: 'HOT', size: '레귤러', price: 5000,
        lines: [
          { id: 'l1', source: beanA, quantity: 20, unit: 'g' },
          { id: 'l2', source: { type: 'ingredient', id: 'ing_milk' }, quantity: 180, unit: 'ml' },
          { id: 'l3', source: { type: 'ingredient', id: 'ing_vanilla' }, quantity: 2, unit: '펌프' },
        ],
        packTakeout: hotTakeout(), isSample: true, memo: SAMPLE_MEMO,
      }),
      menu('menu_mocha_latte', {
        name: '모카 라떼', category: '라떼', temperature: 'HOT', size: '레귤러', price: 5000,
        lines: [
          { id: 'l1', source: beanA, quantity: 20, unit: 'g' },
          { id: 'l2', source: { type: 'ingredient', id: 'ing_milk' }, quantity: 180, unit: 'ml' },
          { id: 'l3', source: { type: 'ingredient', id: 'ing_choco' }, quantity: 30, unit: 'g' },
        ],
        packTakeout: hotTakeout(), isSample: true, memo: SAMPLE_MEMO,
      }),
      plain(['menu_coldbrew', '콜드브루', '커피', 'ICE', 4800, '여러 잔을 한 번에 만들면 "한 배치 완성 수량"을 쓰세요.']),
      plain(['menu_einspanner', '아인슈페너', '커피', 'ICE', 5500]),
      // ── 라떼 ──
      plain(['menu_greentea_latte', '녹차 라떼', '라떼', 'HOT', 5000]),
      plain(['menu_choco_latte', '초코 라떼', '라떼', 'HOT', 4800]),
      // ── 차·에이드 ──
      plain(['menu_herb_tea', '허브차', '차', 'HOT', 4500]),
      plain(['menu_lemon_tea', '레몬차', '차', 'HOT', 5000]),
      plain(['menu_ginger_tea', '생강차', '차', 'HOT', 5500]),
      plain(['menu_ade_lemon', '레몬 에이드', '에이드', 'ICE', 5500]),
      plain(['menu_ade_grapefruit', '자몽 에이드', '에이드', 'ICE', 5500]),
      // ── 디저트 ──
      plain(['menu_cookie', '쿠키', '디저트', '해당 없음', 2500]),
      plain(['menu_cheesecake', '치즈케이크', '디저트', '해당 없음', 6000]),
      // ── 핸드드립 · 원두 100g ──
      ...BEANS.flatMap((b) => [
        menu(`menu_drip_${b.id}`, {
          name: `핸드드립 · ${b.name}`, category: '핸드드립', temperature: 'HOT', size: '1잔', price: b.dripPrice,
          lines: [], packTakeout: hotTakeout(), targetRate: 30,
          memo: `${b.origin} · ${b.notes}. ${EMPTY_MEMO}`,
        }),
        menu(`menu_bean100_${b.id}`, {
          name: `원두 100g · ${b.name}`, category: '원두 판매', temperature: '해당 없음', size: '100g', price: b.beanPrice100g,
          lines: [{ id: 'l1', source: { type: 'roasted', id: b.id }, quantity: 100, unit: 'g' }],
          packDineIn: beanRetail(), packTakeout: beanRetail(), targetRate: 40,
          memo: `${b.origin} · ${b.notes}. 가상 예시 가격. 로스팅 관리에서 이 원두의 배치를 등록하면 원가가 계산됩니다.`,
        }),
      ]),
    ]
  },
}
export default profile
