import { useEffect, useState } from 'react'
import { Calculator, Download, Save } from 'lucide-react'
import { useRplStore, type RplProject } from '../store/useRplStore'
import { DEFAULT_RATES, ITEM_FA, type Rates } from '../lib/cost'
import { fa } from '../../../lib/faNum'
import { download, Empty, Field, safeName } from './shared'
import { pipeOf, useRouteRows } from './facts'

const RATE_FIELDS: [keyof Rates, string][] = [
  ['pipePerTon', 'لوله (هر تن)'], ['installPerInchKm', 'جوشکاری و نصب (اینچ‌کیلومتر)'], ['earthPerM3', 'عملیات خاکی (مترمکعب)'], ['coatingPerKm', 'پوشش و حفاظت کاتدی (کیلومتر)'],
  ['accessRoadPerKm', 'جادهٔ دسترسی (کیلومتر)'], ['accessFreeM', 'فاصلهٔ بدون نیاز به جاده (متر)'], ['riverCrossing', 'تقاطع رودخانه'], ['streamCrossing', 'تقاطع مسیل / کانال'],
  ['roadCrossing', 'تقاطع جاده'], ['railCrossing', 'تقاطع راه‌آهن'], ['pipelineCrossing', 'تقاطع خط لوله'], ['powerlineCrossing', 'تقاطع خط برق'],
  ['slopePerKm', 'تثبیت شیب (کیلومتر)'], ['environmentPerKm', 'محیط‌زیستی (کیلومتر)'], ['rowWidthM', 'عرض حریم تملک (متر)'], ['mobilisationPct', 'تجهیز و برچیدن (٪)'], ['contingencyPct', 'پیش‌بینی‌نشده (٪)'],
]
const LAND: [string, string][] = [['default', 'سایر اراضی'], ['agricultural', 'کشاورزی'], ['residential', 'مسکونی'], ['industrial', 'صنعتی'], ['forest', 'جنگل']]

/** «برآورد اقتصادی مسیر»: parametric cost of every analysed route, by item and by kilometre */
export function CostPage({ project }: { project: RplProject | null }) {
  const st = useRplStore()
  const { rows, settings } = useRouteRows(project)
  const [rates, setRates] = useState<Rates>(settings.rates)
  const [msg, setMsg] = useState<string | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  useEffect(() => setRates(settings.rates), [settings.rates])
  if (!project) return <Empty title="یک پروژه انتخاب کنید" />
  const analysed = rows.filter((r) => r.cost)
  if (!rows.length) return <Empty title="هنوز مسیری ثبت نشده است" />
  const row = analysed.find((r) => r.route.id === sel) ?? analysed[0] ?? null
  const pipe = pipeOf(project)
  const cur = settings.rates.currency
  const save = async () => {
    try { await st.saveSettings(project.id, { ...settings, rates, ratesCustom: true }); setMsg('نرخ‌ها ذخیره شد؛ برآوردها با نرخ‌های تازه به‌روز شد.') } catch (e) { setMsg(e instanceof Error ? e.message : String(e)) }
  }
  const exportXlsx = async () => {
    const XLSX = await import('xlsx')
    const wb = XLSX.utils.book_new()
    for (const r of analysed) {
      const c = r.cost!
      const aoa: (string | number)[][] = [['قلم', 'مقدار', 'واحد', `نرخ (${c.currency})`, `مبلغ (${c.currency})`, 'مبنا'], ...c.items.map((i) => [ITEM_FA[i.key], i.qty, i.unit, i.rate, i.amount, i.basis]), ['جمع', '', '', '', c.total, ''], [], ['کیلومتر', `مبلغ (${c.currency})`], ...c.perKm.map((v, k) => [`${k}–${k + 1}`, v]), [], ['فرض‌ها'], ...c.assumptions.map((a) => [a])]
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), safeName(r.route.name).slice(0, 28))
    }
    download(`${safeName(project.name)}-cost.xlsx`, XLSX.write(wb, { type: 'array', bookType: 'xlsx' }), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  }

  return (
    <div className="rpl-split">
      <aside className="rpl-stack">
        <section className="rpl-card">
          <div className="rpl-card-head"><b><Calculator size={15} /> نرخ‌های واحد ({cur})</b>{!settings.ratesCustom && <span className="rpl-tag">پیش‌فرض</span>}</div>
          <p className="rpl-hint">نرخ‌های پیش‌فرض فقط مرتبهٔ بزرگی‌اند و باید با نرخ‌های واقعی پروژه جایگزین شوند. لوله: {fa(pipe.d)}″ × {fa(pipe.t)} mm{pipe.assumed ? ' (فرض؛ در «تعریف پروژه» ثبت کنید)' : ''}.</p>
          <div className="rpl-grid">
            <Field label="واحد پول"><input className="rpl-input" value={rates.currency} onChange={(e) => setRates({ ...rates, currency: e.target.value })} /></Field>
            {RATE_FIELDS.map(([k, label]) => <Field key={k} label={label}><input className="rpl-input" inputMode="decimal" value={String(rates[k])} onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0) setRates({ ...rates, [k]: n }) }} /></Field>)}
            {LAND.map(([k, label]) => <Field key={k} label={`تملک — ${label} (هکتار)`}><input className="rpl-input" inputMode="decimal" value={String(rates.landPerHa[k as keyof Rates['landPerHa']] ?? 0)} onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0) setRates({ ...rates, landPerHa: { ...rates.landPerHa, [k]: n } }) }} /></Field>)}
          </div>
          {st.perm.edit && <div className="rpl-row is-wrap"><button type="button" className="rpl-btn is-primary" onClick={() => void save()}><Save size={14} /> ذخیرهٔ نرخ‌ها</button><button type="button" className="rpl-btn is-ghost" onClick={() => setRates(DEFAULT_RATES)}>پیش‌فرض</button>{msg && <span className="rpl-hint">{msg}</span>}</div>}
        </section>
      </aside>
      <section className="rpl-stack">
        {!analysed.length ? <Empty title="برآورد هنوز ممکن نیست" text="برآورد از نتیجهٔ «تحلیل» هر مسیر (تقاطع‌ها، پهنه‌ها، شیب و عملیات خاکی) ساخته می‌شود؛ ابتدا مسیرها را تحلیل کنید." /> : (
          <>
            <section className="rpl-card">
              <div className="rpl-card-head"><b>مقایسهٔ هزینهٔ کل</b>{st.perm.export && <button type="button" className="rpl-btn" onClick={() => void exportXlsx()}><Download size={14} /> اکسل</button>}</div>
              <Bars items={analysed.map((r) => ({ label: r.route.name, value: r.cost!.total, color: r.route.color, text: `${fa(r.cost!.total / 1e6, 2)} میلیون ${cur} · ${fa(r.cost!.total / (r.version.length_m / 1000) / 1e6, 2)} میلیون در کیلومتر` }))} />
              {rows.length > analysed.length && <p className="rpl-meta">تحلیل‌نشده (بدون برآورد): {rows.filter((r) => !r.cost).map((r) => r.route.name).join('، ')}</p>}
            </section>
            {row && (
              <section className="rpl-card">
                <div className="rpl-card-head">
                  <b>جزئیات {row.route.name}</b>
                  <select className="rpl-input is-small" value={row.route.id} onChange={(e) => setSel(e.target.value)}>{analysed.map((r) => <option key={r.route.id} value={r.route.id}>{r.route.name}</option>)}</select>
                </div>
                <div className="rpl-table-wrap"><table className="rpl-table">
                  <thead><tr><th>قلم</th><th>مقدار</th><th>نرخ</th><th>مبلغ</th><th>سهم</th><th>مبنای مقدار</th></tr></thead>
                  <tbody>{row.cost!.items.map((i) => <tr key={i.key}><td>{ITEM_FA[i.key]}</td><td className="rpl-num">{i.unit === 'درصد' ? '' : `${fa(i.qty, 2)} ${i.unit}`}</td><td className="rpl-num">{i.unit === 'درصد' ? `${fa(i.rate * 100)}٪` : fa(i.rate)}</td><td className="rpl-num">{fa(i.amount)}</td><td className="rpl-num">{fa((i.amount / row.cost!.total) * 100, 1)}٪</td><td><small>{i.basis}</small></td></tr>)}
                    <tr><td><b>جمع</b></td><td /><td /><td className="rpl-num"><b>{fa(row.cost!.total)}</b></td><td /><td>{cur}</td></tr></tbody>
                </table></div>
                <b className="rpl-meta">هزینه به تفکیک کیلومتر</b>
                <div className="rpl-perkm" role="img" aria-label="هزینه در هر کیلومتر">
                  {row.cost!.perKm.map((v, k) => { const mx = Math.max(...row.cost!.perKm); return <i key={k} title={`کیلومتر ${fa(k)}–${fa(k + 1)}: ${fa(v)} ${cur}`} style={{ height: `${Math.max(2, (v / (mx || 1)) * 100)}%`, background: row.route.color }} /> })}
                </div>
                <ul className="rpl-qc">{row.cost!.assumptions.map((a) => <li key={a} className="is-warn">{a}</li>)}</ul>
              </section>
            )}
          </>
        )}
      </section>
    </div>
  )
}

export function Bars({ items, max }: { items: { label: string; value: number; color: string; text: string }[]; max?: number }) {
  const m = max ?? Math.max(...items.map((i) => i.value), 0)
  return <div className="rpl-bars">{items.map((i) => <div key={i.label} className="rpl-bar"><span>{i.label}</span><div><i style={{ width: `${m ? (i.value / m) * 100 : 0}%`, background: i.color }} /></div><b>{i.text}</b></div>)}</div>
}
