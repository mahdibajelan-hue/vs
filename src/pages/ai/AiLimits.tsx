import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { modelKey, readNumber, toman } from './aiCost'

interface Price { model: string; label: string; in_rial: number; out_rial: number }
interface Person { id: string; name: string; today: number; calls: number; rial: number; own: number | null }
interface Look { person_day: number; total_rial: number; spent_rial: number; prices: Price[]; people: Person[] }
const fa = (n: number) => Number(n).toLocaleString('fa-IR'), SYSTEM = '00000000-0000-0000-0000-000000000000'

/** «سقف مصرف»: requests a day for each person, money for everybody in 30 days, the prices it is reckoned with, and who used how much. */
export function AiLimits({ models }: { models: string[] }) {
  const [x, setX] = useState<Look | null>(null), [day, setDay] = useState(''), [total, setTotal] = useState(''), [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const [own, setOwn] = useState<{ id: string; v: string } | null>(null), [price, setPrice] = useState<{ label: string; i: string; o: string } | null>(null)
  const load = useCallback(async () => { const { data, error } = await supabase.rpc('ai_limits_look'); if (error || !data) return; const d = data as Look; setX(d); setDay(fa(d.person_day)); setTotal(toman(d.total_rial)) }, [])
  useEffect(() => { void load() }, [load])
  if (!x) return null
  const save = async (fn: string, args: Record<string, unknown>) => { const { error } = await supabase.rpc(fn, args); setMsg(error ? { ok: false, t: 'ذخیره نشد؛ عددها را بررسی کنید و دوباره بزنید.' } : { ok: true, t: 'ذخیره شد و از درخواست بعدی اجرا می‌شود.' }); if (!error) { setOwn(null); setPrice(null); await load() } }
  const d = readNumber(day), t = readNumber(total), part = x.total_rial > 0 ? Math.min(100, (Number(x.spent_rial) / Number(x.total_rial)) * 100) : 100
  const unpriced = [...new Set(models)].filter((m) => !/whisper|transcribe/i.test(m) && !x.prices.some((p) => p.model === modelKey(m)))
  return (
    <section className="sec-card">
      <h3>سقف مصرف</h3>
      <div className="ai-spent"><p><b>{toman(x.spent_rial)} تومان</b> از {toman(x.total_rial)} تومان در ۳۰ روز گذشته</p><div role="meter" aria-label="مصرف از سقف" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(part)} className={part >= 100 ? 'is-full' : part >= 80 ? 'is-near' : ''}><i style={{ transform: `scaleX(${part / 100})` }} /></div></div>
      <form className="ai-cap" onSubmit={(e) => { e.preventDefault(); if (d !== null && t !== null) void save('ai_limits_save', { p_person_day: Math.round(d), p_total_rial: Math.round(t * 10) }) }}>
        <label>هر کاربر در روز (درخواست)<input inputMode="numeric" value={day} onChange={(e) => setDay(e.target.value)} /></label>
        <label>کل سامانه در ۳۰ روز (تومان)<input inputMode="numeric" value={total} onChange={(e) => setTotal(e.target.value)} /></label>
        <button type="submit" className="ai-try" disabled={d === null || t === null || d > 10000}>ذخیرهٔ سقف</button>
      </form>
      {msg && <p className={`sec-msg ${msg.ok ? 'is-ok' : 'is-bad'}`} role="status">{msg.t}</p>}
      <p className="sec-hint">با پر شدن هر سقف، کار متوقف نمی‌شود؛ سامانه با موتور داخلی ادامه می‌دهد. مبلغ از روی قیمت‌های زیر حساب می‌شود و تقریبی است؛ رقم دقیق در پنل آروان است.</p>
      {unpriced.length > 0 && <p className="sec-msg is-bad">قیمت <bdi dir="ltr">{unpriced.join(', ')}</bdi> ثبت نشده است؛ تا ثبت آن، هزینهٔ این مدل در سقف کل حساب نمی‌شود. <button type="button" className="ai-link" onClick={() => setPrice({ label: unpriced[0], i: '', o: '' })}>ثبت قیمت</button></p>}
      <details className="ai-more"><summary>قیمت مدل‌ها</summary>
        <div className="sec-log"><table><thead><tr><th>مدل</th><th>۱٬۰۰۰ توکن ورودی (ریال)</th><th>۱٬۰۰۰ توکن خروجی (ریال)</th><th></th></tr></thead><tbody>{x.prices.map((p) => <tr key={p.model}><td><bdi dir="ltr">{p.label}</bdi></td><td>{fa(p.in_rial)}</td><td>{fa(p.out_rial)}</td><td><button type="button" className="ai-link" onClick={() => setPrice({ label: p.label, i: fa(p.in_rial), o: fa(p.out_rial) })}>تغییر</button> <button type="button" className="ai-link" onClick={() => { if (window.confirm(`«${p.label}» از فهرست قیمت‌ها حذف شود؟`)) void save('ai_price_remove', { p_model: p.model }) }}>حذف</button></td></tr>)}</tbody></table></div>
        {!price && <button type="button" className="ai-link" onClick={() => setPrice({ label: '', i: '', o: '' })}>افزودن مدل</button>}
      </details>
      {price && <form className="ai-cap" onSubmit={(e) => { e.preventDefault(); void save('ai_price_save', { p_label: price.label, p_in: readNumber(price.i), p_out: readNumber(price.o) }) }}>
        <label>نام مدل<input dir="ltr" value={price.label} onChange={(e) => setPrice({ ...price, label: e.target.value })} /></label><label>۱٬۰۰۰ توکن ورودی (ریال)<input inputMode="decimal" value={price.i} onChange={(e) => setPrice({ ...price, i: e.target.value })} /></label><label>۱٬۰۰۰ توکن خروجی (ریال)<input inputMode="decimal" value={price.o} onChange={(e) => setPrice({ ...price, o: e.target.value })} /></label>
        <button type="submit" className="ai-try" disabled={!modelKey(price.label) || readNumber(price.i) === null || readNumber(price.o) === null}>ثبت قیمت</button></form>}
      {x.people.length > 0 && <><h3>مصرف هر شخص در ۳۰ روز</h3><div className="sec-log"><table><thead><tr><th>شخص</th><th>امروز</th><th>۳۰ روز</th><th>هزینه (تومان)</th><th>سقف روزانه</th></tr></thead><tbody>{x.people.map((p) => <tr key={p.id}><td>{p.name}</td><td>{fa(p.today)}</td><td>{fa(p.calls)}</td><td>{toman(p.rial)}</td>
        <td>{p.id === SYSTEM ? '—' : own?.id === p.id ? <form className="ai-own" onSubmit={(e) => { e.preventDefault(); const v = own.v.trim() ? readNumber(own.v) : null; if (!own.v.trim() || v !== null) void save('ai_person_limit_save', { p_user: p.id, p_day: v === null ? null : Math.round(v) }) }}><input autoFocus inputMode="numeric" aria-label={`سقف روزانهٔ ${p.name}`} placeholder="عمومی" value={own.v} onChange={(e) => setOwn({ id: p.id, v: e.target.value })} /><button type="submit" className="ai-link">ذخیره</button></form>
          : <>{p.own === null ? `${fa(x.person_day)} (عمومی)` : fa(p.own)} <button type="button" className="ai-link" onClick={() => setOwn({ id: p.id, v: p.own === null ? '' : fa(p.own) })}>تغییر</button></>}</td></tr>)}</tbody></table></div><p className="sec-hint">برای هر شخص می‌توانید عدد جدا بگذارید. صفر یعنی دسترسی ندارد؛ خالی یعنی سقف عمومی.</p></>}
    </section>
  )
}
