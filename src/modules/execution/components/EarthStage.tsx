import { useMemo, useState } from 'react'
import { Mountain, Pickaxe, Save } from 'lucide-react'
import { fa } from './common'
import { KmInput } from './KmInput'
import { chainText } from '../lib/chainage'
import { GSI_TYPES, gsiLabel, routeRow, trenchRow, type EarthRow } from '../lib/earthworks'

const num = (v: string) => { const x = Number(v.replace(/[٫,]/g, '.').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))); return v.trim() !== '' && Number.isFinite(x) ? x : null }
const f2 = (x: number) => fa(Math.round(x * 100) / 100, 2)

/**
 * «مسیرسازی» and «حفاری کانال» on the line workbench. The step's table on top: for each class (soft ground / rock; each
 * ground type of the GSI classification) the contract quantity from the price list, the work before today, today and
 * to date, what remains and the percent. Under it the day's stretch is entered — its chainage, and for the trench the
 * bottom and top widths, the depth (a trapezoid section) and the rock share; for the route the areas of the two cross sections and the ground type — with the volume
 * worked out as it is typed; and the stretches already on today's minute.
 */
export function EarthStage({ form, table, today, nextKm, disabled, onSave, onOpen }: {
  form: 'trench' | 'route'; table: EarthRow[]
  /** today's rows on the minute, and the minute's number / id */ today: { rows: Record<string, unknown>[]; reportNo: string; reportId: string } | null
  /** where the last stretch ended (the next one usually starts there) */ nextKm: number | null
  disabled: boolean; onSave: (row: Record<string, unknown>) => Promise<boolean>; onOpen: (reportId: string) => void
}) {
  const trench = form === 'trench'
  const [a, setA] = useState<number | null>(nextKm), [b, setB] = useState<number | null>(null)
  const [v, setV] = useState({ sec: '', bottom: '', top: '', depth: '', rock: '0', areaFrom: '', areaTo: '', gsi: '1', remark: '' })
  const put = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value })
  const row = useMemo(() => {
    if (a == null || b == null || a === b) return null
    if (trench) { const w1 = num(v.bottom), w2 = num(v.top), d = num(v.depth), p = num(v.rock) ?? 0; return w1 && w2 && d ? trenchRow({ sec: v.sec, kmFrom: a, kmTo: b, bottomM: w1, topM: w2, depthM: d, rockPct: p, remark: v.remark }) : null }
    const x1 = num(v.areaFrom), x2 = num(v.areaTo); return x1 != null && x2 != null ? routeRow({ kmFrom: a, kmTo: b, areaFrom: x1, areaTo: x2, gsi: Number(v.gsi), remark: v.remark }) : null
  }, [a, b, v, trench])
  const save = async () => { if (!row) return; if (await onSave(row)) { setA(b); setB(null); setV((o) => ({ ...o, remark: '' })) } }
  const pct = (x: EarthRow) => (x.total ? `${fa(Math.round((x.cum / x.total) * 10000) / 100, 2)}٪` : '—')
  return (
    <div className="ew">
      <section className="ew-table im-card" aria-label="کارکرد و مقادیر پیمان">
        <header><b>{trench ? 'حجم حفاری کانال' : 'حجم مسیرسازی'}</b><small>مقدار پیمان از ردیف‌های فهرست‌بها؛ کارکرد از صورتجلسه‌های روزانه (امروز همین حالا هم شمرده می‌شود)</small></header>
        <div className="ew-scroll"><table>
          <thead><tr><th>شرح</th><th>واحد</th><th>مقدار پیمان</th><th>تا روز قبل</th><th>امروز</th><th>تجمعی</th><th>باقیمانده</th><th>پیشرفت</th></tr></thead>
          <tbody>{table.map((x) => (
            <tr key={x.key} className={x.key === 'vol' ? 'ew-sum' : x.key === 'length' ? 'ew-len' : undefined}>
              <td>{x.label}</td><td>{x.unit}</td><td className="n">{x.total != null ? f2(x.total) : '—'}</td><td className="n">{f2(x.prev)}</td><td className="n ew-today">{f2(x.today)}</td><td className="n">{f2(x.cum)}</td>
              <td className="n">{x.total != null ? f2(x.total - x.cum) : '—'}</td>
              <td className="ew-pct">{x.total ? <><span className="ew-bar"><i style={{ width: `${Math.min(100, (x.cum / x.total) * 100)}%` }} /></span>{pct(x)}</> : '—'}</td>
            </tr>
          ))}</tbody>
        </table></div>
      </section>

      <fieldset className="lw-check ew-entry" disabled={disabled}>
        <legend>{trench ? <><Pickaxe size={15} aria-hidden /> حفاری امروز</> : <><Mountain size={15} aria-hidden /> مسیرسازی امروز</>}</legend>
        <div className="lw-check-row">
          {trench && <label className="lw-field"><span>سکشن</span><input dir="ltr" value={v.sec} onChange={put('sec')} /></label>}
          <label className="lw-field"><span>از کیلومتر</span><KmInput value={a} onValue={setA} label="از کیلومتر" /></label>
          <label className="lw-field"><span>تا کیلومتر</span><KmInput value={b} onValue={setB} label="تا کیلومتر" /></label>
        </div>
        {trench ? (
          <div className="lw-check-row">
            <label className="lw-field"><span>عرض کف (m)</span><input inputMode="decimal" dir="ltr" value={v.bottom} onChange={put('bottom')} /></label>
            <label className="lw-field"><span>عرض دهانه (m)</span><input inputMode="decimal" dir="ltr" value={v.top} onChange={put('top')} /></label>
            <label className="lw-field"><span>ارتفاع / عمق (m)</span><input inputMode="decimal" dir="ltr" value={v.depth} onChange={put('depth')} /></label>
            <label className="lw-field"><span>زمین سنگی (٪)</span><input inputMode="decimal" dir="ltr" value={v.rock} onChange={put('rock')} /><small className="ew-hint">۰ = همه خاک نرم · ۱۰۰ = همه سنگی</small></label>
          </div>
        ) : (
          <div className="lw-check-row">
            <label className="lw-field"><span>مساحت نیم‌رخ ابتدا (m²)</span><input inputMode="decimal" dir="ltr" value={v.areaFrom} onChange={put('areaFrom')} /></label>
            <label className="lw-field"><span>مساحت نیم‌رخ انتها (m²)</span><input inputMode="decimal" dir="ltr" value={v.areaTo} onChange={put('areaTo')} /></label>
            <label className="lw-field"><span>نوع زمین (GSI)</span><select value={v.gsi} onChange={put('gsi')}>{GSI_TYPES.map((g) => <option key={g} value={g}>{gsiLabel(g)}</option>)}</select></label>
          </div>
        )}
        <label className="lw-field"><span>توضیحات</span><input value={v.remark} onChange={put('remark')} /></label>
        <div className="ew-calc" role="status" aria-live="polite">
          {row ? (trench
            ? <><span>طول <b>{f2(Number(row.lengthM))}</b> متر</span><span>سطح مقطع <b>{f2(Number(row.areaM2))}</b> m²</span><span>حجم <b>{f2(Number(row.volM3))}</b> m³</span><span>خاک نرم <b>{f2(Number(row.soilM3))}</b></span><span>سنگی <b>{f2(Number(row.rockM3))}</b></span></>
            : <><span>طول <b>{f2(Number(row.lengthM))}</b> متر</span><span>میانگین نیم‌رخ <b>{f2((Number(row.areaFrom) + Number(row.areaTo)) / 2)}</b> m²</span><span>حجم <b>{f2(Number(row.volM3))}</b> m³</span><span>{gsiLabel(String(row.gsi))}</span></>)
            : <span className="ew-hint">{trench ? 'کیلومتر ابتدا و انتها، عرض کف، عرض دهانه و عمق را بزنید تا حجم حساب شود (مقطع ذوزنقه‌ای).' : 'کیلومتر ابتدا و انتها و مساحت دو نیم‌رخ را بزنید تا حجم حساب شود (میانگین دو نیم‌رخ × طول).'}</span>}
          <button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={!row || disabled} onClick={() => void save()}><Save size={14} /> ثبت در صورتجلسهٔ امروز</button>
        </div>
      </fieldset>

      <section className="ew-today-list im-card" aria-label="ثبت‌های امروز">
        <header><b>ثبت‌های امروز</b>{today && <button type="button" className="im-link" onClick={() => onOpen(today.reportId)}>صورتجلسهٔ <bdi dir="ltr">{today.reportNo}</bdi></button>}</header>
        {today?.rows.length ? <div className="ew-scroll"><table>
          <thead><tr><th>از</th><th>تا</th><th>طول</th>{trench ? <><th>عرض کف</th><th>عرض دهانه</th><th>عمق</th><th>حجم</th><th>سنگی ٪</th><th>خاک نرم</th><th>سنگی</th></> : <><th>نیم‌رخ ابتدا</th><th>نیم‌رخ انتها</th><th>حجم</th><th>نوع زمین</th></>}</tr></thead>
          <tbody>{today.rows.map((d, i) => (
            <tr key={i}><td dir="ltr">{chainText(d.kmFrom)}</td><td dir="ltr">{chainText(d.kmTo)}</td><td className="n">{f2(Number(d.lengthM) || 0)}</td>
              {trench ? <><td className="n">{f2(Number(d.bottomM ?? d.widthM) || 0)}</td><td className="n">{f2(Number(d.topM ?? d.widthM) || 0)}</td><td className="n">{f2(Number(d.depthM) || 0)}</td><td className="n">{f2(Number(d.volM3) || 0)}</td><td className="n">{fa(Number(d.rockPct) || 0)}</td><td className="n">{f2(Number(d.soilM3) || 0)}</td><td className="n">{f2(Number(d.rockM3) || 0)}</td></>
                : <><td className="n">{f2(Number(d.areaFrom) || 0)}</td><td className="n">{f2(Number(d.areaTo) || 0)}</td><td className="n">{f2(Number(d.volM3) || 0)}</td><td>{d.gsi ? gsiLabel(String(d.gsi)) : '—'}</td></>}</tr>
          ))}</tbody>
        </table></div> : <p className="lw-note">امروز هنوز بازه‌ای ثبت نشده است.</p>}
      </section>
    </div>
  )
}
