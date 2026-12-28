import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarSearch, ChevronLeft, ChevronRight, FileSpreadsheet, Lock, Plane, Plus, Printer, Repeat } from 'lucide-react'
import { JALALI_MONTHS, jalaliMonthLength, jalaliToIso, toJalali } from '../../../lib/jalali'
import { useOfficeStore, type OfcMeeting } from '../store/useOfficeStore'
import { useReviewCoverage } from '../components/Directive'
import { at, conflictPairs, dayKey, hm, missionOn, weekStart } from '../lib/schedule'
import { BLOCK_KIND, MEETING_KIND, MEETING_STATUS, REQUESTER_TYPE, dateFa, isMeetingKind, kindColor, numFa, spanFa, timeFa } from '../lib/labels'
import { exportExcel, printAgenda, printTable } from '../lib/officeExport'
import { Chip, EmptyArt } from '../components/ui'
import { MoveMeeting } from '../components/MoveMeeting'

type View = 'day' | 'week' | 'month' | 'list'
const WEEK_FA = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه']
const HOUR_PX = 52

const narrow = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 720px)').matches

/** «جلسات و تقویم»: the executive's Jalali calendar (day, week, month) and the searchable list of meetings */
type NewMeeting = (startIso?: string, extra?: Partial<OfcMeeting>) => void
export function MeetingsPage({ onOpen, onNew, onRequest, focusDay }: { onOpen: (id: string) => void; onNew: NewMeeting; onRequest?: (id: string) => void; focusDay?: string | null }) {
  const st = useOfficeStore()
  const [view, setView] = useState<View>(() => (narrow() ? 'day' : 'week'))
  const [anchor, setAnchor] = useState<number>(() => Date.now())
  useEffect(() => { if (focusDay) { setAnchor(at(focusDay, 9 * 60)); setView((v) => (v === 'list' || v === 'month' ? 'day' : v)) } }, [focusDay])
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<string>('active')
  const settings = st.settings!, wide = useWide()

  const visible = useMemo(() => {
    const s = q.trim()
    return st.meetings.filter((m) => (status === 'all' ? true : status === 'active' ? m.status === 'pending' || m.status === 'confirmed' : m.status === status)
      && (!s || [m.code, m.title, m.location, m.chair, m.secretary, m.participants, m.agenda].some((x) => x?.includes(s))))
  }, [st.meetings, q, status])
  const clashIds = useMemo(() => new Set(conflictPairs(st.meetings, settings.buffer_min).filter((p) => p.hard).flatMap((p) => [p.a.id, p.b.id])), [st.meetings, settings.buffer_min])

  // which way the last step went: the new period slides in from that side
  const [dir, setDir] = useState<1 | -1 | 0>(0)
  const step = (dir: 1 | -1) => {
    setDir(dir)
    const d = new Date(anchor)
    if (view === 'day') d.setDate(d.getDate() + dir)
    else if (view === 'week' || view === 'list') d.setDate(d.getDate() + 7 * dir)
    else { const j = toJalali(d.getFullYear(), d.getMonth() + 1, d.getDate()); const idx = j.jm - 1 + dir; const jy = j.jy + Math.floor(idx / 12), jm = ((idx % 12) + 12) % 12 + 1; const iso = jalaliToIso(jy, jm, 1); d.setTime(at(iso, 9 * 60)) }
    setAnchor(d.getTime())
  }
  const title = (() => {
    const j = toJalali(new Date(anchor).getFullYear(), new Date(anchor).getMonth() + 1, new Date(anchor).getDate())
    if (view === 'month') return `${JALALI_MONTHS[j.jm - 1]} ${numFa(j.jy)}`
    if (view === 'day') return `${WEEK_FA[(new Date(anchor).getDay() + 1) % 7]} ${dateFa(anchor)}`
    const ws = weekStart(anchor), we = new Date(ws); we.setDate(ws.getDate() + 6)
    const a = toJalali(ws.getFullYear(), ws.getMonth() + 1, ws.getDate()), z = toJalali(we.getFullYear(), we.getMonth() + 1, we.getDate())
    // short enough for a phone: «۲۱ تا ۲۷ آذر ۱۴۰۵», the month written once when both ends share it
    if (a.jm === z.jm) return `${numFa(a.jd)} تا ${numFa(z.jd)} ${JALALI_MONTHS[z.jm - 1]} ${numFa(z.jy)}`
    return `${numFa(a.jd)} ${JALALI_MONTHS[a.jm - 1]} تا ${numFa(z.jd)} ${JALALI_MONTHS[z.jm - 1]}${a.jy !== z.jy ? ` ${numFa(z.jy)}` : ''}`
  })()
  const unit = view === 'day' ? 'روز' : view === 'month' ? 'ماه' : 'هفتهٔ'

  const days = useMemo(() => {
    if (view === 'day') return [dayKey(anchor)]
    const ws = weekStart(anchor)
    return Array.from({ length: 7 }, (_, i) => { const d = new Date(ws); d.setDate(ws.getDate() + i); return dayKey(d) })
  }, [view, anchor])

  return (
    <section className="ofc-stack">
      <div className="ofc-toolbar">
        <div className="ofc-seg" role="tablist" aria-label="نما">
          {([['day', 'روز'], ['week', 'هفته'], ['month', 'ماه'], ['list', 'فهرست']] as [View, string][]).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={view === k} className={view === k ? 'is-on' : ''} onClick={() => setView(k)}>{l}</button>
          ))}
        </div>
        {view !== 'list' && <div className="ofc-nav">
          <button type="button" className="ofc-navbtn" onClick={() => step(-1)}><ChevronRight size={16} aria-hidden />{unit} قبل</button>
          <b aria-live="polite">{title}</b>
          <button type="button" className="ofc-navbtn" onClick={() => step(1)}>{unit} بعد<ChevronLeft size={16} aria-hidden /></button>
          <button type="button" className="ofc-btn is-ghost" onClick={() => setAnchor(Date.now())}>امروز</button>
        </div>}
        <div className="ofc-row is-wrap ofc-toolbar-end">
          {view === 'list' && <>
            <input className="ofc-input ofc-search" type="search" placeholder="جستجو در عنوان، محل، شرکت‌کنندگان…" aria-label="جستجو" value={q} onChange={(e) => setQ(e.target.value)} />
            <select className="ofc-input" aria-label="وضعیت" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="active">فعال (منتظر و تأییدشده)</option><option value="all">همه</option>
              {Object.entries(MEETING_STATUS).map(([k, v]) => <option key={k} value={k}>{v.fa}</option>)}
            </select>
          </>}
          {view === 'day' && <button type="button" className="ofc-btn" onClick={() => { const d = dayKey(anchor); const mi = missionOn(st.missions, d); printAgenda(d, st.meetings.filter((m) => dayKey(new Date(m.starts_at)) === d), mi ? `مأموریت ${mi.code}${mi.destination ? ' · ' + mi.destination : ''}` : '') }}><Printer size={15} /> چاپ برنامهٔ روز</button>}
          {view === 'list' && <>
            <button type="button" className="ofc-btn" onClick={() => void exportExcel('meetings', visible)}><FileSpreadsheet size={15} /> اکسل</button>
            <button type="button" className="ofc-btn" onClick={() => printTable('meetings', visible)}><Printer size={15} /> چاپ</button>
          </>}
          <button type="button" className="ofc-btn is-primary" onClick={() => onNew()}><Plus size={15} /> جلسهٔ تازه</button>
        </div>
      </div>

      <div className="ofc-slide" key={`${view}-${anchor}`} data-dir={dir}>
      {view === 'month' ? <MonthGrid anchor={anchor} meetings={st.meetings} onDay={(d) => { setAnchor(at(d, 9 * 60)); setView('day') }} />
        : view === 'list' ? <MeetingList rows={visible} clash={clashIds} onOpen={onOpen} />
        : <TimeGrid days={days} meetings={st.meetings} clash={clashIds} onOpen={onOpen} onNew={onNew} onRequest={onRequest} />}
      </div>
      {view !== 'list' && view !== 'month' && (settings.day_blocks ?? []).length > 0 && (
        <p className="ofc-legend is-plan"><b>برنامهٔ پایهٔ روز:</b>{[...new Map((settings.day_blocks ?? []).map((b) => [b.kind, b])).values()].map((b) => <span key={b.kind}><i style={{ background: BLOCK_KIND[b.kind]?.c ?? '#94a3b8' }} />{BLOCK_KIND[b.kind]?.fa ?? b.label}</span>)}<span className="ofc-legend-note">{!wide ? 'نوارهای کم‌رنگ تقویم؛ روی هر نوار هم می‌شود جلسه گذاشت' : view === 'day' ? 'نیمهٔ اول ستون؛ برای جلسهٔ تازه روی هر ساعت بزنید' : 'یک بار در ستون روز اول آمده و برای همهٔ روزهای کاری یکی است'}</span></p>
      )}
      <p className="ofc-legend">{Object.entries(MEETING_KIND).map(([k, v]) => <span key={k}><i style={{ background: kindColor(k) }} />{v}</span>)}<span><i className="is-pending" />منتظر تأیید</span><span><i className="is-done" />برگزار شد</span><span><i className="is-clash" />تداخل</span><span><Plane size={12} aria-hidden /> مأموریت</span></p>
    </section>
  )
}

/** lanes for overlapping meetings in one day column */
function lanes(list: OfcMeeting[]): Map<string, { lane: number; of: number }> {
  const out = new Map<string, { lane: number; of: number }>()
  const sorted = [...list].sort((a, b) => a.starts_at.localeCompare(b.starts_at))
  let group: OfcMeeting[] = [], groupEnd = 0
  const flush = () => {
    const ends: number[] = []
    const pos = group.map((m) => { const s = new Date(m.starts_at).getTime(); let l = ends.findIndex((e) => e <= s); if (l < 0) { l = ends.length; ends.push(0) } ends[l] = new Date(m.ends_at).getTime(); return [m.id, l] as const })
    for (const [id, l] of pos) out.set(id, { lane: l, of: ends.length })
    group = []
  }
  for (const m of sorted) {
    const s = new Date(m.starts_at).getTime()
    if (group.length && s >= groupEnd) flush()
    group.push(m); groupEnd = Math.max(groupEnd, new Date(m.ends_at).getTime())
  }
  if (group.length) flush()
  return out
}

/** the meeting class a band of the base plan stands for, so a meeting made by clicking inside the band starts with it */
const BAND_CLASS: Record<string, string> = { internal: 'staff', external: 'contractor', projects: 'project_review' }

/** the computer's screen: there the base plan has a place of its own; a phone keeps it as faint bands behind the meetings */
function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches)
  useEffect(() => { const q = window.matchMedia(WIDE), f = () => setWide(q.matches); q.addEventListener('change', f); return () => q.removeEventListener('change', f) }, [])
  return wide
}
const WIDE = '(min-width: 1024px)'

/** Hours down, days across. On a computer the first day shown is halved: the base plan in one half, its meetings in the other. The plan is the same for
 * every working day, so in the week it is written once and the other days belong to their meetings alone. */
function TimeGrid({ days, meetings, clash, onOpen, onNew, onRequest }: { days: string[]; meetings: OfcMeeting[]; clash: Set<string>; onOpen: (id: string) => void; onNew: NewMeeting; onRequest?: (id: string) => void }) {
  const st = useOfficeStore()
  const s = st.settings!
  const today = dayKey(Date.now())
  const blocks = s.day_blocks ?? []
  const split = useWide() && blocks.length > 0
  // in the week the plan stands at the first day whatever that day is, for it speaks of all; a single day that is off or a mission has none
  const planHalf = (d: string) => split && d === days[0] && (days.length > 1 || (s.work_days.includes(new Date(at(d, 0)).getDay()) && !missionOn(st.missions, d)))
  const coverage = useReviewCoverage()
  // who is waiting for which band: open meeting requests by requester group, and projects still owed a review this month
  const waiting = useMemo(() => {
    const by: Record<string, { id: string; name: string; sub: string; project?: boolean }[]> = {}
    for (const r of st.requests) {
      if (!(r.status === 'new' || r.status === 'awaiting_decision') || r.meeting_id || !isMeetingKind(r.kind)) continue
      const band = r.topic_kind === 'review' ? 'projects' : r.requester_type ? REQUESTER_TYPE[r.requester_type]?.block ?? null : null
      if (band) (by[band] ??= []).push({ id: r.id, name: r.requester_name, sub: [r.requester_org, r.subject].filter(Boolean).join(' · ') })
    }
    for (const p of coverage.rows) if (!p.ok && !p.next) (by.projects ??= []).push({ id: p.id, name: p.name, sub: 'پایش این ماه هنوز برنامه‌ریزی نشده', project: true })
    return by
  }, [st.requests, coverage.rows])
  // the waiting names sit on the next occurrence of their band only, not on every day of the week
  const nextBand = useMemo(() => {
    const out: Record<string, { day: string; from: string }> = {}, now = Date.now()
    for (const d of days) {
      if (!s.work_days.includes(new Date(at(d, 0)).getDay()) || missionOn(st.missions, d)) continue
      for (const b of blocks) if (!out[b.kind] && at(d, hm(b.to)) > now) out[b.kind] = { day: d, from: b.from }
    }
    return out
  }, [days, blocks, s.work_days, st.missions])
  // the line under a meeting's title: its project, else the person who asked for it, else the participants
  const whoOf = (m: OfcMeeting) => {
    if (m.confidential) return ''
    const p = m.project_id ? st.projects.find((x) => x.id === m.project_id)?.name : null
    if (p) return p
    const r = m.request_id ? st.requests.find((x) => x.id === m.request_id) : null
    if (r) return [r.requester_name, r.requester_org].filter(Boolean).join('، ')
    return m.participants ?? ''
  }
  const inDays = meetings.filter((m) => m.status !== 'cancelled' && days.includes(dayKey(new Date(m.starts_at))))
  let first = Math.min(hm(s.day_start) - 60, 7 * 60), last = Math.max(hm(s.day_end) + 60, 18 * 60)
  for (const m of inDays) if (!m.all_day) { const a = new Date(m.starts_at), b = new Date(m.ends_at); first = Math.min(first, a.getHours() * 60); last = Math.max(last, b.getHours() * 60 + (b.getMinutes() ? 60 : 0)) }
  first = Math.max(0, Math.floor(first / 60) * 60); last = Math.min(24 * 60, Math.ceil(last / 60) * 60)
  const hours = Array.from({ length: (last - first) / 60 }, (_, i) => first / 60 + i)
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(t) }, [])
  const nowMin = new Date(now).getHours() * 60 + new Date(now).getMinutes()

  // ── moving a meeting by dragging it: the mouse moves it after a few pixels, a finger after a long press (so a swipe
  // still scrolls the week). It snaps to 15 minutes, keeps its length, and the drop opens the confirm sheet.
  const canDrag = (m: OfcMeeting) => !m.all_day && (m.status === 'pending' || m.status === 'confirmed') && !m.pending_change
  type DragState = { m: OfcMeeting; x: number; y: number; grab: number; dur: number; on: boolean; touch: boolean; timer?: number; day: string; min: number }
  const dragRef = useRef<DragState | null>(null)
  const clickBlock = useRef(0)
  const [drag, setDrag] = useState<{ id: string; day: string; min: number; dur: number } | null>(null)
  const [moving, setMoving] = useState<{ m: OfcMeeting; s: string; e: string } | null>(null)
  useEffect(() => {
    const place = (d: DragState, x: number, y: number) => {
      const col = document.elementsFromPoint(x, y).find((el): el is HTMLElement => el instanceof HTMLElement && !!el.dataset.calDay)
      if (!col) return
      const r = col.getBoundingClientRect()
      const min = first + Math.round((((y - r.top) / HOUR_PX) * 60 - d.grab) / 15) * 15
      d.day = col.dataset.calDay!; d.min = Math.max(first, Math.min(last - d.dur, min))
      setDrag({ id: d.m.id, day: d.day, min: d.min, dur: d.dur })
    }
    const end = () => { const d = dragRef.current; if (d?.timer) clearTimeout(d.timer); dragRef.current = null; setDrag(null) }
    const move = (e: PointerEvent) => {
      const d = dragRef.current
      if (!d) return
      const far = Math.hypot(e.clientX - d.x, e.clientY - d.y)
      if (!d.on) {
        if (d.touch) { if (far > 8) end(); return }  // the finger moved before the long press: it is a scroll
        if (far < 5) return
        d.on = true
      }
      place(d, e.clientX, e.clientY)
    }
    const up = () => {
      const d = dragRef.current
      if (d?.on) {
        clickBlock.current = Date.now() + 400
        const a = new Date(d.m.starts_at)
        if (d.day !== dayKey(a) || d.min !== a.getHours() * 60 + a.getMinutes()) {
          const sAt = at(d.day, d.min)
          setMoving({ m: d.m, s: new Date(sAt).toISOString(), e: new Date(sAt + d.dur * 60000).toISOString() })
        }
      }
      end()
    }
    const touch = (e: TouchEvent) => { if (dragRef.current?.on && e.cancelable) e.preventDefault() }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && dragRef.current) end() }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', end)
    window.addEventListener('touchmove', touch, { passive: false })
    window.addEventListener('keydown', key)
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', end); window.removeEventListener('touchmove', touch); window.removeEventListener('keydown', key) }
  }, [first, last])
  const startDrag = (m: OfcMeeting, e: React.PointerEvent<HTMLElement>) => {
    if (!canDrag(m) || e.button !== 0) return
    const r = e.currentTarget.getBoundingClientRect(), a = new Date(m.starts_at)
    const d: DragState = { m, x: e.clientX, y: e.clientY, grab: ((e.clientY - r.top) / HOUR_PX) * 60, dur: Math.round((new Date(m.ends_at).getTime() - a.getTime()) / 60000),
      on: false, touch: e.pointerType === 'touch', day: dayKey(a), min: a.getHours() * 60 + a.getMinutes() }
    if (d.touch) d.timer = window.setTimeout(() => {
      if (dragRef.current !== d) return
      d.on = true; navigator.vibrate?.(12)
      setDrag({ id: m.id, day: d.day, min: d.min, dur: d.dur })
    }, 380)
    dragRef.current = d
  }

  return (
    <div className="ofc-cal-wrap">
      <div className={`ofc-cal ${days.length === 1 ? 'is-day' : ''} ${split ? 'is-split' : ''}`} style={{ ['--cols' as string]: days.length }}>
        <div className="ofc-cal-corner" />
        {days.map((d) => {
          const dt = new Date(at(d, 0)), mi = missionOn(st.missions, d), off = !s.work_days.includes(dt.getDay())
          const allDay = inDays.filter((m) => m.all_day && dayKey(new Date(m.starts_at)) === d)
          return (
            <div key={d} className={`ofc-cal-head ${d === today ? 'is-today' : ''} ${off ? 'is-off' : ''}`}>
              <b>{WEEK_FA[(dt.getDay() + 1) % 7]}</b><small>{dateFa(d)}</small>
              {mi && <span className="ofc-cal-mission" title={mi.destination ?? ''}><Plane size={11} aria-hidden /> {mi.code}{mi.destination ? ` · ${mi.destination}` : ''}</span>}
              {planHalf(d) && <span className="ofc-cal-halves"><i>برنامهٔ پایه</i><i>جلسه‌ها</i></span>}
              {allDay.map((m) => <button key={m.id} type="button" className="ofc-cal-allday" style={{ ['--c' as string]: kindColor(m.kind) }} onClick={() => onOpen(m.id)}>{m.confidential && <Lock size={10} aria-hidden />}{m.title}</button>)}
            </div>
          )
        })}
        <div className="ofc-cal-hours">{hours.map((h) => <span key={h} style={{ height: HOUR_PX }}>{numFa(`${String(h).padStart(2, '0')}:۰۰`)}</span>)}</div>
        {days.map((d) => {
          const dt = new Date(at(d, 0)), off = !s.work_days.includes(dt.getDay()), mi = missionOn(st.missions, d)
          const list = inDays.filter((m) => !m.all_day && dayKey(new Date(m.starts_at)) === d)
          const lane = lanes(list)
          const ws = hm(s.day_start), we = hm(s.day_end)
          return (
            <div key={d} data-cal-day={d} className={`ofc-cal-col ${off ? 'is-off' : ''} ${mi ? 'is-mission' : ''} ${planHalf(d) ? 'is-halved' : ''} ${drag?.day === d ? 'is-drop' : ''}`} style={{ height: hours.length * HOUR_PX }}
              onClick={(e) => {
                if (Date.now() < clickBlock.current || (e.target as HTMLElement).closest('.ofc-ev, .ofc-band-who')) return
                const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
                const min = first + Math.floor(((e.clientY - r.top) / HOUR_PX) * 4) * 15
                // a click inside a band starts a meeting of that band's kind
                const band = off ? null : blocks.find((b) => hm(b.from) <= min && min < hm(b.to))
                const cls = band ? BAND_CLASS[band.kind] : undefined
                onNew(new Date(at(d, min)).toISOString(), cls ? { priority_class: cls as OfcMeeting['priority_class'] } : undefined)
              }}>
              {!off && <div className="ofc-cal-work" style={{ top: ((ws - first) / 60) * HOUR_PX, height: ((we - ws) / 60) * HOUR_PX }} />}
              {/* the base plan: in its own half of the first day, or (phone) faint bands with their name under the meetings of every day */}
              {(split ? planHalf(d) : !off && !mi) && blocks.map((b) => {
                const top = ((hm(b.from) - first) / 60) * HOUR_PX, h = ((hm(b.to) - hm(b.from)) / 60) * HOUR_PX
                if (h <= 0) return null
                const k = BLOCK_KIND[b.kind], next = nextBand[b.kind], names = next && next.from === b.from && (split || next.day === d) ? waiting[b.kind] ?? [] : []
                const roomy = h >= 40, shown = names.slice(0, roomy ? (days.length === 1 ? 8 : 3) : 0)
                return (
                  <div key={b.from + b.kind} className={`ofc-band is-${b.kind}`} style={{ top, height: h, ['--bc' as string]: k?.c ?? '#94a3b8' }}
                    title={`${b.label || k?.fa || ''} · ${numFa(b.from)} تا ${numFa(b.to)}${names.length ? `\nدر انتظار نوبت${split ? ` (نوبت بعد: ${dateFa(next!.day)})` : ''}: ${names.map((n) => n.name).join('، ')}` : ''}`}>
                    {h >= 15 && <span className="ofc-band-l"><b>{days.length === 1 ? b.label || k?.fa : k?.fa ?? b.label}</b>{h >= 26 && <small>{numFa(b.from)}–{numFa(b.to)}</small>}</span>}
                    {shown.length > 0 && <span className="ofc-band-who">
                      {shown.map((n) => (
                        <button key={n.id} type="button" title={n.sub}
                          onClick={(e) => { e.stopPropagation(); if (n.project) onNew(new Date(at(next!.day, hm(b.from))).toISOString(), { project_id: n.id, priority_class: 'project_review', title: `پایش پروژهٔ ${n.name}` }); else onRequest?.(n.id) }}>
                          {n.name}
                        </button>
                      ))}
                      {names.length > shown.length && <em>+{numFa(names.length - shown.length)}</em>}
                    </span>}
                  </div>
                )
              })}
              {d === today && nowMin >= first && nowMin <= last && <div className="ofc-cal-now" style={{ top: ((nowMin - first) / 60) * HOUR_PX }} />}
              {list.map((m) => {
                const a = new Date(m.starts_at), b = new Date(m.ends_at)
                const top = ((a.getHours() * 60 + a.getMinutes() - first) / 60) * HOUR_PX
                const h = Math.max(22, ((b.getTime() - a.getTime()) / 3600000) * HOUR_PX - 2)
                const L = lane.get(m.id) ?? { lane: 0, of: 1 }
                return (
                  <button key={m.id} type="button" className={`ofc-ev is-${m.status} ${clash.has(m.id) ? 'is-clash' : ''} ${m.pending_change ? 'is-change' : ''} ${canDrag(m) ? 'is-drag' : ''} ${drag?.id === m.id ? 'is-dragging' : ''}`}
                    style={{ top, height: h, insetInlineStart: `calc(var(--plan) + (100% - var(--plan)) * ${L.lane / L.of} + 2px)`, width: `calc((100% - var(--plan)) / ${L.of} - 4px)`, ['--c' as string]: kindColor(m.kind) }}
                    onPointerDown={(e) => startDrag(m, e)} onContextMenu={(e) => { if (canDrag(m)) e.preventDefault() }}
                    onClick={() => { if (Date.now() >= clickBlock.current) onOpen(m.id) }} title={`${m.title} · ${spanFa(m.starts_at, m.ends_at)}${canDrag(m) ? '\nبرای جابه‌جایی، جلسه را بکشید' : ''}`}>
                    <b>{m.confidential && <Lock size={10} aria-hidden />}{m.series_id && <Repeat size={10} aria-hidden />}{m.title}</b>
                    {h > 34 && <small>{timeFa(m.starts_at)}–{timeFa(m.ends_at)}{m.location ? ` · ${m.location}` : ''}</small>}
                    {h > 50 && whoOf(m) && <small className="ofc-ev-who">{whoOf(m)}</small>}
                  </button>
                )
              })}
              {drag?.day === d && (() => {
                const m = list.find((x) => x.id === drag.id) ?? meetings.find((x) => x.id === drag.id)
                const sAt = at(d, drag.min)
                return (
                  <div className="ofc-ev-ghost" aria-hidden style={{ top: ((drag.min - first) / 60) * HOUR_PX, height: Math.max(22, (drag.dur / 60) * HOUR_PX - 2), ['--c' as string]: kindColor(m?.kind ?? '') }}>
                    <b>{timeFa(new Date(sAt).toISOString())}–{timeFa(new Date(sAt + drag.dur * 60000).toISOString())}</b>
                    {m && <small>{m.confidential ? 'وقت محرمانه' : m.title}</small>}
                  </div>
                )
              })()}
            </div>
          )
        })}
      </div>
      {drag && <p className="ofc-drag-tip" role="status">جلسه را روی زمان تازه رها کنید؛ پیش از ثبت، تداخل‌ها نشان داده و تأیید گرفته می‌شود.</p>}
      {moving && <MoveMeeting meeting={moving.m} startsAt={moving.s} endsAt={moving.e} onClose={() => setMoving(null)} />}
    </div>
  )
}

function MonthGrid({ anchor, meetings, onDay }: { anchor: number; meetings: OfcMeeting[]; onDay: (d: string) => void }) {
  const st = useOfficeStore()
  const a = new Date(anchor)
  const j = toJalali(a.getFullYear(), a.getMonth() + 1, a.getDate())
  const len = jalaliMonthLength(j.jy, j.jm)
  const firstIso = jalaliToIso(j.jy, j.jm, 1)
  const lead = (new Date(at(firstIso, 0)).getDay() + 1) % 7
  const today = dayKey(Date.now())
  const byDay = new Map<string, OfcMeeting[]>()
  for (const m of meetings) { if (m.status === 'cancelled') continue; const k = dayKey(new Date(m.starts_at)); byDay.set(k, [...(byDay.get(k) ?? []), m]) }
  const cells = [...Array(lead).fill(null), ...Array.from({ length: len }, (_, i) => jalaliToIso(j.jy, j.jm, i + 1))]
  return (
    <div className="ofc-month">
      {WEEK_FA.map((w) => <span key={w} className="ofc-month-w">{w}</span>)}
      {cells.map((d, i) => {
        if (!d) return <span key={`x${i}`} className="ofc-month-c is-empty" />
        const list = (byDay.get(d) ?? []).sort((x, y) => x.starts_at.localeCompare(y.starts_at)), mi = missionOn(st.missions, d)
        const off = !st.settings!.work_days.includes(new Date(at(d, 0)).getDay())
        return (
          <button key={d} type="button" className={`ofc-month-c ${d === today ? 'is-today' : ''} ${off ? 'is-off' : ''} ${mi ? 'is-mission' : ''}`} onClick={() => onDay(d)} aria-label={`${dateFa(d)} · ${list.length} جلسه`}>
            <b>{numFa(i - lead + 1)}</b>
            {mi && <small className="ofc-month-mi"><Plane size={10} aria-hidden /> مأموریت</small>}
            {list.slice(0, 3).map((m) => <span key={m.id} className={`ofc-month-ev is-${m.status}`} style={{ ['--c' as string]: kindColor(m.kind) }}>{m.all_day ? '' : timeFa(m.starts_at) + ' '}{m.confidential ? 'وقت محرمانه' : m.title}</span>)}
            {list.length > 3 && <small>+{numFa(list.length - 3)}</small>}
          </button>
        )
      })}
    </div>
  )
}

function MeetingList({ rows, clash, onOpen }: { rows: OfcMeeting[]; clash: Set<string>; onOpen: (id: string) => void }) {
  if (!rows.length) return <div className="ofc-empty"><EmptyArt icon={CalendarSearch} /><b>جلسه‌ای با این شرایط نیست</b><p>فیلتر را تغییر دهید یا جلسهٔ تازه ثبت کنید.</p></div>
  return (
    <div className="ofc-table-wrap">
      <table className="ofc-table">
        <thead><tr><th>کد</th><th>عنوان</th><th>زمان</th><th className="ofc-hide-sm">نوع</th><th className="ofc-hide-sm">محل</th><th>وضعیت</th></tr></thead>
        <tbody>{rows.map((m) => (
          <tr key={m.id} tabIndex={0} onClick={() => onOpen(m.id)} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(m.id) }}>
            <td className="ofc-num">{m.code}</td>
            <td><b>{m.confidential && <Lock size={11} aria-hidden />} {m.title}</b>{m.pending_change && <small className="ofc-warn-t">درخواست تغییر منتظر تصمیم</small>}{clash.has(m.id) && <small className="ofc-bad-t">تداخل زمانی</small>}</td>
            <td className="ofc-num">{spanFa(m.starts_at, m.ends_at, m.all_day)}{m.original_starts_at && <small>جابه‌جا شده</small>}</td>
            <td className="ofc-hide-sm">{MEETING_KIND[m.kind]}</td>
            <td className="ofc-hide-sm">{m.location || (m.online_link ? 'برخط' : '-')}</td>
            <td><Chip label={MEETING_STATUS[m.status].fa} c={MEETING_STATUS[m.status].c} /></td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  )
}
