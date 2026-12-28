import { useEffect, useMemo, useState } from 'react'
import { ArrowLeftRight, CalendarCheck2, ChevronLeft, ChevronRight, ExternalLink, Lock, Plane, TriangleAlert } from 'lucide-react'
import { useOfficeStore, type OfcMeeting } from '../store/useOfficeStore'
import { at, dayKey, findConflicts, freeGaps, hm, missionOn, minutesBetween, suggestSlots, weekStart } from '../lib/schedule'
import { BLOCK_KIND, MEETING_KIND, MEETING_STATUS, PRIORITY_CLASS, dateFa, kindColor, numFa, spanFa, timeFa } from '../lib/labels'
import { toJalali } from '../../../lib/jalali'
import { MoveMeeting } from './MoveMeeting'
import { Chip } from './ui'

const PX = 42 // one hour (the rules of .ofc-dp-col follow it)
const WEEK = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج']
const WEEK_FA = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه']
const MIN = 60_000
const dur = (m: number) => (m < 60 ? `${numFa(m)} دقیقه` : m % 60 ? `${numFa(Math.floor(m / 60))} ساعت و ${numFa(m % 60)} دقیقه` : `${numFa(m / 60)} ساعت`)
const shown = (m: OfcMeeting) => (m.confidential ? 'وقت محرمانه' : m.title)

/**
 * The executive's day beside the decision on a request: the week with what is left of each day, the chosen day hour by
 * hour (meetings, missions, the base plan, the free parts), and the time being considered drawn on it. A tap on a free
 * part or on any hour takes that time. A clash is named with who it is with, and that other meeting can be moved from here.
 */
export function DayPlanner({ start, minutes, onPick, cls, onOpenMeeting, inMission = false }: { /** ISO, or '' while no time is chosen */ start: string; minutes: number; onPick: (iso: string) => void; /** priority class of the request, to weigh it against a clash */ cls?: string | null; onOpenMeeting?: (id: string) => void; /** it can be held during a mission (online) */ inMission?: boolean }) {
  const st = useOfficeStore()
  const hours = st.settings!
  const [now] = useState(() => Date.now())
  const chosen = start ? new Date(start).getTime() : null, end = chosen ? chosen + minutes * MIN : null
  const chosenDay = chosen ? dayKey(chosen) : null
  const [day, setDay] = useState(chosenDay ?? dayKey(now))
  // the calendar follows the time field; looking at another day does not change the chosen time
  useEffect(() => { if (chosenDay) setDay(chosenDay) }, [chosenDay])
  const [picked, setPicked] = useState<string | null>(null)
  const [moving, setMoving] = useState<{ m: OfcMeeting; s: string; e: string } | null>(null)

  const ws = weekStart(at(day, 0)), week = Array.from({ length: 7 }, (_, i) => { const d = new Date(ws); d.setDate(ws.getDate() + i); return dayKey(d) })
  const shift = (n: number) => { const d = new Date(at(day, 0)); d.setDate(d.getDate() + n); setDay(dayKey(d)) }
  const onDay = useMemo(() => {
    const by = new Map<string, OfcMeeting[]>()
    for (const m of st.meetings) if (m.status !== 'cancelled') { const k = dayKey(new Date(m.starts_at)); by.set(k, [...(by.get(k) ?? []), m]) }
    return by
  }, [st.meetings])
  const list = (onDay.get(day) ?? []).slice().sort((a, b) => a.starts_at.localeCompare(b.starts_at))
  const timed = list.filter((m) => !m.all_day), allDay = list.filter((m) => m.all_day)
  const mission = missionOn(st.missions, day), off = !hours.work_days.includes(new Date(at(day, 0)).getDay())
  const gaps = freeGaps(day, st.meetings, st.missions, hours, Math.min(15, minutes), now)
  const fits = gaps.filter((g) => (g.end - g.start) / MIN >= minutes)

  let first = hm(hours.day_start), last = hm(hours.day_end)
  const reach = (a: number, b: number) => { if (dayKey(a) !== day) return; const m = (a - at(day, 0)) / MIN; first = Math.min(first, m); last = Math.max(last, Math.min(1440, m + (b - a) / MIN)) }
  timed.forEach((m) => reach(new Date(m.starts_at).getTime(), new Date(m.ends_at).getTime()))
  if (chosen && end) reach(chosen, end)
  first = Math.max(0, Math.floor(first / 60) * 60); last = Math.min(1440, Math.ceil(last / 60) * 60)
  const y = (t: number) => (((t - at(day, 0)) / MIN - first) / 60) * PX, h = (a: number, b: number) => ((b - a) / 3600_000) * PX
  // two meetings at once stand side by side
  const lane = new Map<string, [number, number]>()
  { const ends: number[] = []; let group: string[] = [], till = 0
    const close = () => { group.forEach((id) => { lane.get(id)![1] = ends.length }); ends.length = 0; group = [] }
    for (const m of timed) { const s = new Date(m.starts_at).getTime(), e = new Date(m.ends_at).getTime(); if (s >= till) close(); let l = ends.findIndex((x) => x <= s); if (l < 0) l = ends.length; ends[l] = e; lane.set(m.id, [l, 1]); group.push(m.id); till = Math.max(till, e) }
    close() }

  const clashes = useMemo(() => (chosen && end ? findConflicts({ starts_at: new Date(chosen).toISOString(), ends_at: new Date(end).toISOString(), free_in_mission: inMission }, st.meetings, st.missions, hours) : []), [chosen, end, st.meetings, st.missions, hours, inMission])
  const hard = clashes.filter((c) => c.kind === 'overlap'), clashIds = new Set(clashes.filter((c) => c.id).map((c) => c.id))
  const near = useMemo(() => {
    if (!chosen || !clashes.length) return []
    // the closest free starts: on the same day around the chosen time, then the next days
    const same = freeGaps(dayKey(chosen), st.meetings, st.missions, hours, minutes, now).flatMap((g) => { const s = Math.min(Math.max(chosen, g.start), g.end - minutes * MIN); return s >= g.start ? [s] : [] }).sort((a, b) => Math.abs(a - chosen) - Math.abs(b - chosen))
    const next = suggestSlots(at(dayKey(chosen), 1439), minutes, st.meetings, st.missions, hours, 2).map((x) => x.start)
    return [...same.slice(0, 2), ...next].slice(0, 3)
  }, [chosen, clashes.length, st.meetings, st.missions, hours, minutes, now])
  const detail = [...new Set([...(picked ? [picked] : []), ...clashes.filter((c) => c.kind === 'overlap' || c.kind === 'buffer').map((c) => c.id!)])]
    .map((id) => st.meetings.find((m) => m.id === id)).filter((m): m is OfcMeeting => !!m && (clashIds.has(m.id) || dayKey(new Date(m.starts_at)) === day))
  const take = (t: number) => { setPicked(null); onPick(new Date(t).toISOString()) }

  return (
    <section className="ofc-dp" aria-label="برنامهٔ روز">
      <div className="ofc-dp-head">
        <button type="button" className="ofc-x" onClick={() => shift(-7)} aria-label="هفتهٔ قبل"><ChevronRight size={17} /></button>
        <b aria-live="polite">{WEEK_FA[(new Date(at(day, 0)).getDay() + 1) % 7]} {dateFa(day)}</b>
        <button type="button" className="ofc-x" onClick={() => shift(7)} aria-label="هفتهٔ بعد"><ChevronLeft size={17} /></button>
        {day !== dayKey(now) && <button type="button" className="ofc-btn is-sm is-ghost" onClick={() => setDay(dayKey(now))}>امروز</button>}
      </div>
      <div className="ofc-dp-week" role="tablist" aria-label="روزهای هفته">
        {week.map((d, i) => {
          const g = new Date(at(d, 0)), j = toJalali(g.getFullYear(), g.getMonth() + 1, g.getDate()), n = (onDay.get(d) ?? []).filter((m) => m.status === 'pending' || m.status === 'confirmed').length
          const free = Math.round(freeGaps(d, st.meetings, st.missions, hours, Math.min(15, minutes), now).reduce((x, q) => x + (q.end - q.start) / MIN, 0))
          const mi = missionOn(st.missions, d), rest = !hours.work_days.includes(g.getDay())
          const say = mi ? 'مأموریت' : rest ? 'تعطیل' : at(d, hm(hours.day_end)) <= now ? 'گذشته' : free >= 60 ? `${numFa(Math.round(free / 60))} ساعت خالی` : free >= minutes ? `${numFa(free)} دقیقه خالی` : 'پر'
          return (
            <button key={d} type="button" role="tab" aria-selected={d === day} className={`${d === day ? 'is-on' : ''} ${d === chosenDay ? 'is-chosen' : ''} ${mi || rest || at(d, hm(hours.day_end)) <= now ? 'is-shut' : free < minutes ? 'is-full' : ''}`} onClick={() => setDay(d)} aria-label={`${dateFa(d)}، ${numFa(n)} جلسه، ${say}`}>
              <small>{WEEK[i]}</small><b>{numFa(j.jd)}</b><em>{say}</em><i aria-hidden>{Array.from({ length: Math.min(4, n) }, (_, k) => <s key={k} />)}</i>
            </button>
          )
        })}
      </div>

      <div className={`ofc-dp-say ${!chosen ? '' : hard.length || clashes.some((c) => c.kind === 'mission') ? 'is-bad' : clashes.length ? 'is-warn' : 'is-ok'}`} role="status">
        {!chosen ? <span>روی یک وقت خالی بزنید تا به‌عنوان زمان جلسه انتخاب شود.</span>
          : clashes.length === 0 ? <><CalendarCheck2 size={16} aria-hidden /><span><b>این زمان آزاد است</b> — {spanFa(new Date(chosen).toISOString(), new Date(end!).toISOString())}</span></>
          : <><TriangleAlert size={16} aria-hidden /><span><b>{hard.length ? 'این زمان پر است' : clashes.some((c) => c.kind === 'mission') ? 'در این روز مأموریت است' : clashes.some((c) => c.kind === 'buffer') ? 'خیلی نزدیک به جلسهٔ دیگر' : 'بیرون از ساعت کاری'}</b> — {spanFa(new Date(chosen).toISOString(), new Date(end!).toISOString())}
            {hard.length > 0 && <span className="ofc-dp-with">با {hard.map((c) => { const m = st.meetings.find((x) => x.id === c.id); return m ? `«${shown(m)}» (${timeFa(m.starts_at)} تا ${timeFa(m.ends_at)})` : `«${c.title}»` }).join(' و ')}</span>}
            {near.length > 0 && <span className="ofc-dp-near">نزدیک‌ترین وقت خالی: {near.map((t) => <button key={t} type="button" className="ofc-slot" onClick={() => take(t)}>{dayKey(t) === chosenDay ? '' : `${dateFa(t)} `}<b>{timeFa(t)}</b></button>)}</span>}</span></>}
      </div>

      {mission && <p className="ofc-dp-note"><Plane size={14} aria-hidden /> مأموریت {mission.code}{mission.destination ? `، ${mission.destination}` : ''}</p>}
      {allDay.map((m) => <button key={m.id} type="button" className="ofc-dp-note" onClick={() => setPicked(m.id)}>تمام روز: {shown(m)}</button>)}
      {!mission && !off && <p className="ofc-dp-sum">{fits.length ? <>وقت خالی برای {dur(minutes)}: {fits.map((g) => <button key={g.start} type="button" className="ofc-link" onClick={() => take(g.start)}>{timeFa(g.start)} تا {timeFa(g.end)}</button>)}</> : at(day, hm(hours.day_end)) <= now ? 'ساعت کاری این روز گذشته است.' : `در این روز وقت خالی ${dur(minutes)}‌ای نمانده است.`}</p>}
      {off && <p className="ofc-dp-sum">این روز در برنامهٔ دفتر روز کاری نیست.</p>}

      <div className="ofc-dp-scroll">
        <div className="ofc-dp-grid" style={{ height: ((last - first) / 60) * PX }}>
          <div className="ofc-dp-hours" aria-hidden>{Array.from({ length: (last - first) / 60 }, (_, i) => <span key={i} style={{ height: PX }}>{numFa(String(first / 60 + i).padStart(2, '0'))}</span>)}</div>
          <div className={`ofc-dp-col ${off || mission ? 'is-shut' : ''}`} onClick={(e) => { if ((e.target as HTMLElement).closest('button')) return; const r = e.currentTarget.getBoundingClientRect(); take(at(day, Math.min(1440 - minutes, first + Math.floor(((e.clientY - r.top) / PX) * 4) * 15))) }}>
            {!off && !mission && (hours.day_blocks ?? []).map((b) => <div key={b.from + b.kind} className="ofc-dp-band" style={{ top: ((hm(b.from) - first) / 60) * PX, height: ((hm(b.to) - hm(b.from)) / 60) * PX, ['--bc' as string]: BLOCK_KIND[b.kind]?.c ?? '#94a3b8' }} title={`${b.label || BLOCK_KIND[b.kind]?.fa} · ${numFa(b.from)} تا ${numFa(b.to)}`}>{hm(b.to) - hm(b.from) >= 25 && <span>{BLOCK_KIND[b.kind]?.fa ?? b.label}</span>}</div>)}
            {gaps.map((g) => { const m = Math.round((g.end - g.start) / MIN); return <button key={g.start} type="button" className={`ofc-dp-free ${m < minutes ? 'is-short' : ''}`} style={{ top: y(g.start) + 1, height: h(g.start, g.end) - 2 }} disabled={m < minutes}
              onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(), t = e.detail ? g.start + Math.floor((((e.clientY - r.top) / PX) * 60) / 15) * 15 * MIN : g.start; take(Math.min(t, g.end - minutes * MIN)) }}
              aria-label={`وقت خالی ${timeFa(g.start)} تا ${timeFa(g.end)}`}>{h(g.start, g.end) > 20 && <span>خالی · {dur(m)}</span>}</button> })}
            {day === dayKey(now) && y(now) > 0 && y(now) < ((last - first) / 60) * PX && <div className="ofc-cal-now" style={{ top: y(now) }} />}
            {timed.map((m) => { const s = new Date(m.starts_at).getTime(), e = new Date(m.ends_at).getTime(), [l, of] = lane.get(m.id) ?? [0, 1], tall = Math.max(20, h(s, e) - 2)
              return <button key={m.id} type="button" className={`ofc-ev is-${m.status} ${clashIds.has(m.id) ? 'is-clash' : ''}`} aria-pressed={picked === m.id} onClick={() => setPicked(picked === m.id ? null : m.id)}
                style={{ top: y(s), height: tall, insetInlineStart: `calc(5.2rem + (100% - 5.4rem) * ${l / of})`, width: `calc((100% - 5.4rem) / ${of} - 3px)`, ['--c' as string]: kindColor(m.kind) }} title={`${shown(m)} · ${spanFa(m.starts_at, m.ends_at)}`}>
                <b>{m.confidential && <Lock size={10} aria-hidden />}{shown(m)}</b>{tall > 32 && <small>{timeFa(s)} تا {timeFa(e)}{m.location ? ` · ${m.location}` : ''}</small>}</button> })}
            {chosen && end && chosenDay === day && <div className={`ofc-dp-cand ${hard.length ? 'is-bad' : clashes.length ? 'is-warn' : ''}`} style={{ top: y(chosen), height: Math.max(22, h(chosen, end)) }}><b>{timeFa(chosen)} تا {timeFa(end)}</b></div>}
          </div>
        </div>
      </div>
      {detail.map((m) => <MeetingLine key={m.id} m={m} clash={clashIds.has(m.id)} hard={hard.some((c) => c.id === m.id)} cls={cls} candidate={chosen && end ? { s: chosen, e: end } : null} onOpen={onOpenMeeting} onMove={(s, e) => setMoving({ m, s, e })} />)}
      {moving && <MoveMeeting meeting={moving.m} startsAt={moving.s} endsAt={moving.e} onClose={() => setMoving(null)} />}
    </section>
  )
}

/** one meeting of the day in words: with whom, how important, and — when it stands in the way — where it could go instead */
function MeetingLine({ m, clash, hard, cls, candidate, onOpen, onMove }: { m: OfcMeeting; clash: boolean; hard: boolean; cls?: string | null; candidate: { s: number; e: number } | null; onOpen?: (id: string) => void; onMove: (s: string, e: string) => void }) {
  const st = useOfficeStore()
  const [open, setOpen] = useState(false)
  const req = m.request_id ? st.requests.find((r) => r.id === m.request_id) : undefined
  const guests = st.invites.filter((i) => i.meeting_id === m.id)
  const len = minutesBetween(new Date(m.starts_at).getTime(), new Date(m.ends_at).getTime())
  const mine = cls ? PRIORITY_CLASS[cls] : undefined, its = m.priority_class ? PRIORITY_CLASS[m.priority_class] : undefined
  const movable = !m.all_day && (m.status === 'pending' || m.status === 'confirmed') && !m.pending_change && new Date(m.starts_at).getTime() > Date.now()
  // where the other meeting could go, with the time being considered taken as busy
  const slots = useMemo(() => {
    if (!open || !st.settings) return []
    const taken = candidate ? [{ id: 'candidate', title: '', starts_at: new Date(candidate.s).toISOString(), ends_at: new Date(candidate.e).toISOString(), status: 'confirmed' }] : []
    return suggestSlots(Math.max(Date.now(), at(dayKey(new Date(m.starts_at)), 0)), len, [...st.meetings, ...taken], st.missions, st.settings, 4, 14, m.id)
  }, [open, st.settings, st.meetings, st.missions, candidate, len, m.id, m.starts_at])
  return (
    <div className={`ofc-dp-line ${hard ? 'is-bad' : clash ? 'is-warn' : ''}`} style={{ ['--c' as string]: kindColor(m.kind) }}>
      <div className="ofc-dp-line-h"><b>{shown(m)}</b><Chip label={MEETING_STATUS[m.status].fa} c={MEETING_STATUS[m.status].c} /></div>
      <small>{[`${timeFa(m.starts_at)} تا ${timeFa(m.ends_at)}`, MEETING_KIND[m.kind], !m.confidential && req && [req.requester_name, req.requester_org].filter(Boolean).join('، '), !m.confidential && m.location, guests.length > 0 && `${numFa(guests.length)} مدعو`].filter(Boolean).join(' · ')}</small>
      {(its || (hard && mine)) && <small>اولویت: {its?.fa ?? 'تعیین نشده'}{hard && mine && its ? (mine.rank < its.rank ? <em className="is-up"> — درخواست تازه مقدم است ({mine.fa})</em> : mine.rank > its.rank ? <em> — این جلسه بر درخواست تازه مقدم است</em> : <em> — هم‌ردیف درخواست تازه</em>) : null}</small>}
      <div className="ofc-row is-wrap">
        {movable && <button type="button" className="ofc-btn is-sm" aria-expanded={open} onClick={() => setOpen((x) => !x)}><ArrowLeftRight size={13} /> جابه‌جا کردن این جلسه</button>}
        {onOpen && <button type="button" className="ofc-btn is-sm is-ghost" onClick={() => onOpen(m.id)}><ExternalLink size={13} /> باز کردن جلسه</button>}
      </div>
      {open && <div className="ofc-slots"><span>برود به:</span>{slots.map((x) => <button key={x.start} type="button" className="ofc-slot" onClick={() => { setOpen(false); onMove(new Date(x.start).toISOString(), new Date(x.end).toISOString()) }}>{dateFa(x.start)} <b>{timeFa(x.start)}</b></button>)}{!slots.length && <span>تا دو هفتهٔ آینده وقت آزادی به این مدت نیست.</span>}</div>}
    </div>
  )
}
