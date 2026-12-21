import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarPlus, Check, ChevronLeft, ChevronRight, Clock, Gavel, GripVertical, Link2, Loader2, MapPin, Move, Pencil, Send, Undo2, UsersRound, X, XCircle } from 'lucide-react'
import { JALALI_MONTHS, jalaliMonthLength, jalaliToIso, toJalali } from '../../../lib/jalali'
import { at, dayKey, weekStart } from '../lib/schedule'
import { supabase } from '../../../lib/supabaseClient'
import { JalaliDateTimeInput } from '../../../components/common/JalaliDateTimeInput'
import { useOfficeStore, type OfcMeeting } from '../store/useOfficeStore'
import { dateFa, fromLocalInput, numFa, spanFa, timeFa, toLocalInput } from '../lib/labels'
import { Field, Sheet } from '../components/ui'
import { PersonPick } from '../components/PersonPick'
import { Invitees, inviteeProblem, rowsFrom, type InviteeRow } from '../components/Invitees'

const DURATIONS = [30, 45, 60, 90, 120, 180]
const durFa = (m: number) => (m < 60 ? `${numFa(m)} دقیقه` : `${numFa(Math.floor(m / 60))} ساعت${m % 60 ? ` و ${numFa(m % 60)} دقیقه` : ''}`)

const WEEK_FA = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه']
type View = 'month' | 'week' | 'list'
const narrow = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 720px)').matches
type Role = 'owner' | 'chair' | 'secretary' | 'guest'
const ROLE_FA: Record<Role, string> = { owner: 'برگزارکننده', chair: 'رئیس جلسه', secretary: 'دبیر جلسه', guest: 'مدعو' }

/**
 * «جلسات من»: a meeting anyone sets up for himself — time, place, invitees. «ثبت و ارسال دعوت» confirms it and the
 * invitations go out by Bale (and SMS when the panel sends them) from him, not from the executive's office; nobody
 * else confirms it. The organiser moves a meeting by dragging it to another day (mouse or finger); a click opens its card
 * — time, place, agenda and who comes (✓), who does not (✗). Its minutes can be prepared before it is held.
 */
export function MyMeetingsPage({ onMinutes }: { onMinutes: (meetingId: string) => void }) {
  const st = useOfficeStore()
  const [me, setMe] = useState<string | null>(null)
  const [open, setOpen] = useState<{ id?: string; start?: string } | null>(null)
  const [view, setView] = useState<View>(() => (narrow() ? 'week' : 'month'))
  const [anchor, setAnchor] = useState(() => Date.now())
  const [day, setDay] = useState(() => dayKey(Date.now()))
  const [now, setNow] = useState(() => Date.now())
  const [card, setCard] = useState<string | null>(null)
  const [moving, setMoving] = useState<{ m: OfcMeeting; day: string } | null>(null)
  const [undo, setUndo] = useState<{ m: OfcMeeting; text: string } | null>(null)
  useEffect(() => { if (!undo) return; const t = setTimeout(() => setUndo(null), 9000); return () => clearTimeout(t) }, [undo])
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
          <button type="button" className="ofc-my-title" onClick={() => setCard(m.id)}>{m.title}</button>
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
            {role !== 'guest' && m.status !== 'cancelled' && <button type="button" className={`ofc-btn is-sm ${started ? 'is-primary' : ''}`} onClick={() => onMinutes(m.id)}><Gavel size={13} aria-hidden /> {started ? 'تنظیم صورت‌جلسه' : 'آماده‌سازی صورت‌جلسه'}</button>}
          </span>
        </span>
      </li>
    )
  }

  // the calendar: only the meetings of «جلسات من» (one's own, or those one chairs, writes or is invited to)
  const byDay = useMemo(() => {
    const m = new Map<string, OfcMeeting[]>()
    for (const x of st.mine) { if (x.status === 'cancelled') continue; const k = dayKey(new Date(x.starts_at)); m.set(k, [...(m.get(k) ?? []), x]) }
    for (const l of m.values()) l.sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    return m
  }, [st.mine])
  const today = dayKey(now)
  const step = (dir: 1 | -1) => {
    const d = new Date(anchor)
    if (view === 'week') d.setDate(d.getDate() + 7 * dir)
    else { const j = toJalali(d.getFullYear(), d.getMonth() + 1, d.getDate()); const idx = j.jm - 1 + dir; d.setTime(at(jalaliToIso(j.jy + Math.floor(idx / 12), ((idx % 12) + 12) % 12 + 1, 1), 9 * 60)) }
    setAnchor(d.getTime())
  }
  const title = (() => {
    const a = new Date(anchor), j = toJalali(a.getFullYear(), a.getMonth() + 1, a.getDate())
    if (view === 'month') return `${JALALI_MONTHS[j.jm - 1]} ${numFa(j.jy)}`
    const ws = weekStart(anchor), we = new Date(ws); we.setDate(ws.getDate() + 6)
    const s0 = toJalali(ws.getFullYear(), ws.getMonth() + 1, ws.getDate()), s1 = toJalali(we.getFullYear(), we.getMonth() + 1, we.getDate())
    return s0.jm === s1.jm ? `${numFa(s0.jd)} تا ${numFa(s1.jd)} ${JALALI_MONTHS[s1.jm - 1]}` : `${numFa(s0.jd)} ${JALALI_MONTHS[s0.jm - 1]} تا ${numFa(s1.jd)} ${JALALI_MONTHS[s1.jm - 1]}`
  })()
  const pickDay = (d: string) => setDay(d)
  const newOn = (d: string) => setOpen({ start: `${d}T10:00` })
  const movable = (m: OfcMeeting) => roleOf(m) === 'owner' && (m.status === 'pending' || m.status === 'confirmed') && Date.parse(m.ends_at) > now
  const drag = useDragMove((id, d) => {
    const m = st.mine.find((x) => x.id === id)
    if (!m || d === dayKey(new Date(m.starts_at))) return
    if (d < today) { setUndo({ m, text: 'جلسه را نمی‌شود به روزی گذشته برد.' }); return }
    setMoving({ m, day: d })
  })
  /** one meeting in a calendar cell: its time and title, and (week view) who comes ✓, who does not ✗ */
  const ev = (m: OfcMeeting, full: boolean) => {
    const inv = roleOf(m) === 'owner' ? st.invites.filter((v) => v.meeting_id === m.id) : []
    const yes = inv.filter((v) => v.reply === 'yes').length, no = inv.filter((v) => v.reply === 'no').length
    const can = movable(m)
    return (
      <button key={m.id} type="button" data-ev={m.id} className={`ofc-my-ev is-${m.status} is-${roleOf(m)} ${can ? 'is-movable' : ''} ${drag.id === m.id ? 'is-dragging' : ''}`}
        onClick={(e) => { e.stopPropagation(); if (!drag.justDropped()) setCard(m.id) }}
        onPointerDown={can ? (e) => drag.start(e, m.id) : undefined}
        title={can ? 'برای جابه‌جایی بکشید؛ برای جزئیات بزنید' : 'جزئیات جلسه'}>
        <span className="ofc-my-ev-t">{can && <GripVertical size={11} className="ofc-my-ev-grip" aria-hidden />}{m.all_day ? '' : <i>{timeFa(m.starts_at)}</i>}{m.title}</span>
        {full ? inv.length > 0 && (
          <span className="ofc-my-ev-inv">{inv.map((v) => (
            <span key={v.id} className={v.reply === 'yes' ? 'is-yes' : v.reply === 'no' ? 'is-no' : 'is-wait'}>
              {v.reply === 'yes' ? <Check size={10} aria-label="می‌آید" /> : v.reply === 'no' ? <X size={10} aria-label="نمی‌آید" /> : <Clock size={10} aria-label="بی‌پاسخ" />}{v.name}
            </span>))}</span>
        ) : (yes > 0 || no > 0) && <span className="ofc-my-ev-cnt">{yes > 0 && <span className="is-yes"><Check size={10} aria-hidden />{numFa(yes)}</span>}{no > 0 && <span className="is-no"><X size={10} aria-hidden />{numFa(no)}</span>}</span>}
      </button>
    )
  }
  const calendar = () => {
    if (view === 'month') {
      const a = new Date(anchor), j = toJalali(a.getFullYear(), a.getMonth() + 1, a.getDate())
      const first = jalaliToIso(j.jy, j.jm, 1), lead = (new Date(at(first, 0)).getDay() + 1) % 7
      const cells = [...Array(lead).fill(null), ...Array.from({ length: jalaliMonthLength(j.jy, j.jm) }, (_, i) => jalaliToIso(j.jy, j.jm, i + 1))]
      return (
        <div className="ofc-month">
          {WEEK_FA.map((w) => <span key={w} className="ofc-month-w">{w}</span>)}
          {cells.map((d, i) => {
            if (!d) return <span key={`x${i}`} className="ofc-month-c is-empty" />
            const list = byDay.get(d) ?? []
            return (
              <div key={d} data-day={d} className={`ofc-month-c ${d === today ? 'is-today' : ''} ${d === day ? 'is-picked' : ''} ${drag.over === d ? 'is-drop' : ''}`} onClick={() => pickDay(d)}>
                <button type="button" className="ofc-my-daynum" aria-pressed={d === day} aria-label={`${dateFa(d)} · ${numFa(list.length)} جلسه`} onClick={(e) => { e.stopPropagation(); pickDay(d) }}>{numFa(i - lead + 1)}</button>
                {list.slice(0, 3).map((m) => ev(m, false))}
                {list.length > 3 && <small>+{numFa(list.length - 3)}</small>}
              </div>
            )
          })}
        </div>
      )
    }
    const ws = weekStart(anchor)
    const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(ws); d.setDate(ws.getDate() + i); return dayKey(d) })
    return (
      <div className="ofc-myweek">
        {days.map((d, i) => {
          const list = byDay.get(d) ?? []
          return (
            <div key={d} data-day={d} className={`ofc-myweek-d ${d === today ? 'is-today' : ''} ${d === day ? 'is-picked' : ''} ${drag.over === d ? 'is-drop' : ''}`} onClick={() => pickDay(d)}>
              <button type="button" className="ofc-myweek-h" aria-pressed={d === day} onClick={(e) => { e.stopPropagation(); pickDay(d) }}><b>{WEEK_FA[i]}</b><small>{dateFa(d)}</small></button>
              {list.length ? list.map((m) => ev(m, true)) : <small className="ofc-myweek-none">—</small>}
            </div>
          )
        })}
      </div>
    )
  }
  const dayList = byDay.get(day) ?? []

  return (
    <div className="ofc-my">
      <section className="ofc-my-head">
        <div>
          <h2>جلسات من</h2>
          <p>جلسهٔ خودتان را ثبت کنید و مدعوین را برگزینید؛ دعوت‌نامه از طرف شما در بله فرستاده می‌شود و هر کس حضورش را اعلام می‌کند. زمان جلسه را آزادانه انتخاب کنید؛ برنامهٔ پایهٔ روزانهٔ دفتر فقط برای تقویم مجری طرح است. پس از برگزاری، صورت‌جلسه از همین جلسه آماده می‌شود.</p>
        </div>
        <button type="button" className="ofc-btn is-primary" onClick={() => setOpen({})}><CalendarPlus size={15} aria-hidden /> جلسهٔ تازه</button>
      </section>

      <div className="ofc-toolbar">
        <div className="ofc-seg" role="tablist" aria-label="نما">
          {([['month', 'ماه'], ['week', 'هفته'], ['list', 'فهرست']] as [View, string][]).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={view === k} className={view === k ? 'is-on' : ''} onClick={() => setView(k)}>{l}</button>
          ))}
        </div>
        {view !== 'list' && <div className="ofc-nav">
          <button type="button" className="ofc-navbtn" onClick={() => step(-1)}><ChevronRight size={16} aria-hidden />{view === 'week' ? 'هفتهٔ قبل' : 'ماه قبل'}</button>
          <b aria-live="polite">{title}</b>
          <button type="button" className="ofc-navbtn" onClick={() => step(1)}>{view === 'week' ? 'هفتهٔ بعد' : 'ماه بعد'}<ChevronLeft size={16} aria-hidden /></button>
          <button type="button" className="ofc-btn is-ghost" onClick={() => { setAnchor(Date.now()); setDay(today) }}>امروز</button>
        </div>}
      </div>

      {view !== 'list' ? (
        <>
          {st.mine.some(movable) && <p className="ofc-hint ofc-my-dnd-hint"><Move size={13} aria-hidden /> جلسهٔ خودتان را با کشیدن (موشواره یا انگشت) روی روز دیگری بگذارید تا جابه‌جا شود؛ با زدن روی هر جلسه جزئیات آن باز می‌شود.</p>}
          {calendar()}
          <section className="ofc-my-sec">
            <h3>{dateFa(day)} {dayList.length > 0 && <small>{numFa(dayList.length)}</small>}</h3>
            {dayList.length ? <ul className="ofc-my-list">{dayList.map(row)}</ul>
              : <p className="ofc-hint">در این روز جلسه‌ای ندارید.{day >= today && <> <button type="button" className="ofc-link" onClick={() => newOn(day)}>جلسه‌ای برای این روز بگذارید</button></>}</p>}
          </section>
        </>
      ) : !st.mine.length ? (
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
      {card && (() => { const m = st.mine.find((x) => x.id === card); return m ? <MeetingCard m={m} role={roleOf(m)} organiser={nameOf(m.created_by)} now={now} onClose={() => setCard(null)}
        onEdit={() => { setCard(null); setOpen({ id: m.id }) }} onMinutes={() => { setCard(null); onMinutes(m.id) }} /> : null })()}
      {moving && <MoveSheet m={moving.m} day={moving.day} onClose={() => setMoving(null)} onMoved={(before, text) => { setMoving(null); setUndo({ m: before, text }) }} />}
      {undo && (
        <div className="ofc-my-toast" role="status">
          <span>{undo.text}</span>
          {undo.text.startsWith('جلسه منتقل') && <button type="button" className="ofc-btn is-sm" onClick={async () => {
            const u = undo; setUndo(null)
            try { await st.saveMine({ id: u.m.id, starts_at: u.m.starts_at, ends_at: u.m.ends_at }) } catch (e) { setUndo({ m: u.m, text: e instanceof Error ? e.message : String(e) }) }
          }}><Undo2 size={13} aria-hidden /> بازگرداندن</button>}
          <button type="button" className="ofc-x" aria-label="بستن" onClick={() => setUndo(null)}><X size={14} /></button>
        </div>
      )}
      {open && <MyMeetingForm key={open.id ?? open.start ?? 'new'} meeting={open.id ? st.mine.find((m) => m.id === open.id) : undefined} start={open.start} onClose={() => setOpen(null)} />}
    </div>
  )
}

/** the form of a personal meeting: draft, or register and send the invitations; a sent one can be changed or cancelled */
function MyMeetingForm({ meeting, start, onClose }: { meeting?: OfcMeeting; start?: string; onClose: () => void }) {
  const st = useOfficeStore()
  const startDefault = () => { if (start) return start; const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); return toLocalInput(d.toISOString()) }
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

/**
 * Dragging a meeting to another day with the pointer (mouse, pen or finger): the drag starts after a few pixels of
 * movement (a plain tap stays a click), the day under the pointer is highlighted, and the drop hands over the day.
 */
function useDragMove(onDrop: (id: string, day: string) => void) {
  const [id, setId] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const dropped = useRef(0)
  const state = useRef<{ id: string; x: number; y: number; on: boolean; ghost: HTMLElement | null; pid: number } | null>(null)
  const dayAt = (x: number, y: number) => (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('[data-day]')?.dataset.day ?? null
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const s = state.current
      if (!s || e.pointerId !== s.pid) return
      if (!s.on) {
        if (Math.hypot(e.clientX - s.x, e.clientY - s.y) < 7) return
        s.on = true; setId(s.id)
        const src = document.querySelector<HTMLElement>(`[data-ev="${s.id}"]`)
        if (src) {
          const g = src.cloneNode(true) as HTMLElement
          g.className += ' ofc-my-ghost'; g.style.width = `${src.offsetWidth}px`
          // the clone lives on <body>, outside the module's colour tokens: carry its look along
          const cs = getComputedStyle(src), root = getComputedStyle(src.closest('.ofc') ?? document.body)
          g.style.background = `linear-gradient(${cs.backgroundColor}, ${cs.backgroundColor}), ${root.getPropertyValue('--bg-panel-solid') || '#111827'}`
          g.style.borderColor = cs.borderColor; g.style.color = cs.color; g.style.fontFamily = cs.fontFamily
          for (const k of ['--ofc-accent', '--ofc-sky', '--ofc-ink', '--ofc-float']) g.style.setProperty(k, root.getPropertyValue(k))
          document.body.appendChild(g); s.ghost = g
        }
      }
      e.preventDefault()
      if (s.ghost) s.ghost.style.transform = `translate(${e.clientX + 8}px, ${e.clientY + 8}px)`
      setOver(dayAt(e.clientX, e.clientY))
    }
    const up = (e: PointerEvent) => {
      const s = state.current
      if (!s || e.pointerId !== s.pid) return
      state.current = null
      s.ghost?.remove()
      if (s.on) {
        dropped.current = Date.now()
        const d = dayAt(e.clientX, e.clientY)
        setId(null); setOver(null)
        if (d) onDrop(s.id, d)
      }
    }
    window.addEventListener('pointermove', move, { passive: false })
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up) }
  }, [onDrop])
  return {
    id, over,
    start: (e: React.PointerEvent, evId: string) => { if (e.button !== 0) return; state.current = { id: evId, x: e.clientX, y: e.clientY, on: false, ghost: null, pid: e.pointerId } },
    /** a click right after a drop is the drop's own, not «open the card» */
    justDropped: () => Date.now() - dropped.current < 400,
  }
}

/** the drop: the new day with the meeting's own time (both can be changed), then the move; invitees hear of it in Bale */
function MoveSheet({ m, day, onClose, onMoved }: { m: OfcMeeting; day: string; onClose: () => void; onMoved: (before: OfcMeeting, text: string) => void }) {
  const st = useOfficeStore()
  const dur = Date.parse(m.ends_at) - Date.parse(m.starts_at)
  const [start, setStart] = useState(`${day}T${toLocalInput(m.starts_at).slice(11, 16)}`)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const sent = m.status === 'confirmed' && st.invites.some((v) => v.meeting_id === m.id && v.state === 'sent')
  const go = async () => {
    const s = fromLocalInput(start)
    if (!s || Date.parse(s) < Date.now() - 60_000) { setErr('زمان تازه گذشته است'); return }
    setBusy(true); setErr(null)
    try {
      await st.saveMine({ id: m.id, starts_at: s, ends_at: new Date(Date.parse(s) + dur).toISOString() })
      onMoved(m, `جلسه منتقل شد به ${spanFa(s, new Date(Date.parse(s) + dur).toISOString())}${sent ? '؛ به مدعوین در بله خبر داده می‌شود.' : '.'}`)
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  return (
    <Sheet title="جابه‌جایی جلسه" sub={m.title} onClose={onClose}
      footer={<>
        {err && <p className="ofc-err" role="alert">{err}</p>}
        <div className="ofc-foot-row"><span className="ofc-row" style={{ marginInlineStart: 'auto' }}>
          <button type="button" className="ofc-btn" onClick={onClose}>انصراف</button>
          <button type="button" className="ofc-btn is-primary" disabled={busy} onClick={() => void go()}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Move size={14} aria-hidden />} جابه‌جا شود</button>
        </span></div>
      </>}>
      <div className="ofc-form">
        <p className="ofc-hint is-wide">زمان کنونی: {spanFa(m.starts_at, m.ends_at, m.all_day)}</p>
        <Field label="زمان تازه" wide hint="ساعت را هم می‌توانید عوض کنید؛ مدت جلسه همان می‌ماند."><JalaliDateTimeInput label="زمان تازه" value={start} onChange={setStart} /></Field>
        {sent && <p className="ofc-callout is-info is-wide">دعوت‌نامهٔ این جلسه فرستاده شده است؛ زمان تازه به مدعوین در بله اعلام می‌شود و دوباره حضورشان را می‌پرسد.</p>}
      </div>
    </Sheet>
  )
}

/** one meeting's card: what it is about, when and where, the agenda, and who comes ✓ / does not ✗ / has not answered */
function MeetingCard({ m, role, organiser, now, onClose, onEdit, onMinutes }: { m: OfcMeeting; role: Role; organiser: string | null; now: number; onClose: () => void; onEdit: () => void; onMinutes: () => void }) {
  const st = useOfficeStore()
  const inv = st.invites.filter((v) => v.meeting_id === m.id)
  const yes = inv.filter((v) => v.reply === 'yes'), no = inv.filter((v) => v.reply === 'no'), wait = inv.filter((v) => !v.reply)
  const started = Date.parse(m.starts_at) <= now
  const STATUS: Record<string, string> = { pending: 'پیش‌نویس؛ دعوت نرفته', confirmed: 'دعوت فرستاده شد', cancelled: 'لغو شد', done: 'برگزار شد' }
  return (
    <Sheet title={m.title} sub={`${ROLE_FA[role]} · ${STATUS[m.status] ?? m.status}`} onClose={onClose}
      footer={<div className="ofc-foot-row"><span className="ofc-row" style={{ marginInlineStart: 'auto' }}>
        {role !== 'guest' && m.status !== 'cancelled' && <button type="button" className="ofc-btn" onClick={onMinutes}><Gavel size={14} aria-hidden /> {started ? 'تنظیم صورت‌جلسه' : 'آماده‌سازی صورت‌جلسه'}</button>}
        {role === 'owner' && m.status !== 'cancelled' && Date.parse(m.ends_at) > now && <button type="button" className="ofc-btn is-primary" onClick={onEdit}><Pencil size={14} aria-hidden /> ویرایش</button>}
      </span></div>}>
      <dl className="ofc-my-card">
        <div><dt><Clock size={14} aria-hidden /> زمان</dt><dd>{spanFa(m.starts_at, m.ends_at, m.all_day)}</dd></div>
        {m.location && <div><dt><MapPin size={14} aria-hidden /> محل</dt><dd>{m.location}</dd></div>}
        {m.online_link && <div><dt><Link2 size={14} aria-hidden /> پیوند</dt><dd><a href={m.online_link} target="_blank" rel="noreferrer noopener" dir="ltr">{m.online_link}</a></dd></div>}
        {organiser && role !== 'owner' && <div><dt>دعوت‌کننده</dt><dd>{organiser}</dd></div>}
        {(m.chair || m.secretary) && <div><dt>رئیس / دبیر</dt><dd>{[m.chair, m.secretary].filter(Boolean).join(' / ')}</dd></div>}
        {m.agenda && <div className="is-wide"><dt>دستور جلسه</dt><dd><ol>{m.agenda.split(/\n+/).filter((l) => l.trim()).map((l, i) => <li key={i}>{l.replace(/^[\s\d۰-۹.\-–•)]+/, '')}</li>)}</ol></dd></div>}
      </dl>
      {role === 'owner' && (
        <section className="ofc-my-inv">
          <h4><UsersRound size={14} aria-hidden /> مدعوین {inv.length > 0 && <small>{numFa(yes.length)} می‌آیند · {numFa(no.length)} نمی‌آیند · {numFa(wait.length)} بی‌پاسخ</small>}</h4>
          {inv.length ? (
            <ul>{[...yes, ...wait, ...no].map((v) => (
              <li key={v.id} className={v.reply === 'yes' ? 'is-yes' : v.reply === 'no' ? 'is-no' : 'is-wait'}>
                <span className="ofc-my-inv-mark" aria-hidden>{v.reply === 'yes' ? <Check size={13} /> : v.reply === 'no' ? <X size={13} /> : <Clock size={13} />}</span>
                <b>{v.honorific ? `${v.honorific} ` : ''}{v.name}</b>
                <small>{v.reply === 'yes' ? 'می‌آید' : v.reply === 'no' ? 'نمی‌آید' : v.state === 'sent' ? 'دعوت رسیده؛ هنوز پاسخ نداده' : v.state === 'no_bale' ? 'بلهٔ او پیدا نشد' : 'دعوت هنوز نرفته'}{v.replied_at ? ` · ${dateFa(v.replied_at)} ${timeFa(v.replied_at)}` : ''}</small>
              </li>))}</ul>
          ) : <p className="ofc-hint">مدعوی برای این جلسه ثبت نشده است.</p>}
        </section>
      )}
    </Sheet>
  )
}
