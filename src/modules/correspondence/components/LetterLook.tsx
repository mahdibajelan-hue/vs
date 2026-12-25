import { Minus, Plus, RotateCcw } from 'lucide-react'
import { dressed, LEAD_RANGE, SIZE_RANGE, SIZES } from '../lib/model'
import type { Layout, Look, Slogan } from '../types'

const fa = (n: number) => n.toLocaleString('fa-IR', { maximumFractionDigits: 2 }), BASMALA = 'باسمه تعالی'
/** a number moved by two buttons */
export function Stepper({ label, value, range: [a, b], step, onChange }: { label: string; value: number; range: [number, number]; step: number; onChange: (n: number) => void }) {
  const to = (n: number) => onChange(Math.min(b, Math.max(a, Math.round(n * 20) / 20)))
  return <div className="cor-step" role="group" aria-label={label}><span>{label}</span><button type="button" aria-label={`کم کردن ${label}`} disabled={value <= a} onClick={() => to(value - step)}><Minus size={14} aria-hidden /></button><output>{fa(value)}</output><button type="button" aria-label={`زیاد کردن ${label}`} disabled={value >= b} onClick={() => to(value + step)}><Plus size={14} aria-hidden /></button></div>
}
/** the size of each part of a letter, and the space between the lines */
export const Sizes = ({ value, onChange }: { value: Layout; onChange: (x: Look) => void }) => <div className="cor-sizes" role="group" aria-label="اندازهٔ قلم"><b>اندازهٔ قلم هر بخش</b>{SIZES.map(([k, n]) => <Stepper key={k} label={n} value={value[k]} range={SIZE_RANGE} step={0.5} onChange={(v) => onChange({ [k]: v })} />)}<Stepper label="فاصلهٔ خط‌ها" value={value.lead} range={LEAD_RANGE} step={0.1} onChange={(lead) => onChange({ lead })} /></div>
/** The look of this one letter over its template: the size of the text, the space between the lines, and what stands at the top. */
export function LetterLook({ base, look, slogans, onChange }: { base: Layout; look: Look; slogans: Slogan[]; onChange: (x: Look) => void }) {
  const now = dressed(base, look), top = now.basmala, ready = ['', BASMALA, ...(base.basmala && base.basmala !== BASMALA ? [base.basmala] : []), ...slogans.map((s) => s.text)], own = !ready.includes(top)
  return (
    <div className="cor-look">
      <Sizes value={now} onChange={(x) => onChange({ ...look, ...x })} />
      <label className="cor-top"><span>بالای نامه</span><select value={own ? '*' : top} onChange={(e) => onChange({ ...look, top: e.target.value === '*' ? ' ' : e.target.value })}><option value="">بدون متن</option>{ready.slice(1).map((t) => <option key={t} value={t}>{slogans.some((s) => s.text === t) ? `شعار: ${t}` : t}</option>)}<option value="*">متن دلخواه…</option></select></label>
      {own && <input className="cor-top-own" aria-label="متن بالای نامه" placeholder="متن یا شعار بالای نامه" maxLength={120} value={top.trimStart()} onChange={(e) => onChange({ ...look, top: e.target.value || ' ' })} />}
      {Object.keys(look).length > 0 && <button type="button" className="cor-reset" onClick={() => onChange({})}><RotateCcw size={13} aria-hidden /> مثل الگو</button>}
    </div>
  )
}
