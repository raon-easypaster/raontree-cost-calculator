import { useState } from 'react'
import { useStore } from '../store'
import { MENU_CATEGORIES, TEMPERATURES, type Menu, type SourceRef } from '../lib/types'
import { computeMenu, menuMetrics, sourceName } from '../lib/cost'
import { fmtPct, fmtWon, parseNumber } from '../lib/format'
import { makeVariant, type VariantOp } from '../lib/menuOps'
import { Badge, BasisNote, Confirm, Empty, Modal, SampleBadge, SelectInput, TextInput } from './ui'

function VariantForm({ menu, onClose, onCreated }: { menu: Menu; onClose: () => void; onCreated: (id: string) => void }) {
  const { data, update } = useStore()
  const beanOpts = [
    ...data.roastedBeans.filter((b) => !b.archived).map((b) => ({ value: `roasted:${b.id}`, label: `[원두] ${b.name}` })),
    ...data.blends.filter((b) => !b.archived).map((b) => ({ value: `blend:${b.id}`, label: `[원두 혼합] ${b.name}` })),
    ...data.ingredients.filter((i) => !i.archived && i.category !== '포장재' && i.category !== '생두').map((i) => ({ value: `ingredient:${i.id}`, label: `[${i.category}] ${i.name}` })),
  ]
  const usedOpts = [...new Set(menu.lines.map((l) => `${l.source.type}:${l.source.id}`))].map((v) => {
    const [type, id] = [v.slice(0, v.indexOf(':')), v.slice(v.indexOf(':') + 1)]
    return { value: v, label: sourceName({ type: type as SourceRef['type'], id }, data) }
  })
  const firstBean = menu.lines.find((l) => l.source.type !== 'ingredient')
  const [kind, setKind] = useState<VariantOp['kind']>('addShot')
  const [shotSource, setShotSource] = useState(firstBean ? `${firstBean.source.type}:${firstBean.source.id}` : beanOpts[0]?.value ?? '')
  const [grams, setGrams] = useState('10')
  const [from, setFrom] = useState(usedOpts[0]?.value ?? '')
  const [to, setTo] = useState(beanOpts.find((o) => o.value !== usedOpts[0]?.value)?.value ?? '')
  const [label, setLabel] = useState('디카페인')
  const [priceAdd, setPriceAdd] = useState('500')
  const dec = (v: string): SourceRef => ({ type: v.slice(0, v.indexOf(':')) as SourceRef['type'], id: v.slice(v.indexOf(':') + 1) })
  const g = parseNumber(grams)
  const pa = parseNumber(priceAdd)
  const gErr = 'error' in g ? g.error : g.value <= 0 ? '0보다 커야 합니다.' : null
  const paErr = 'error' in pa ? pa.error : null
  const labelErr = kind === 'swapSource' && !label.trim() ? '변형 이름을 입력하세요.' : null
  const sameErr = kind === 'swapSource' && from === to ? '바꿀 재료가 같습니다.' : null

  const create = () => {
    let op: VariantOp
    if (kind === 'copy') op = { kind: 'copy' }
    else if (kind === 'addShot') {
      if (gErr || paErr) return
      op = { kind: 'addShot', source: dec(shotSource), grams: (g as { value: number }).value, priceAdd: (pa as { value: number }).value }
    } else {
      if (paErr || labelErr || sameErr) return
      op = { kind: 'swapSource', from: dec(from), to: dec(to), label: label.trim(), priceAdd: (pa as { value: number }).value }
    }
    const v = makeVariant(menu, op)
    update((d) => ({ ...d, menus: [...d.menus, v] }))
    onCreated(v.id)
  }

  return (
    <div className="form">
      <SelectInput
        label="만들 방식"
        value={kind}
        onChange={setKind}
        options={[{ value: 'addShot', label: '샷 추가 변형' }, { value: 'swapSource', label: '재료 바꾸기 변형 (디카페인·오트밀크 등)' }, { value: 'copy', label: '레시피 그대로 복제' }] as const}
      />
      {kind === 'addShot' && (
        <div className="grid-2">
          <SelectInput label="추가할 원두" value={shotSource} onChange={setShotSource} options={beanOpts} />
          <TextInput label="한 잔당 추가량" suffix="g" inputMode="decimal" value={grams} onChange={setGrams} error={gErr} />
        </div>
      )}
      {kind === 'swapSource' && (
        <div className="grid-2">
          <SelectInput label="바꿀 재료" value={from} onChange={setFrom} options={usedOpts} />
          <SelectInput label="새 재료" value={to} onChange={setTo} options={beanOpts} error={sameErr} />
          <TextInput label="변형 이름" value={label} onChange={setLabel} error={labelErr} />
        </div>
      )}
      {kind !== 'copy' && <TextInput label="판매가 추가 금액" suffix="원" inputMode="decimal" value={priceAdd} onChange={setPriceAdd} error={paErr} hint={`새 판매가: ${'value' in pa ? fmtWon(menu.price + pa.value) : '-'}`} />}
      <p className="hint">변형 메뉴는 원래 메뉴와 연결되어 표시되며, 만든 뒤 자유롭게 수정할 수 있습니다.</p>
      <div className="form-actions">
        <button type="button" className="btn" onClick={onClose}>취소</button>
        <button type="button" className="btn btn-primary" onClick={create}>만들기</button>
      </div>
    </div>
  )
}

export function Menus({ onOpen }: { onOpen: (id: string | 'new') => void }) {
  const { data, update } = useStore()
  const [cat, setCat] = useState<string>('전체')
  const [temp, setTemp] = useState<string>('전체')
  const [showArchived, setShowArchived] = useState(false)
  const [variantOf, setVariantOf] = useState<Menu | null>(null)
  const [deleting, setDeleting] = useState<Menu | null>(null)
  const channel = data.settings.priceChannel

  const list = data.menus.filter((m) => (showArchived ? m.archived : !m.archived) && (cat === '전체' || m.category === cat) && (temp === '전체' || m.temperature === temp))

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>메뉴·레시피</h1>
          <p className="sub">
            {channel === 'dineIn' ? '매장' : '포장'} 구성 기준으로 보여 줍니다(설정에서 변경). <BasisNote />
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => onOpen('new')}>+ 새 메뉴</button>
      </div>
      <div className="toolbar">
        <select aria-label="메뉴 분류" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="전체">전체 분류</option>
          {MENU_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select aria-label="핫/아이스" value={temp} onChange={(e) => setTemp(e.target.value)}>
          <option value="전체">핫·아이스 전체</option>
          {TEMPERATURES.map((c) => <option key={c}>{c}</option>)}
        </select>
        <label className="check">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> 보관한 메뉴 보기
        </label>
      </div>
      {list.length === 0 ? (
        <Empty
          title={data.menus.length === 0 ? '아직 메뉴가 없습니다' : '조건에 맞는 메뉴가 없습니다'}
          action={<button type="button" className="btn btn-primary" onClick={() => onOpen('new')}>새 메뉴 만들기</button>}
        >
          {data.menus.length === 0 ? '재료와 원두를 먼저 등록한 뒤 메뉴를 만들고 레시피를 연결하세요.' : '필터를 바꿔 보세요.'}
        </Empty>
      ) : (
        <ul className="cards">
          {list.map((m) => {
            const c = computeMenu(m, data)
            const mm = menuMetrics(m, c, channel)
            const base = m.baseMenuId ? data.menus.find((x) => x.id === m.baseMenuId) : undefined
            const rate = m.targetBasis === 'ingredient' ? mm.ingredientRate : mm.directRate
            return (
              <li key={m.id} className="card">
                <div className="card-top">
                  <div>
                    <h3>
                      <button type="button" className="btn-link title-link" onClick={() => onOpen(m.id)}>{m.name}</button>
                    </h3>
                    <div className="meta">
                      {m.category} · {m.temperature} · {m.size} {m.isSample && <SampleBadge label="가상 레시피" />} {base && <Badge tone="info">변형: {base.name}</Badge>} {m.archived && <Badge tone="muted">보관됨</Badge>}
                    </div>
                  </div>
                  <div className="price-big">
                    {fmtWon(m.price)}
                    <small>판매가</small>
                  </div>
                </div>
                {m.lines.length === 0 ? (
                  <p className="meta"><Badge tone="info">레시피 입력 필요</Badge> 레시피 열기에서 재료와 사용량을 넣으면 원가가 계산됩니다.</p>
                ) : c.errors.length ? (
                  <p className="error-text"><Badge tone="bad">확인 필요</Badge> {c.errors[0]}</p>
                ) : (
                  <div className="metric-row">
                    <span>재료비 <b>{fmtWon(mm.ingredientCost)}</b></span>
                    <span>포장비 <b>{fmtWon(mm.packCost)}</b></span>
                    <span>직접원가 <b>{fmtWon(mm.directCost)}</b></span>
                    <span>
                      {m.targetBasis === 'ingredient' ? '재료' : '직접'}원가율 <b>{fmtPct(rate)}</b>{' '}
                      {mm.overTarget === null ? <Badge tone="muted">계산 불가</Badge> : mm.overTarget ? <Badge tone="bad">목표 {m.targetRate}% 초과</Badge> : <Badge tone="ok">목표 이내</Badge>}
                    </span>
                  </div>
                )}
                <div className="card-actions">
                  <button type="button" className="btn btn-small" onClick={() => onOpen(m.id)}>레시피 열기</button>
                  <button type="button" className="btn btn-small" onClick={() => setVariantOf(m)}>복제·변형</button>
                  <a className="btn btn-small" href={`#/print/${m.id}`}>인쇄</a>
                  <button type="button" className="btn btn-small" onClick={() => update((d) => ({ ...d, menus: d.menus.map((x) => (x.id === m.id ? { ...x, archived: !x.archived } : x)) }))}>
                    {m.archived ? '다시 사용' : '보관'}
                  </button>
                  <button type="button" className="btn btn-small btn-ghost-danger" onClick={() => setDeleting(m)}>삭제</button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      <Modal open={!!variantOf} title={`복제·변형: ${variantOf?.name ?? ''}`} onClose={() => setVariantOf(null)}>
        {variantOf && <VariantForm menu={variantOf} onClose={() => setVariantOf(null)} onCreated={(id) => { setVariantOf(null); onOpen(id) }} />}
      </Modal>
      <Confirm
        open={!!deleting}
        title="메뉴 삭제"
        danger
        confirmLabel="삭제"
        message={
          deleting && (
            <>
              <p><strong>{deleting.name} ({deleting.temperature})</strong> 메뉴와 원가 스냅샷 {data.snapshots.filter((s) => s.menuId === deleting.id).length}건을 삭제합니다. 되돌릴 수 없습니다.</p>
              {data.menus.some((x) => x.baseMenuId === deleting.id) && <p className="meta">이 메뉴에서 만든 변형 메뉴는 남고, 원래 메뉴 연결만 사라집니다.</p>}
              <p className="meta">잠시 판매하지 않는 메뉴라면 '보관'을 쓰세요.</p>
            </>
          )
        }
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const id = deleting!.id
          update((d) => ({
            ...d,
            menus: d.menus.filter((x) => x.id !== id).map((x) => (x.baseMenuId === id ? { ...x, baseMenuId: undefined } : x)),
            snapshots: d.snapshots.filter((s) => s.menuId !== id),
          }))
          setDeleting(null)
        }}
      />
    </section>
  )
}
