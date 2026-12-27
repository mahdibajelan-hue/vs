import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, ListChecks, MessageSquareText, Plus, Search, UserPlus, X } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { useOfficeStore, type InviteeInput, type OfcInvite } from '../store/useOfficeStore'
import { numFa } from '../lib/labels'
import { buildContacts, CONTACT_GROUP, type ContactGroup } from '../lib/contacts'
import { partiesOf } from '../../../lib/paperParties'

interface DirRow { user_id: string | null; name: string; phone: string | null; note: string | null; job?: string | null; org?: string | null }
export const HONORIFICS = ['جناب آقای', 'سرکار خانم', 'جناب آقای مهندس', 'سرکار خانم مهندس', 'جناب آقای دکتر', 'سرکار خانم دکتر']
export interface InviteeRow extends InviteeInput { key: string }

const toLatin = (s: string) => s.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
/** the same shape the database keeps (09xxxxxxxxx for Iranian mobiles) */
export function normPhone(p: string | null | undefined): string | null {
  const d = toLatin(p ?? '').replace(/[^\d+]/g, '')
  if (!d) return null
  const m = d.match(/^(?:\+?98|0098|0)?(9\d{9})$/)
  return m ? `0${m[1]}` : d
}
const phoneOk = (p: string | null) => !p || /^\+?\d{8,15}$/.test(p)
let seq = 0
export const rowsFrom = (list: OfcInvite[]): InviteeRow[] => list.map((i) => ({ key: i.id, name: i.name, phone: i.phone, user_id: i.user_id, honorific: i.honorific ?? null, position: i.position ?? null, org: i.org ?? null, formal: !!i.formal }))
/** the list as the database takes it; a problem in it as a sentence, or null */
export function inviteeProblem(rows: InviteeRow[]): string | null {
  for (const r of rows) {
    if (r.name.trim().length < 2) return 'نام هر مدعو را بنویسید'
    if (!r.user_id && !r.phone) return `برای «${r.name}» شمارهٔ همراه (شمارهٔ بله) را بنویسید`
    if (!phoneOk(r.phone)) return `شمارهٔ «${r.name}» درست نیست`
  }
  return null
}
export const sameInvitees = (a: InviteeRow[], b: InviteeRow[]) => JSON.stringify(a.map(({ key: _k, ...x }) => x)) === JSON.stringify(b.map(({ key: _k, ...x }) => x))

/**
 * «مدعوین»: who should attend. Invitations go out through the office's Bale bot once the meeting is confirmed: to the
 * Bale chat found by the person's phone (or their staff link), else the office gets a personal link to send them.
 */
/** `personal`: a meeting of «جلسات من» — the invitation comes from its organiser, with no printed letter or office card */
export function Invitees({ meetingId, rows, onChange, disabled, confirmed, personal, projectId }: { /** its contractor and consultant are recognised by name */ projectId?: string | null; meetingId?: string; rows: InviteeRow[]; onChange: (r: InviteeRow[]) => void; disabled?: boolean; confirmed: boolean; personal?: boolean }) {
  const st = useOfficeStore()
  const saved = useMemo(() => new Map(st.invites.filter((i) => i.meeting_id === meetingId).map((i) => [i.user_id ?? `p:${i.phone}`, i])), [st.invites, meetingId])
  const [dir, setDir] = useState<DirRow[] | null>(null)
  const [q, setQ] = useState('')
  const [manual, setManual] = useState<{ name: string; phone: string; org?: string } | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const asked = useRef(false)

  const loadDir = () => {
    if (asked.current) return
    asked.current = true
    void supabase.rpc('ofc_invite_directory').then(({ data }) => setDir(((data ?? []) as DirRow[]).filter((d) => d.name)
      // a user whose number in his file is incomplete is still invited, by his account
      .map((d) => (phoneOk(normPhone(d.phone)) ? d : { ...d, phone: null }))))
  }
  // «انتخاب از فهرست»: everyone the office already knows, by group (not for a personal meeting: it sees no phone numbers)
  const [group, setGroup] = useState<ContactGroup | null>(null)
  const [parties, setParties] = useState<{ role: string; name: string }[]>([])
  useEffect(() => { let on = true; if (projectId && !personal) void partiesOf(projectId).then((p) => { if (on) setParties(p) }).catch(() => undefined); else setParties([]); return () => { on = false } }, [projectId, personal])
  const contacts = useMemo(() => (group && dir ? buildContacts(dir, st.requests, st.invites, parties, normPhone) : []), [group, dir, st.requests, st.invites, parties])
  const partyName = group === 'contractor' ? parties.find((p) => p.role === 'پیمانکار')?.name : group === 'consultant' ? parties.find((p) => p.role === 'مشاور')?.name : undefined
  const taken = new Set(rows.map((r) => r.user_id ?? `p:${r.phone}`))
  const hits = group || q.trim().length < 2 || !dir ? [] : dir.filter((d) => !taken.has(d.user_id ?? `p:${d.phone}`) && [d.name, d.phone ?? '', d.note ?? ''].some((v) => toLatin(v).includes(toLatin(q.trim())))).slice(0, 8)
  const add = (r: InviteeInput) => { onChange([...rows, { ...r, key: `n${++seq}` }]); setQ(''); setManual(null) }
  const patch = (key: string, p: Partial<InviteeRow>) => onChange(rows.map((r) => (r.key === key ? { ...r, ...p } : r)))

  const statusOf = (r: InviteeRow): { label: string; tone: string; inv?: OfcInvite } => {
    const inv = saved.get(r.user_id ?? `p:${r.phone}`)
    if (!inv) return { label: confirmed ? 'با ذخیره فرستاده می‌شود' : personal ? 'با «ثبت و ارسال دعوت» فرستاده می‌شود' : 'پس از تأیید جلسه فرستاده می‌شود', tone: 'muted' }
    if (inv.reply === 'yes') return { label: 'شرکت می‌کند', tone: 'ok', inv }
    if (inv.reply === 'no') return { label: 'نمی‌تواند بیاید', tone: 'bad', inv }
    if (inv.state === 'sent') return { label: inv.via === 'request' ? 'درخواست‌کننده؛ از راه درخواستش باخبر است' : 'دعوت‌نامه فرستاده شد', tone: 'info', inv }
    if (inv.state === 'no_bale') return { label: personal ? 'بلهٔ او پیدا نشد؛ پیوند دعوت را برایش بفرستید' : 'هنوز ربات دفتر را در بله باز نکرده', tone: 'warn', inv }
    return { label: confirmed ? 'در صف ارسال' : personal ? 'با «ثبت و ارسال دعوت» فرستاده می‌شود' : 'پس از تأیید جلسه فرستاده می‌شود', tone: 'muted', inv }
  }
  const linkOf = (inv: OfcInvite) => (st.botName ? `https://ble.ir/${st.botName}?start=i_${inv.token}` : '')
  const smsText = (inv: OfcInvite) => `سلام، از شما برای جلسه‌ای ${personal ? '' : 'در دفتر مجری طرح '}دعوت شده است. برای دیدن دعوت‌نامه و اعلام حضور، این پیوند را در بله باز کنید:\n${linkOf(inv)}`
  const copy = async (inv: OfcInvite) => {
    try { await navigator.clipboard.writeText(smsText(inv)); setCopied(inv.id); setTimeout(() => setCopied(null), 1800) } catch { window.prompt('این متن را برای مدعو بفرستید:', smsText(inv)) }
  }

  return (
    <div className="ofc-inv is-wide">
      <div className="ofc-inv-head">
        <b><UserPlus size={15} aria-hidden /> مدعوین {rows.length > 0 && <small>({numFa(rows.length)} نفر)</small>}</b>
        <small>{personal
          ? 'دعوت‌نامه از طرف شما در بله فرستاده می‌شود (و اگر پیامک سامانه روشن باشد، پیامک هم می‌رود). هر کس حضورش را با یک دکمه اعلام می‌کند و پاسخش همین‌جا دیده می‌شود.'
          : 'پس از تأیید جلسه، کارت دعوت از طرف دفتر مجری طرح در بله فرستاده می‌شود و هر کس حضورش را با یک دکمه اعلام می‌کند. برای مدیران عامل و مدیران پروژهٔ بیرونی «نامهٔ رسمی چاپی» را بزنید.'}</small>
      </div>
      {rows.length > 0 && (
        <ul className="ofc-inv-list">
          {rows.map((r) => {
            const s = statusOf(r)
            return (
              <li key={r.key}>
                <span className="ofc-inv-b">
                  <b>{r.name}</b>
                  {!s.inv && !r.user_id
                    ? <input className="ofc-input ofc-inv-phone" dir="ltr" inputMode="tel" placeholder="09..." aria-label={`شمارهٔ ${r.name}`} value={r.phone ?? ''} disabled={disabled}
                        onChange={(e) => patch(r.key, { phone: e.target.value })} onBlur={(e) => patch(r.key, { phone: normPhone(e.target.value) })} aria-invalid={!phoneOk(normPhone(r.phone)) || undefined} />
                    : <small>{r.phone ? numFa(r.phone) : 'کاربر سامانه'}</small>}
                  <em className={`ofc-inv-st is-${s.tone}`}>{s.label}</em>
                  <span className="ofc-inv-more">
                    <select className="ofc-input" aria-label={`عنوان احترام ${r.name}`} value={r.honorific ?? ''} disabled={disabled} onChange={(e) => patch(r.key, { honorific: e.target.value || null })}>
                      <option value="">بدون عنوان</option>{HONORIFICS.map((h) => <option key={h} value={h}>{h}</option>)}
                    </select>
                    <input className="ofc-input" placeholder="سمت (مثلاً مدیرعامل)" aria-label={`سمت ${r.name}`} value={r.position ?? ''} disabled={disabled} onChange={(e) => patch(r.key, { position: e.target.value || null })} />
                    <input className="ofc-input" placeholder="شرکت / سازمان" aria-label={`سازمان ${r.name}`} value={r.org ?? ''} disabled={disabled} onChange={(e) => patch(r.key, { org: e.target.value || null })} />
                    {!personal && <label className="ofc-inv-formal" title="دعوت‌نامهٔ رسمی چاپی فقط برای مدیران عامل و مدیران پروژهٔ بیرونی؛ دیگران کارت دعوت را در بله می‌گیرند">
                      <input type="checkbox" checked={!!r.formal} disabled={disabled} onChange={(e) => patch(r.key, { formal: e.target.checked })} /> نامهٔ رسمی چاپی
                    </label>}
                  </span>
                  {s.inv?.state === 'no_bale' && (
                    <span className="ofc-row is-wrap">
                      {r.user_id && !r.phone && <input className="ofc-input ofc-inv-phone" dir="ltr" inputMode="tel" placeholder="شمارهٔ همراه" aria-label={`شمارهٔ ${r.name}`} value={r.phone ?? ''} disabled={disabled} onChange={(e) => patch(r.key, { phone: e.target.value })} onBlur={(e) => patch(r.key, { phone: normPhone(e.target.value) })} />}
                      {linkOf(s.inv) && <>
                        <button type="button" className="ofc-btn is-sm" onClick={() => void copy(s.inv!)}><Copy size={13} /> {copied === s.inv.id ? 'کپی شد' : 'کپی پیوند دعوت'}</button>
                        {r.phone && <a className="ofc-btn is-sm" href={`sms:${r.phone}?body=${encodeURIComponent(smsText(s.inv))}`}><MessageSquareText size={13} /> پیامک</a>}
                      </>}
                    </span>
                  )}
                </span>
                {!disabled && <button type="button" className="ofc-x" aria-label={`حذف ${r.name}`} onClick={() => onChange(rows.filter((x) => x.key !== r.key))}><X size={15} /></button>}
              </li>
            )
          })}
        </ul>
      )}
      {!disabled && (manual ? (
        <div className="ofc-inv-add">
          <input className="ofc-input" placeholder="نام و نام خانوادگی" value={manual.name} onChange={(e) => setManual({ ...manual, name: e.target.value })} />
          <input className="ofc-input" dir="ltr" inputMode="tel" placeholder="شمارهٔ همراه (بله)" value={manual.phone} onChange={(e) => setManual({ ...manual, phone: e.target.value })} />
          <button type="button" className="ofc-btn is-sm is-primary" disabled={manual.name.trim().length < 2 || !normPhone(manual.phone) || !phoneOk(normPhone(manual.phone))}
            onClick={() => add({ name: manual.name.trim(), phone: normPhone(manual.phone), user_id: null, honorific: 'جناب آقای', position: null, org: manual.org ?? null, formal: !personal })}><Plus size={13} /> افزودن</button>
          <button type="button" className="ofc-btn is-sm is-ghost" onClick={() => setManual(null)}>انصراف</button>
        </div>
      ) : (
        <div className="ofc-inv-search">
          <Search size={15} aria-hidden />
          <input className="ofc-input" placeholder={personal ? 'جستجوی نام در کاربران سامانه…' : 'جستجوی نام یا شماره در کاربران سامانه و مخاطبان ربات…'} value={q} onFocus={loadDir} onChange={(e) => setQ(e.target.value)} aria-label="جستجوی مدعو" />
          {!personal && <button type="button" className={`ofc-btn is-sm ${group ? 'is-ok' : ''}`} aria-expanded={!!group} onClick={() => { loadDir(); setGroup(group ? null : 'staff') }}><ListChecks size={13} /> انتخاب از فهرست</button>}
          <button type="button" className="ofc-btn is-sm" onClick={() => setManual({ name: q.trim() && !/\d/.test(q) ? q.trim() : '', phone: /\d/.test(q) ? q.trim() : '' })}><Plus size={13} /> فرد تازه</button>
          {hits.length > 0 && (
            <ul className="ofc-inv-hits" role="listbox">
              {hits.map((d, i) => (
                <li key={(d.user_id ?? d.phone ?? '') + i}><button type="button" onClick={() => add({ name: d.name, phone: d.phone, user_id: d.user_id, honorific: 'جناب آقای', position: d.job ?? null, org: d.org ?? null, formal: !d.user_id })}>
                  <b>{d.name}</b><small>{[d.user_id ? 'کاربر سامانه' : 'مخاطب ربات', d.note, d.phone ? numFa(d.phone) : 'بدون شماره'].filter(Boolean).join(' · ')}</small>
                </button></li>
              ))}
            </ul>
          )}
        </div>
      ))}
      {!disabled && !manual && group && (
        <div className="ofc-inv-pick">
          <div className="ofc-seg" role="tablist" aria-label="گروه مدعوین">{(Object.keys(CONTACT_GROUP) as ContactGroup[]).map((g) => <button key={g} type="button" role="tab" aria-selected={group === g} className={group === g ? 'is-on' : ''} onClick={() => setGroup(g)}>{CONTACT_GROUP[g]} ({numFa(contacts.filter((c) => c.group === g).length)})</button>)}</div>
          {partyName && <small className="ofc-hint">{group === 'contractor' ? 'پیمانکار' : 'مشاور'} این پروژه: {partyName}</small>}
          {!dir ? <p className="ofc-hint">در حال خواندن فهرست…</p> : (() => {
            const s = toLatin(q.trim()), l = contacts.filter((c) => c.group === group && (!s || [c.name, c.phone ?? '', c.job ?? '', c.org ?? ''].some((v) => toLatin(v).includes(s))))
            return l.length ? <ul>{l.map((c) => { const on = taken.has(c.key); return (
              <li key={c.key}><button type="button" aria-pressed={on} onClick={() => (on ? onChange(rows.filter((r) => (r.user_id ?? `p:${r.phone}`) !== c.key)) : onChange([...rows, { key: `n${++seq}`, name: c.name, phone: c.phone, user_id: c.user_id, honorific: 'جناب آقای', position: c.job, org: c.org, formal: !c.user_id }]))}>
                <i aria-hidden>{on && <Check size={13} />}</i><span><b>{c.name}</b><small>{[c.job, c.org].filter(Boolean).join('، ') || (c.user_id ? 'کاربر سامانه' : '')}</small></span><em dir="ltr">{c.phone ? numFa(c.phone) : ''}</em></button></li>) })}</ul>
              : <p className="ofc-hint">{s ? 'کسی با این نام در این گروه نیست.' : 'هنوز کسی در این گروه نیست.'} <button type="button" className="ofc-link" onClick={() => setManual({ name: /\d/.test(q) ? '' : q.trim(), phone: '', org: partyName })}>افزودن فرد تازه</button></p>
          })()}
          <small className="ofc-hint">با هر بار زدن، فرد به مدعوین اضافه یا از آن برداشته می‌شود. فهرست از کاربران سامانه، مخاطبان ربات و کسانی است که پیش‌تر درخواست داده یا دعوت شده‌اند.</small>
        </div>
      )}
    </div>
  )
}
