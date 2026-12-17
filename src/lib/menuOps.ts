// 레시피 복제·변형 메뉴 생성
import type { Menu, SourceRef } from './types'
import { newId } from './format'

export type VariantOp =
  | { kind: 'copy' }
  | { kind: 'addShot'; source: SourceRef; grams: number; priceAdd: number }
  | { kind: 'swapSource'; from: SourceRef; to: SourceRef; label: string; priceAdd: number }

function cloneLines<T extends { id: string }>(lines: T[]): T[] {
  return lines.map((l) => ({ ...structuredClone(l), id: newId('ln') }))
}

export function makeVariant(base: Menu, op: VariantOp, now = new Date().toISOString()): Menu {
  const m: Menu = {
    ...structuredClone(base),
    id: newId('menu'),
    lines: cloneLines(base.lines),
    packDineIn: cloneLines(base.packDineIn),
    packTakeout: cloneLines(base.packTakeout),
    isSample: false,
    createdAt: now,
    updatedAt: now,
  }
  if (op.kind === 'copy') {
    m.name = `${base.name} (복제)`
    delete m.baseMenuId
    delete m.variantNote
    return m
  }
  m.baseMenuId = base.id
  if (op.kind === 'addShot') {
    m.name = `${base.name} (샷 추가)`
    m.variantNote = `샷 추가 +${op.grams}g`
    m.price = base.price + op.priceAdd
    // 한 배치 기준 사용량이므로 완성 수량만큼 곱해 넣는다
    m.lines.push({ id: newId('ln'), source: op.source, quantity: op.grams * base.batchYield, unit: 'g' })
    return m
  }
  m.name = `${base.name} (${op.label})`
  m.variantNote = `${op.label} 변경`
  m.price = base.price + op.priceAdd
  m.lines = m.lines.map((l) => (l.source.type === op.from.type && l.source.id === op.from.id ? { ...l, source: op.to } : l))
  return m
}
