import { useEffect, useMemo, useRef, useState } from 'react'
import { Copy, Download, FileText, Loader2, Paperclip, Plus, Save, Search, Trash2, Upload } from 'lucide-react'
import { ANY_CITY, blankCityRate, blankRateYear, jalaliYear, rial, type CityRate, type RateYear } from '../../lib/claim'
import { todayIso } from '../../lib/fa'
import { deleteRateYear, loadRateYears, rateDocUrl, saveRateYear, uploadRateDoc } from '../../repo/travelRepo'
import { downloadWorkbook } from '../../../scheduling/lib/exportXlsx'
import { Field } from '../ui'

type MoneyKey = { [K in keyof CityRate]: CityRate[K] extends number ? K : never }[keyof CityRate]
const LEGACY_COLS: { key: MoneyKey; label: string }[] = [
  { key: 'hotel', label: 'هتل (شخصی)' }, { key: 'guesthouse', label: 'مهمانسرا' }, { key: 'dormitory', label: 'چادر' }, { key: 'caravan', label: 'کاروان' },
  { key: 'transfer', label: 'ایاب‌وذهاب: منزل ↔ فرودگاه / ایستگاه' },
  { key: 'transfer_site', label: 'ایاب‌وذهاب: فرودگاه / ایستگاه ↔ محل مأموریت' },
]
/** the fare columns of the directive's table, in the order of the Excel file too */
const FARE_COLS: { key: MoneyKey; label: string; hint: string }[] = [
  { key: 'air', label: 'فرودگاه', hint: 'برای تهران و حومه: مهرآباد' },
  { key: 'air2', label: 'فرودگاه امام', hint: 'وقتی شهر سفر «… فرودگاه امام» نوشته شود' },
  { key: 'rail', label: 'راه‌آهن', hint: '' },
  { key: 'rail2', label: 'راه‌آهن شهر پایانه', hint: 'مثلاً کرج ← راه‌آهن تهران' },
  { key: 'bus', label: 'ترمینال', hint: '' },
]
const fa = (s: string | number) => String(s).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const toNum = (v: unknown) => Number(String(v ?? '').replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[^\d.]/g, '')) || 0
const yes = (v: unknown) => /^(1|true|بله|آری|✓|x|yes)$/i.test(String(v ?? '').trim())

/** a rial amount typed with or without separators, shown with them */
function Money({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return <input className="ms-input ms-money" dir="ltr" inputMode="numeric" aria-label={label} value={value ? rial(value) : ''} placeholder="۰" onChange={(e) => onChange(toNum(e.target.value))} />
}
function Card({ title, sub, children, action }: { title: string; sub?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="ms-card-flat p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12.5px] font-extrabold">{title}{sub && <span className="ms-muted font-normal"> {sub}</span>}</p>
        {action}
      </div>
      {children}
    </div>
  )
}

/**
 * «تنظیمات → هزینه‌ها»: the rates of each Jalali year. From 1405 a year holds the company's cost directive: meals,
 * the overnight stay by city group with / without invoice, the per-night difference for company lodging, the island
 * extras, the fare table to / from the terminals per city, and the rules for cities not in the table. A new directive
 * is entered as a new year (or started from the last one and edited), its scanned pages kept with it; the fare table
 * can also be filled from an Excel file. The claim of a mission uses the year of its start; approved claims keep their
 * amounts. Years before the directive keep their per-city rates.
 */
export function CostRates() {
  const [years, setYears] = useState<RateYear[] | null>(null)
  const [sel, setSel] = useState<number>(() => jalaliYear(todayIso()) ?? 1405)
  const [draft, setDraft] = useState<RateYear | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [q, setQ] = useState('')
  const xlsIn = useRef<HTMLInputElement>(null)
  const docIn = useRef<HTMLInputElement>(null)
  useEffect(() => { loadRateYears().then(setYears) }, [])
  const saved = years?.find((y) => y.year === sel) ?? null
  useEffect(() => {
    if (!years) return
    setDraft(saved ? structuredClone(saved) : null)
    setMsg(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, years])
  const prev = useMemo(() => years?.filter((y) => y.year < sel).sort((a, b) => b.year - a.year)[0] ?? null, [years, sel])
  if (!years) return <Loader2 className="animate-spin" aria-label="در حال بارگذاری" />

  const set = (p: Partial<RateYear>) => draft && setDraft({ ...draft, ...p })
  const setCity = (i: number, p: Partial<CityRate>) => draft && setDraft({ ...draft, cities: draft.cities.map((c, j) => (j === i ? { ...c, ...p } : c)) })
  async function save() {
    if (!draft) return
    const names = draft.cities.map((c) => c.city.trim()).filter(Boolean)
    if (new Set(names).size !== names.length) { setMsg({ ok: false, text: 'نام هر شهر فقط یک بار بیاید.' }); return }
    setBusy(true); setMsg(null)
    try { await saveRateYear(draft); setYears(await loadRateYears()); setMsg({ ok: true, text: `نرخ‌های سال ${fa(draft.year)} ذخیره شد. کلیم‌هایی که بعد از این محاسبه یا تأیید شوند از این نرخ‌ها استفاده می‌کنند؛ کلیم‌های تأییدشده تغییر نمی‌کنند.` }) }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }) }
    setBusy(false)
  }

  // ── the fare table in Excel: the same columns out and in
  const HEAD = ['شهر / شهرک', 'شهر پایانه (برای شهرک‌ها)', 'گروه یک', 'جزیره (کیش و قشم)', ...FARE_COLS.map((c) => c.label), 'توضیح']
  const exportFares = () => draft && void downloadWorkbook(`کرایه-وسائط-نقلیه-${draft.year}.xlsx`, {
    'کرایه وسائط نقلیه': [HEAD, ...draft.cities.map((c) => [c.city, c.via, c.group1 ? 'بله' : '', c.island ? 'بله' : '', ...FARE_COLS.map((f) => c[f.key] || null), c.note])],
  })
  async function importFares(file: File) {
    if (!draft) return
    try {
      const XLSX = await import('xlsx')
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' })
      const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, blankrows: false })
      const start = rows.findIndex((r) => String(r?.[0] ?? '').includes('شهر')) + 1
      const read = rows.slice(start).filter((r) => String(r?.[0] ?? '').trim()).map((r): CityRate => {
        const old = draft.cities.find((c) => c.city === String(r[0]).trim())
        const c = { ...(old ?? blankCityRate()), city: String(r[0]).trim(), via: String(r[1] ?? '').trim(), group1: yes(r[2]), island: yes(r[3]), note: String(r[4 + FARE_COLS.length] ?? '').trim() }
        FARE_COLS.forEach((f, i) => { c[f.key] = toNum(r[4 + i]) })
        return c
      })
      if (!read.length) throw new Error('در فایل ردیفی پیدا نشد. ستون اول باید «شهر / شهرک» باشد (مثل فایل خروجی همین صفحه).')
      setDraft({ ...draft, cities: read })
      setMsg({ ok: true, text: `${fa(read.length)} ردیف از فایل خوانده شد. پس از بررسی، «ذخیره» را بزنید.` })
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }) }
  }
  async function addDocs(files: FileList) {
    if (!draft) return
    setBusy(true)
    try { const paths = []; for (const f of Array.from(files)) paths.push(await uploadRateDoc(draft.year, f)); set({ docs: [...draft.docs, ...paths] }); setMsg({ ok: true, text: 'پیوست اضافه شد؛ برای نگه داشتن آن «ذخیره» را بزنید.' }) }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }) }
    setBusy(false)
  }

  const yearsShown = [...new Set([...years.map((y) => y.year), sel, (jalaliYear(todayIso()) ?? 1405) + 1])].sort((a, b) => b - a)
  const shown = draft ? draft.cities.map((c, i) => ({ c, i })).filter(({ c }) => !q.trim() || c.city.includes(q.trim()) || c.via.includes(q.trim())) : []
  const noGroup1 = !!draft && draft.scheme === 2 && draft.cities.length > 0 && !draft.cities.some((c) => c.group1)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="سال">
          <select className="ms-select" value={sel} onChange={(e) => setSel(Number(e.target.value))}>
            {yearsShown.map((y) => <option key={y} value={y}>{fa(y)}{years.some((x) => x.year === y) ? '' : ' (تعریف نشده)'}</option>)}
          </select>
        </Field>
        {!draft && (
          <>
            <button className="ms-btn ms-btn-primary ms-btn-sm" onClick={() => setDraft(blankRateYear(sel, 2))}><Plus size={13} aria-hidden /> دستورالعمل تازهٔ سال {fa(sel)}</button>
            {prev && <button className="ms-btn ms-btn-sm" onClick={() => setDraft({ ...structuredClone(prev), year: sel, docs: [] })}><Copy size={13} aria-hidden /> شروع از نرخ‌های {fa(prev.year)} و ویرایش</button>}
          </>
        )}
      </div>

      {draft && draft.scheme === 1 && (
        <>
          <p className="ms-muted text-[12px] leading-6">نرخ‌های این سال پیش از دستورالعمل جدید و به تفکیک شهر ثبت شده‌اند و کلیم‌های همین سال با همین جدول حساب می‌شوند.</p>
          <Card title="وعده‌های غذا" sub="(ریال، برای همهٔ شهرها)">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="صبحانه"><Money label="صبحانه" value={draft.breakfast} onChange={(n) => set({ breakfast: n })} /></Field>
              <Field label="ناهار"><Money label="ناهار" value={draft.lunch} onChange={(n) => set({ lunch: n })} /></Field>
              <Field label="شام"><Money label="شام" value={draft.dinner} onChange={(n) => set({ dinner: n })} /></Field>
            </div>
          </Card>
          <Card title="اسکان (هر شب) و ایاب‌وذهاب درون‌شهری به تفکیک شهر" sub="(ریال)" action={<button className="ms-btn ms-btn-sm" onClick={() => set({ cities: [...draft.cities, blankCityRate()] })}><Plus size={13} aria-hidden /> شهر</button>}>
            <div className="ms-scroll-x">
              <table className="ms-ttable" style={{ minWidth: 900 }}>
                <thead><tr><th>شهر</th>{LEGACY_COLS.map((c) => <th key={c.key} className="ms-c">{c.label}</th>)}<th /></tr></thead>
                <tbody>{draft.cities.map((c, i) => (
                  <tr key={i}>
                    <td style={{ minWidth: 130 }}><input className="ms-input" value={c.city} onChange={(e) => setCity(i, { city: e.target.value })} placeholder="نام شهر" aria-label="نام شهر" /></td>
                    {LEGACY_COLS.map((col) => <td key={col.key} style={{ minWidth: 150 }}><Money label={`${col.label} ${c.city}`} value={c[col.key]} onChange={(n) => setCity(i, { [col.key]: n })} /></td>)}
                    <td><button className="ms-btn ms-btn-ghost ms-btn-icon" aria-label={`حذف ${c.city || 'ردیف'}`} onClick={() => set({ cities: draft.cities.filter((_, j) => j !== i) })}><Trash2 size={14} aria-hidden /></button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <p className="ms-muted mt-2 text-[11.5px] leading-6">ردیف «{ANY_CITY}» برای هر شهری که ردیف جدا ندارد به کار می‌رود.</p>
          </Card>
        </>
      )}

      {draft && draft.scheme === 2 && (
        <>
          <Card title="دستورالعمل" sub="(شماره و تصویر صفحه‌ها، برای مراجعه)">
            <div className="flex flex-col gap-2">
              <Field label="شماره یا عنوان دستورالعمل"><input className="ms-input" value={draft.note} onChange={(e) => set({ note: e.target.value })} placeholder="مثلاً: ۱۴۰۵/ت/م_۳۰۹/۱/۰۴-۱، قابل اجرا از ۱۴۰۵/۱/۱" /></Field>
              <div className="flex flex-wrap items-center gap-2">
                {draft.docs.map((d, i) => (
                  <span key={d} className="ms-pill inline-flex items-center gap-1">
                    <button className="inline-flex items-center gap-1" onClick={async () => window.open(await rateDocUrl(d), '_blank', 'noopener')}><FileText size={12} aria-hidden /> صفحهٔ {fa(i + 1)}</button>
                    <button aria-label={`حذف صفحهٔ ${fa(i + 1)}`} onClick={() => set({ docs: draft.docs.filter((x) => x !== d) })}><Trash2 size={11} aria-hidden /></button>
                  </span>
                ))}
                <button className="ms-btn ms-btn-sm" disabled={busy} onClick={() => docIn.current?.click()}><Paperclip size={13} aria-hidden /> پیوست تصویر یا PDF دستورالعمل</button>
                <input ref={docIn} type="file" hidden multiple accept="image/*,application/pdf" onChange={(e) => { if (e.target.files?.length) void addDocs(e.target.files); e.target.value = '' }} />
              </div>
            </div>
          </Card>

          <Card title="هزینهٔ عامل غذا" sub={`(ریال، هر وعده · جمع روزانه ${rial(draft.breakfast + draft.lunch + draft.dinner)})`}>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="صبحانه"><Money label="صبحانه" value={draft.breakfast} onChange={(n) => set({ breakfast: n })} /></Field>
              <Field label="ناهار"><Money label="ناهار" value={draft.lunch} onChange={(n) => set({ lunch: n })} /></Field>
              <Field label="شام"><Money label="شام" value={draft.dinner} onChange={(n) => set({ dinner: n })} /></Field>
            </div>
          </Card>

          <Card title="هزینهٔ اقامت شبانه در هتل" sub="(ریال، هر شب؛ گروه هر شهر در جدول کرایه‌ها تعیین می‌شود)">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="گروه یک · بدون صورتحساب"><Money label="گروه یک بدون صورتحساب" value={draft.lodging_g1_plain} onChange={(n) => set({ lodging_g1_plain: n })} /></Field>
              <Field label="گروه یک · با صورتحساب"><Money label="گروه یک با صورتحساب" value={draft.lodging_g1_invoice} onChange={(n) => set({ lodging_g1_invoice: n })} /></Field>
              <Field label="گروه دو · بدون صورتحساب"><Money label="گروه دو بدون صورتحساب" value={draft.lodging_g2_plain} onChange={(n) => set({ lodging_g2_plain: n })} /></Field>
              <Field label="گروه دو · با صورتحساب"><Money label="گروه دو با صورتحساب" value={draft.lodging_g2_invoice} onChange={(n) => set({ lodging_g2_invoice: n })} /></Field>
            </div>
            {noGroup1 && <p className="mt-2 text-[11.5px] leading-6" style={{ color: 'var(--ms-warn)' }}>هنوز هیچ شهری در جدول کرایه‌ها «گروه یک» علامت نخورده است؛ تا آن موقع همهٔ شب‌های هتل با نرخ گروه دو حساب می‌شوند.</p>}
          </Card>

          <Card title="مابه‌التفاوت قابل پرداخت برای هر شب استفاده از تسهیلات اقامتی شرکت" sub="(ریال)">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="مهمانسرا"><Money label="مهمانسرا" value={draft.diff_guesthouse} onChange={(n) => set({ diff_guesthouse: n })} /></Field>
              <Field label="کاروان"><Money label="کاروان" value={draft.diff_caravan} onChange={(n) => set({ diff_caravan: n })} /></Field>
              <Field label="چادر"><Money label="چادر" value={draft.diff_tent} onChange={(n) => set({ diff_tent: n })} /></Field>
            </div>
          </Card>

          <Card title="جزایر کیش و قشم" sub="(شهرهایی که در جدول «جزیره» علامت خورده‌اند)">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="افزایش هزینهٔ عامل غذا (درصد)"><input className="ms-input" dir="ltr" inputMode="numeric" value={fa(draft.island_meal_pct)} onChange={(e) => set({ island_meal_pct: toNum(e.target.value) })} aria-label="افزایش غذا در جزایر" /></Field>
              <Field label="افزایش اقامت، درصدی از نرخ گروه یک"><input className="ms-input" dir="ltr" inputMode="numeric" value={fa(draft.island_lodging_pct)} onChange={(e) => set({ island_lodging_pct: toNum(e.target.value) })} aria-label="افزایش اقامت در جزایر" /></Field>
            </div>
            <p className="ms-muted mt-2 text-[11.5px] leading-6">طبق دستورالعمل: هزینهٔ عامل غذا {fa(draft.island_meal_pct)}٪ و اقامت به میزان {fa(draft.island_lodging_pct)}٪ نرخ گروه یک به جدول اضافه می‌شود؛ یعنی هر شب هتل = نرخ گروه یک + {fa(draft.island_lodging_pct)}٪ آن.</p>
          </Card>

          <Card title="کرایهٔ وسیلهٔ نقلیه تا فرودگاه / راه‌آهن / ترمینال" sub="(ریال، هر مسیر)"
            action={<span className="flex flex-wrap gap-1.5">
              <button className="ms-btn ms-btn-sm" onClick={exportFares}><Download size={13} aria-hidden /> خروجی اکسل</button>
              <button className="ms-btn ms-btn-sm" onClick={() => xlsIn.current?.click()}><Upload size={13} aria-hidden /> بارگذاری از اکسل</button>
              <input ref={xlsIn} type="file" hidden accept=".xlsx,.xls" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFares(f); e.target.value = '' }} />
              <button className="ms-btn ms-btn-sm" onClick={() => { set({ cities: [blankCityRate(), ...draft.cities] }); setQ('') }}><Plus size={13} aria-hidden /> شهر</button>
            </span>}>
            <div className="relative mb-2 max-w-xs">
              <Search size={14} className="pointer-events-none absolute top-1/2 -translate-y-1/2" style={{ insetInlineStart: 10, color: 'var(--ms-muted)' }} aria-hidden />
              <input className="ms-input" style={{ paddingInlineStart: 30 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="جستجوی شهر" aria-label="جستجوی شهر" />
            </div>
            <div className="ms-scroll-x">
              <table className="ms-ttable" style={{ minWidth: 1180 }}>
                <thead><tr>
                  <th>شهر / شهرک</th><th title="برای شهرک‌ها و حومه: شهری که فرودگاه و ایستگاهش استفاده می‌شود">شهر پایانه</th>
                  <th className="ms-c">گروه یک</th><th className="ms-c">جزیره</th>
                  {FARE_COLS.map((c) => <th key={c.key} className="ms-c" title={c.hint}>{c.label}</th>)}<th>توضیح</th><th />
                </tr></thead>
                <tbody>{shown.map(({ c, i }) => (
                  <tr key={i}>
                    <td style={{ minWidth: 130 }}><input className="ms-input" value={c.city} onChange={(e) => setCity(i, { city: e.target.value })} placeholder="نام شهر" aria-label="نام شهر" /></td>
                    <td style={{ minWidth: 110 }}><input className="ms-input" value={c.via} onChange={(e) => setCity(i, { via: e.target.value })} placeholder="—" aria-label={`شهر پایانهٔ ${c.city}`} /></td>
                    <td className="ms-c"><input type="checkbox" checked={c.group1} onChange={(e) => setCity(i, { group1: e.target.checked })} aria-label={`گروه یک: ${c.city}`} /></td>
                    <td className="ms-c"><input type="checkbox" checked={c.island} onChange={(e) => setCity(i, { island: e.target.checked })} aria-label={`جزیره: ${c.city}`} /></td>
                    {FARE_COLS.map((f) => <td key={f.key} style={{ minWidth: 120 }}><Money label={`${f.label} ${c.city}`} value={c[f.key]} onChange={(n) => setCity(i, { [f.key]: n })} /></td>)}
                    <td style={{ minWidth: 160 }}><input className="ms-input" value={c.note} onChange={(e) => setCity(i, { note: e.target.value })} aria-label={`توضیح ${c.city}`} /></td>
                    <td><button className="ms-btn ms-btn-ghost ms-btn-icon" aria-label={`حذف ${c.city || 'ردیف'}`} onClick={() => set({ cities: draft.cities.filter((_, j) => j !== i) })}><Trash2 size={14} aria-hidden /></button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <p className="ms-muted mt-2 text-[11.5px] leading-6">
              برای هر سفر هوایی، ریلی یا اتوبوسی دو کرایه حساب می‌شود: در شهر محل سکونت (منزل ↔ پایانه) و در شهر مأموریت (پایانه ↔ محل مأموریت).
              شهرک‌ها و حومه (مثل شاهین شهر) با «شهر پایانه» ثبت می‌شوند و برای کسی به کار می‌روند که در کلیم آن را محل سکونت خود بنویسد.
              «فرودگاه امام» وقتی به کار می‌رود که در سفر، شهر «تهران - فرودگاه امام» نوشته شده باشد. خانهٔ خالی یعنی آن پایانه در جدول نیست و بندهای زیر اعمال می‌شود.
            </p>
          </Card>

          <Card title="شهرهای خارج از جدول" sub="(ریال)">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="الف · سایر مراکز استان، هر مسیر"><Money label="سایر مراکز استان" value={draft.other_center} onChange={(n) => set({ other_center: n })} /></Field>
              <Field label="ب · سایر شهرها، تا فرودگاه"><Money label="سایر شهرها فرودگاه" value={draft.other_air} onChange={(n) => set({ other_air: n })} /></Field>
              <Field label="ب · سایر شهرها، تا راه‌آهن / ترمینال"><Money label="سایر شهرها راه‌آهن" value={draft.other_ground} onChange={(n) => set({ other_ground: n })} /></Field>
              <Field label="ج · از حومه تا پایانه، هر کیلومتر"><Money label="هر کیلومتر" value={draft.per_km} onChange={(n) => set({ per_km: n })} /></Field>
            </div>
            <p className="ms-muted mt-2 text-[11.5px] leading-6">بند ج: کسی که در حومهٔ یکی از شهرهای جدول زندگی می‌کند و نام آن در جدول نیست، در کلیم فاصلهٔ محل سکونت تا شهر را می‌نویسد؛ فاصله × نرخ هر کیلومتر به کرایهٔ آن شهر اضافه می‌شود.</p>
          </Card>
        </>
      )}

      {draft && (
        <>
          {msg && <p role={msg.ok ? 'status' : 'alert'} className="text-[12px]" style={{ color: msg.ok ? 'var(--ms-good)' : 'var(--ms-bad)' }}>{msg.text}</p>}
          <div className="flex flex-wrap gap-2">
            <button className="ms-btn ms-btn-primary" disabled={busy} onClick={save}>{busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Save size={15} aria-hidden />} ذخیرهٔ نرخ‌های سال {fa(draft.year)}</button>
            {saved && <button className="ms-btn ms-btn-ghost" disabled={busy} onClick={async () => { if (!confirm(`نرخ‌های سال ${fa(saved.year)} حذف شود؟ کلیم‌های تأییدشده تغییر نمی‌کنند.`)) return; setBusy(true); try { await deleteRateYear(saved.year); setYears(await loadRateYears()) } finally { setBusy(false) } }}><Trash2 size={14} aria-hidden /> حذف این سال</button>}
          </div>
        </>
      )}
    </div>
  )
}
