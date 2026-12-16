import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CalendarClock, CalendarPlus, Check, ChevronDown, ClipboardList, Compass, Copy, ExternalLink, Hourglass, Inbox, Lock, MessageSquareText, PhoneIncoming, Plane, Printer, Send, Users, X } from 'lucide-react'
import { useOfficeStore, type OfcMeeting } from '../store/useOfficeStore'
import { at, conflictPairs, dayKey, hm, missionOn } from '../lib/schedule'
import { MEETING_STATUS, URGENCY, dateFa, kindColor, daysFromToday, numFa, spanFa, timeFa } from '../lib/labels'
import { printAgenda } from '../lib/officeExport'
import { Chip, CountUp } from '../components/ui'
import { PlanStrip, pctFa, useFocusKept, useReviewCoverage } from '../components/Directive'
import { PRIORITY_CLASS } from '../lib/labels'

type Kind = 'request' | 'meeting' | 'item'
/** what each row of «نیازمند توجه» is: its icon and section hue */
const ATTN_KIND: Record<Kind, { icon: typeof Inbox; h: string; fa: string }> = {
  request: { icon: PhoneIncoming, h: 'amber', fa: 'درخواست' }, meeting: { icon: CalendarClock, h: 'blue', fa: 'جلسه' }, item: { icon: ClipboardList, h: 'teal', fa: 'امور مهم' },
}
type Act = { label: string; tone?: 'ok' | 'ghost'; run: () => Promise<unknown> }
/** one person in a grouped row (invitees the bot could not reach): who, for which meeting, and how to reach them by hand */
interface Reach { id: string; name: string; meetingId: string; meeting: string; when: string; phone: string | null; text: string }
interface Attention { key: string; kind: Kind; id: string; tone: 'bad' | 'warn' | 'info'; title: string; sub: string; acts?: Act[]; group?: Reach[] }

const WEEKDAY = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه']
const OPEN_ITEM = new Set(['open', 'in_progress', 'waiting'])

/** a clock that moves once a minute, so «now» and «next» stay true while the page is open */
function useNow(): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(t) }, [])
  return now
}

const dur = (minutes: number) => (minutes < 60 ? `${numFa(minutes)} دقیقه` : minutes % 60 ? `${numFa(Math.floor(minutes / 60))} ساعت و ${numFa(minutes % 60)} دقیقه` : `${numFa(minutes / 60)} ساعت`)

/**
 * The start page of the office: today (a timeline of the working day with meetings, free time, missions and the current
 * time), what needs attention with the action beside it, and the counts. Built phone-first: one column, today on top.
 */
export function DashboardPage({ onOpen, onNew, onTab }: { onOpen: (k: Kind, id: string) => void; onNew: (k: Kind) => void; onTab: (t: 'requests' | 'meetings' | 'items') => void }) {
  const st = useOfficeStore()
  const s = st.settings!
  const boss = st.role === 'executive' || st.role === 'admin'
  const now = useNow()
  const today = dayKey(now)
  const mission = missionOn(st.missions, today)
  const [busy, setBusy] = useState<string | null>(null)
  const [flash, setFlash] = useState<{ ok?: string; err?: string }>({})
  const [openGroup, setOpenGroup] = useState(false)

  const todays = useMemo(() => st.meetings.filter((m) => m.status !== 'cancelled' && dayKey(new Date(m.starts_at)) === today).sort((a, b) => a.starts_at.localeCompare(b.starts_at)), [st.meetings, today])
  const live = todays.find((m) => !m.all_day && new Date(m.starts_at).getTime() <= now && new Date(m.ends_at).getTime() > now)
  const next = todays.find((m) => !m.all_day && new Date(m.starts_at).getTime() > now && m.status !== 'done')
    ?? st.meetings.filter((m) => (m.status === 'confirmed' || m.status === 'pending') && new Date(m.starts_at).getTime() > now).sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0]

  const run = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key); setFlash({})
    try { await fn(); setFlash({ ok }) } catch (e) { setFlash({ err: (e as Error).message }) } finally { setBusy(null) }
  }

  const attention = useMemo(() => {
    const out: Attention[] = []
    for (const r of st.requests) {
      if (r.status === 'new') out.push({ key: 'r' + r.id, kind: 'request', id: r.id, tone: r.urgency === 'urgent' ? 'bad' : 'info', title: `${r.requester_name}: ${r.subject}`, sub: `درخواست تازه${r.channel === 'bale' ? ' از بله' : ''} · ${URGENCY[r.urgency].fa}`,
        acts: r.kind === 'call_back' || r.kind === 'message' ? [{ label: r.kind === 'call_back' ? 'تماس گرفته شد' : 'رسانده شد', tone: 'ok', run: () => st.saveRequest({ id: r.id, status: 'closed' }) }]
          : !boss && (r.kind === 'meeting' || r.kind === 'session') ? [{ label: 'برای تصمیم مجری', run: () => st.saveRequest({ id: r.id, status: 'awaiting_decision' }) }] : undefined })
      else if (r.status === 'awaiting_decision' && !r.meeting_id) out.push({ key: 'r' + r.id, kind: 'request', id: r.id, tone: 'warn', title: `${r.requester_name}: ${r.subject}`, sub: boss ? 'منتظر تصمیم شما' : 'منتظر تصمیم مجری طرح' })
    }
    // one line per recurring series, not one per occurrence
    const seen = new Set<string>()
    for (const m of st.meetings) {
      if (m.pending_change) {
        out.push({ key: 'c' + m.id, kind: 'meeting', id: m.id, tone: 'warn', title: m.title, sub: `${m.pending_change.action === 'cancel' ? 'درخواست لغو' : 'درخواست جابه‌جایی'}: ${m.pending_change.reason}`,
          acts: boss ? [{ label: 'موافقت', tone: 'ok', run: () => st.decideChange(m.id, true) }, { label: 'رد', tone: 'ghost', run: () => st.decideChange(m.id, false) }] : undefined })
      } else if (m.status === 'pending' && new Date(m.starts_at).getTime() > now - 3600_000) {
        if (m.series_id) {
          if (seen.has(m.series_id)) continue
          seen.add(m.series_id)
          const n = st.meetings.filter((x) => x.series_id === m.series_id && x.status === 'pending').length
          out.push({ key: 's' + m.series_id, kind: 'meeting', id: m.id, tone: 'info', title: m.title, sub: `جلسهٔ تکراری · ${numFa(n)} نوبت منتظر تأیید${boss ? '' : ' مجری'}`,
            acts: boss ? [{ label: n > 1 ? 'تأیید همهٔ نوبت‌ها' : 'تأیید', tone: 'ok', run: () => st.confirmSeries(m.series_id!) }] : undefined })
        } else {
          out.push({ key: 'p' + m.id, kind: 'meeting', id: m.id, tone: 'info', title: m.title, sub: `${boss ? 'منتظر تأیید شما' : 'منتظر تأیید مجری'} · ${spanFa(m.starts_at, m.ends_at, m.all_day)}`,
            acts: boss ? [{ label: 'تأیید', tone: 'ok', run: () => st.saveMeeting({ id: m.id, status: 'confirmed' }) }] : undefined })
        }
      }
    }
    // past meetings without an outcome: one line for all of them, not one each
    const unclosed = st.meetings.filter((m) => m.status === 'confirmed' && new Date(m.ends_at).getTime() < now && new Date(m.ends_at).getTime() > now - 7 * 86400000)
    if (unclosed.length === 1) {
      const m = unclosed[0]
      out.push({ key: 'd' + m.id, kind: 'meeting', id: m.id, tone: 'info', title: m.title, sub: 'برگزار شد؟ نتیجه را ثبت کنید', acts: [{ label: 'برگزار شد', tone: 'ghost', run: () => st.saveMeeting({ id: m.id, status: 'done' }) }] })
    } else if (unclosed.length > 1) {
      out.push({ key: 'dall', kind: 'meeting', id: unclosed[0].id, tone: 'info', title: `${numFa(unclosed.length)} جلسهٔ هفتهٔ گذشته هنوز «برگزار شد» نخورده‌اند`, sub: 'برای ثبت نتیجه هر جلسه را باز کنید، یا همه را برگزارشده ثبت کنید',
        acts: [{ label: 'همه برگزار شد', tone: 'ghost', run: async () => { for (const m of unclosed) await st.saveMeeting({ id: m.id, status: 'done' }) } }] })
    }
    const ahead = st.meetings.filter((m) => new Date(m.starts_at).getTime() > now - 3600_000 && new Date(m.starts_at).getTime() < now + 14 * 86400000)
    for (const p of conflictPairs(ahead, s.buffer_min)) out.push({ key: 'x' + p.a.id + p.b.id, kind: 'meeting', id: p.a.id, tone: p.hard ? 'bad' : 'warn', title: `${p.a.title} و ${p.b.title}`, sub: `${p.hard ? 'تداخل زمانی' : 'فاصلهٔ کمتر از حاشیهٔ زمانی'} · ${dateFa(p.a.starts_at)}` })
    for (const m of ahead) {
      const mi = !m.free_in_mission && (m.status === 'pending' || m.status === 'confirmed') && !m.all_day ? missionOn(st.missions, dayKey(new Date(m.starts_at))) : null
      if (mi) out.push({ key: 'm' + m.id, kind: 'meeting', id: m.id, tone: 'bad', title: m.title, sub: `هم‌زمان با مأموریت ${mi.code}` })
    }
    // invitees who cannot come, and invitations that could not reach anyone (not on Bale yet), for the coming meetings
    const byMeeting = new Map(ahead.filter((m) => m.status === 'confirmed').map((m) => [m.id, m]))
    for (const inv of st.invites) {
      const m = byMeeting.get(inv.meeting_id)
      if (!m) continue
      if (inv.reply === 'no') out.push({ key: 'v' + inv.id, kind: 'meeting', id: m.id, tone: 'warn', title: `${inv.name} نمی‌تواند در «${m.title}» شرکت کند`, sub: `پاسخ دعوت‌نامه در بله · ${spanFa(m.starts_at, m.ends_at, m.all_day)}` })
    }
    const unreached = st.invites.filter((v) => v.state === 'no_bale' && byMeeting.has(v.meeting_id))
    if (unreached.length) {
      const m = byMeeting.get(unreached[0].meeting_id)!
      const group: Reach[] = unreached.map((v) => {
        const mm = byMeeting.get(v.meeting_id)!
        const link = st.botName ? `https://ble.ir/${st.botName}?start=i_${v.token}` : ''
        return { id: v.id, name: v.name, meetingId: mm.id, meeting: mm.title, when: spanFa(mm.starts_at, mm.ends_at, mm.all_day), phone: v.phone,
          text: `سلام، از شما برای جلسهٔ «${mm.title}» در دفتر مجری طرح دعوت شده است. برای دیدن دعوت‌نامه و اعلام حضور، این پیوند را در بله باز کنید:\n${link}` }
      }).sort((a, b) => a.when.localeCompare(b.when))
      out.push({ key: 'vb', kind: 'meeting', id: m.id, tone: 'info', title: `${numFa(unreached.length)} مدعو هنوز ربات دفتر را در بله باز نکرده‌اند`, sub: 'پیوند دعوت را برای هر کدام بفرستید؛ برای دیدن فهرست باز کنید', group })
    }
    // the directive: documents still missing before a meeting, high-priority invitations still undecided
    for (const m of ahead) {
      if (m.status === 'cancelled' || m.status === 'done') continue
      const t = new Date(m.starts_at).getTime()
      if (m.brief_needed && !m.brief_received && t > now && t < now + (s.brief_hours + 22) * 3600_000)
        out.push({ key: 'b' + m.id, kind: 'meeting', id: m.id, tone: t < now + s.brief_hours * 3600_000 ? 'bad' : 'warn', title: m.title, sub: `خلاصهٔ موضوع و مستندات هنوز دریافت نشده · ${spanFa(m.starts_at, m.ends_at, m.all_day)}`,
          acts: [{ label: 'دریافت شد', tone: 'ghost', run: () => st.saveMeeting({ id: m.id, brief_received: true }) }] })
      if (m.status === 'pending' && m.priority_class && PRIORITY_CLASS[m.priority_class].rank <= 4 && !out.some((x) => x.id === m.id && x.key.startsWith('p')))
        out.push({ key: 'h' + m.id, kind: 'meeting', id: m.id, tone: 'warn', title: m.title, sub: `${PRIORITY_CLASS[m.priority_class].fa}${m.organizer ? ` · ${m.organizer}` : ''} — دعوت‌نامه هنوز تعیین تکلیف نشده` })
    }
    for (const i of st.items) {
      if (!OPEN_ITEM.has(i.status) || !i.due_date) continue
      const d = daysFromToday(i.due_date)
      const done: Act[] = [{ label: 'انجام شد', tone: 'ok', run: () => st.saveItem({ id: i.id, status: 'done' }) }]
      if (d < 0) out.push({ key: 'i' + i.id, kind: 'item', id: i.id, tone: 'bad', title: i.title, sub: `${numFa(-d)} روز از مهلت گذشته${i.owner_name ? ` · ${i.owner_name}` : ''}`, acts: done })
      else if (d <= 2) out.push({ key: 'i' + i.id, kind: 'item', id: i.id, tone: 'warn', title: i.title, sub: d === 0 ? 'مهلت امروز' : `${numFa(d)} روز تا مهلت`, acts: done })
    }
    const rank = { bad: 0, warn: 1, info: 2 }
    return out.sort((a, b) => rank[a.tone] - rank[b.tone])
  }, [st, boss, now, s.buffer_min])

  // «نیازمند توجه» in three groups, each in its own order of urgency
  const groups = (['request', 'meeting', 'item'] as Kind[]).map((kind) => {
    const rows = attention.filter((a) => a.kind === kind)
    return { kind, rows, bad: rows.filter((a) => a.tone === 'bad').length, fa: kind === 'request' ? 'درخواست‌ها و تماس‌ها' : kind === 'meeting' ? 'جلسات' : 'امور مهم',
      tab: (kind === 'request' ? 'requests' : kind === 'meeting' ? 'meetings' : 'items') as 'requests' | 'meetings' | 'items' }
  }).filter((g) => g.rows.length > 0)

  const counts = {
    requests: st.requests.filter((r) => r.status === 'new' || r.status === 'awaiting_decision').length,
    urgent: st.requests.filter((r) => (r.status === 'new' || r.status === 'awaiting_decision') && r.urgency === 'urgent').length,
    week: st.meetings.filter((m) => (m.status === 'confirmed' || m.status === 'pending') && new Date(m.starts_at).getTime() >= now && new Date(m.starts_at).getTime() < now + 7 * 86400000).length,
    pending: st.meetings.filter((m) => m.status === 'pending' && new Date(m.starts_at).getTime() > now).length,
    items: st.items.filter((i) => OPEN_ITEM.has(i.status)).length,
    late: st.items.filter((i) => OPEN_ITEM.has(i.status) && i.due_date && daysFromToday(i.due_date) < 0).length,
  }

  const d = new Date(now)
  return (
    <div className="ofc-dash">
      <div className="ofc-dash-side">
      <section className="ofc-card ofc-today ofc-enter" style={{ ['--i' as string]: 0 }}>
        <header className="ofc-today-head">
          <div>
            <small>{WEEKDAY[(d.getDay() + 1) % 7]}</small>
            <b>{dateFa(today)}</b>
          </div>
          <button type="button" className="ofc-btn is-ghost" onClick={() => printAgenda(today, todays, mission ? `مأموریت ${mission.code}${mission.destination ? `، ${mission.destination}` : ''}` : '')}><Printer size={14} /> چاپ برنامهٔ روز</button>
        </header>
        <NowLine live={live} next={next} now={now} mission={!!mission} onOpen={(id) => onOpen('meeting', id)} />
        <DayStrip meetings={todays} now={now} day={today} mission={mission ? `${mission.code}${mission.destination ? `، ${mission.destination}` : ''}` : null} onOpen={(id) => onOpen('meeting', id)} />
        {todays.length === 0 ? <p className="ofc-hint">امروز جلسه‌ای ثبت نشده است.</p> : (
          <ol className="ofc-agenda">
            {todays.map((m, i) => {
              const past = new Date(m.ends_at).getTime() < now, isLive = m === live
              return (
                <li key={m.id} className={`${past ? 'is-past' : ''} ${isLive ? 'is-live' : ''}`} style={{ ['--i' as string]: i }}>
                  <button type="button" onClick={() => onOpen('meeting', m.id)}>
                    <span className="ofc-agenda-t ofc-num">{m.all_day ? 'تمام روز' : <>{timeFa(m.starts_at)}<small>{timeFa(m.ends_at)}</small></>}</span>
                    <span className="ofc-agenda-b"><b>{m.confidential && <Lock size={11} aria-hidden />}{m.title}</b><small>{[m.location || (m.online_link ? 'برخط' : ''), m.chair ? `رئیس: ${m.chair}` : m.participants].filter(Boolean).join(' · ')}</small></span>
                    <Chip label={isLive ? 'در حال برگزاری' : MEETING_STATUS[m.status].fa} c={isLive ? '#0ea5e9' : MEETING_STATUS[m.status].c} />
                  </button>
                </li>
              )
            })}
          </ol>
        )}
      </section>
      <Ahead now={now} onOpen={onOpen} />
      </div>

      <section className="ofc-kpis" aria-label="خلاصه">
        <Stat i={1} hue="amber" icon={Inbox} label="درخواست‌های باز" value={counts.requests} sub={counts.urgent ? `${numFa(counts.urgent)} فوری` : 'بدون مورد فوری'} tone={counts.urgent ? 'bad' : undefined} onClick={() => onTab('requests')} />
        <Stat i={2} hue="blue" icon={CalendarClock} label="جلسات ۷ روز آینده" value={counts.week} sub={counts.pending ? `${numFa(counts.pending)} منتظر تأیید` : 'همه تأییدشده'} onClick={() => onTab('meetings')} />
        <Stat i={3} hue="teal" icon={ClipboardList} label="امور باز" value={counts.items} sub="نامه‌ها، تصمیم‌ها و تعهدها" onClick={() => onTab('items')} />
        <Stat i={4} hue="rose" icon={Hourglass} label="مهلت گذشته" value={counts.late} sub={counts.late ? 'نیاز به پیگیری' : 'همه در مهلت'} tone={counts.late ? 'bad' : 'good'} onClick={() => onTab('items')} />
      </section>

      <section className="ofc-card ofc-enter ofc-attn-card" style={{ ['--i' as string]: 5 }}>
        <div className="ofc-card-head">
          <b><span className="ofc-head-ico" data-h="amber"><AlertTriangle size={15} aria-hidden /></span>نیازمند توجه {attention.length > 0 && <span className="ofc-count">{numFa(attention.length)}</span>}</b>
          <div className="ofc-row">
            <button type="button" className="ofc-btn is-ghost" onClick={() => onNew('request')}><PhoneIncoming size={14} /> تماس</button>
            <button type="button" className="ofc-btn is-ghost" onClick={() => onNew('meeting')}><CalendarPlus size={14} /> جلسه</button>
          </div>
        </div>
        {flash.ok && <p className="ofc-ok" role="status">{flash.ok}</p>}
        {flash.err && <p className="ofc-err" role="alert">{flash.err}</p>}
        {attention.length === 0 ? (
          <div className="ofc-calm"><Check size={20} aria-hidden /><span><b>همه‌چیز مرتب است</b><small>درخواست بی‌پاسخ، تداخل یا مهلت گذشته‌ای نیست.</small></span></div>
        ) : (
          <div className="ofc-attn-groups">{groups.map((g) => (
          <section key={g.kind} className="ofc-attn-sec" aria-label={g.fa}>
            <header className="ofc-attn-sec-head">
              <span className="ofc-attn-ico" data-h={ATTN_KIND[g.kind].h} aria-hidden>{(() => { const I = ATTN_KIND[g.kind].icon; return <I size={14} /> })()}</span>
              <b>{g.fa}</b><span className="ofc-count">{numFa(g.rows.length)}</span>
              {g.bad > 0 && <small className="ofc-attn-sec-bad">{numFa(g.bad)} فوری یا گذشته</small>}
              <button type="button" className="ofc-attn-sec-all" onClick={() => onTab(g.tab)}>همه</button>
            </header>
          <ul className="ofc-attn">
            {g.rows.slice(0, 6).map((a, i) => a.group ? <ReachGroup key={a.key} a={a} i={i} open={openGroup} onToggle={() => setOpenGroup((o) => !o)} onOpen={(id) => onOpen('meeting', id)} /> : (
              <li key={a.key} className={`is-${a.tone}`} style={{ ['--i' as string]: Math.min(i, 8) }}>
                <button type="button" className="ofc-attn-main" onClick={() => onOpen(a.kind, a.id)}>
                  {(() => { const k = ATTN_KIND[a.kind]; return <span className="ofc-attn-ico" data-h={k.h} title={k.fa}><k.icon size={15} aria-hidden /></span> })()}
                  <span><b>{a.title}</b><small>{a.sub}</small></span>
                </button>
                {!a.acts && <span className="ofc-attn-acts"><button type="button" className="ofc-btn is-sm is-ghost" onClick={() => onOpen(a.kind, a.id)}>{a.kind === 'request' ? 'بررسی' : 'باز کردن'}</button></span>}
                {a.acts && <span className="ofc-attn-acts">{a.acts.map((x) => (
                  <button key={x.label} type="button" className={`ofc-btn is-sm ${x.tone === 'ok' ? 'is-ok' : 'is-ghost'}`} disabled={!!busy}
                    onClick={() => void run(a.key + x.label, x.run, x.label === 'رد' ? 'رد شد' : 'انجام شد')}>
                    {x.tone === 'ok' ? <Check size={13} /> : x.label === 'رد' ? <X size={13} /> : x.label.startsWith('برای') ? <Send size={13} /> : null}{x.label}
                  </button>
                ))}</span>}
              </li>
            ))}
          </ul>
            {g.rows.length > 6 && <button type="button" className="ofc-attn-more" onClick={() => onTab(g.tab)}>و {numFa(g.rows.length - 6)} مورد دیگر</button>}
          </section>
          ))}</div>
        )}
      </section>
      <DirectiveCard now={now} todays={todays} attention={attention} />
    </div>
  )
}

/** «نیازمند توجه» row that holds several people: folded to one line, opened to one line per invitee with copy, SMS and the meeting */
function ReachGroup({ a, i, open, onToggle, onOpen }: { a: Attention; i: number; open: boolean; onToggle: () => void; onOpen: (id: string) => void }) {
  const [copied, setCopied] = useState<string | null>(null)
  const copy = async (r: Reach) => {
    try { await navigator.clipboard.writeText(r.text); setCopied(r.id); setTimeout(() => setCopied(null), 1800) } catch { window.prompt('این متن را برای مدعو بفرستید:', r.text) }
  }
  const list = a.group ?? []
  return (
    <li className={`is-${a.tone} ofc-attn-group${open ? ' is-open' : ''}`} style={{ ['--i' as string]: Math.min(i, 8) }}>
      <button type="button" className="ofc-attn-main" aria-expanded={open} onClick={onToggle}>
        <span className="ofc-attn-ico" data-h="blue" title="مدعوین"><Users size={15} aria-hidden /></span>
        <span><b>{a.title}</b><small>{open ? 'برای هر نفر پیوند دعوت را کپی کنید یا پیامک بفرستید' : list.slice(0, 3).map((r) => r.name).join('، ') + (list.length > 3 ? ` و ${numFa(list.length - 3)} نفر دیگر` : '')}</small></span>
        <ChevronDown size={16} className="ofc-attn-chev" aria-hidden />
      </button>
      {open && (
        <ul className="ofc-attn-sub">
          {list.map((r) => (
            <li key={r.id}>
              <span className="ofc-attn-who"><b>{r.name}</b><small>{r.meeting} · {r.when}</small></span>
              <span className="ofc-attn-acts">
                <button type="button" className="ofc-btn is-sm is-ghost" onClick={() => void copy(r)}>{copied === r.id ? <Check size={13} /> : <Copy size={13} />}{copied === r.id ? 'کپی شد' : 'کپی پیوند دعوت'}</button>
                {r.phone && <a className="ofc-btn is-sm is-ghost" href={`sms:${r.phone}?body=${encodeURIComponent(r.text)}`}><MessageSquareText size={13} /> پیامک</a>}
                <button type="button" className="ofc-btn is-sm is-ghost" onClick={() => onOpen(r.meetingId)}><ExternalLink size={13} /> جلسه</button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

function Stat({ icon: I, hue, label, value, sub, tone, onClick, i }: { icon: typeof Inbox; hue: string; label: string; value: number; sub: string; tone?: 'bad' | 'good'; onClick: () => void; i: number }) {
  return (
    <button type="button" className={`ofc-kpi ofc-enter ${tone ? `is-${tone}` : ''}`} data-h={hue} style={{ ['--i' as string]: i }} onClick={onClick}>
      <span className="ofc-kpi-ico"><I size={16} aria-hidden /></span>
      <small>{label}</small>
      <b className="ofc-num"><CountUp value={value} format={numFa} /></b>
      <span className="ofc-kpi-sub">{sub}</span>
    </button>
  )
}

function NowLine({ live, next, now, mission, onOpen }: { live?: OfcMeeting; next?: OfcMeeting; now: number; mission: boolean; onOpen: (id: string) => void }) {
  if (live) {
    const left = Math.max(1, Math.round((new Date(live.ends_at).getTime() - now) / 60000))
    return <button type="button" className="ofc-now is-live" onClick={() => onOpen(live.id)}><i aria-hidden /><span>الان: <b>{live.title}</b> · {dur(left)} مانده</span></button>
  }
  if (next) {
    const inMin = Math.round((new Date(next.starts_at).getTime() - now) / 60000)
    const when = inMin < 24 * 60 ? `${dur(inMin)} دیگر` : spanFa(next.starts_at, next.ends_at, next.all_day)
    return <button type="button" className="ofc-now" onClick={() => onOpen(next.id)}><span>بعدی: <b>{next.title}</b> · {when}</span></button>
  }
  return <p className="ofc-now is-free">{mission ? <><Plane size={14} aria-hidden /> روز مأموریت</> : 'جلسهٔ دیگری در پیش نیست.'}</p>
}

/** the working day as a strip: meetings as blocks, free time as gaps, the current time as a line */
function DayStrip({ meetings, now, day, mission, onOpen }: { meetings: OfcMeeting[]; now: number; day: string; mission: string | null; onOpen: (id: string) => void }) {
  const s = useOfficeStore((x) => x.settings!)
  let start = hm(s.day_start), end = hm(s.day_end)
  for (const m of meetings) if (!m.all_day) { const a = new Date(m.starts_at), b = new Date(m.ends_at); start = Math.min(start, a.getHours() * 60); end = Math.max(end, b.getHours() * 60 + b.getMinutes()) }
  start = Math.floor(start / 60) * 60; end = Math.ceil(end / 60) * 60
  const span = Math.max(60, end - start)
  const pos = (t: number) => ((t - at(day, start)) / 60000 / span) * 100
  const busy = meetings.filter((m) => !m.all_day && m.status !== 'cancelled').reduce((n, m) => n + Math.max(0, Math.min(new Date(m.ends_at).getTime(), at(day, hm(s.day_end))) - Math.max(new Date(m.starts_at).getTime(), at(day, hm(s.day_start)))) / 60000, 0)
  const free = Math.max(0, hm(s.day_end) - hm(s.day_start) - busy)
  const nowPct = pos(now)
  const hours = Array.from({ length: span / 60 + 1 }, (_, i) => start / 60 + i)
  return (
    <div className="ofc-strip-wrap">
      <div className={`ofc-strip ${mission ? 'is-mission' : ''}`} role="img" aria-label={`برنامهٔ امروز: ${numFa(meetings.length)} جلسه، ${dur(Math.round(free))} وقت آزاد در ساعت کاری`}>
        <span className="ofc-strip-work" style={{ insetInlineStart: `${pos(at(day, hm(s.day_start)))}%`, width: `${((hm(s.day_end) - hm(s.day_start)) / span) * 100}%` }} />
        {meetings.filter((m) => !m.all_day).map((m) => (
          <button key={m.id} type="button" className={`ofc-strip-ev is-${m.status}`} title={`${m.title} · ${timeFa(m.starts_at)} تا ${timeFa(m.ends_at)}`}
            style={{ insetInlineStart: `${Math.max(0, pos(new Date(m.starts_at).getTime()))}%`, width: `${Math.max(1.2, pos(new Date(m.ends_at).getTime()) - pos(new Date(m.starts_at).getTime()))}%`, ['--c' as string]: kindColor(m.kind) }}
            onClick={() => onOpen(m.id)} aria-label={`${m.title}، ${timeFa(m.starts_at)}`}><span aria-hidden>{m.title}</span></button>
        ))}
        {nowPct >= 0 && nowPct <= 100 && <span className="ofc-strip-now" style={{ insetInlineStart: `${nowPct}%` }} />}
      </div>
      <div className="ofc-strip-hours" aria-hidden>{hours.map((h, i) => <small key={h} style={{ insetInlineStart: `${(i * 60 / span) * 100}%` }}>{numFa(h)}</small>)}</div>
      <p className="ofc-strip-sum">{mission ? <><Plane size={13} aria-hidden /> مأموریت {mission} · </> : null}{numFa(meetings.length)} جلسه · {dur(Math.round(free))} وقت آزاد در ساعت کاری</p>
    </div>
  )
}

/**
 * «روزهای پیش رو»: the next six days at a glance — each day's meetings (time, title, kind colour; dashed while waiting
 * for approval) and the deadlines that fall on it. Days with nothing booked are left out.
 */
function Ahead({ now, onOpen }: { now: number; onOpen: (k: Kind, id: string) => void }) {
  const st = useOfficeStore()
  const days = useMemo(() => {
    const out: { day: string; meetings: OfcMeeting[]; due: { id: string; title: string }[] }[] = []
    for (let k = 1; k <= 6; k++) {
      const t = new Date(now); t.setHours(12, 0, 0, 0); t.setDate(t.getDate() + k)
      const day = dayKey(t)
      const meetings = st.meetings.filter((m) => (m.status === 'confirmed' || m.status === 'pending') && dayKey(new Date(m.starts_at)) === day).sort((a, b) => a.starts_at.localeCompare(b.starts_at))
      const due = st.items.filter((i) => OPEN_ITEM.has(i.status) && i.due_date === day).map((i) => ({ id: i.id, title: i.title }))
      if (meetings.length || due.length) out.push({ day, meetings, due })
    }
    return out
  }, [st.meetings, st.items, now])
  return (
    <section className="ofc-card ofc-ahead ofc-enter" style={{ ['--i' as string]: 1 }} data-h="blue">
      <div className="ofc-card-head"><b><span className="ofc-head-ico" data-h="blue"><CalendarClock size={15} aria-hidden /></span>روزهای پیش رو</b><small className="ofc-hint">شش روز آینده</small></div>
      {days.length === 0 ? <p className="ofc-hint">در شش روز آینده جلسه یا مهلتی ثبت نشده است.</p> : (
        <ol className="ofc-ahead-days">
          {days.map((d, i) => {
            const wd = (new Date(at(d.day, 12 * 60)).getDay() + 1) % 7, gap = daysFromToday(d.day)
            return (
              <li key={d.day} style={{ ['--i' as string]: i }}>
                <div className="ofc-ahead-date"><b>{WEEKDAY[wd]}</b><small>{gap === 1 ? 'فردا' : dateFa(d.day)}</small></div>
                <ul>
                  {d.meetings.map((m) => (
                    <li key={m.id}><button type="button" className={`ofc-ahead-ev is-${m.status}`} style={{ ['--c' as string]: kindColor(m.kind) }} onClick={() => onOpen('meeting', m.id)}>
                      <span className="ofc-num">{m.all_day ? 'تمام روز' : timeFa(m.starts_at)}</span><b>{m.confidential ? 'وقت محرمانه' : m.title}</b>{m.status === 'pending' && <small>منتظر تأیید</small>}
                    </button></li>
                  ))}
                  {d.due.map((x) => (
                    <li key={x.id}><button type="button" className="ofc-ahead-ev is-due" onClick={() => onOpen('item', x.id)}><Hourglass size={12} aria-hidden /><b>مهلت: {x.title}</b></button></li>
                  ))}
                </ul>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

/**
 * The office directive on one card: the base plan of today (the present band outlined), how much focused work the last
 * ten working days kept, the monthly review of each active project, and the office manager's routine of the day.
 */
function DirectiveCard({ now, todays, attention }: { now: number; todays: OfcMeeting[]; attention: Attention[] }) {
  const st = useOfficeStore()
  const s = st.settings!
  const focus = useFocusKept(10)
  const cover = useReviewCoverage()
  const today = dayKey(now)
  const h = new Date(now).getHours()
  const newReq = st.requests.filter((r) => r.status === 'new').length
  const undecided = st.requests.filter((r) => r.status === 'awaiting_decision' && !r.meeting_id).length
  const conflicts = attention.filter((a) => a.key.startsWith('x') || a.key.startsWith('m')).length
  const tomorrow = dayKey(now + 86400000)
  const tomorrowCount = st.meetings.filter((m) => ['pending', 'confirmed'].includes(m.status) && dayKey(new Date(m.starts_at)) === tomorrow).length
  const unclosed = todays.filter((m) => m.status === 'confirmed' && new Date(m.ends_at).getTime() < now).length
  const late = st.items.filter((i) => OPEN_ITEM.has(i.status) && i.due_date && daysFromToday(i.due_date) < 0).length
  const noBrief = attention.filter((a) => a.key.startsWith('b')).length
  const Row = ({ label, n, okText = 'ندارد' }: { label: string; n: number; okText?: string }) => <li className={n ? 'is-due' : 'is-clear'}><span>{label}</span><b>{n ? numFa(n) : okText}</b></li>
  if (!Array.isArray(s.day_blocks)) return null
  return (
    <section className="ofc-card ofc-enter" style={{ ['--i' as string]: 6 }} data-h="green">
      <div className="ofc-card-head"><b><span className="ofc-head-ico" data-h="green"><Compass size={15} aria-hidden /></span>برنامهٔ پایه و دستورالعمل دفتر</b>
        {focus && <small className="ofc-hint" title="از زمان کار متمرکز مدیریتی ده روز کاری اخیر">کار متمرکز حفظ‌شده: <b>{pctFa(focus.pct)}</b></small>}</div>
      {s.work_days.includes(new Date(now).getDay()) && <PlanStrip blocks={s.day_blocks} now={now} />}
      <div className="ofc-routine">
        <div>
          <h4>ابتدای روز{h < 10 ? ' (اکنون)' : ''}</h4>
          <ul>
            <Row label="درخواست‌های تازهٔ بله و تلفن" n={newReq} />
            <Row label="تعارض‌ها و هم‌زمانی با مأموریت" n={conflicts} />
            <Row label="جلسات امروز بدون خلاصه و مستندات" n={noBrief} />
            <li><span>جلسات امروز</span><b>{numFa(todays.filter((m) => m.status !== 'cancelled').length)}</b></li>
          </ul>
        </div>
        <div>
          <h4>در طول روز</h4>
          <ul>
            <Row label="درخواست‌های منتظر تصمیم مجری" n={undecided} />
            <Row label="اقدامات عقب‌افتاده" n={late} />
          </ul>
        </div>
        <div>
          <h4>پایان روز{h >= 16 ? ' (اکنون)' : ''}</h4>
          <ul>
            <Row label="جلسات امروز بدون ثبت نتیجه" n={unclosed} />
            <li className={tomorrowCount ? 'is-clear' : 'is-due'}><span>برنامهٔ فردا</span><b>{tomorrowCount ? `${numFa(tomorrowCount)} جلسه` : 'خالی'}</b></li>
          </ul>
        </div>
      </div>
      {cover.rows.length > 0 ? (
        <div>
          <h4 className="ofc-sub-h">جلسات پایش پروژه‌ها در این ماه <small className="ofc-hint">(حداقل {numFa(cover.per)} جلسه برای هر پروژه؛ {numFa(cover.covered)} از {numFa(cover.rows.length)} پوشش داده شده)</small></h4>
          <div className="ofc-cover">{cover.rows.map((r) => (
            <div key={r.id}>
              <span>{r.name}{r.next ? <small className="ofc-hint"> · بعدی {dateFa(r.next.starts_at)}</small> : null}{r.late > 0 ? <small className="ofc-warn-t"> · در هفتهٔ چهارم</small> : null}</span>
              <Chip label={r.ok ? `${numFa(r.count)} جلسه` : cover.monthDay > 21 ? 'برگزار نشده' : 'برنامه‌ریزی نشده'} c={r.ok ? '#15803d' : cover.monthDay > 21 ? '#dc2626' : '#b45309'} />
            </div>
          ))}</div>
        </div>
      ) : <p className="ofc-hint">پروژه‌های فعال برای پایش ماهانه را در تنظیمات مشخص کنید.</p>}
      <small className="ofc-hint">پیشنهاد امروز: {today === dayKey(now) && h < 12 ? 'بازهٔ کار متمرکز را آزاد نگه دارید و ملاقات‌ها را در بازهٔ مخصوص هر گروه بگذارید.' : 'برنامهٔ اولیهٔ فردا را پیش از پایان روز تنظیم و برای مجری طرح بفرستید.'}</small>
    </section>
  )
}
