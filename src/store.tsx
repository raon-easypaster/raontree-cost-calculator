// 브라우저 저장(localStorage)과 앱 전체 데이터 상태
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { AppData } from './lib/types'
import { createSampleData } from './lib/sample'
import { parseBackup, makeBackup } from './lib/backup'

const KEY = 'raontree-cost-calculator:data'

interface LoadState {
  data: AppData
  warning: string | null
}

function load(): LoadState {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(KEY)
  } catch {
    return { data: createSampleData(), warning: '이 브라우저는 저장소를 쓸 수 없어 새로고침하면 입력 내용이 사라집니다.' }
  }
  if (!raw) return { data: createSampleData(), warning: null }
  // 저장된 데이터도 복원 파일과 같은 검사를 거친다.
  const r = parseBackup(raw)
  if (r.ok) return { data: r.data, warning: null }
  // 손상된 데이터는 지우지 않고 따로 보관해 둔다.
  const keep = `${KEY}:damaged:${Date.now()}`
  try {
    localStorage.setItem(keep, raw)
  } catch {
    /* 저장 공간 부족 등 */
  }
  return {
    data: createSampleData(),
    warning: `저장된 데이터를 읽지 못해 가상 예시 데이터로 시작했습니다. 원래 데이터는 브라우저에 '${keep}' 이름으로 따로 보관했습니다. (${r.errors[0]})`,
  }
}

interface Store {
  data: AppData
  update: (fn: (d: AppData) => AppData) => void
  replaceAll: (d: AppData) => void
  warning: string | null
  saveError: string | null
  dismissWarning: () => void
}

const Ctx = createContext<Store | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [initial] = useState<LoadState>(load)
  const [data, setData] = useState<AppData>(initial.data)
  const [warning, setWarning] = useState<string | null>(initial.warning)
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    // 브라우저 저장소(외부 시스템)와 동기화. 실패하면 화면에 알린다.
    try {
      localStorage.setItem(KEY, JSON.stringify(makeBackup(data)))
      setSaveError((e) => (e === null ? e : null))
    } catch {
      setSaveError('브라우저에 저장하지 못했습니다. 저장 공간을 확인하고, 설정·백업에서 JSON 백업을 내려받아 두세요.')
    }
  }, [data])

  const update = useCallback((fn: (d: AppData) => AppData) => {
    setData((d) => ({ ...fn(d), updatedAt: new Date().toISOString() }))
  }, [])
  const replaceAll = useCallback((d: AppData) => setData(d), [])

  const value = useMemo(
    () => ({ data, update, replaceAll, warning, saveError, dismissWarning: () => setWarning(null) }),
    [data, update, replaceAll, warning, saveError],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('StoreProvider 밖에서 사용됨')
  return s
}
