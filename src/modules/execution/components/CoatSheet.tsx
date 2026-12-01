import { useState } from 'react'
import { Check, ShieldCheck, X } from 'lucide-react'
import { fa } from './common'
import { FJ_CLOCKS } from '../lib/formCatalog'
import { dewPoint, type CoatInput } from '../lib/lineWork'

const parseNum = (v: string) => { const n = Number(v.replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٫,]/g, '.')); return v.trim() === '' || !Number.isFinite(n) ? null : n }
/** the sheet's fields entered as numbers (the rest are choices or text) */
const NUMS = ['humidity', 'ambientC', 'dewC', 'pipeC', 'airPressure', 'rough1', 'rough2', 'rough3', 'rough4']
/** the materials of the sheet: carried from the last coating sheet of the project (the same batch is used for days) */
export const COAT_MATERIALS = ['maker', 'sleeveType', 'prodNo', 'prodDate', 'primerType', 'baseNo', 'baseDate', 'baseMix', 'cureNo', 'cureDate', 'cureMix']
type Opt = [string, string, ('acc' | 'rej')?]
export interface CoatTarget { key: string; no: string }

/**
 * «پوشش سرجوش» on the line workbench: the field-joint coating sheet (Coating1) of the joints coated together — the
 * conditions, the surface preparation and the sleeve and primer once for all of them, and for each joint the coating
 * thickness at four points around 3, 6, 9 and 12 o'clock with its verdict. Each joint becomes one sheet of the day's minute.
 */
export function CoatSheet({ joints, carried, disabled, onClose, onSave, title = 'پوشش سرجوش' }: {
  /** the welds coated together: a key and the weld number */ joints: CoatTarget[]; carried: Record<string, string>; disabled: boolean; onClose: () => void; onSave: (xs: { key: string; x: CoatInput }[]) => Promise<void>; title?: string
}) {
  const [sh, setSh] = useState<Record<string, string>>(() => ({ ...carried }))
  const [pts, setPts] = useState<Record<string, string>>({})
  const [res, setRes] = useState<Record<string, { result: 'acc' | 'rej'; remark: string }>>(() => Object.fromEntries(joints.map((s) => [s.key, { result: 'acc', remark: '' }])))
  const put = (k: string) => (e: { target: { value: string } }) => setSh((o) => ({ ...o, [k]: e.target.value }))
  const T = ({ k, label, unit, ltr }: { k: string; label: string; unit?: string; ltr?: boolean }) => (
    <label className="lw-field"><span>{label}</span>{unit
      ? <span className="lw-unit"><input inputMode="decimal" dir="ltr" value={sh[k] ?? ''} onChange={put(k)} /><em>{unit}</em></span>
      : <input dir={ltr ? 'ltr' : 'auto'} value={sh[k] ?? ''} onChange={put(k)} />}</label>
  )
  const S = ({ k, label, opts }: { k: string; label: string; opts: Opt[] }) => (
    <div className="lw-field lw-seg"><span>{label}</span>
      <span className="lw-res lw-res-wide" role="radiogroup" aria-label={label}>{opts.map(([v, l, tone]) => { const on = sh[k] === v; return (
        <button key={v} type="button" role="radio" aria-checked={on} className={on ? `on ${tone ?? ''}` : ''} onClick={() => setSh((o) => ({ ...o, [k]: on ? '' : v }))}>{l}</button>
      ) })}</span></div>
  )
  const okRej: Opt[] = [['ok', 'تأیید', 'acc'], ['rej', 'مردود', 'rej']], hasNo: Opt[] = [['none', 'ندارد', 'acc'], ['has', 'دارد', 'rej']], okBad: Opt[] = [['ok', 'مناسب', 'acc'], ['bad', 'نامناسب', 'rej']]
  // dew point from the air, and the rule: the pipe at least 3 °C above it
  const amb = parseNum(sh.ambientC ?? ''), rh = parseNum(sh.humidity ?? ''), pipe = parseNum(sh.pipeC ?? '')
  const dewCalc = amb != null && rh != null ? dewPoint(amb, rh) : null
  const dew = parseNum(sh.dewC ?? '') ?? dewCalc
  const tooCold = pipe != null && dew != null && pipe < dew + 3
  const roughs = [1, 2, 3, 4].map((n) => parseNum(sh[`rough${n}`] ?? '')).filter((x): x is number => x != null)
  const roughLow = roughs.some((x) => x < 65)
  const ptKey = (j: string, h: number, n: number) => `${j}|t${h}_${n}`
  const copyFirst = () => { const f = joints[0].key; setPts((o) => { const out = { ...o }; for (const s of joints) for (const h of FJ_CLOCKS) for (let n = 1; n <= 4; n++) out[ptKey(s.key, h, n)] = o[ptKey(f, h, n)] ?? ''; return out }) }
  const save = () => {
    const sheet: CoatInput['sheet'] = {}
    for (const [k, v] of Object.entries(sh)) sheet[k] = NUMS.includes(k) ? parseNum(v) : v
    if (sheet.dewC == null && dewCalc != null) sheet.dewC = dewCalc
    void onSave(joints.map((s) => {
      const points: CoatInput['points'] = {}
      for (const h of FJ_CLOCKS) for (let n = 1; n <= 4; n++) points[`t${h}_${n}`] = parseNum(pts[ptKey(s.key, h, n)] ?? '')
      return { key: s.key, x: { sheet, points, result: res[s.key].result, remark: res[s.key].remark } }
    }))
  }
  const names = joints.map((s) => s.no)
  return (
    <div className="im-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="im-modal lw-lowmodal lw-coatmodal" role="dialog" aria-modal="true" aria-label={title}>
        <header className="lw-low-head">
          <span className="lw-low-ico coat" aria-hidden><ShieldCheck size={20} /></span>
          <div><div className="im-modal-title">{title} — {names.length === 1 ? <bdi dir="ltr">{names[0]}</bdi> : `${fa(names.length)} سرجوش`}</div>
            <small>برگ «گزارش روزانه عملیات اعمال پوشش سرجوش»؛ هر سرجوش یک برگ{names.length > 1 && <> · <bdi dir="ltr">{names.slice(0, 6).join(' · ')}{names.length > 6 ? ' …' : ''}</bdi></>}</small></div>
          <button type="button" className="im-modal-close" onClick={onClose} aria-label="بستن"><X size={16} /></button>
        </header>
        <div className="lw-low-body">
          <fieldset className="lw-check"><legend>شرایط محیطی</legend>
            <div className="lw-check-row">{T({ k: 'time', label: 'ساعت', ltr: true })}{T({ k: 'ambientC', label: 'درجه حرارت محیط', unit: '°C' })}{T({ k: 'humidity', label: 'رطوبت نسبی', unit: '٪' })}</div>
            <div className="lw-check-row">
              <label className="lw-field"><span>نقطهٔ شبنم</span><span className="lw-unit"><input inputMode="decimal" dir="ltr" value={sh.dewC ?? ''} onChange={put('dewC')} placeholder={dewCalc != null ? String(dewCalc) : ''} /><em>°C</em></span></label>
              {T({ k: 'pipeC', label: 'درجه حرارت سطح لوله', unit: '°C' })}
            </div>
            {dewCalc != null && !sh.dewC && <p className="lw-note">نقطهٔ شبنم از دما و رطوبت حساب شد: <b dir="ltr">{dewCalc} °C</b> (اگر خالی بماند همین ثبت می‌شود).</p>}
            {tooCold && <p className="lw-note bad">دمای سطح لوله کمتر از ۳ درجه بالای نقطهٔ شبنم است؛ اعمال پوشش در این شرایط مجاز نیست.</p>}
            {S({ k: 'weather', label: 'وضعیت جوی', opts: [['ok', 'مناسب', 'acc'], ['rainy', 'بارانی', 'rej'], ['stormy', 'طوفانی (باد و خاک)', 'rej']] })}
          </fieldset>
          <fieldset className="lw-check"><legend>سندبلاست و آماده‌سازی سطح</legend>
            {S({ k: 'sandCond', label: 'وضعیت شن سندبلاست', opts: [['ok', 'تأیید', 'acc'], ['soil', 'خاک زیاد', 'rej'], ['wet', 'مرطوب', 'rej'], ['greasy', 'آلوده به چربی', 'rej']] })}
            {S({ k: 'grading', label: 'دانه‌بندی', opts: okBad })}
            <div className="lw-check-row">{T({ k: 'airPressure', label: 'فشار هوای سندبلاست', unit: 'psi' })}</div>
            <div className="lw-check-row">{S({ k: 'airMoist', label: 'رطوبت همراه هوا', opts: hasNo })}{S({ k: 'airOil', label: 'روغن همراه هوا', opts: hasNo })}</div>
            {S({ k: 'airOk', label: 'وضعیت هوای سندبلاست', opts: okBad })}
            {S({ k: 'cleanliness', label: 'درجهٔ تمیزی سطح SA 2½', opts: [['ok', 'تأیید', 'acc'], ['rej', 'مردود', 'rej'], ['redo', 'آماده‌سازی مجدد']] })}
            <div className="lw-check-row">{[1, 2, 3, 4].map((n) => <span key={n} className="lw-field-sm">{T({ k: `rough${n}`, label: `زبری (${fa(n)})`, unit: 'µm' })}</span>)}</div>
            {roughLow && <p className="lw-note bad">زبری کمتر از ۶۵ میکرون است.</p>}
            {S({ k: 'roughOk', label: 'میزان زبری سطح (حداقل ۶۵ میکرون)', opts: okRej })}
            {S({ k: 'cutback', label: 'زبری لوله در محل CUT BACK', opts: okRej })}
            {S({ k: 'contam', label: 'آلودگی سطح لوله (نمک، روغن، گرد و خاک)', opts: hasNo })}
          </fieldset>
          <fieldset className="lw-check"><legend>غلاف حرارتی انقباضی و پرایمر</legend>
            {Object.keys(carried).length > 0 && <p className="lw-note">از آخرین برگ پوشش پروژه پر شد؛ اگر بچ عوض شده اصلاح کنید.</p>}
            <div className="lw-check-row">{T({ k: 'maker', label: 'شرکت و کشور سازنده' })}{T({ k: 'sleeveType', label: 'نوع عایق سرجوش' })}</div>
            <div className="lw-check-row">{T({ k: 'prodNo', label: 'شمارهٔ تولید', ltr: true })}{T({ k: 'prodDate', label: 'تاریخ تولید', ltr: true })}</div>
            {T({ k: 'primerType', label: 'پرایمر اپوکسی دوجزئی — نوع و کد' })}
            <div className="lw-check-row">{T({ k: 'baseNo', label: 'Base-A · شمارهٔ تولید', ltr: true })}{T({ k: 'baseDate', label: 'Base-A · تاریخ تولید', ltr: true })}{T({ k: 'baseMix', label: 'Base-A · نسبت ترکیب' })}</div>
            <div className="lw-check-row">{T({ k: 'cureNo', label: 'Cure-B · شمارهٔ تولید', ltr: true })}{T({ k: 'cureDate', label: 'Cure-B · تاریخ تولید', ltr: true })}{T({ k: 'cureMix', label: 'Cure-B · نسبت ترکیب' })}</div>
          </fieldset>
          <fieldset className="lw-check"><legend>ضخامت‌سنجی (میکرون) و نتیجه</legend>
            {joints.length > 1 && <button type="button" className="im-link" onClick={copyFirst}>ضخامت‌های سرجوش اول برای همه</button>}
            {joints.map((s) => { const k = s.key, r = res[k]; return (
              <div key={k} className={`lw-coatj${r.result === 'rej' ? ' bad' : ''}`}>
                <div className="lw-jtop"><b dir="ltr">{s.no}</b>
                  <span className="lw-res" role="radiogroup" aria-label={`نتیجه ${s.no}`}>{(['acc', 'rej'] as const).map((v) => <button key={v} type="button" role="radio" aria-checked={r.result === v} className={r.result === v ? `on ${v}` : ''} onClick={() => setRes((o) => ({ ...o, [k]: { ...o[k], result: v } }))}>{v === 'acc' ? 'پذیرفته' : 'مردود'}</button>)}</span></div>
                <div className="lw-thkgrid" role="group" aria-label={`ضخامت ${s.no}`}>
                  <span />{[1, 2, 3, 4].map((n) => <b key={n}>نقطهٔ {fa(n)}</b>)}
                  {FJ_CLOCKS.map((h) => [<b key={h}>ساعت {fa(h)}</b>, ...[1, 2, 3, 4].map((n) => (
                    <input key={`${h}-${n}`} inputMode="decimal" dir="ltr" value={pts[ptKey(k, h, n)] ?? ''} onChange={(e) => setPts((o) => ({ ...o, [ptKey(k, h, n)]: e.target.value }))} aria-label={`ساعت ${h} نقطهٔ ${n} — ${s.no}`} />
                  ))])}
                </div>
                <input value={r.remark} onChange={(e) => setRes((o) => ({ ...o, [k]: { ...o[k], remark: e.target.value } }))} placeholder="توضیحات (اختیاری)" aria-label={`توضیحات ${s.no}`} />
              </div>
            ) })}
          </fieldset>
        </div>
        <footer className="py-foot">
          <button type="button" className="im-btn" onClick={onClose}>انصراف</button>
          <button type="button" className="im-btn im-btn-primary" disabled={disabled} onClick={save}><Check size={15} /> ثبت پوشش {fa(joints.length)} سرجوش</button>
        </footer>
      </div>
    </div>
  )
}
