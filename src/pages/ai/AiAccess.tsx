import { useCallback, useEffect, useState } from 'react'
import { UserPlus, X } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { toman } from './aiCost'

interface Person { id: string; name: string; title: string; admin: boolean; pm: boolean }
interface Spent { id: string; part: string; calls: number; tokens: number; rial: number; last_at: string }
interface Look { parts: string[]; listed: string[]; everyone: Person[]; spent: Spent[] }
const fa = (n: number) => Number(n).toLocaleString('fa-IR'), SYSTEM = '00000000-0000-0000-0000-000000000000'
const plain = (s: string) => s.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\u200c\s]+/g, ' ').trim()

/** «چه کسانی اجازه دارند»: which parts are only for the people on the list, who they are, and what each of them used. */
export function AiAccess({ parts }: { parts: [string, string][] }) {
  const [x, setX] = useState<Look | null>(null), [q, setQ] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const load = useCallback(async () => { const { data, error } = await supabase.rpc('ai_access_look'); if (!error && data) setX(data as Look) }, [])
  useEffect(() => { void load() }, [load])
  if (!x) return null
  const save = async (fn: string, args: Record<string, unknown>) => { setErr(''); setBusy(true); const { error } = await supabase.rpc(fn, args); if (error) setErr('ذخیره نشد؛ دوباره امتحان کنید.'); else await load(); setBusy(false) }
  const people = (ids: string[], on: boolean) => save('ai_access_people', { p_users: ids, p_on: on })
  const on = new Set(x.listed), listed = x.everyone.filter((p) => on.has(p.id)), rest = x.everyone.filter((p) => !on.has(p.id) && !p.admin), pms = rest.filter((p) => p.pm)
  const found = plain(q) ? rest.filter((p) => plain(`${p.name} ${p.title}`).includes(plain(q))).slice(0, 8) : [], name = new Map([...parts, ['voice', 'تبدیل صدا به متن']])
  const used = [...new Set(x.spent.map((s) => s.id))].map((id) => { const mine = x.spent.filter((s) => s.id === id).sort((a, b) => b.calls - a.calls), sum = (k: 'calls' | 'tokens' | 'rial') => mine.reduce((t, s) => t + Number(s[k]), 0); return { id, mine, calls: sum('calls'), tokens: sum('tokens'), rial: sum('rial'), last: mine.map((s) => s.last_at).sort().at(-1)! } }).sort((a, b) => b.rial - a.rial || b.calls - a.calls)
  return (
    <section className="sec-card">
      <h3>چه کسانی اجازه دارند</h3>
      <fieldset className="ai-only" disabled={busy}><legend>این بخش‌ها فقط برای افراد فهرست زیر باشد:</legend>{parts.map(([id, n]) => <label key={id}><input type="checkbox" checked={x.parts.includes(id)} onChange={(e) => void save('ai_access_part', { p_part: id, p_only: e.target.checked })} />{n}</label>)}</fieldset>
      <p className="sec-hint">{x.parts.length ? 'بخش بی‌تیک برای همه باز است. کسی که در فهرست نیست، در بخش‌های تیک‌خورده با ابزارهای داخلی کار می‌کند و دکمه‌های هوش مصنوعی را نمی‌بیند.' : 'اکنون هیچ بخشی محدود نیست و همه اجازه دارند. برای محدود کردن، اول افراد را اضافه کنید و بعد بخش را تیک بزنید.'} مدیر سامانه همیشه اجازه دارد.</p>
      {x.parts.length > 0 && listed.length === 0 && <p className="sec-msg is-bad">فهرست خالی است؛ در بخش‌های تیک‌خورده فقط مدیر سامانه اجازه دارد.</p>}
      {listed.length > 0 && <ul className="ai-chosen" aria-label="افراد مجاز">{listed.map((p) => <li key={p.id}><span><b>{p.name}</b>{p.title && <small>{p.title}</small>}</span><button type="button" disabled={busy} aria-label={`برداشتن اجازهٔ ${p.name}`} onClick={() => void people([p.id], false)}><X size={15} aria-hidden /></button></li>)}</ul>}
      <div className="ai-cap"><label>افزودن شخص<input type="search" value={q} placeholder="نام یا سمت را بنویسید" onChange={(e) => setQ(e.target.value)} /></label>
        {pms.length > 0 && <button type="button" className="ai-try" disabled={busy} onClick={() => void people(pms.map((p) => p.id), true)}><UserPlus size={15} aria-hidden /> افزودن مدیران پروژه ({fa(pms.length)} نفر)</button>}</div>
      {plain(q) && (found.length ? <ul className="ai-found">{found.map((p) => <li key={p.id}><button type="button" disabled={busy} onClick={() => { setQ(''); void people([p.id], true) }}><UserPlus size={14} aria-hidden /><b>{p.name}</b><small>{p.title}</small></button></li>)}</ul> : <p className="sec-hint">کسی با این نام پیدا نشد، یا هم‌اکنون اجازه دارد.</p>)}
      {err && <p className="sec-msg is-bad" role="alert">{err}</p>}
      <h3>هر شخص در کدام بخش مصرف کرده است (۳۰ روز)</h3>
      {!used.length ? <p className="sec-hint">هنوز مصرفی ثبت نشده است. این شمارش از همین نسخه آغاز می‌شود.</p> : <div className="sec-log"><table><thead><tr><th>شخص</th><th>بخش‌ها</th><th>پاسخ</th><th>توکن</th><th>هزینه (تومان)</th><th>آخرین</th></tr></thead><tbody>{used.map((u) => <tr key={u.id}><td>{u.id === SYSTEM ? 'سامانه' : x.everyone.find((p) => p.id === u.id)?.name ?? '—'}</td><td>{u.mine.map((s) => `${name.get(s.part) ?? s.part}: ${fa(s.calls)}`).join('، ')}</td><td>{fa(u.calls)}</td><td>{fa(u.tokens)}</td><td>{toman(u.rial)}</td><td>{new Date(u.last).toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' })}</td></tr>)}</tbody></table></div>}
    </section>
  )
}
