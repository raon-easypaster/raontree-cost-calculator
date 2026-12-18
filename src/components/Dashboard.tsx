import { useMemo, useState } from 'react'
import { HELP_VIDEO_LENGTH, HELP_VIDEO_URL, MANUAL_URL } from '../lib/help'
import { useStore } from '../store'
import { MENU_CATEGORIES, TEMPERATURES } from '../lib/types'
import { computeMenu, menuMetrics, recentPriceChanges, type Channel } from '../lib/cost'
import { fmtNum, fmtPct, fmtUnitPrice, fmtWon } from '../lib/format'
import { Badge, BasisNote, Empty, SampleBadge } from './ui'
import { DiffBadge } from './MenuEditor'
import { averageMargin, breakEven, summarizeFixed } from '../lib/fixed'

export function Dashboard({ onOpenMenu }: { onOpenMenu: (id: string) => void }) {
  const { data } = useStore()
  const [channel, setChannel] = useState<Channel>(data.settings.priceChannel)
  const [cat, setCat] = useState('전체')
  const [temp, setTemp] = useState('전체')
  const [size, setSize] = useState('전체')

  const active = data.menus.filter((m) => !m.archived)
  const sizes = [...new Set(active.map((m) => m.size).filter(Boolean))]
  const rows = useMemo(
    () =>
      active.map((m) => {
        const c = computeMenu(m, data)
        return { m, c, mm: menuMetrics(m, c, channel) }
      }),
    [active, data, channel],
  )
  const filtered = rows.filter(({ m }) => (cat === '전체' || m.category === cat) && (temp === '전체' || m.temperature === temp) && (size === '전체' || m.size === size))
  const over = rows.filter((r) => r.mm.overTarget)
  const broken = rows.filter((r) => r.c.errors.length && r.m.lines.length > 0)
  const noRecipe = rows.filter((r) => r.m.lines.length === 0)
  const changes = useMemo(() => recentPriceChanges(data, 5, channel), [data, channel])
  const hasSample = data.ingredients.some((i) => i.isSample) || data.menus.some((m) => m.isSample)

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>대시보드</h1>
          <p className="sub">
            모든 금액은 <BasisNote /> 입니다. {hasSample && <><SampleBadge /> · <SampleBadge label="가상 레시피" /> 표시 항목의 재료 가격·사용량은 실제가 아닌 연습용입니다.</>}
          </p>
          <p className="sub help-line">
            처음이세요? <a href={HELP_VIDEO_URL} target="_blank" rel="noreferrer">▶ 사용법 영상 보기 ({HELP_VIDEO_LENGTH})</a> · <a href={MANUAL_URL} target="_blank" rel="noreferrer">사용설명서</a>
          </p>
        </div>
        <div className="seg" role="group" aria-label="비교 기준">
          <button type="button" className={channel === 'dineIn' ? 'on' : ''} aria-pressed={channel === 'dineIn'} onClick={() => setChannel('dineIn')}>매장</button>
          <button type="button" className={channel === 'takeout' ? 'on' : ''} aria-pressed={channel === 'takeout'} onClick={() => setChannel('takeout')}>포장</button>
        </div>
      </div>

      <div className="stats">
        <a className="stat" href="#/ingredients">
          <span>등록 재료</span>
          <strong>{data.ingredients.filter((i) => !i.archived).length}</strong>
          <small>보관 {data.ingredients.filter((i) => i.archived).length}</small>
        </a>
        <a className="stat" href="#/menus">
          <span>메뉴</span>
          <strong>{active.length}</strong>
          <small>원두 품목 {data.roastedBeans.filter((b) => !b.archived).length}</small>
        </a>
        <div className={`stat ${over.length ? 'stat-bad' : ''}`}>
          <span>목표 원가율 초과</span>
          <strong>{over.length}</strong>
          <small>{channel === 'dineIn' ? '매장' : '포장'} 기준</small>
        </div>
        <div className={`stat ${broken.length ? 'stat-warn' : ''}`}>
          <span>확인 필요</span>
          <strong>{broken.length}</strong>
          <small>계산 오류 · 레시피 미입력 {noRecipe.length}</small>
        </div>
      </div>
      {(() => {
        const fx = summarizeFixed(data.fixedCosts, data.settings.operatingDaysPerMonth, data.settings.dailyCupsEstimate)
        const avg = averageMargin(data.menus, data, channel)
        const be = avg ? breakEven(fx.monthlyTotal, avg.value, data.settings.operatingDaysPerMonth) : null
        return (
          <a className="fixed-line" href="#/fixed">
            <strong>고정비</strong> 월 {fmtWon(Math.round(fx.monthlyTotal))}
            {fx.missing.length > 0 && ` (미입력 ${fx.missing.length}개)`}
            {fx.perCup !== null && ` · 한 잔당 ${fmtWon(Math.round(fx.perCup))}`}
            {be && fx.monthlyTotal > 0 && ` · 손익분기 하루 ${fmtNum(be.daily ?? 0)}잔`} →
          </a>
        )
      })()}

      {(over.length > 0 || broken.length > 0) && (
        <div className="alert-list">
          {over.map(({ m, mm }) => (
            <button key={m.id} type="button" className="alert-item bad" onClick={() => onOpenMenu(m.id)}>
              <Badge tone="bad">목표 초과</Badge> {m.name} ({m.temperature}·{m.size}) — {m.targetBasis === 'ingredient' ? '재료' : '직접'}원가율 {fmtPct(m.targetBasis === 'ingredient' ? mm.ingredientRate : mm.directRate)} / 목표 {m.targetRate}%
            </button>
          ))}
          {broken.slice(0, 5).map(({ m, c }) => (
            <button key={m.id} type="button" className="alert-item warn" onClick={() => onOpenMenu(m.id)}>
              <Badge tone="warn">확인 필요</Badge> {m.name} ({m.temperature}) — {c.errors[0]}
            </button>
          ))}
          {broken.length > 5 && <p className="meta">확인 필요 메뉴가 {broken.length - 5}개 더 있습니다. 아래 표의 '상태'에서 확인하세요.</p>}
        </div>
      )}

      <h2>메뉴별 원가 비교</h2>
      <div className="toolbar">
        <select aria-label="메뉴 종류" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="전체">메뉴 종류 전체</option>
          {MENU_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select aria-label="핫/아이스" value={temp} onChange={(e) => setTemp(e.target.value)}>
          <option value="전체">핫·아이스 전체</option>
          {TEMPERATURES.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select aria-label="크기" value={size} onChange={(e) => setSize(e.target.value)}>
          <option value="전체">크기 전체</option>
          {sizes.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      {active.length === 0 ? (
        <Empty title="메뉴가 없습니다" action={<a className="btn btn-primary" href="#/menus">메뉴 만들러 가기</a>}>
          재료 등록 → 로스팅 등록 → 메뉴 레시피 연결 순서로 진행하세요.
        </Empty>
      ) : filtered.length === 0 ? (
        <Empty title="조건에 맞는 메뉴가 없습니다">필터를 바꿔 보세요.</Empty>
      ) : (
        <div className="table-scroll">
          <table className="table compare">
            <thead>
              <tr>
                <th>메뉴</th>
                <th className="num">판매가</th>
                <th className="num">재료비</th>
                <th className="num">포장비</th>
                <th className="num">직접원가</th>
                <th className="num">재료 원가율</th>
                <th className="num">직접원가율</th>
                <th className="num">차감 후</th>
                <th>상태</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(({ m, c, mm }) => (
                <tr key={m.id} className={mm.overTarget ? 'row-bad' : ''}>
                  <td>
                    <button type="button" className="btn-link" onClick={() => onOpenMenu(m.id)}>{m.name}</button>
                    <div className="meta">{m.temperature} · {m.size} {m.isSample && <SampleBadge label="가상 레시피" />}</div>
                  </td>
                  <td className="num">{fmtWon(m.price)}</td>
                  <td className="num">{fmtWon(mm.ingredientCost)}</td>
                  <td className="num">{fmtWon(mm.packCost)}</td>
                  <td className="num">{fmtWon(mm.directCost)}</td>
                  <td className="num">{fmtPct(mm.ingredientRate)}</td>
                  <td className="num">{fmtPct(mm.directRate)}</td>
                  <td className="num">{fmtWon(mm.margin)}</td>
                  <td>
                    {m.lines.length === 0 ? <Badge tone="info">레시피 입력 필요</Badge> : c.errors.length ? <Badge tone="warn">확인 필요</Badge> : mm.overTarget === null ? <Badge tone="muted">계산 불가</Badge> : mm.overTarget ? <Badge tone="bad">목표 초과</Badge> : <Badge tone="ok">목표 이내</Badge>}
                    <div className="meta">목표 {m.targetRate}% ({m.targetBasis === 'ingredient' ? '재료비' : '직접원가'})</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2>최근 재료 가격 변경</h2>
      {changes.length === 0 ? (
        <Empty title="아직 가격 변경 기록이 없습니다">재료 관리에서 '수정·가격 변경'으로 새 구매가를 기록하면 여기서 영향받는 메뉴를 보여 줍니다.</Empty>
      ) : (
        <ul className="cards">
          {changes.map((ch) => {
            const pct = ch.beforeCost && ch.afterCost !== null ? ((ch.afterCost - ch.beforeCost) / ch.beforeCost) * 100 : null
            return (
              <li key={ch.record.id} className="card">
                <div className="card-top">
                  <div>
                    <h3>{ch.ingredient.name}</h3>
                    <div className="meta">
                      {ch.record.date} · {fmtWon(ch.previous.amount)}/{fmtNum(ch.previous.quantity)}{ch.previous.unit} → {fmtWon(ch.record.amount)}/{fmtNum(ch.record.quantity)}{ch.record.unit}
                      {ch.record.note && ` · ${ch.record.note}`}
                    </div>
                  </div>
                  <div className="price-big">
                    {fmtUnitPrice(ch.afterCost, ch.base)}
                    <small>
                      이전 {fmtUnitPrice(ch.beforeCost, ch.base)} {pct !== null && `(${pct > 0 ? '+' : ''}${pct.toFixed(1)}%)`}
                    </small>
                  </div>
                </div>
                {ch.affected.length === 0 ? (
                  <p className="meta">영향받는 메뉴 없음</p>
                ) : (
                  <ul className="impact">
                    {ch.affected.map((a) => (
                      <li key={a.menu.id}>
                        <button type="button" className="btn-link" onClick={() => onOpenMenu(a.menu.id)}>{a.menu.name} ({a.menu.temperature})</button>{' '}
                        <span className="meta">직접원가 {fmtWon(a.before)} → {fmtWon(a.after)}</span>{' '}
                        {a.before !== null && a.after !== null && <DiffBadge diff={a.after - a.before} />}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
