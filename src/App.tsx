import { useEffect, useState } from 'react'
import { StoreProvider, useStore } from './store'
import { Dashboard } from './components/Dashboard'
import { Ingredients } from './components/Ingredients'
import { Roasting } from './components/Roasting'
import { Menus } from './components/Menus'
import { MenuEditor } from './components/MenuEditor'
import { Settings } from './components/Settings'
import { PrintRecipe } from './components/PrintRecipe'
import { Prices } from './components/Prices'
import { FixedCosts } from './components/FixedCosts'
import logoUrl from './assets/logo.svg?inline'
import { UpdateNotice } from './components/UpdateNotice'

const NAV = [
  { path: 'dashboard', label: '대시보드', icon: '▦' },
  { path: 'ingredients', label: '재료', icon: '◫' },
  { path: 'roasting', label: '로스팅', icon: '◉' },
  { path: 'menus', label: '메뉴', icon: '☕' },
  { path: 'prices', label: '가격 입력', icon: '₩' },
  { path: 'fixed', label: '고정비', icon: '▤' },
  { path: 'settings', label: '설정·백업', icon: '⚙' },
] as const

function useHash(): [string[], (p: string) => void] {
  const read = () => (window.location.hash.replace(/^#\/?/, '') || 'dashboard').split('/')
  const [parts, setParts] = useState(read)
  useEffect(() => {
    const on = () => {
      setParts(read())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return [parts, (p) => (window.location.hash = `/${p}`)]
}

function Shell() {
  const [[page, param], go] = useHash()
  const { data, warning, saveError, dismissWarning } = useStore()
  const store = data.settings.store

  let body
  if (page === 'ingredients') body = <Ingredients />
  else if (page === 'roasting') body = <Roasting />
  else if (page === 'menus' && param) body = <MenuEditor key={param} menuId={param} onDone={() => go('menus')} />
  else if (page === 'menus') body = <Menus onOpen={(id) => go(`menus/${id}`)} />
  else if (page === 'settings') body = <Settings />
  else if (page === 'prices') body = <Prices />
  else if (page === 'fixed') body = <FixedCosts />
  else if (page === 'print' && param) body = <PrintRecipe menuId={param} />
  else body = <Dashboard onOpenMenu={(id) => go(`menus/${id}`)} />

  return (
    <div className="app">
      <header className="topbar no-print">
        <a href="#/dashboard" className="brand">
          <img className="logo" src={logoUrl} alt="" width="34" height="32" />
          <span>
            라온트리 <b>원가 계산기</b>
          </span>
        </a>
        <UpdateNotice busy={(page === 'menus' && !!param) || page === 'print'} />
        <nav className="nav" aria-label="주 메뉴">
          {NAV.map((n) => (
            <a key={n.path} href={`#/${n.path}`} className={page === n.path || (page === 'print' && n.path === 'menus') ? 'active' : ''} aria-current={page === n.path ? 'page' : undefined}>
              <span className="nav-icon" aria-hidden="true">{n.icon}</span>
              <span>{n.label}</span>
            </a>
          ))}
        </nav>
      </header>
      <main className="main">
        {warning && (
          <div className="banner warn" role="alert">
            ⚠ {warning} <button type="button" className="btn btn-small" onClick={dismissWarning}>확인</button>
          </div>
        )}
        {saveError && <div className="banner bad" role="alert">⚠ {saveError}</div>}
        {body}
      </main>
      <footer className="foot no-print">
        {(store.name || store.address || store.phone) && (
          <span className="store-line">
            {[store.name, store.address, store.phone && <a key="tel" href={`tel:${store.phone.replace(/[^0-9+]/g, '')}`}>{store.phone}</a>].filter(Boolean).map((x, i) => (
              <span key={i}>{i > 0 && ' · '}{x}</span>
            ))}
          </span>
        )}
        결제금액 기준 계산 · 데이터는 이 브라우저에만 저장됩니다 · 세무 신고용 아님
      </footer>
    </div>
  )
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  )
}
