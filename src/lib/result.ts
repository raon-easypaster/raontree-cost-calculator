// 계산 결과를 '값' 또는 '사용자에게 보여 줄 오류'로 돌려준다.
// 잘못된 입력을 0이나 기본값으로 조용히 바꾸지 않기 위해 모든 계산이 이 형태를 쓴다.
export type Result<T> = { ok: true; value: T } | { ok: false; error: string }

export const ok = <T>(value: T): Result<T> => ({ ok: true, value })
export const fail = <T = never>(error: string): Result<T> => ({ ok: false, error })
