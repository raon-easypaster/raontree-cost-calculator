// 엑셀에서 한글이 깨지지 않는 CSV (UTF-8 BOM + CRLF)
// 텍스트가 = + - @ 탭·CR로 시작하면 수식으로 실행될 수 있어 앞에 ' 를 붙인다.

export type Cell = string | number | null | undefined

const DANGEROUS = /^[=+\-@\t\r]/

export function safeText(s: string): string {
  return DANGEROUS.test(s) ? `'${s}` : s
}

function cell(v: Cell): string {
  if (v === null || v === undefined) return ''
  // 숫자는 계산된 값이므로 그대로 둔다(음수도 숫자로 남김). 문자열만 수식 위험 처리.
  const s = typeof v === 'number' ? (Number.isFinite(v) ? String(v) : '') : safeText(v)
  return `"${s.replace(/"/g, '""')}"`
}

export function toCsv(rows: Cell[][]): string {
  return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}

/** 숫자를 소수 n자리로 반올림(표 출력용) */
export function round(n: number | null, digits = 2): number | null {
  if (n === null || !Number.isFinite(n)) return null
  const f = 10 ** digits
  return Math.round(n * f) / f
}
