import { useState } from 'react'
import { useStore } from '../store'
import type { Blend, BlendComponent, RoastBatch, RoastedBean, SourceRef } from '../lib/types'
import { blendCost, computeRoast, findBlendCycle, latestBatch, menusUsingSource, roastedBeanCost, sourceName, sourceUsage, validateBlend } from '../lib/cost'
import { fmtNum, fmtPct, fmtUnitPrice, fmtWon, newId, parseNumber, todayStr } from '../lib/format'
import { BeanPricing } from './BeanPricing'
import { Badge, BasisNote, Confirm, Empty, Modal, SampleBadge, SelectInput, TextInput } from './ui'

// ───────────── 로스팅 배치 등록 ─────────────

interface InputRow {
  key: string
  ingredientId: string
  weight: string
}

function BatchForm({ onClose }: { onClose: () => void }) {
  const { data, update } = useStore()
  const greens = data.ingredients.filter((i) => i.category === '생두' && !i.archived)
  const beans = data.roastedBeans.filter((b) => !b.archived)
  const [beanId, setBeanId] = useState<string>(beans[0]?.id ?? '__new')
  const [newBeanName, setNewBeanName] = useState('')
  const [date, setDate] = useState(todayStr())
  const [rows, setRows] = useState<InputRow[]>([{ key: newId('r'), ingredientId: greens[0]?.id ?? '', weight: '' }])
  const [output, setOutput] = useState('')
  const [extra, setExtra] = useState('0')
  const [extraNote, setExtraNote] = useState('')
  const [tried, setTried] = useState(false)

  const errors: Record<string, string> = {}
  const parsedRows = rows.map((r) => {
    const p = parseNumber(r.weight)
    if ('error' in p) errors[`w_${r.key}`] = p.error
    else if (p.value <= 0) errors[`w_${r.key}`] = '투입 중량은 0g보다 커야 합니다.'
    if (!r.ingredientId) errors[`i_${r.key}`] = '생두를 선택하세요.'
    return { ingredientId: r.ingredientId, weightG: 'value' in p ? p.value : NaN }
  })
  const dupe = new Set(rows.map((r) => r.ingredientId)).size !== rows.length
  if (dupe) errors.dupe = '같은 생두가 두 번 들어 있습니다. 한 줄로 합쳐 입력하세요.'
  const out = parseNumber(output)
  if ('error' in out) errors.output = out.error
  else if (out.value <= 0) errors.output = '배출 중량은 0g보다 커야 합니다.'
  const ex = parseNumber(extra)
  if ('error' in ex) errors.extra = ex.error
  else if (ex.value < 0) errors.extra = '추가비용은 0원 이상이어야 합니다.'
  if (beanId === '__new' && !newBeanName.trim()) errors.bean = '새 원두 품목 이름을 입력하세요.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) errors.date = '로스팅 날짜를 선택하세요.'

  const fieldErrorsFree = Object.keys(errors).length === 0
  const result = fieldErrorsFree ? computeRoast(parsedRows, (out as { value: number }).value, (ex as { value: number }).value, data.ingredients) : null
  const totalIn = parsedRows.reduce((s, r) => s + (Number.isFinite(r.weightG) ? r.weightG : 0), 0)
  const outputOverInput = 'value' in out && totalIn > 0 && out.value > totalIn
  const show = (k: string) => (tried ? errors[k] : undefined)

  const save = () => {
    setTried(true)
    if (!result?.ok) return
    const now = new Date().toISOString()
    update((d) => {
      let bid = beanId
      let roastedBeans = d.roastedBeans
      if (beanId === '__new') {
        const bean: RoastedBean = { id: newId('bean'), name: newBeanName.trim(), note: '', archived: false, createdAt: now }
        bid = bean.id
        roastedBeans = [...roastedBeans, bean]
      }
      const batch: RoastBatch = {
        id: newId('batch'),
        roastedBeanId: bid,
        date,
        inputs: parsedRows,
        outputWeightG: (out as { value: number }).value,
        extraCost: (ex as { value: number }).value,
        extraCostNote: extraNote.trim(),
        snapshot: result.value,
        createdAt: now,
      }
      return { ...d, roastedBeans, roastBatches: [...d.roastBatches, batch] }
    })
    onClose()
  }

  if (greens.length === 0) {
    return <Empty title="생두가 없습니다">재료 관리에서 분류를 '생두'로, 구매단위를 kg 또는 g로 재료를 먼저 등록하세요.</Empty>
  }

  return (
    <div className="form">
      <div className="grid-2">
        <SelectInput
          label="원두 품목 (생산되는 원두)"
          value={beanId}
          onChange={setBeanId}
          options={[...beans.map((b) => ({ value: b.id, label: b.name })), { value: '__new', label: '+ 새 원두 품목 만들기' }]}
        />
        {beanId === '__new' && <TextInput label="새 원두 품목 이름" required value={newBeanName} onChange={setNewBeanName} error={show('bean')} />}
        <TextInput label="로스팅 날짜" type="date" value={date} onChange={setDate} error={show('date')} />
      </div>
      <fieldset>
        <legend>투입 생두 {rows.length > 1 && <Badge tone="info">생두 혼합 후 로스팅</Badge>}</legend>
        {rows.map((r, idx) => (
          <div key={r.key} className="row-line">
            <SelectInput
              label={`생두 ${idx + 1}`}
              value={r.ingredientId}
              onChange={(v) => setRows((rs) => rs.map((x) => (x.key === r.key ? { ...x, ingredientId: v } : x)))}
              options={greens.map((g) => ({ value: g.id, label: g.name }))}
              error={show(`i_${r.key}`)}
            />
            <TextInput
              label="투입 중량"
              suffix="g"
              inputMode="decimal"
              value={r.weight}
              onChange={(v) => setRows((rs) => rs.map((x) => (x.key === r.key ? { ...x, weight: v } : x)))}
              error={(tried || r.weight) ? errors[`w_${r.key}`] : undefined}
            />
            {rows.length > 1 && (
              <button type="button" className="btn btn-small btn-ghost-danger row-remove" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} aria-label={`생두 ${idx + 1} 빼기`}>
                빼기
              </button>
            )}
          </div>
        ))}
        {errors.dupe && <p className="error-text">⚠ {errors.dupe}</p>}
        <button type="button" className="btn btn-small" onClick={() => setRows((rs) => [...rs, { key: newId('r'), ingredientId: greens.find((g) => !rs.some((x) => x.ingredientId === g.id))?.id ?? greens[0].id, weight: '' }])}>
          + 생두 추가 (생두 혼합 후 로스팅)
        </button>
      </fieldset>
      <div className="grid-2">
        <TextInput
          label="배출 중량"
          required
          suffix="g"
          inputMode="decimal"
          value={output}
          onChange={setOutput}
          error={outputOverInput ? `배출 중량(${fmtNum((out as { value: number }).value)}g)이 투입 중량 합계(${fmtNum(totalIn)}g)보다 큽니다. 계량값을 확인하세요.` : tried || output ? errors.output : undefined}
        />
        <TextInput label="배치 추가비용" suffix="원" inputMode="decimal" value={extra} onChange={setExtra} error={tried || extra ? errors.extra : undefined} hint="가스·전기·인건비 일부 등 이 배치에만 드는 비용" />
      </div>
      <TextInput label="추가비용 메모" value={extraNote} onChange={setExtraNote} placeholder="예: 가스비" />
      <div className="calc-box" aria-live="polite">
        {result?.ok ? (
          <>
            <div><span>로스팅 감량률</span><strong>{fmtPct(result.value.lossRate * 100)}</strong></div>
            <div><span>생두 사용 비용</span><strong>{fmtWon(result.value.greenCost, 2)}</strong></div>
            <div><span>배치 총원가</span><strong>{fmtWon(result.value.totalCost, 2)}</strong></div>
            <div><span>원두 1g당</span><strong>{fmtUnitPrice(result.value.costPerG, 'g')}</strong></div>
            <div><span>원두 1kg당</span><strong>{fmtWon(result.value.costPerG * 1000)}</strong></div>
          </>
        ) : (
          <div><span>계산 결과</span><strong className="error-text">{result && !result.ok ? `⚠ ${result.error}` : '입력을 마치면 바로 계산됩니다.'}</strong></div>
        )}
      </div>
      <p className="hint">원두 단가 = 배치 총원가 ÷ 배출 중량. 로스팅 감량은 여기서 한 번만 반영되며, 그라인더 퍼지·세팅 손실은 메뉴 레시피의 '사용 가능 비율'에서 따로 적용합니다.</p>
      <div className="form-actions">
        <button type="button" className="btn" onClick={onClose}>취소</button>
        <button type="button" className="btn btn-primary" onClick={save}>배치 저장</button>
      </div>
    </div>
  )
}

// ───────────── 원두 혼합 ─────────────

interface CompRow {
  key: string
  source: string // "roasted:id" / "blend:id"
  amount: string
}

const encode = (s: SourceRef) => `${s.type}:${s.id}`
const decode = (v: string): SourceRef => {
  const [type, ...rest] = v.split(':')
  return { type: type as SourceRef['type'], id: rest.join(':') }
}

function BlendForm({ blend, onClose }: { blend?: Blend; onClose: () => void }) {
  const { data, update } = useStore()
  const selfId = blend?.id ?? '__draft'
  const options = [
    ...data.roastedBeans.filter((b) => !b.archived || blend?.components.some((c) => c.source.id === b.id)).map((b) => ({ value: `roasted:${b.id}`, label: `원두 · ${b.name}` })),
    ...data.blends.filter((b) => b.id !== selfId && (!b.archived || blend?.components.some((c) => c.source.id === b.id))).map((b) => ({ value: `blend:${b.id}`, label: `원두 혼합 · ${b.name}` })),
  ]
  const [name, setName] = useState(blend?.name ?? '')
  const [mode, setMode] = useState<Blend['mode']>(blend?.mode ?? 'ratio')
  const [note, setNote] = useState(blend?.note ?? '')
  const [rows, setRows] = useState<CompRow[]>(
    blend?.components.map((c) => ({ key: newId('c'), source: encode(c.source), amount: String(c.amount) })) ?? [
      { key: newId('c'), source: options[0]?.value ?? '', amount: '' },
      { key: newId('c'), source: options[1]?.value ?? options[0]?.value ?? '', amount: '' },
    ],
  )
  const [tried, setTried] = useState(false)
  const errors: Record<string, string> = {}
  if (!name.trim()) errors.name = '이름을 입력하세요.'
  const comps: BlendComponent[] = rows.map((r) => {
    const p = parseNumber(r.amount)
    if ('error' in p) errors[r.key] = p.error
    else if (p.value <= 0) errors[r.key] = mode === 'ratio' ? '비율은 0%보다 커야 합니다.' : '중량은 0g보다 커야 합니다.'
    return { source: decode(r.source), amount: 'value' in p ? p.value : NaN }
  })
  if (new Set(rows.map((r) => r.source)).size !== rows.length) errors.dupe = '같은 원두가 두 번 들어 있습니다.'
  const candidate: Blend = { id: selfId, name: name.trim() || '(이름 없음)', mode, components: comps, note, archived: false, createdAt: '' }
  const others = data.blends.filter((b) => b.id !== selfId)
  const cycle = findBlendCycle(selfId, [...others, candidate])
  const structural = Object.keys(errors).length ? null : validateBlend(candidate)
  const preview = !Object.keys(errors).length && !structural && !cycle ? blendCost(selfId, { ...data, blends: [...others, candidate] }) : null
  const total = comps.reduce((s, c) => s + (Number.isFinite(c.amount) ? c.amount : 0), 0)

  const save = () => {
    setTried(true)
    if (!preview?.ok) return
    const now = new Date().toISOString()
    update((d) => {
      if (blend) return { ...d, blends: d.blends.map((b) => (b.id === blend.id ? { ...b, name: name.trim(), mode, components: comps, note, isSample: false } : b)) }
      return { ...d, blends: [...d.blends, { id: newId('blend'), name: name.trim(), mode, components: comps, note, archived: false, createdAt: now }] }
    })
    onClose()
  }

  if (data.roastedBeans.length < 2 && !blend) {
    return <Empty title="원두 품목이 2개 이상 필요합니다">로스팅 배치를 등록해 원두 품목을 먼저 만드세요.</Empty>
  }

  return (
    <div className="form">
      <TextInput label="원두 혼합 이름" required value={name} onChange={setName} error={tried ? errors.name : undefined} />
      <SelectInput label="입력 방식" value={mode} onChange={setMode} options={[{ value: 'ratio', label: '구성 비율(%) — 합계 100%' }, { value: 'weight', label: '구성 중량(g) — 섞은 양 그대로' }] as const} />
      <fieldset>
        <legend>구성 원두 (로스팅이 끝난 원두를 섞음)</legend>
        {rows.map((r, idx) => (
          <div key={r.key} className="row-line">
            <SelectInput label={`구성 ${idx + 1}`} value={r.source} onChange={(v) => setRows((rs) => rs.map((x) => (x.key === r.key ? { ...x, source: v } : x)))} options={options} />
            <TextInput
              label={mode === 'ratio' ? '비율' : '중량'}
              suffix={mode === 'ratio' ? '%' : 'g'}
              inputMode="decimal"
              value={r.amount}
              onChange={(v) => setRows((rs) => rs.map((x) => (x.key === r.key ? { ...x, amount: v } : x)))}
              error={tried || r.amount ? errors[r.key] : undefined}
            />
            {rows.length > 2 && (
              <button type="button" className="btn btn-small btn-ghost-danger row-remove" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>
                빼기
              </button>
            )}
          </div>
        ))}
        <button type="button" className="btn btn-small" onClick={() => setRows((rs) => [...rs, { key: newId('c'), source: options[0]?.value ?? '', amount: '' }])}>
          + 구성 원두 추가
        </button>
        <p className="meta">합계: {fmtNum(total)}{mode === 'ratio' ? '%' : 'g'}</p>
        {errors.dupe && <p className="error-text">⚠ {errors.dupe}</p>}
      </fieldset>
      <div className="calc-box" aria-live="polite">
        {cycle ? (
          <div><span>오류</span><strong className="error-text">⚠ 순환 참조: {cycle.join(' → ')}. 서로를 재료로 쓰는 혼합은 만들 수 없습니다.</strong></div>
        ) : structural ? (
          <div><span>오류</span><strong className="error-text">⚠ {structural}</strong></div>
        ) : preview?.ok ? (
          <>
            {preview.value.parts.map((p) => (
              <div key={p.name}><span>{p.name} ({fmtPct(p.share * 100)})</span><strong>{fmtUnitPrice(p.costPerG, 'g')}</strong></div>
            ))}
            <div><span>혼합 원두 1g당</span><strong>{fmtUnitPrice(preview.value.costPerG, 'g')}</strong></div>
            <div><span>혼합 원두 1kg당</span><strong>{fmtWon(preview.value.costPerG * 1000)}</strong></div>
          </>
        ) : (
          <div><span>계산 결과</span><strong className={preview && !preview.ok ? 'error-text' : ''}>{preview && !preview.ok ? `⚠ ${preview.error}` : '입력을 마치면 바로 계산됩니다.'}</strong></div>
        )}
      </div>
      <TextInput label="메모" value={note} onChange={setNote} />
      <div className="form-actions">
        <button type="button" className="btn" onClick={onClose}>취소</button>
        <button type="button" className="btn btn-primary" onClick={save}>{blend ? '저장' : '원두 혼합 추가'}</button>
      </div>
    </div>
  )
}

// ───────────── 화면 ─────────────

export function Roasting() {
  const { data, update } = useStore()
  const [batchOpen, setBatchOpen] = useState(false)
  const [blendEdit, setBlendEdit] = useState<Blend | 'new' | null>(null)
  const [renaming, setRenaming] = useState<RoastedBean | null>(null)
  const [newName, setNewName] = useState('')
  const [delBatch, setDelBatch] = useState<RoastBatch | null>(null)
  const [delSource, setDelSource] = useState<{ ref: SourceRef; name: string } | null>(null)

  const batches = [...data.roastBatches].sort((a, b) => (b.date === a.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)))
  const delUsage = delSource ? sourceUsage(delSource.ref, data) : []

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>로스팅 관리</h1>
          <p className="sub">
            생두 → 로스팅 → 원두 단가. 원두 품목의 현재 원가는 가장 최근 배치 구성에 현재 생두 단가를 적용해 계산합니다. <BasisNote />
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setBatchOpen(true)}>
          + 로스팅 배치 등록
        </button>
      </div>

      <div className="info-box">
        <strong>두 가지 혼합을 구분합니다</strong>
        <ul>
          <li><b>생두 혼합 후 로스팅</b>: 한 배치에 생두를 여러 개 넣어 볶습니다 → 배치 등록에서 '생두 추가'.</li>
          <li><b>원두 혼합</b>: 따로 볶은 원두를 나중에 섞습니다 → 아래 '원두 혼합'에서 구성 원두의 원가를 비율대로 합산.</li>
        </ul>
      </div>

      <h2>원두 품목</h2>
      {data.roastedBeans.length === 0 ? (
        <Empty title="아직 원두 품목이 없습니다" action={<button type="button" className="btn btn-primary" onClick={() => setBatchOpen(true)}>첫 로스팅 배치 등록하기</button>}>
          로스팅 배치를 등록하면 생산된 원두가 레시피 재료로 선택할 수 있게 됩니다.
        </Empty>
      ) : (
        <ul className="cards">
          {data.roastedBeans.map((b) => {
            const c = roastedBeanCost(b.id, data)
            const lb = latestBatch(b.id, data.roastBatches)
            const used = menusUsingSource({ type: 'roasted', id: b.id }, data).length
            return (
              <li key={b.id} className="card">
                <div className="card-top">
                  <div>
                    <h3>{b.name}</h3>
                    <div className="meta">
                      {b.isSample && <SampleBadge />} {b.archived && <Badge tone="muted">보관됨</Badge>} {lb ? `기준 배치 ${lb.date}` : '배치 없음'} · 메뉴 {used}개에서 사용
                    </div>
                  </div>
                  <div className="price-big">
                    {c.ok ? fmtUnitPrice(c.value.costPerG, 'g') : <Badge tone="bad">원가 없음</Badge>}
                    <small>{c.ok ? `1kg ${fmtWon(c.value.costPerG * 1000)}` : ''}</small>
                  </div>
                </div>
                {!c.ok && <p className="error-text">⚠ {c.error}</p>}
                <div className="card-actions">
                  <button type="button" className="btn btn-small" onClick={() => { setRenaming(b); setNewName(b.name) }}>이름 바꾸기</button>
                  <button type="button" className="btn btn-small" onClick={() => update((d) => ({ ...d, roastedBeans: d.roastedBeans.map((x) => (x.id === b.id ? { ...x, archived: !x.archived } : x)) }))}>
                    {b.archived ? '다시 사용' : '보관'}
                  </button>
                  <button type="button" className="btn btn-small btn-ghost-danger" onClick={() => setDelSource({ ref: { type: 'roasted', id: b.id }, name: b.name })}>삭제</button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <h2 id="bean-pricing">원두 가격 책정</h2>
      <BeanPricing />

      <div className="section-head">
        <h2>원두 혼합</h2>
        <button type="button" className="btn btn-small" onClick={() => setBlendEdit('new')}>+ 원두 혼합 추가</button>
      </div>
      {data.blends.length === 0 ? (
        <Empty title="원두 혼합이 없습니다">하우스 블렌드처럼 로스팅한 원두를 섞어 쓰면 여기에 등록하세요.</Empty>
      ) : (
        <ul className="cards">
          {data.blends.map((b) => {
            const c = blendCost(b.id, data)
            return (
              <li key={b.id} className="card">
                <div className="card-top">
                  <div>
                    <h3>{b.name}</h3>
                    <div className="meta">
                      {b.isSample && <SampleBadge />} {b.archived && <Badge tone="muted">보관됨</Badge>}{' '}
                      {b.components.map((x) => `${sourceName(x.source, data)} ${fmtNum(x.amount)}${b.mode === 'ratio' ? '%' : 'g'}`).join(' + ')}
                    </div>
                  </div>
                  <div className="price-big">
                    {c.ok ? fmtUnitPrice(c.value.costPerG, 'g') : <Badge tone="bad">계산 불가</Badge>}
                    <small>{c.ok ? `1kg ${fmtWon(c.value.costPerG * 1000)}` : ''}</small>
                  </div>
                </div>
                {!c.ok && <p className="error-text">⚠ {c.error}</p>}
                <div className="card-actions">
                  <button type="button" className="btn btn-small" onClick={() => setBlendEdit(b)}>수정</button>
                  <button type="button" className="btn btn-small" onClick={() => update((d) => ({ ...d, blends: d.blends.map((x) => (x.id === b.id ? { ...x, archived: !x.archived } : x)) }))}>
                    {b.archived ? '다시 사용' : '보관'}
                  </button>
                  <button type="button" className="btn btn-small btn-ghost-danger" onClick={() => setDelSource({ ref: { type: 'blend', id: b.id }, name: b.name })}>삭제</button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <h2>로스팅 배치 기록</h2>
      {batches.length === 0 ? (
        <Empty title="배치 기록이 없습니다" />
      ) : (
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>날짜</th>
                <th>원두 품목</th>
                <th>투입 생두</th>
                <th className="num">투입 → 배출</th>
                <th className="num">감량률</th>
                <th className="num">배치 총원가</th>
                <th className="num">당시 1kg 원가</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {batches.map((b) => {
                const bean = data.roastedBeans.find((x) => x.id === b.roastedBeanId)
                const isBasis = latestBatch(b.roastedBeanId, data.roastBatches)?.id === b.id
                return (
                  <tr key={b.id}>
                    <td>{b.date}</td>
                    <td>
                      {bean?.name} {isBasis && <Badge tone="info">현재 기준</Badge>} {b.isSample && <SampleBadge />}
                    </td>
                    <td>{b.snapshot.inputs.map((i) => `${i.name} ${fmtNum(i.weightG)}g`).join(', ')}</td>
                    <td className="num">
                      {fmtNum(b.snapshot.inputWeightG)}g → {fmtNum(b.outputWeightG)}g
                    </td>
                    <td className="num">{fmtPct(b.snapshot.lossRate * 100)}</td>
                    <td className="num">{fmtWon(b.snapshot.totalCost)}{b.extraCost > 0 && <small className="block">추가 {fmtWon(b.extraCost)}</small>}</td>
                    <td className="num">{fmtWon(b.snapshot.costPerG * 1000)}</td>
                    <td>
                      <button type="button" className="btn btn-small btn-ghost-danger" onClick={() => setDelBatch(b)}>삭제</button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <p className="hint">'당시 1kg 원가'는 배치를 저장한 때의 생두 가격으로 계산한 값이며, 이후 생두 가격이 바뀌어도 그대로 남습니다.</p>
        </div>
      )}

      <Modal open={batchOpen} title="로스팅 배치 등록" onClose={() => setBatchOpen(false)}>
        {batchOpen && <BatchForm onClose={() => setBatchOpen(false)} />}
      </Modal>
      <Modal open={blendEdit !== null} title={blendEdit === 'new' ? '원두 혼합 추가' : '원두 혼합 수정'} onClose={() => setBlendEdit(null)}>
        {blendEdit !== null && <BlendForm key={blendEdit === 'new' ? 'new' : blendEdit.id} blend={blendEdit === 'new' ? undefined : blendEdit} onClose={() => setBlendEdit(null)} />}
      </Modal>
      <Modal
        open={!!renaming}
        title="원두 품목 이름 바꾸기"
        onClose={() => setRenaming(null)}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setRenaming(null)}>취소</button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!newName.trim()}
              onClick={() => {
                const id = renaming!.id
                update((d) => ({ ...d, roastedBeans: d.roastedBeans.map((x) => (x.id === id ? { ...x, name: newName.trim(), isSample: false } : x)) }))
                setRenaming(null)
              }}
            >
              저장
            </button>
          </>
        }
      >
        <TextInput label="이름" value={newName} onChange={setNewName} error={newName.trim() ? null : '이름을 입력하세요.'} />
      </Modal>
      <Confirm
        open={!!delBatch}
        title="로스팅 배치 삭제"
        danger
        confirmLabel="배치 삭제"
        message={
          delBatch && (
            <>
              <p>{delBatch.date} 배치 기록을 삭제합니다. 되돌릴 수 없습니다.</p>
              {latestBatch(delBatch.roastedBeanId, data.roastBatches)?.id === delBatch.id && (
                <p className="warn-text">⚠ 이 배치는 원두 원가의 현재 기준입니다. 삭제하면 바로 이전 배치가 기준이 되고, 이전 배치가 없으면 이 원두를 쓰는 메뉴가 '확인 필요'로 바뀝니다.</p>
              )}
            </>
          )
        }
        onCancel={() => setDelBatch(null)}
        onConfirm={() => {
          const id = delBatch!.id
          update((d) => ({ ...d, roastBatches: d.roastBatches.filter((b) => b.id !== id) }))
          setDelBatch(null)
        }}
      />
      {delSource && delUsage.length > 0 && (
        <Modal open title="삭제할 수 없습니다" onClose={() => setDelSource(null)}>
          <p>
            <strong>{delSource.name}</strong>은(는) 아래에서 쓰이고 있습니다. 더 이상 쓰지 않으면 '보관'하세요.
          </p>
          <ul>{delUsage.map((u) => <li key={u}>{u}</li>)}</ul>
        </Modal>
      )}
      <Confirm
        open={!!delSource && delUsage.length === 0}
        title="삭제"
        danger
        confirmLabel="삭제"
        message={<p><strong>{delSource?.name}</strong>을(를) 삭제합니다. 되돌릴 수 없습니다.</p>}
        onCancel={() => setDelSource(null)}
        onConfirm={() => {
          const ref = delSource!.ref
          update((d) => (ref.type === 'roasted' ? { ...d, roastedBeans: d.roastedBeans.filter((b) => b.id !== ref.id) } : { ...d, blends: d.blends.filter((b) => b.id !== ref.id) }))
          setDelSource(null)
        }}
      />
    </section>
  )
}
