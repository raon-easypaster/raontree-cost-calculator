// 화면 표시용 형식. 계산에는 쓰지 않는다(표시 직전에만 반올림).

export function parseNumber(raw: string): { value: number } | { error: string } {
  const s = raw.trim().replace(/,/g, '')
  if (s === '') return { error: '값을 입력하세요.' }
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return { error: '숫자만 입력하세요.' }
  const n = Number(s)
  if (!Number.isFinite(n)) return { error: '숫자만 입력하세요.' }
  return { value: n }
}

/** 비워 두면 undefined(선택 항목), 잘못된 값이면 오류 */
export function parseOptionalNumber(raw: string): { value: number | undefined } | { error: string } {
  if (raw.trim() === '') return { value: undefined }
  return parseNumber(raw)
}

const won0 = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 })
const won2 = new Intl.NumberFormat('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const num = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 4 })

export function fmtWon(n: number | null | undefined, decimals = 0): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '계산 불가'
  return `${decimals === 2 ? won2.format(n) : won0.format(n)}원`
}

/** 작은 단가(1g당 18.82원 등)는 소수 2자리로 */
export function fmtUnitPrice(n: number | null | undefined, base: string): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '계산 불가'
  return `${won2.format(n)}원/${base}`
}

export function fmtPct(n: number | null | undefined, decimals = 1): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '계산 불가'
  return `${n.toFixed(decimals)}%`
}

export function fmtNum(n: number): string {
  return num.format(n)
}

export function fmtDateTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' })
}

export function todayStr(): string {
  const d = new Date()
  const p = (x: number) => String(x).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function newId(prefix: string): string {
  const rnd = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`
  return `${prefix}_${rnd}`
}
