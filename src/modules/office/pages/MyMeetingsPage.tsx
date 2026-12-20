import { useEffect, useMemo, useState } from 'react'
import { CalendarPlus, Gavel, Link2, Loader2, MapPin, Pencil, Send, UsersRound, XCircle } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { JalaliDateTimeInput } from '../../../components/common/JalaliDateTimeInput'
import { useOfficeStore, type OfcMeeting } from '../store/useOfficeStore'
import { dateFa, fromLocalInput, numFa, spanFa, toLocalInput } from '../lib/labels'
import { Field, Sheet } from '../components/ui'
import { PersonPick } from '../components/PersonPick'
import { Invitees, inviteeProblem, rowsFrom, type InviteeRow } from '../components/Invitees'

const DURATIONS = [30, 45, 60, 90, 120, 180]
const durFa = (m: number) => (m < 60 ? `${numFa(m)} دقیقه` : `${numFa(Math.floor(m / 60))} ساعت${m % 60 ? ` و ${numFa(m % 60)} دقیقه` : ''}`)

type Role = 'owner' | 'chair' | 'secretary' | 'guest'
const ROLE_FA: Record<Role, string> = { owner: 'برگزارکننده', chair: 'رئیس جلسه', secretary: 'دبیر جلسه', guest: 'مدعو' }

/**
 * «جلسات من»: a meeting anyone sets up for himself — time, place, invitees. «ثبت و ارسال دعوت» confirms it and the
 * invitations go out by Bale (and SMS when the panel sends them) from him, not from the executive's office; nobody
 * else confirms it. Once it has started, «تنظیم صورت‌جلسه» drafts the minutes from it.
 */
export function MyMeetingsPage({ onMinutes }: { onMinutes: (meetingId: string) => void }) {
  const st = useOfficeStore()
  const [me, setMe] = useState<string | null>(null)
  const [open, setOpen] = useState<{ id?: string } | null>(null)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { void supabase.auth.getUser().then(({ data }) => setMe(data.user?.id ?? null)) }, [])
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(t) }, [])

  const roleOf = (m: OfcMeeting): Role => (m.created_by === me ? 'owner' : m.chair_id === me ? 'chair' : m.secretary_id === me ? 'secretary' : 'guest')
  const nameOf = (id: string | null) => (id ? st.directory.find((d) => d.user_id === id)?.name ?? null : null)
  const groups = useMemo(() => {
    const live = st.mine.filter((m) => m.status !== 'cancelled')
    return {
      ahead: live.filter((m) => Date.parse(m.ends_at) >= now),
      past: live.filter((m) => Date.parse(m.ends_at) < now).reverse(),
      cancelled: st.mine.filter((m) => m.status === 'cancelled' && Date.parse(m.ends_at) >= now - 7 * 86400000),
    }
  }, [st.mine, now])

  const row = (m: OfcMeeting, i: number) => {
    const role = roleOf(m)
    const inv = st.invites.filter((v) => v.meeting_id === m.id)
    const yes = inv.filter((v) => v.reply === 'yes').length, no = inv.filter((v) => v.reply === 'no').length
    const started = Date.parse(m.starts_at) <= now
    const d = new Date(m.starts_at)
    return (
      <li key={m.id} className={`ofc-my-row ofc-enter is-${m.status}`} style={{ '--i': i } as React.CSSProperties}>
        <span className="ofc-my-date" aria-hidden>
          <b>{new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric' }).format(d)}</b>
          <small>{new Intl.DateTimeFormat('fa-IR-u-ca-persian', { month: 'short' }).format(d)}</small>
        </span>
        <span className="ofc-my-body">
          <b>{m.title}</b>
          <small>{spanFa(m.starts_at, m.ends_at, m.all_day)}</small>
          <span className="ofc-my-meta">
            {m.location && <span><MapPin size={12} aria-hidden /> {m.location}</span>}
            {m.online_link && <a href={m.online_link} target="_blank" rel="noreferrer noopener"><Link2 size={12} aria-hidden /> پیوند جلسهٔ برخط</a>}
            {role === 'owner'
              ? <span><UsersRound size={12} aria-hidden /> {inv.length ? `${numFa(inv.length)} مدعو${yes ? ` · ${numFa(yes)} می‌آیند` : ''}${no ? ` · ${numFa(no)} نمی‌آیند` : ''}` : 'بدون مدعو'}</span>
              : nameOf(m.created_by) && <span>دعوت‌کننده: {nameOf(m.created_by)}</span>}
          </span>
        </span>
        <span className="ofc-my-side">
          <em className={`ofc-my-role is-${role}`}>{ROLE_FA[role]}</em>
          {m.status === 'pending' && role === 'owner' && <em className="ofc-my-draft">پیش‌نویس؛ دعوت نرفته</em>}
          {m.status === 'cancelled' && <em className="ofc-my-draft">لغو شد</em>}
          <span className="ofc-row">
            {role === 'owner' && m.status !== 'cancelled' && !started && <button type="button" className="ofc-btn is-sm" onClick={() => setOpen({ id: m.id })}><Pencil size={13} aria-hidden /> ویرایش</button>}
            {role !== 'guest' && m.status !== 'cancelled' && started && <button type="button" className="ofc-btn is-sm is-primary" onClick={() => onMinutes(m.id)}><Gavel size={13} aria-hidden /> تنظیم صورت‌جلسه</button>}
          </span>
        </span>
      </li>
    )
  }

  return (
    <div className="ofc-my">
      <section className="ofc-my-head">
        <div>
          <h2>جلسات من</h2>
          <p>جلسهٔ خودتان را ثبت کنید و مدعوین را برگزینید؛ دعوت‌نامه از طرف شما در بله فرستاده می‌شود و هر کس حضورش را اعلام می‌کند. پس از برگزاری، صورت‌جلسه از همین جلسه آماده می‌شود.</p>
        </div>
        <button type="button" className="ofc-btn is-primary" onClick={() => setOpen({})}><CalendarPlus size={15} aria-hidden /> جلسهٔ تازه</button>
      </section>

      {!st.mine.length ? (
        <div className="ofc-empty">
          <b>هنوز جلسه‌ای ندارید</b>
          <p>با «جلسهٔ تازه» زمان، محل و مدعوین را بنویسید و دعوت را بفرستید. جلساتی که دیگران شما را به آن دعوت کرده‌اند هم اینجا می‌آید.</p>
        </div>
      ) : (
        <>
          <section className="ofc-my-sec">
            <h3>پیش رو {groups.ahead.length > 0 && <small>{numFa(groups.ahead.length)}</small>}</h3>
            {groups.ahead.length ? <ul className="ofc-my-list">{groups.ahead.map(row)}</ul> : <p className="ofc-hint">جلسهٔ پیش رویی ندارید.</p>}
          </section>
          {groups.past.length > 0 && (
            <section className="ofc-my-sec">
              <h3>برگزارشده <small>{numFa(groups.past.length)}</small></h3>
              <ul className="ofc-my-list">{groups.past.slice(0, 30).map(row)}</ul>
            </section>
          )}
          {groups.cancelled.length > 0 && (
            <section className="ofc-my-sec">
              <h3>لغوشده در هفتهٔ اخیر</h3>
              <ul className="ofc-my-list">{groups.cancelled.map(row)}</ul>
            </section>
          )}
        </>
      )}
      {open && <MyMeetingForm key={open.id ?? 'new'} meeting={open.id ? st.mine.find((m) => m.id === open.id) : undefined} onClose={() => setOpen(null)} />}
    </div>
  )
}

/** the form of a personal meeting: draft, or register and send the invitations; a sent one can be changed or cancelled */
function MyMeetingForm({ meeting, onClose }: { meeting?: OfcMeeting; onClose: () => void }) {
  const st = useOfficeStore()
  const startDefault = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); return toLocalInput(d.toISOString()) }
  const initDur = meeting ? Math.max(15, Math.round((Date.parse(meeting.ends_at) - Date.parse(meeting.starts_at)) / 60000)) : 60
  const [f, setF] = useState({
    title: meeting?.title ?? '', start: meeting ? toLocalInput(meeting.starts_at) : startDefault(), dur: initDur,
    online: meeting ? meeting.kind === 'online' : false, location: meeting?.location ?? '', link: meeting?.online_link ?? '',
    agenda: meeting?.agenda ?? '', chair_id: meeting?.chair_id ?? null, chair: meeting?.chair ?? '', secretary_id: meeting?.secretary_id ?? null, secretary: meeting?.secretary ?? '',
  })
  const [inv, setInv] = useState<InviteeRow[]>(() => rowsFrom(st.invites.filter((v) => v.meeting_id === meeting?.id)))
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [cancelAsk, setCancelAsk] = useState(false)
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }))
  // a message about the form goes once the form changes
  useEffect(() => { setErr(null) }, [f, inv])
  const sent = meeting?.status === 'confirmed'
  const durs = DURATIONS.includes(f.dur) ? DURATIONS : [...DURATIONS, f.dur].sort((a, b) => a - b)

  const problem = (): string | null => {
    if (f.title.trim().length < 2) return 'عنوان جلسه را بنویسید'
    if (!f.start) return 'زمان شروع را تعیین کنید'
    if (Date.parse(fromLocalInput(f.start)) < Date.now() - 5 * 60000 && !meeting) return 'زمان جلسه گذشته است'
    if (f.online && f.link.trim() && !/^https?:\/\//i.test(f.link.trim())) return 'پیوند جلسه باید با https:// شروع شود'
    if (!f.online && !f.location.trim()) return 'محل جلسه را بنویسید'
    return inviteeProblem(inv)
  }
  const save = async (status: 'pending' | 'confirmed' | 'cancelled') => {
    const p = status === 'cancelled' ? null : problem()
    if (p) { setErr(p); return }
    if (status === 'confirmed' && !inv.length) { setErr('برای ارسال دعوت دست‌کم یک مدعو برگزینید'); return }
    setBusy(status); setErr(null)
    try {
      const startsAt = fromLocalInput(f.start)
      await st.saveMine({
        id: meeting?.id, title: f.title.trim(), kind: f.online ? 'online' : 'internal', status,
        starts_at: startsAt, ends_at: new Date(Date.parse(startsAt) + f.dur * 60000).toISOString(), all_day: false,
        location: f.online ? null : f.location.trim() || null, online_link: f.online ? f.link.trim() || null : null,
        agenda: f.agenda.trim() || null, chair_id: f.chair_id, chair: f.chair || null, secretary_id: f.secretary_id, secretary: f.secretary || null,
      }, status === 'cancelled' ? undefined : inv.map(({ key: _k, ...r }) => r))
      onClose()
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally { setBusy(null) }
  }

  return (
    <Sheet title={meeting ? 'جلسهٔ من' : 'جلسهٔ تازه'} sub={sent ? 'دعوت‌نامه‌ها فرستاده شده؛ تغییر زمان یا محل به مدعوین اعلام می‌شود' : 'پیش‌نویس می‌ماند تا «ثبت و ارسال دعوت» را بزنید'} onClose={onClose}
      footer={<>
        {err && <p className="ofc-err" role="alert">{err}</p>}
        <div className="ofc-foot-row">
          {meeting && meeting.status !== 'cancelled' && (cancelAsk
            ? <span className="ofc-row"><small>جلسه لغو و به مدعوین اعلام شود؟</small>
                <button type="button" className="ofc-btn is-danger is-sm" disabled={!!busy} onClick={() => void save('cancelled')}>{busy === 'cancelled' ? <Loader2 size={13} className="animate-spin" /> : null} بله، لغو شود</button>
                <button type="button" className="ofc-btn is-ghost is-sm" onClick={() => setCancelAsk(false)}>نه</button></span>
            : <button type="button" className="ofc-btn is-danger" onClick={() => setCancelAsk(true)}><XCircle size={14} aria-hidden /> لغو جلسه</button>)}
          <span className="ofc-row" style={{ marginInlineStart: 'auto' }}>
            {!sent && <button type="button" className="ofc-btn" disabled={!!busy} onClick={() => void save('pending')}>{busy === 'pending' && <Loader2 size={14} className="animate-spin" />} ذخیرهٔ پیش‌نویس</button>}
            <button type="button" className="ofc-btn is-primary" disabled={!!busy} onClick={() => void save('confirmed')}>
              {busy === 'confirmed' ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} aria-hidden />} {sent ? 'ذخیرهٔ تغییرات' : 'ثبت و ارسال دعوت'}
            </button>
          </span>
        </div>
      </>}>
      <div className="ofc-form">
        <Field label="عنوان جلسه" required wide><input className="ofc-input" value={f.title} maxLength={300} onChange={(e) => set('title', e.target.value)} placeholder="مثلاً هماهنگی تحویل لوله‌های خط ۲" /></Field>
        <Field label="شروع" required><JalaliDateTimeInput label="شروع" value={f.start} onChange={(v) => set('start', v)} /></Field>
        <Field label="مدت">
          <select className="ofc-input" value={f.dur} onChange={(e) => set('dur', Number(e.target.value))}>{durs.map((m) => <option key={m} value={m}>{durFa(m)}</option>)}</select>
        </Field>
        <div className="ofc-seg is-wide" role="radiogroup" aria-label="نوع برگزاری">
          <button type="button" role="radio" aria-checked={!f.online} className={!f.online ? 'is-on' : ''} onClick={() => set('online', false)}><MapPin size={14} aria-hidden /> حضوری</button>
          <button type="button" role="radio" aria-checked={f.online} className={f.online ? 'is-on' : ''} onClick={() => set('online', true)}><Link2 size={14} aria-hidden /> برخط</button>
        </div>
        {f.online
          ? <Field label="پیوند جلسه" wide hint="پیوند اسکای‌روم، گوگل میت یا هر سامانهٔ دیگر؛ در دعوت‌نامه می‌آید"><input className="ofc-input" dir="ltr" value={f.link} onChange={(e) => set('link', e.target.value)} placeholder="https://" /></Field>
          : <Field label="محل جلسه" required wide><input className="ofc-input" value={f.location} onChange={(e) => set('location', e.target.value)} placeholder="مثلاً اتاق جلسات طبقهٔ دوم" /></Field>}
        <Field label="دستور جلسه" wide hint="هر سطر یک موضوع؛ در صورت‌جلسه هم همین موضوع‌ها می‌آید">
          <textarea className="ofc-input" rows={3} value={f.agenda} onChange={(e) => set('agenda', e.target.value)} />
        </Field>
        <Field label="رئیس جلسه"><PersonPick label="رئیس جلسه" value={f.chair_id} onChange={(id, name) => setF((p) => ({ ...p, chair_id: id, chair: name ?? '' }))} /></Field>
        <Field label="دبیر جلسه"><PersonPick label="دبیر جلسه" value={f.secretary_id} onChange={(id, name) => setF((p) => ({ ...p, secretary_id: id, secretary: name ?? '' }))} /></Field>
        <Invitees meetingId={meeting?.id} rows={inv} onChange={setInv} confirmed={sent} personal />
        {meeting && <p className="ofc-hint is-wide">ثبت: {dateFa(meeting.created_at)}{meeting.original_starts_at ? ` · زمان اول: ${spanFa(meeting.original_starts_at, meeting.original_ends_at ?? meeting.original_starts_at)}` : ''}</p>}
      </div>
    </Sheet>
  )
}
