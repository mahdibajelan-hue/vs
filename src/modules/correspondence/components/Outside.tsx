import { useCallback, useEffect, useState } from 'react'
import { Ban, Copy, KeyRound, Link2, Loader2, Mail, MessageSquareText, Send } from 'lucide-react'
import { siteUrl } from '../../../lib/esign'
import { corSend, why } from '../../../lib/outsideLetter'
import { supabase } from '../../../lib/supabaseClient'
import { tehranDateTime } from '../../../lib/today'
import { Chip } from '../../finance/components/fn'
import { HONORS } from '../lib/model'
import { explainCor } from '../store/useCorStore'
import type { CorLetter } from '../types'

interface Try { channel: 'email' | 'sms' | 'link'; ok: boolean; at: string; error: string | null }
interface Sent { id: string; honor: string; name: string; title: string; org: string; email: string; phone: string; way: 'sms' | 'email' | 'pin'; token: string | null; expires_at: string; revoked_at: string | null; opened_at: string | null; opens: number; ack_at: string | null; ack_name: string | null; tries: Try[] }
interface Contact { id: string; honor: string; name: string; title: string; org: string; email: string; phone: string; fax: string }
interface Look { may: boolean; sends: Sent[]; contacts: Contact[] }
const fa = (n: number) => n.toLocaleString('fa-IR'), latin = (s: string) => s.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))), DAYS = [7, 15, 30, 90]
const CH = { email: 'ایمیل', sms: 'پیامک', link: 'لینک' } as const
const link = (t: string) => `${siteUrl()}?letter=${t}`
const phoneOf = (s: string) => latin(s).replace(/\D/g, '').replace(/^(?:0098|98)?0?(?=9\d{9}$)/, '0')

/** «ارسال به بیرون»: the letter for somebody who has no account: a link of his own by mail, SMS or by hand, and what became of it. */
export function Outside({ letter: l, onChange }: { letter: CorLetter; onChange: () => Promise<void> }) {
  const [x, setX] = useState<Look | null>(null), [on, setOn] = useState<{ email: boolean; sms: boolean } | null>(null), [open, setOpen] = useState(false), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [note, setNote] = useState('')
  const [pin, setPin] = useState<{ pin: string; token: string; who: string } | null>(null), [copied, setCopied] = useState('')
  const [f, setF] = useState({ honor: l.toHonor, name: l.toName, title: l.toTitle, org: l.toOrg, email: '', phone: '', fax: '' }), [by, setBy] = useState({ email: true, sms: true }), [way, setWay] = useState<'sms' | 'email' | 'pin' | null>(null), [attach, setAttach] = useState(!l.secret), [days, setDays] = useState(30)
  const load = useCallback(async () => { const { data, error } = await supabase.rpc('cor_out_look', { p_letter: l.id }); if (!error && data) setX(data as Look) }, [l.id])
  useEffect(() => { void load() }, [load])
  useEffect(() => { if (open && !on) void corSend<{ email: boolean; sms: boolean }>({ action: 'status' }).then(setOn, () => setOn({ email: false, sms: false })) }, [open, on])
  if (!x || (!x.may && !x.sends.length)) return null
  const put = (p: Partial<typeof f>) => setF((o) => ({ ...o, ...p })), phone = phoneOf(f.phone), okPhone = /^09\d{9}$/.test(phone), okMail = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(f.email.trim())
  // how he proves himself: a code to his mobile is the strongest, then to his mailbox; without either, a passcode told by the sender
  const ways = { sms: !!on?.sms && okPhone, email: !!on?.email && okMail, pin: true }, chosen = way && ways[way] ? way : ways.sms ? 'sms' : ways.email ? 'email' : 'pin'
  const channels = (['email', 'sms'] as const).filter((c) => by[c] && !!on?.[c] && (c === 'email' ? okMail : okPhone))
  const run = async (k: string, g: () => Promise<void>) => { setBusy(k); setErr(''); setNote(''); try { await g() } catch (e) { setErr(e instanceof Error && e.name === 'Rpc' ? e.message : why(e)) } finally { setBusy('') } }
  const rpc = async <T,>(fn: string, args: Record<string, unknown>): Promise<T> => { const { data, error } = await supabase.rpc(fn, args); if (error) { const e = new Error(explainCor(error.message)); e.name = 'Rpc'; throw e } return data as T }
  const hand = async (id: string, list: readonly string[]) => { const r = await corSend<{ done: Record<string, string> }>({ action: 'send', id, by: list, site: siteUrl() }), bad = Object.entries(r.done).filter(([, v]) => v !== 'ok'), good = Object.entries(r.done).filter(([, v]) => v === 'ok'); if (good.length) setNote(`با ${good.map(([c]) => CH[c as 'email']).join(' و ')} فرستاده شد.`); if (bad.length) setErr(bad.map(([c, v]) => `${CH[c as 'email']}: ${why(new Error(v))}`).join(' ')) }
  const make = () => run('make', async () => {
    const r = await rpc<{ id: string; token: string; pin: string | null }>('cor_out_new', { p_letter: l.id, p: { ...f, email: f.email.trim(), phone, way: chosen, attach: attach && !l.secret, days } })
    setOpen(false); if (r.pin) setPin({ pin: r.pin, token: r.token, who: f.name || f.org })
    try { if (channels.length) await hand(r.id, channels) } finally { await load(); await onChange() }
  })
  const copy = async (k: string, text: string) => { try { await navigator.clipboard.writeText(text); setCopied(k); setTimeout(() => setCopied(''), 2000) } catch { window.prompt('متن را کپی کنید:', text) } }
  const spin = (k: string, icon: React.ReactNode) => (busy === k ? <Loader2 size={14} className="animate-spin" aria-hidden /> : icon)
  const field = (k: 'name' | 'title' | 'org' | 'email' | 'phone' | 'fax', label: string, more?: React.InputHTMLAttributes<HTMLInputElement>) => <div className="im-field"><label htmlFor={`ou-${k}`}>{label}</label><input id={`ou-${k}`} value={f[k]} onChange={(e) => put({ [k]: e.target.value })} {...more} /></div>
  return (
    <div className="cor-out-box" style={{ display: 'grid', gap: 12 }}>
      <div className="cor-row" style={{ justifyContent: 'space-between' }}><b>گیرندهٔ بیرون از سامانه</b>{x.may && <button className="im-btn" aria-expanded={open} onClick={() => { setOpen((v) => !v); setPin(null) }}><Link2 size={14} aria-hidden /> ارسال به بیرون</button>}</div>
      {pin && <div className="cor-pin" role="status"><p>لینک و رمز «{pin.who}» آماده است. لینک را با هر پیام‌رسانی بفرستید و <b>رمز را جدا از آن</b>، مثلاً تلفنی، بگویید. رمز فقط همین یک بار نشان داده می‌شود.</p><output dir="ltr">{pin.pin}</output>
        <div className="cor-row"><button className="im-btn im-btn-primary" onClick={() => void copy('pin-link', `شرکت مهندسی و توسعه گاز ایران\nنامهٔ شمارهٔ ${l.no} برای شما صادر شده است:\n${link(pin.token)}`)}><Copy size={14} aria-hidden /> {copied === 'pin-link' ? 'کپی شد' : 'کپی پیام و لینک'}</button><button className="im-btn" onClick={() => void copy('pin', pin.pin)}><KeyRound size={14} aria-hidden /> {copied === 'pin' ? 'کپی شد' : 'کپی رمز'}</button><button className="im-btn im-btn-ghost" onClick={() => setPin(null)}>بستن</button></div></div>}
      {open && <div className="cor-ask">
        {x.contacts.length > 0 && <div className="im-field"><label htmlFor="ou-c">از دفترچهٔ گیرندگان این پروژه</label><select id="ou-c" value="" onChange={(e) => { const c = x.contacts.find((k) => k.id === e.target.value); if (c) put({ honor: c.honor, name: c.name, title: c.title, org: c.org, email: c.email, phone: c.phone, fax: c.fax }) }}><option value="">انتخاب کنید…</option>{x.contacts.map((c) => <option key={c.id} value={c.id}>{[c.name, c.title, c.org].filter(Boolean).join('، ')}</option>)}</select></div>}
        <div className="fn-form-grid"><div className="im-field"><label htmlFor="ou-h">عنوان احترام</label><select id="ou-h" value={f.honor} onChange={(e) => put({ honor: e.target.value })}>{[...new Set([...HONORS, f.honor])].map((h) => <option key={h} value={h}>{h || 'بدون عنوان'}</option>)}</select></div>{field('name', 'نام گیرنده')}{field('title', 'سمت')}{field('org', 'سازمان')}
          {field('phone', 'تلفن همراه', { dir: 'ltr', inputMode: 'tel', placeholder: '09xxxxxxxxx' })}{field('email', 'ایمیل', { dir: 'ltr', type: 'email' })}{field('fax', 'فکس (برای دفترچه)', { dir: 'ltr', inputMode: 'tel' })}
          <div className="im-field"><label htmlFor="ou-d">لینک تا چند روز کار کند؟</label><select id="ou-d" value={days} onChange={(e) => setDays(Number(e.target.value))}>{DAYS.map((d) => <option key={d} value={d}>{fa(d)} روز</option>)}</select></div></div>
        {!on ? <Loader2 size={16} className="animate-spin" aria-label="در حال بررسی راه‌های ارسال" /> : <>
          <fieldset className="cor-ways"><legend>لینک با چه راهی فرستاده شود؟</legend>
            {(['sms', 'email'] as const).map((c) => <label key={c}><input type="checkbox" disabled={!on[c]} checked={on[c] && by[c]} onChange={(e) => setBy((b) => ({ ...b, [c]: e.target.checked }))} />{CH[c]}{!on[c] ? ' (هنوز روی سرور فعال نشده است)' : c === 'sms' && !okPhone ? ' (تلفن همراه را بنویسید)' : c === 'email' && !okMail ? ' (ایمیل را بنویسید)' : ''}</label>)}
            {!channels.length && <span className="im-helper">هیچ راهی انتخاب نشده است؛ لینک ساخته می‌شود تا خودتان با بله یا هر پیام‌رسان دیگری بفرستید.</span>}
            {channels.includes('email') && !l.secret && <label><input type="checkbox" checked={attach} onChange={(e) => setAttach(e.target.checked)} />فایل نامه پیوست ایمیل هم باشد</label>}</fieldset>
          <fieldset className="cor-ways"><legend>گیرنده با چه چیزی نامه را باز کند؟</legend>
            {([['sms', 'کد یک‌بارمصرف به تلفن همراه او'], ['email', 'کد یک‌بارمصرف به ایمیل او'], ['pin', 'رمزی که سامانه می‌سازد و شما به او می‌گویید']] as const).map(([k, t]) => <label key={k}><input type="radio" name="ou-way" disabled={!ways[k]} checked={chosen === k} onChange={() => setWay(k)} />{t}</label>)}</fieldset></>}
        {l.secret && <p className="im-helper" style={{ margin: 0 }}>نامه محرمانه است: فایل آن پیوست ایمیل نمی‌شود و موضوع آن در پیام نوشته نمی‌شود.</p>}
        <div className="cor-row" style={{ justifyContent: 'flex-end' }}><button className="im-btn im-btn-ghost" onClick={() => setOpen(false)}>انصراف</button><button className="im-btn im-btn-primary" disabled={!!busy || !on || (!f.name.trim() && !f.org.trim())} onClick={() => void make()}>{spin('make', channels.length ? <Send size={14} aria-hidden /> : <Link2 size={14} aria-hidden />)} {channels.length ? 'فرستادن نامه' : 'ساختن لینک'}</button></div>
      </div>}
      {note && <p className="cor-auto" role="status">{note}</p>}{err && <p className="im-err" role="alert">{err}</p>}
      {x.sends.length > 0 && <ul className="cor-outs">{x.sends.map((s) => { const dead = !!s.revoked_at || Date.parse(s.expires_at) < Date.now(), last = s.tries.at(-1), live = x.may && !dead; return (
        <li key={s.id}><header><b>{[[s.honor, s.name].filter(Boolean).join(' '), s.title, s.org].filter(Boolean).join('، ')}</b><Chip tone={s.ack_at ? 'good' : s.opened_at ? 'warn' : 'neutral'}>{s.ack_at ? 'اعلام وصول شد' : s.opened_at ? 'باز شده' : dead ? (s.revoked_at ? 'لینک بسته شده' : 'مهلت لینک تمام شده') : 'هنوز باز نشده'}</Chip></header>
          <small>{[...s.tries.filter((t) => t.ok).map((t) => `${t.channel === 'link' ? 'لینک ساخته شد' : `ارسال با ${CH[t.channel]}`}: ${tehranDateTime(t.at)}`), s.opened_at && `نخستین باز شدن: ${tehranDateTime(s.opened_at)}${s.opens > 1 ? ` (${fa(s.opens)} بار)` : ''}`, s.ack_at && `اعلام وصول: ${tehranDateTime(s.ack_at)}، به نام «${s.ack_name}»`].filter(Boolean).join(' · ')}</small>
          {last && !last.ok && <small className="im-err">آخرین ارسال با {CH[last.channel]} انجام نشد: {why(new Error(last.error ?? 'failed'))}</small>}
          {live && <div className="cor-row">
            {s.token && <button className="im-btn im-btn-sm" onClick={() => void copy(s.id, link(s.token!))}><Copy size={13} aria-hidden /> {copied === s.id ? 'کپی شد' : 'کپی لینک'}</button>}
            {s.email && !s.ack_at && <button className="im-btn im-btn-sm" disabled={!!busy} onClick={() => void run(`e${s.id}`, async () => { await hand(s.id, ['email']); await load(); await onChange() })}>{spin(`e${s.id}`, <Mail size={13} aria-hidden />)} {s.tries.some((t) => t.channel === 'email' && t.ok) ? 'ایمیل دوباره' : 'ارسال ایمیل'}</button>}
            {s.phone && !s.ack_at && <button className="im-btn im-btn-sm" disabled={!!busy} onClick={() => void run(`s${s.id}`, async () => { await hand(s.id, ['sms']); await load(); await onChange() })}>{spin(`s${s.id}`, <MessageSquareText size={13} aria-hidden />)} {s.tries.some((t) => t.channel === 'sms' && t.ok) ? 'پیامک دوباره' : 'ارسال پیامک'}</button>}
            {!s.ack_at && <button className="im-btn im-btn-sm" disabled={!!busy} onClick={() => { if (s.way === 'pin' ? window.confirm('رمز تازه‌ای ساخته شود؟ رمز قبلی دیگر کار نمی‌کند.') : window.confirm('به جای کد، رمزی ساخته شود که خودتان به گیرنده بگویید؟')) void run(`p${s.id}`, async () => { const p = await rpc<string>('cor_out_step', { p_id: s.id, p_step: 'pin' }); setPin({ pin: p, token: s.token ?? '', who: s.name || s.org }); await load() }) }}>{spin(`p${s.id}`, <KeyRound size={13} aria-hidden />)} {s.way === 'pin' ? 'رمز تازه' : 'رمز به جای کد'}</button>}
            <button className="im-btn im-btn-sm im-btn-danger" disabled={!!busy} onClick={() => { if (window.confirm('این لینک بسته شود؟ گیرنده دیگر نمی‌تواند با آن نامه را باز کند.')) void run(`r${s.id}`, async () => { await rpc('cor_out_step', { p_id: s.id, p_step: 'revoke' }); await load() }) }}>{spin(`r${s.id}`, <Ban size={13} aria-hidden />)} بستن لینک</button></div>}
        </li>) })}</ul>}
    </div>
  )
}
