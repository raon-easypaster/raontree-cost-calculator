// 원두 가격 책정: 생두 가격 + 로스팅 감량 → 원두 원가 → 권장 판매가 (목표 원가율 또는 생두값 배수)
import { useState } from 'react'
import { useStore } from '../store'
import { BEAN_PACK_SIZES, beanBasis, beanRetailMenus, defaultBeanPricing, priceRow, validateBeanPricing, type BeanPackSize, type BeanPricingSettings } from '../lib/beanPricing'
import { latestBatch, roastedBeanCost } from '../lib/cost'
import { fmtNum, fmtPct, fmtWon, parseNumber } from '../lib/format'
import { Badge, SampleBadge, SelectInput, TextInput } from './ui'

const sizeLabel = (g: number) => (g >= 1000 ? `${g / 1000}kg` : `${g}g`)

export function BeanPricing() {
  const { data, update } = useStore()
  const saved: BeanPricingSettings = data.settings.beanPricing ?? defaultBeanPricing()
  const [rate, setRate] = useState(String(saved.targetRate))
  const [mult, setMult] = useState(String(saved.multiple))
  const [pack, setPack] = useState<Record<BeanPackSize, string>>(() =>
    Object.fromEntries(BEAN_PACK_SIZES.map((g) => [g, saved.packCost[g] === null ? '' : String(saved.packCost[g])])) as Record<BeanPackSize, string>,
  )
  const [msg, setMsg] = useState('')

  // 입력값 읽기: 틀린 값은 0으로 바꾸지 않고 오류로 남김
  const errors: Record<string, string> = {}
  const r = parseNumber(rate)
  if ('error' in r) errors.rate = r.error
  else if (!(r.value > 0 && r.value <= 100)) errors.rate = '0%보다 크고 100% 이하로 넣으세요.'
  const m = parseNumber(mult)
  if ('error' in m) errors.mult = m.error
  else if (!(m.value > 0)) errors.mult = '0보다 큰 배수를 넣으세요.'
  const packCost = {} as Record<BeanPackSize, number | null>
  for (const g of BEAN_PACK_SIZES) {
    if (pack[g].trim() === '') packCost[g] = null
    else {
      const p = parseNumber(pack[g])
      if ('error' in p) errors[`p${g}`] = p.error
      else if (p.value < 0) errors[`p${g}`] = '0원 이상으로 넣으세요.'
      else packCost[g] = p.value
    }
  }
  const draft: BeanPricingSettings | null =
    Object.keys(errors).filter((k) => (saved.mode === 'rate' ? k !== 'mult' : k !== 'rate')).length === 0
      ? { mode: saved.mode, targetRate: 'value' in r ? r.value : saved.targetRate, multiple: 'value' in m ? m.value : saved.multiple, packCost }
      : null
  const settings = draft && validateBeanPricing(draft) === null ? draft : saved
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(saved)

  const save = (next: BeanPricingSettings) => {
    if (validateBeanPricing(next)) return
    update((d) => ({ ...d, settings: { ...d.settings, beanPricing: next } }))
    setMsg('원두 가격 책정 설정을 저장했습니다.')
  }

  const beans = data.roastedBeans.filter((b) => !b.archived)
  const missingPack = BEAN_PACK_SIZES.filter((g) => settings.packCost[g] === null)

  return (
    <div className="bean-pricing">
      <p className="sub">
        생두 가격과 로스팅 감량(투입 무게 대비 줄어든 무게)으로 원두 원가를 내고, 크기별 권장 판매가를 계산합니다. 각 원두의 가장 최근 배치에 지금 생두 가격을 적용합니다.
      </p>
      <div className="panel bean-pricing-form">
        <SelectInput<BeanPricingSettings['mode']>
          label="권장가 정하는 방식"
          value={saved.mode}
          onChange={(v) => save({ ...(draft ?? saved), mode: v })}
          options={[
            { value: 'rate', label: '목표 원가율로 (원가 ÷ 원가율)' },
            { value: 'multiple', label: '생두값의 몇 배로 (생두 1kg 가격 × 배수)' },
          ]}
        />
        {saved.mode === 'rate' ? (
          <TextInput label="원두 목표 원가율" value={rate} onChange={setRate} inputMode="decimal" suffix="%" error={errors.rate} hint="원두 판매 메뉴 기본값은 40%입니다." />
        ) : (
          <TextInput label="생두값 배수" value={mult} onChange={setMult} inputMode="decimal" suffix="배" error={errors.mult} hint="예: 3배 = 생두 1kg 15,000원이면 원두 1kg 45,000원." />
        )}
        <div className="bean-pack-inputs">
          {BEAN_PACK_SIZES.map((g) => (
            <TextInput key={g} label={`${sizeLabel(g)} 포장비`} value={pack[g]} onChange={(v) => setPack((x) => ({ ...x, [g]: v }))} inputMode="numeric" suffix="원" placeholder="미입력" error={errors[`p${g}`]} />
          ))}
        </div>
        <div className="form-actions">
          <button type="button" className="btn btn-primary" disabled={!dirty} onClick={() => draft && save(draft)}>
            설정 저장
          </button>
          {msg && !dirty && <span className="ok-text" role="status">{msg}</span>}
          {dirty && <span className="hint">바꾼 값은 아래 표에 바로 보이고, [설정 저장]을 눌러야 남습니다.</span>}
        </div>
        {missingPack.length > 0 && (
          <p className="hint">
            <Badge tone="info">포장비 미입력</Badge> {missingPack.map(sizeLabel).join(' · ')}: 봉투·라벨 값 없이 원두값만으로 계산합니다.
          </p>
        )}
      </div>

      {beans.length === 0 && <p className="meta">원두 품목이 없습니다. 로스팅 배치를 먼저 등록하세요.</p>}
      {beans.map((bean) => {
        const c = roastedBeanCost(bean.id, data)
        const lb = latestBatch(bean.id, data.roastBatches)
        if (!c.ok) {
          return (
            <div key={bean.id} className="bean-price-card">
              <h3>{bean.name}</h3>
              <p className="meta">{lb ? <span className="error-text">⚠ {c.error}</span> : '로스팅 배치가 없어 계산할 수 없습니다. 배치를 등록하면 나옵니다.'}</p>
            </div>
          )
        }
        const b = beanBasis(c.value)
        return (
          <div key={bean.id} className="bean-price-card">
            <div className="bean-price-head">
              <h3>
                {bean.name} {bean.isSample && <SampleBadge />}
              </h3>
              <dl className="bean-basis">
                <div><dt>생두 1kg</dt><dd>{fmtWon(b.greenPerKg)}</dd></div>
                <div><dt>로스팅 감량</dt><dd>{fmtPct(b.lossRate * 100)}</dd></div>
                <div><dt>추가비용 1kg당</dt><dd>{fmtWon(b.extraPerKg)}</dd></div>
                <div><dt>원두 1kg 원가</dt><dd><strong>{fmtWon(b.roastedPerKg)}</strong></dd></div>
              </dl>
              <p className="meta">기준 배치 {lb?.date} · 생두 {fmtNum(c.value.inputWeightG)}g → 원두 {fmtNum(c.value.outputWeightG)}g</p>
            </div>
            <div className="table-scroll">
              <table className="table compact">
                <thead>
                  <tr>
                    <th>크기</th>
                    <th className="num">원두값</th>
                    <th className="num">포장비</th>
                    <th className="num">원가</th>
                    <th className="num">권장 판매가</th>
                    <th className="num">원가율</th>
                    <th className="num">생두값 대비</th>
                    <th>판매 메뉴</th>
                  </tr>
                </thead>
                <tbody>
                  {BEAN_PACK_SIZES.map((g) => {
                    const row = priceRow(b, g, settings)
                    const menus = beanRetailMenus(bean.id, g, data)
                    return (
                      <tr key={g}>
                        <th>{sizeLabel(g)}</th>
                        <td className="num">{fmtWon(row.beanCost)}</td>
                        <td className="num">{row.packCost === null ? <span className="meta">미입력</span> : fmtWon(row.packCost)}</td>
                        <td className="num">{fmtWon(row.cost)}</td>
                        <td className="num">
                          <strong>{fmtWon(row.price)}</strong>
                          {row.belowCost && <div><Badge tone="bad">원가보다 쌈</Badge></div>}
                        </td>
                        <td className="num">{fmtPct(row.rate)}</td>
                        <td className="num">{fmtNum(Math.round(row.multipleOfGreen * 100) / 100)}배</td>
                        <td>
                          {menus.length === 0 ? (
                            <span className="meta">없음</span>
                          ) : (
                            menus.map((mn) =>
                              mn.price === row.price ? (
                                <span key={mn.id} className="meta">{fmtWon(mn.price)} (같음)</span>
                              ) : (
                                <button
                                  key={mn.id}
                                  type="button"
                                  className="btn btn-small"
                                  disabled={row.belowCost}
                                  title={mn.name}
                                  onClick={() => {
                                    const now = new Date().toISOString()
                                    update((d) => ({ ...d, menus: d.menus.map((x) => (x.id === mn.id ? { ...x, price: row.price, updatedAt: now } : x)) }))
                                    setMsg(`${mn.name} 판매가를 ${fmtWon(mn.price)} → ${fmtWon(row.price)}으로 바꿨습니다.`)
                                  }}
                                >
                                  지금 {fmtWon(mn.price)} → {fmtWon(row.price)}으로
                                </button>
                              ),
                            )
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      })}
      <p className="hint">
        생두값 대비 = 권장 판매가를 1kg으로 환산해 생두 1kg 가격으로 나눈 값. 권장가는 100원 단위로 올립니다. 원두 혼합(블렌드)은 위 '원두 혼합'의 1g 원가를 보세요.
      </p>
    </div>
  )
}
