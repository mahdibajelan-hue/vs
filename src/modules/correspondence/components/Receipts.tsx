import { useEffect, useState } from 'react'
import { BadgeCheck, Check, FileCheck2, Loader2, MailCheck, Send, Stamp } from 'lucide-react'
import { JalaliDateInput } from '../../../components/common/JalaliDateInput'
import { openOnClick } from '../../../lib/openOnClick'
import { letterCertificate } from '../../../lib/esign'
import { sha256Hex } from '../../../lib/esign'
import { supabase } from '../../../lib/supabaseClient'
import type { LetterAccord } from '../lib/accord'
import { tehranDateTime, todayTehran } from '../../../lib/today'
import { useAuthStore } from '../../../store/useAuthStore'
import { Chip } from '../../finance/components/fn'
import { useCorStore, type Opened } from '../store/useCorStore'
import { holders, receiptText, WAYS } from '../lib/receipts'
import type { CorLetter } from '../types'
import { Outside } from './Outside'
import { PeoplePick, useProjectPeople } from './PeoplePick'

const fa = (n: number) => n.toLocaleString('fa-IR')
/** «ابلاغ و رسید»: where the letter stands with everyone it was put before, the record behind it, and the certificate that can be shown to others. */
export function Receipts({ letter: l, opened: o, onChange }: { letter: CorLetter; opened: Opened; onChange: () => Promise<void> }) {
  const cs = useCorStore(), me = useAuthStore((s) => s.profile?.id), people = useProjectPeople(l.projectId)
  const [ask, setAsk] = useState<null | 'ack' | 'deliver' | 'proof'>(null), [busy, setBusy] = useState(''), [err, setErr] = useState('')
  const [who, setWho] = useState<string[]>([]), [due, setDue] = useState(''), [note, setNote] = useState('')
  const [p, setP] = useState({ way: 'secretariat', to: '', no: '', on: todayTehran() }), [file, setFile] = useState<File | null>(null)
  const [accords, setAccords] = useState<LetterAccord[]>([]), [shut, setShut] = useState<string[]>([])
  useEffect(() => { let on = true; void supabase.rpc('cor_letter_accords', { p_letter: l.id }).then(({ data }) => { if (on) setAccords(Array.isArray(data) ? data as LetterAccord[] : []) }); void supabase.rpc('cor_letter_shut', { p_letter: l.id }).then(({ data }) => { if (on) setShut(Array.isArray(data) ? data as string[] : []) }); return () => { on = false } }, [l.id, o])
  if (!o.receipts) return null
  const list = holders(o.receipts, o.referrals, (o.text.toUsers ?? []).map((id) => ({ id, name: cs.names.get(id)?.name ?? '—' })))
  const mine = o.referrals.some((r) => r.toUser === me), acked = o.receipts.some((r) => r.kind === 'ack' && r.userId === me)
  const live = l.status === 'issued' || l.status === 'registered', out = l.dir === 'out' && l.status === 'issued', write = cs.can(l.projectId, 'write') || l.signerId === me, may = l.signerId === me || cs.can(l.projectId, 'manage')
  if (!o.receipts.length && !out) return null
  const run = async (k: string, f: () => Promise<boolean>) => { setBusy(k); const ok = await f(); if (ok) { setAsk(null); setNote(''); setWho([]); setFile(null); await onChange() } setBusy('') }
  const proof = () => run('proof', async () => {
    let path = '', sha = ''
    if (file) { path = await cs.upload(l.projectId, file) ?? ''; if (!path) return false; sha = await sha256Hex(await file.arrayBuffer()) }
    return cs.proof(l.id, { ...p, ...(path && { file: path, sha }) })
  })
  const certificate = async () => {
    const tab = openOnClick('در حال ساخت گواهی…')
    setBusy('cert'); setErr('')
    try { const url = URL.createObjectURL(await letterCertificate(l.id)); if (!tab.go(url)) setErr('مرورگر پنجرهٔ گواهی را بست؛ باز شدن پنجره را برای این سایت مجاز کنید.'); setTimeout(() => URL.revokeObjectURL(url), 120_000) }
    catch { tab.cancel(); setErr('گواهی ساخته نشد؛ کمی بعد دوباره بزنید.') } finally { setBusy('') }
  }
  const spin = (k: string, icon: React.ReactNode) => (busy === k ? <Loader2 size={14} className="animate-spin" aria-hidden /> : icon)
  return (
    <section className="cor-sec cor-rcpt"><h3>ابلاغ و رسید</h3>
      {live && mine && !acked && (ask === 'ack'
        ? <div className="cor-ask"><p style={{ margin: 0 }}>«دریافت این نامه را تأیید می‌کنم. اعلام وصول به معنی پذیرش مفاد نامه نیست.»</p><div className="im-field"><label htmlFor="rc-n">توضیح (اختیاری)</label><input id="rc-n" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} /></div><div className="cor-row" style={{ justifyContent: 'flex-end' }}><button className="im-btn im-btn-ghost" onClick={() => setAsk(null)}>انصراف</button><button className="im-btn im-btn-primary" disabled={!!busy} onClick={() => void run('ack', () => cs.ack(l.id, note))}>{spin('ack', <BadgeCheck size={14} />)} اعلام وصول با رمز</button></div></div>
        : <div className="cor-note cor-row"><span>دریافت این نامه را با رمز یک‌بارمصرف خود اعلام کنید. این کار به معنی پذیرش مفاد نامه نیست.</span><button className="im-btn im-btn-primary im-btn-sm" onClick={() => setAsk('ack')}><BadgeCheck size={14} aria-hidden /> اعلام وصول</button></div>)}
      {list.length > 0 ? <ul className="cor-hold">{list.map((h) => <li key={h.id}><span><b>{h.name}</b><small>{h.formal ? 'گیرندهٔ نامه' : 'ارجاع'}{h.title && ` · ${h.title}`}</small></span>
        <ol>{([['در کارتابل', h.delivered], [h.times > 1 ? `باز کردن (${fa(h.times)} بار)` : 'باز کردن', h.opened], ['اعلام وصول', h.ack], ['اقدام', h.done]] as [string, string | null][]).map(([t, at]) => <li key={t} className={at ? 'on' : ''}><i aria-hidden>{at && <Check size={11} />}</i><span>{t}</span><small>{at ? tehranDateTime(at) : 'هنوز نه'}</small></li>)}</ol></li>)}</ul>
        : <p className="im-helper" style={{ margin: 0 }}>این نامه در کارتابل کسی قرار نگرفته است.</p>}
      {shut.length > 0 && <p className="cor-note is-warn"><b>{shut.join('، ')}</b> هنوز توافق‌نامه را امضا نکرده است و تا امضا نکند این نامه را نمی‌بیند. اگر نامه فوری است، آن را از راه دیگر هم بفرستید.</p>}
      {accords.map((a) => <p key={a.code} className="cor-note"><Chip tone="good">توافق‌نامه</Chip> {a.name} در {tehranDateTime(a.at)} پذیرفته است که ابلاغ در این سامانه رسمی است (<bdi dir="ltr">{a.code}</bdi>).</p>)}
      {o.receipts.filter((r) => r.kind === 'proof').map((r) => <p key={r.id} className="cor-note cor-row"><span><Chip tone="good">تحویل بیرونی</Chip> {WAYS.find(([k]) => k === r.detail.way)?.[1]} · {r.detail.to}{r.detail.no && ` · شمارهٔ ${r.detail.no}`}</span>{r.detail.file && <button className="im-btn im-btn-sm" onClick={() => void cs.openFile('cor-docs', r.detail.file!)}>رسید</button>}</p>)}
      <div className="cor-row">
        {out && write && <button className="im-btn" aria-expanded={ask === 'deliver'} onClick={() => setAsk(ask === 'deliver' ? null : 'deliver')}><Send size={14} aria-hidden /> ابلاغ در سامانه</button>}
        {out && write && <button className="im-btn" aria-expanded={ask === 'proof'} onClick={() => setAsk(ask === 'proof' ? null : 'proof')}><Stamp size={14} aria-hidden /> ثبت تحویل بیرونی</button>}
        {may && o.receipts.length > 0 && <button className="im-btn" disabled={!!busy} onClick={() => void certificate()}>{spin('cert', <FileCheck2 size={14} aria-hidden />)} {l.dir === 'in' ? 'گواهی دریافت' : 'گواهی ابلاغ'}</button>}
      </div>
      {err && <p className="im-err" role="alert">{err}</p>}
      {out && <Outside letter={l} onChange={onChange} />}
      {ask === 'deliver' && <div className="cor-ask"><b>نامه در کارتابل چه کسی قرار بگیرد؟</b><PeoplePick list={people.filter((x) => x.id !== me && !list.some((h) => h.id === x.id && h.formal && h.delivered))} value={who} onChange={setWho} /><div className="im-field"><label>مهلت پاسخ</label><JalaliDateInput value={due || l.replyBy || ''} onChange={setDue} /></div><div className="cor-row" style={{ justifyContent: 'flex-end' }}><button className="im-btn im-btn-primary" disabled={!who.length || !!busy} onClick={() => void run('deliver', () => cs.deliver(l.id, who, due || null, ''))}>{spin('deliver', <MailCheck size={14} />)} ابلاغ</button></div></div>}
      {ask === 'proof' && <div className="cor-ask"><b>تحویل نامه بیرون از سامانه</b><div className="fn-form-grid">
        <div className="im-field"><label htmlFor="rc-w">روش</label><select id="rc-w" value={p.way} onChange={(e) => setP({ ...p, way: e.target.value })}>{WAYS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
        <div className="im-field"><label htmlFor="rc-t">تحویل‌گیرنده</label><input id="rc-t" value={p.to} onChange={(e) => setP({ ...p, to: e.target.value })} /></div>
        <div className="im-field"><label htmlFor="rc-o">شمارهٔ ثبت یا رسید</label><input id="rc-o" value={p.no} onChange={(e) => setP({ ...p, no: e.target.value })} /></div>
        <div className="im-field"><label>تاریخ تحویل</label><JalaliDateInput value={p.on} onChange={(on) => setP({ ...p, on })} /></div>
        <div className="im-field"><label htmlFor="rc-f">تصویر رسید</label><input id="rc-f" type="file" accept=".pdf,image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div></div>
        <p className="im-helper" style={{ margin: 0 }}>این ردیف پس از ثبت قابل حذف یا تغییر نیست.</p>
        <div className="cor-row" style={{ justifyContent: 'flex-end' }}><button className="im-btn im-btn-primary" disabled={!p.to.trim() || !p.on || !!busy} onClick={() => void proof()}>{spin('proof', <Stamp size={14} />)} ثبت</button></div></div>}
      <details><summary>همهٔ رویدادها ({fa(o.receipts.length)})</summary><ul className="cor-log">{o.receipts.map((r) => <li key={r.id}><span><b>{r.name || '—'}</b> {receiptText(r)}</span><small>{tehranDateTime(r.at)} · رویداد {fa(r.eventId)}</small></li>)}</ul></details>
    </section>
  )
}
