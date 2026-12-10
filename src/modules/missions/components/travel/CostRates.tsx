import { useEffect, useMemo, useState } from 'react'
import { Copy, Loader2, Plus, Save, Trash2 } from 'lucide-react'
import { ANY_CITY, jalaliYear, rial, type CityRate, type RateYear } from '../../lib/claim'
import { todayIso } from '../../lib/fa'
import { deleteRateYear, loadRateYears, saveRateYear } from '../../repo/travelRepo'
import { Field } from '../ui'

const CITY_COLS: { key: keyof Omit<CityRate, 'city'>; label: string }[] = [
  { key: 'hotel', label: 'هتل (شخصی)' }, { key: 'guesthouse', label: 'مهمانسرا' }, { key: 'dormitory', label: 'خوابگاه' }, { key: 'caravan', label: 'کاروان' },
  { key: 'transfer', label: 'ایاب‌وذهاب: منزل ↔ فرودگاه / ایستگاه' },
  { key: 'transfer_site', label: 'ایاب‌وذهاب: فرودگاه / ایستگاه ↔ محل مأموریت' },
]
const blankCity = (city = ''): CityRate => ({ city, hotel: 0, guesthouse: 0, caravan: 0, dormitory: 0, company_facility: 0, transfer: 0, transfer_site: 0 })
const fa = (s: string | number) => String(s).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const toNum = (v: string) => Number(v.replace(/[^\d۰-۹]/g, '').replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)))) || 0

/** a rial amount typed with or without separators, shown with them */
function Money({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return <input className="ms-input ms-money" dir="ltr" inputMode="numeric" aria-label={label} value={value ? rial(value) : ''} placeholder="۰" onChange={(e) => onChange(toNum(e.target.value))} />
}

/**
 * «تنظیمات → هزینه‌ها»: the rates of each Jalali year — meals (the same everywhere) and, per city, lodging by type and
 * two intra-city transfers (home ↔ airport / station in the home city, airport / station ↔ workplace in the mission city). The claim of a mission uses the year of its start; a city without a row uses «سایر شهرها».
 */
export function CostRates() {
  const [years, setYears] = useState<RateYear[] | null>(null)
  const [sel, setSel] = useState<number>(() => jalaliYear(todayIso()) ?? 1405)
  const [draft, setDraft] = useState<RateYear | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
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

  const yearsShown = [...new Set([...years.map((y) => y.year), sel, (jalaliYear(todayIso()) ?? 1405) + 1])].sort((a, b) => b - a)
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
            <button className="ms-btn ms-btn-primary ms-btn-sm" onClick={() => setDraft({ year: sel, breakfast: 0, lunch: 0, dinner: 0, note: '', cities: [blankCity('تهران'), blankCity(ANY_CITY)] })}><Plus size={13} aria-hidden /> تعریف نرخ‌های سال {fa(sel)}</button>
            {prev && <button className="ms-btn ms-btn-sm" onClick={() => setDraft({ ...structuredClone(prev), year: sel })}><Copy size={13} aria-hidden /> شروع از نرخ‌های {fa(prev.year)}</button>}
          </>
        )}
      </div>

      {draft && (
        <>
          <div className="ms-card-flat p-4">
            <p className="mb-2 text-[12.5px] font-extrabold">وعده‌های غذا (ریال، برای همهٔ شهرها)</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="صبحانه"><Money label="صبحانه" value={draft.breakfast} onChange={(n) => set({ breakfast: n })} /></Field>
              <Field label="ناهار"><Money label="ناهار" value={draft.lunch} onChange={(n) => set({ lunch: n })} /></Field>
              <Field label="شام"><Money label="شام" value={draft.dinner} onChange={(n) => set({ dinner: n })} /></Field>
            </div>
          </div>

          <div className="ms-card-flat p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12.5px] font-extrabold">اسکان (هر شب) و ایاب‌وذهاب درون‌شهری به تفکیک شهر — ریال <span className="ms-muted font-normal">(مهمانسرا، خوابگاه و کاروان = تسهیلات شرکتی)</span></p>
              <button className="ms-btn ms-btn-sm" onClick={() => set({ cities: [...draft.cities, blankCity()] })}><Plus size={13} aria-hidden /> شهر</button>
            </div>
            <div className="ms-scroll-x">
              <table className="ms-ttable" style={{ minWidth: 900 }}>
                <thead><tr><th>شهر</th>{CITY_COLS.map((c) => <th key={c.key} className="ms-c">{c.label}</th>)}<th /></tr></thead>
                <tbody>
                  {draft.cities.map((c, i) => (
                    <tr key={i}>
                      <td style={{ minWidth: 130 }}><input className="ms-input" value={c.city} onChange={(e) => setCity(i, { city: e.target.value })} placeholder="نام شهر" aria-label="نام شهر" /></td>
                      {CITY_COLS.map((col) => <td key={col.key} style={{ minWidth: 150 }}><Money label={`${col.label} ${c.city}`} value={c[col.key]} onChange={(n) => setCity(i, { [col.key]: n })} /></td>)}
                      <td><button className="ms-btn ms-btn-ghost ms-btn-icon" aria-label={`حذف ${c.city || 'ردیف'}`} onClick={() => set({ cities: draft.cities.filter((_, j) => j !== i) })}><Trash2 size={14} aria-hidden /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="ms-muted mt-2 text-[11.5px] leading-6">
              ردیف «{ANY_CITY}» برای هر شهری که ردیف جدا ندارد به کار می‌رود. ایاب‌وذهاب درون‌شهری برای هر سفر هوایی، ریلی یا اتوبوسی دو بار حساب می‌شود: «منزل ↔ فرودگاه / ایستگاه» به نرخ شهر محل سکونت و «فرودگاه / ایستگاه ↔ محل مأموریت» به نرخ شهر مأموریت (در رفت: منزل تا فرودگاه و فرودگاه تا محل مأموریت؛ در برگشت: محل مأموریت تا فرودگاه و فرودگاه تا منزل).
            </p>
          </div>

          <Field label="یادداشت (مثلاً شمارهٔ بخشنامه)"><input className="ms-input" value={draft.note} onChange={(e) => set({ note: e.target.value })} /></Field>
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
