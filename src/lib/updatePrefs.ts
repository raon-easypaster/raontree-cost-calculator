// 새 버전 알림 설정 (자료 백업에는 넣지 않는 기기별 설정)
const PREFS_KEY = 'raontree-cost-calculator:update-prefs'
export const CURRENT_VERSION = __APP_VERSION__

interface Prefs {
  enabled: boolean
  snooze: { version: string; until: number } | null
}
export function readPrefs(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') as Partial<Prefs> | null
    return { enabled: p?.enabled !== false, snooze: p?.snooze ?? null }
  } catch {
    return { enabled: true, snooze: null }
  }
}
export function writePrefs(p: Prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p))
  } catch {
    /* 저장 불가 */
  }
  window.dispatchEvent(new Event('raontree-update-prefs'))
}
