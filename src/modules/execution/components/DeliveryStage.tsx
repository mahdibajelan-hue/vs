import { useMemo, useState } from 'react'
import { Check, PackagePlus, Truck as TruckIcon, Warehouse, X } from 'lucide-react'
import { JalaliDateInput } from '../../../components/common/JalaliDateInput'
import { fa } from './common'
import { deliveryRows, knownPipes, parsePipeList, trucksOf, type LoadPipe, type Truck } from '../lib/delivery'

const num = (v: string) => { const n = Number(v.replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٫,]/g, '.')); return v.trim() === '' || !Number.isFinite(n) ? null : n }

/** a trailer seen from behind: its load of pipe ends, stacked, each in the colour of its wall */
export function TrailerLoad({ pipes, colors, size = 'lg', driving }: { pipes: { thkIn: number | null }[]; colors: Map<number, string>; size?: 'lg' | 'sm'; driving?: boolean }) {
  // stacked like a real load: rows of 4 and 3 in turn from the bed up, each upper row in the hollows of the one below
  const rows: { thkIn: number | null }[][] = []
  let i = 0
  for (let ri = 0; i < pipes.length && ri < 6; ri++) { const w = ri % 2 ? 3 : 4; rows.push(pipes.slice(i, i + w)); i += w }
  const extra = pipes.length - i
  const r = size === 'lg' ? 11 : 7, gap = 2, W = size === 'lg' ? 230 : 150, bed = size === 'lg' ? 96 : 62
  return (
    <svg className={`dl-trailer ${size}${driving ? ' drive' : ''}`} viewBox={`0 0 ${W} ${bed + 34}`} role="img" aria-label={`${fa(pipes.length)} شاخه لوله روی تریلی`}>
      {/* cab */}
      <g className="dl-cab"><rect x={W - (size === 'lg' ? 52 : 34)} y={bed - (size === 'lg' ? 38 : 26)} width={size === 'lg' ? 46 : 30} height={size === 'lg' ? 38 : 26} rx="6" /><rect className="dl-glass" x={W - (size === 'lg' ? 46 : 30)} y={bed - (size === 'lg' ? 33 : 22)} width={size === 'lg' ? 20 : 13} height={size === 'lg' ? 14 : 9} rx="2" /></g>
      {/* bed and wheels */}
      <rect className="dl-bed" x="4" y={bed} width={W - 8} height="7" rx="2" />
      {[18, 44, W - 30].map((x) => <circle key={x} className="dl-wheel" cx={x} cy={bed + 15} r={size === 'lg' ? 8 : 5.5} />)}
      {/* the load: pipe ends */}
      {rows.map((row, ri) => row.map((p, pi) => {
        const cx = 16 + r + pi * (r * 2 + gap) + (ri % 2) * (r + gap / 2), cy = bed - r - ri * (r * 1.75)
        const c = p.thkIn != null ? colors.get(p.thkIn) ?? '#64748b' : '#64748b'
        return <g key={`${ri}-${pi}`} className="dl-pipe" style={{ ['--d' as string]: `${(ri * 4 + pi) * 35}ms` }}><circle cx={cx} cy={cy} r={r} fill={c} /><circle cx={cx} cy={cy} r={r * 0.55} className="dl-bore" /></g>
      }))}
      {extra > 0 && <text className="dl-more" x="10" y="14">+{fa(extra)}</text>}
    </svg>
  )
}

/**
 * «ورود لوله به کارگاه»: the site gate. Each truck or trailer from the coating plant is entered once — its plate, bill
 * and way bill, where it came from and the depot it unloads at, and its pipes (typed as a range like «P1201-P1208»),
 * each with its length and wall from the bill. The load is drawn on the trailer as it is typed; on «تخلیه» the truck
 * leaves and its pipes become rows of the day's delivery minute — once that minute is sent, the pipes stand in the
 * register and wait in their depot for stringing.
 */
export function DeliveryStage({ date, known, origins, depots, thicknesses, defaultSize, today, colors, disabled, onSave }: {
  date: string; known: string[]; origins: string[]; depots: string[]; thicknesses: number[]; defaultSize: number | null
  today: { detail: Record<string, unknown> }[]; colors: Map<number, string>; disabled: boolean
  onSave: (rows: Record<string, unknown>[], t: Truck) => Promise<boolean>
}) {
  const blank: Truck = { truckNo: '', billNo: '', wayBill: '', origin: origins[0] ?? '', depot: depots[0] ?? '', loadDate: '', unloadDate: date, sizeIn: defaultSize }
  const [t, setT] = useState<Truck>(blank)
  const [list, setList] = useState('')
  const [thk, setThk] = useState<number | null>(thicknesses[0] ?? null)
  const [lens, setLens] = useState<Record<string, string>>({})
  const [thks, setThks] = useState<Record<string, number | null>>({})
  const [allLen, setAllLen] = useState('')
  const [driving, setDriving] = useState(false)
  const nos = useMemo(() => parsePipeList(list), [list])
  const dup = useMemo(() => knownPipes(nos, known), [nos, known])
  const load: LoadPipe[] = nos.filter((n) => !dup.has(n)).map((n) => ({ no: n, lengthM: num(lens[n] ?? allLen), thkIn: thks[n] !== undefined ? thks[n] : thk }))
  const missingLen = load.filter((p) => p.lengthM == null).length
  const meters = load.reduce((s, p) => s + (p.lengthM ?? 0), 0)
  const trucks = useMemo(() => trucksOf(today), [today])
  const ok = !disabled && load.length > 0 && !missingLen && (t.truckNo.trim() || t.billNo.trim()) && t.depot.trim()
  const save = async () => {
    if (!ok) return
    setDriving(true)
    await new Promise((r) => setTimeout(r, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 700))
    const done = await onSave(deliveryRows({ ...t, unloadDate: date }, load), t)
    setDriving(false)
    if (done) { setT({ ...blank, origin: t.origin, depot: t.depot, sizeIn: t.sizeIn, loadDate: t.loadDate }); setList(''); setLens({}); setThks({}); setAllLen('') }
  }
  return (
    <div className="dl">
      <section className="im-card dl-gate" aria-label="کامیون تازه">
        <header className="dl-head"><span className="dl-ico" aria-hidden><TruckIcon size={20} /></span><div><b>کامیون تازه در گیت کارگاه</b><small>هر کامیون یا تریلی یک بار ثبت می‌شود؛ لوله‌هایش با طول و ضخامت بارنامه در صورتجلسهٔ ورود لوله می‌نشیند.</small></div></header>
        <div className="dl-road"><TrailerLoad pipes={load} colors={colors} driving={driving} /><span className="dl-count">{load.length ? <>{fa(load.length)} شاخه · {fa(meters, 1)} متر</> : 'لوله‌ای روی تریلی نیست'}</span></div>
        <div className="dl-grid">
          <label><span>شمارهٔ کامیون / تریلی</span><input value={t.truckNo} onChange={(e) => setT({ ...t, truckNo: e.target.value })} placeholder="۱۲ع۳۴۵ ایران ۲۲" /></label>
          <label><span>شمارهٔ بارنامه</span><input dir="ltr" value={t.billNo} onChange={(e) => setT({ ...t, billNo: e.target.value })} /></label>
          <label><span>WAY BILL</span><input dir="ltr" value={t.wayBill} onChange={(e) => setT({ ...t, wayBill: e.target.value })} /></label>
          <label><span>مبدأ (کارخانهٔ پوشش)</span><input list="dl-origins" value={t.origin} onChange={(e) => setT({ ...t, origin: e.target.value })} /><datalist id="dl-origins">{origins.map((o) => <option key={o} value={o} />)}</datalist></label>
          <label><span>تاریخ بارگیری</span><JalaliDateInput value={t.loadDate} onChange={(v) => setT({ ...t, loadDate: v || '' })} /></label>
          <label><span>قطر (اینچ)</span><input inputMode="decimal" dir="ltr" value={t.sizeIn ?? ''} onChange={(e) => setT({ ...t, sizeIn: num(e.target.value) })} /></label>
        </div>
        <fieldset className="dl-depot"><legend><Warehouse size={14} aria-hidden /> دپوی تخلیه</legend>
          <div className="dl-chips" role="radiogroup" aria-label="دپو">{depots.map((d) => <button key={d} type="button" role="radio" aria-checked={t.depot === d} className={t.depot === d ? 'on' : ''} onClick={() => setT({ ...t, depot: d })}>{d}</button>)}
            <input value={depots.includes(t.depot) ? '' : t.depot} onChange={(e) => setT({ ...t, depot: e.target.value })} placeholder="دپوی تازه…" aria-label="دپوی تازه" /></div></fieldset>
        <fieldset className="dl-load"><legend><PackagePlus size={14} aria-hidden /> بار کامیون</legend>
          <label className="dl-list"><span>شمارهٔ لوله‌ها — بازه یا فهرست</span><textarea dir="ltr" rows={2} value={list} onChange={(e) => setList(e.target.value)} placeholder="P1201-P1208, P1215" /></label>
          <div className="dl-row">
            <span className="dl-thk" role="radiogroup" aria-label="ضخامت بارنامه">{thicknesses.map((x) => <button key={x} type="button" role="radio" aria-checked={thk === x} className={thk === x ? 'on' : ''} style={{ ['--c' as string]: colors.get(x) ?? '#64748b' }} onClick={() => setThk(x)}><i />{fa(x, 3)}″</button>)}
              <input inputMode="decimal" dir="ltr" placeholder="ضخامت دیگر" aria-label="ضخامت دیگر" onChange={(e) => setThk(num(e.target.value))} /></span>
            <label className="dl-all"><span>طول همه (m)</span><input inputMode="decimal" dir="ltr" value={allLen} onChange={(e) => setAllLen(e.target.value)} /></label>
          </div>
          {nos.length > 0 && (
            <ul className="dl-pipes">{nos.map((n) => { const isDup = dup.has(n); const c = thks[n] !== undefined ? thks[n] : thk; return (
              <li key={n} className={isDup ? 'dup' : ''}>
                <i style={{ background: c != null ? colors.get(c) ?? '#64748b' : '#64748b' }} /><b dir="ltr">{n}</b>
                {isDup ? <small>قبلاً وارد شده — ثبت نمی‌شود</small> : <>
                  <input inputMode="decimal" dir="ltr" value={lens[n] ?? ''} placeholder={allLen || 'طول'} onChange={(e) => setLens({ ...lens, [n]: e.target.value })} aria-label={`طول ${n}`} />
                  <select dir="ltr" value={c ?? ''} onChange={(e) => setThks({ ...thks, [n]: e.target.value ? Number(e.target.value) : null })} aria-label={`ضخامت ${n}`}>{[...new Set([...thicknesses, ...(c != null ? [c] : [])])].map((x) => <option key={x} value={x}>{x}″</option>)}</select>
                </>}
              </li>) })}</ul>
          )}
        </fieldset>
        <footer className="dl-foot">
          <span className="im-helper" style={{ margin: 0 }}>{!load.length ? 'شمارهٔ لوله‌ها را بنویسید.' : missingLen ? `طول ${fa(missingLen)} شاخه مانده است.` : !(t.truckNo.trim() || t.billNo.trim()) ? 'شمارهٔ کامیون یا بارنامه را بنویسید.' : !t.depot.trim() ? 'دپوی تخلیه را انتخاب کنید.' : 'آماده برای تخلیه.'}</span>
          <button type="button" className="im-btn im-btn-primary" disabled={!ok} onClick={() => void save()}><Check size={15} /> تخلیهٔ {fa(load.length)} شاخه در {t.depot || 'دپو'}</button>
        </footer>
      </section>
      <section className="im-card dl-today" aria-label="کامیون‌های امروز">
        <header><b>امروز در کارگاه</b><small>{fa(trucks.length)} کامیون · {fa(trucks.reduce((s, x) => s + x.pipes.length, 0))} شاخه · {fa(trucks.reduce((s, x) => s + x.pipes.reduce((a, p) => a + (p.lengthM ?? 0), 0), 0), 1)} متر</small></header>
        {trucks.length === 0 ? <p className="dl-empty"><X size={14} aria-hidden /> امروز هنوز کامیونی ثبت نشده است.</p> : (
          <ul>{trucks.map((x, i) => (
            <li key={`${x.truckNo}|${x.billNo}|${i}`}>
              <TrailerLoad pipes={x.pipes} colors={colors} size="sm" />
              <span><b>{x.truckNo || 'بدون پلاک'}</b><small>بارنامه <bdi dir="ltr">{x.billNo || '—'}</bdi> · {fa(x.pipes.length)} شاخه</small><small className="dl-to"><Warehouse size={12} aria-hidden /> {x.depot || 'بدون دپو'}</small>
                <small className="dl-nos" dir="ltr">{x.pipes.slice(0, 6).map((p) => p.no).join(' · ')}{x.pipes.length > 6 ? ' …' : ''}</small></span>
            </li>))}</ul>
        )}
        <p className="dl-note">لوله‌ها پس از <b>امضا و ارسال صورتجلسهٔ ورود لوله</b> در شناسنامهٔ لوله‌ها ثبت می‌شوند و در گام «ریسه از دپو» در دپوی خود دیده می‌شوند.</p>
      </section>
    </div>
  )
}
