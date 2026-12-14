import { useCallback, useEffect, useState } from 'react'
import { Check, Loader2, Pencil, UserRound, Users } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { dateTimeFa, numFa } from '../lib/labels'
import { Field, Note, Sheet } from './ui'

interface Contact { chat_id: string; name: string | null; org: string | null; role: string | null; phone: string | null; bale_name: string | null; requests: number; last_at: string; staff: boolean }

/** «مخاطبان ربات»: the people who introduced themselves to the bot; the office can correct their details */
export function BotContacts() {
  const [rows, setRows] = useState<Contact[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [edit, setEdit] = useState<Contact | null>(null)
  const [q, setQ] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('ofc_bot_contacts')
    if (error) { setErr(error.message); setRows([]); return }
    setErr(null); setRows((data ?? []) as Contact[])
  }, [])
  useEffect(() => { void load() }, [load])

  const shown = (rows ?? []).filter((c) => !q.trim() || [c.name, c.org, c.role, c.phone, c.bale_name].some((v) => v?.includes(q.trim())))
  return (
    <section className="ofc-card">
      <div className="ofc-card-head">
        <b><span className="ofc-head-ico" data-h="teal"><Users size={15} aria-hidden /></span>مخاطبان ربات</b>
        {rows && rows.length > 0 && <small className="ofc-hint">{numFa(rows.length)} نفر</small>}
      </div>
      <p className="ofc-hint">کسانی که در ربات بلهٔ دفتر خود را معرفی کرده‌اند. اگر نام یا مشخصات کسی اشتباه ثبت شده، اینجا اصلاح کنید؛ درخواست‌های در حال بررسیِ او هم با نام درست به‌روز می‌شود. خود مخاطب هم از «👤 مشخصات من» در ربات می‌تواند اصلاح کند.</p>
      {err && <p className="ofc-err" role="alert">{err}</p>}
      {rows === null ? <div className="ofc-skel" style={{ height: '5rem' }} />
        : rows.length === 0 ? <p className="ofc-hint">هنوز کسی در ربات خود را معرفی نکرده است.</p>
        : (
          <>
            {rows.length > 6 && <input className="ofc-input ofc-search" placeholder="جستجو: نام، سازمان، تلفن…" value={q} onChange={(e) => setQ(e.target.value)} />}
            <ul className="ofc-contacts">
              {shown.map((c) => (
                <li key={c.chat_id}>
                  <span className="ofc-contact-ico" aria-hidden><UserRound size={16} /></span>
                  <span className="ofc-contact-b">
                    <b>{c.name || 'بدون نام'}{c.staff && <em>کارکنان دفتر</em>}</b>
                    <small>{[[c.org, c.role].filter(Boolean).join('، '), c.phone ? numFa(c.phone) : '', c.bale_name ? `بله: ${c.bale_name}` : ''].filter(Boolean).join(' · ') || 'مشخصات کامل نشده'}</small>
                    <small>{numFa(c.requests)} درخواست · آخرین گفتگو {dateTimeFa(c.last_at)}</small>
                  </span>
                  <button type="button" className="ofc-btn is-sm is-ghost" onClick={() => setEdit(c)}><Pencil size={13} /> اصلاح</button>
                </li>
              ))}
            </ul>
          </>
        )}
      {edit && <ContactSheet c={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void load() }} />}
    </section>
  )
}

function ContactSheet({ c, onClose, onSaved }: { c: Contact; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ name: c.name ?? '', org: c.org ?? '', role: c.role ?? '', phone: c.phone ?? '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((p) => ({ ...p, [k]: e.target.value }))
  const save = async () => {
    setBusy(true); setErr(null)
    const { error } = await supabase.rpc('ofc_bot_contact_save', { p_chat: c.chat_id, p_name: f.name, p_org: f.org, p_role: f.role, p_phone: f.phone })
    setBusy(false)
    if (error) { setErr(error.message.replace(/^.*ERROR:\s*/, '')); return }
    onSaved()
  }
  return (
    <Sheet title="اصلاح مشخصات مخاطب" sub={c.bale_name ? `حساب بله: ${c.bale_name}` : undefined} onClose={onClose}
      footer={<div className="ofc-foot-row">
        <button type="button" className="ofc-btn is-primary" disabled={busy || f.name.trim().length < 3} onClick={() => void save()}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} ذخیره</button>
        <button type="button" className="ofc-btn is-ghost" onClick={onClose}>انصراف</button>
      </div>}>
      <div className="ofc-form">
        <Field label="نام و نام خانوادگی" required wide><input className="ofc-input" value={f.name} maxLength={120} onChange={set('name')} /></Field>
        <Field label="سازمان"><input className="ofc-input" value={f.org} maxLength={200} onChange={set('org')} /></Field>
        <Field label="سمت"><input className="ofc-input" value={f.role} maxLength={120} onChange={set('role')} /></Field>
        <Field label="تلفن" wide hint="خالی بگذارید اگر شماره ندارد"><input className="ofc-input" dir="ltr" inputMode="tel" value={f.phone} onChange={set('phone')} /></Field>
      </div>
      <Note err={err} />
    </Sheet>
  )
}
