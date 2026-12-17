// 기본 메뉴 묶음(profile)의 모양. 공개판(가상 메뉴)과 개인판(실제 메뉴판)이 같은 모양을 따른다.
import type { Menu, PackLine, SourceRef, StoreInfo } from './types'

export interface BeanInfo {
  id: string
  name: string
  origin: string
  notes: string
  dripPrice: number
  beanPrice100g: number
}

export type PlainRow = [id: string, name: string, category: Menu['category'], temperature: Menu['temperature'], price: number, memo?: string]

export interface MenuHelpers {
  menu: (id: string, m: Partial<Menu> & Pick<Menu, 'name' | 'category' | 'temperature' | 'size' | 'price' | 'lines'>) => Menu
  /** 레시피 없이 이름·판매가만 넣는 메뉴 */
  plain: (row: PlainRow) => Menu
  hotTakeout: () => PackLine[]
  iceTakeout: () => PackLine[]
  beanRetail: () => PackLine[]
  /** 가상 예시 하우스 블렌드 / 원두 A */
  blend: SourceRef
  beanA: SourceRef
}

export interface Profile {
  id: string
  label: string // 예: '가상 예시 메뉴판'
  store: StoreInfo
  emptyMemo: string
  beans: BeanInfo[]
  buildMenus: (h: MenuHelpers) => Menu[]
}
