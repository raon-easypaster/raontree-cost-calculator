import { useState } from 'react'
import { useStore } from '../store'
import logoUrl from '../assets/logo.svg?inline'
import { computeMenu, menuMetrics, targetPrice } from '../lib/cost'
import { fmtDateTime, fmtNum, fmtPct, fmtUnitPrice, fmtWon } from '../lib/format'
import { Empty } from './ui'

export function PrintRecipe({ menuId }: { menuId: string }) {
  const { data } = useStore()
  const [printedAt] = useState(() => new Date().toISOString())
  const m = data.menus.find((x) => x.id === menuId)
  if (!m) return <Empty title="메뉴를 찾을 수 없습니다" action={<a className="btn" href="#/menus">메뉴 목록</a>} />
  const c = computeMenu(m, data)
  const dine = menuMetrics(m, c, 'dineIn')
  const take = menuMetrics(m, c, 'takeout')
  const tp = targetPrice(m.targetBasis === 'ingredient' ? take.ingredientCost : take.directCost, m.targetRate)
  const packRows = (evals: typeof c.packTakeout) =>
    evals.map((e) =>
      e.result.ok ? (
        <tr key={e.id}><td>{e.result.value.name}</td><td className="num">{fmtNum(e.result.value.quantity)}{e.result.value.unit}</td><td className="num">{fmtWon(e.result.value.cost, 2)}</td></tr>
      ) : (
        <tr key={e.id}><td colSpan={3}>⚠ {e.result.error}</td></tr>
      ),
    )
  return (
    <section className="print-page">
      <div className="no-print print-actions">
        <a className="btn" href={`#/menus/${m.id}`}>← 레시피로</a>
        <button type="button" className="btn btn-primary" onClick={() => window.print()}>인쇄하기</button>
      </div>
      <header>
        <img className="print-logo" src={logoUrl} alt="라온트리 로고" />
        <p className="meta">{data.settings.store.name || '레시피 카드'} · 레시피 카드 {m.isSample && '· 가상 레시피 (사용량·재료 가격은 실제 아님)'}</p>
        <h1>{m.name}</h1>
        <p>{m.category} · {m.temperature} · {m.size} · 판매가 {fmtWon(m.price)} · 결제금액 기준</p>
        <p className="meta">한 배치 완성 수량 {fmtNum(m.batchYield)} · 출력 {fmtDateTime(printedAt)}</p>
      </header>
      {c.errors.length > 0 && <p className="error-text">⚠ 확인 필요: {c.errors.join(' / ')}</p>}
      <h2>레시피 (한 배치 기준)</h2>
      <table className="table">
        <thead><tr><th>재료</th><th className="num">사용량</th><th className="num">단가</th><th className="num">비용</th></tr></thead>
        <tbody>
          {c.lines.map((e) =>
            e.result.ok ? (
              <tr key={e.id}>
                <td>{e.result.value.name}{e.result.value.usablePct !== undefined && e.result.value.usablePct !== 100 ? ` (사용 가능 ${e.result.value.usablePct}%)` : ''}</td>
                <td className="num">{fmtNum(e.result.value.quantity)}{e.result.value.unit}</td>
                <td className="num">{fmtUnitPrice(e.result.value.costPerBase, e.result.value.baseUnit)}</td>
                <td className="num">{fmtWon(e.result.value.cost, 2)}</td>
              </tr>
            ) : (
              <tr key={e.id}><td colSpan={4}>⚠ {e.result.error}</td></tr>
            ),
          )}
        </tbody>
      </table>
      <div className="print-cols">
        <div>
          <h2>매장 포장 구성</h2>
          <table className="table compact"><tbody>{packRows(c.packDineIn)}</tbody></table>
          {c.packDineIn.length === 0 && <p className="meta">없음</p>}
        </div>
        <div>
          <h2>포장(테이크아웃) 구성</h2>
          <table className="table compact"><tbody>{packRows(c.packTakeout)}</tbody></table>
          {c.packTakeout.length === 0 && <p className="meta">없음</p>}
        </div>
      </div>
      <h2>원가 요약 (한 잔)</h2>
      <table className="table compact">
        <thead><tr><th></th><th className="num">매장</th><th className="num">포장</th></tr></thead>
        <tbody>
          <tr><th>재료비</th><td className="num">{fmtWon(dine.ingredientCost, 2)}</td><td className="num">{fmtWon(take.ingredientCost, 2)}</td></tr>
          <tr><th>포장비</th><td className="num">{fmtWon(dine.packCost, 2)}</td><td className="num">{fmtWon(take.packCost, 2)}</td></tr>
          <tr><th>직접원가</th><td className="num">{fmtWon(dine.directCost, 2)}</td><td className="num">{fmtWon(take.directCost, 2)}</td></tr>
          <tr><th>직접원가율</th><td className="num">{fmtPct(dine.directRate)}</td><td className="num">{fmtPct(take.directRate)}</td></tr>
        </tbody>
      </table>
      <p className="meta">
        목표 원가율 {m.targetRate}% ({m.targetBasis === 'ingredient' ? '재료비' : '직접원가'} 기준) · 포장 기준 목표 판매가 {tp ? `${fmtWon(tp.exact, 2)} (100원 올림 ${fmtWon(tp.rounded)})` : '계산 불가'}
      </p>
      {m.memo && <p>메모: {m.memo}</p>}
      {(data.settings.store.address || data.settings.store.phone) && (
        <p className="meta print-store">{[data.settings.store.name, data.settings.store.address, data.settings.store.phone].filter(Boolean).join(' · ')}</p>
      )}
    </section>
  )
}
