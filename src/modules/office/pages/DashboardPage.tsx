import { useMemo } from 'react'
import { AlertTriangle, CalendarClock, CalendarPlus, ClipboardList, Lock, PhoneIncoming, Plane, Printer } from 'lucide-react'
import { useOfficeStore } from '../store/useOfficeStore'
import { conflictPairs, dayKey, missionOn } from '../lib/schedule'
import { MEETING_STATUS, PRIORITY, URGENCY, dateFa, daysFromToday, numFa, spanFa, timeFa } from '../lib/labels'
import { printAgenda } from '../lib/officeExport'
import { Chip } from '../components/ui'

type Kind = 'request' | 'meeting' | 'item'
interface Attention { key: string; kind: Kind; id: string; tone: 'bad' | 'warn' | 'info'; title: string; sub: string }

/**
 * The office manager's and the executive's start page: today's plan, what needs attention now, the counts and quick actions.
 * Built for a phone first — one column, the plan before everything else.
 */
export function DashboardPage({ onOpen, onNew, onTab }: { onOpen: (k: Kind, id: string) => void; onNew: (k: Kind) => void; onTab: (t: 'requests' | 'meetings' | 'items') => void }) {
  const st = useOfficeStore()
  const boss = st.role === 'executive' || st.role === 'admin'
  const today = dayKey(Date.now())
  const mission = missionOn(st.missions, today)
  const now = Date.now()

  const todays = useMemo(() => st.meetings.filter((m) => m.status !== 'cancelled' && dayKey(new Date(m.starts_at)) === today).sort((a, b) => a.starts_at.localeCompare(b.starts_at)), [st.meetings, today])
  const next = todays.find((m) => new Date(m.ends_at).getTime() > now && m.status !== 'done')

  const attention = useMemo(() => {
    const out: Attention[] = []
    for (const r of st.requests) {
      if (r.status === 'new') out.push({ key: 'r' + r.id, kind: 'request', id: r.id, tone: r.urgency === 'urgent' ? 'bad' : 'info', title: `${r.requester_name}: ${r.subject}`, sub: `درخواست تازه — ${URGENCY[r.urgency].fa}` })
      else if (r.status === 'awaiting_decision') out.push({ key: 'r' + r.id, kind: 'request', id: r.id, tone: 'warn', title: `${r.requester_name}: ${r.subject}`, sub: boss ? 'منتظر تصمیم شما' : 'منتظر تصمیم مجری طرح' })
    }
    for (const m of st.meetings) {
      if (m.pending_change) out.push({ key: 'c' + m.id, kind: 'meeting', id: m.id, tone: 'warn', title: m.title, sub: `${m.pending_change.action === 'cancel' ? 'درخواست لغو' : 'درخواست جابه‌جایی'} — ${m.pending_change.reason}` })
      else if (m.status === 'pending' && new Date(m.starts_at).getTime() > now) out.push({ key: 'p' + m.id, kind: 'meeting', id: m.id, tone: 'info', title: m.title, sub: `${boss ? 'منتظر تأیید شما' : 'منتظر تأیید مجری'} — ${spanFa(m.starts_at, m.ends_at, m.all_day)}` })
      else if (m.status === 'confirmed' && new Date(m.ends_at).getTime() < now && new Date(m.ends_at).getTime() > now - 7 * 86400000) out.push({ key: 'd' + m.id, kind: 'meeting', id: m.id, tone: 'info', title: m.title, sub: 'برگزار شد؟ نتیجه را ثبت کنید' })
    }
    const future = st.meetings.filter((m) => new Date(m.starts_at).getTime() > now - 3600000 && new Date(m.starts_at).getTime() < now + 14 * 86400000)
    for (const p of conflictPairs(future, st.settings!.buffer_min)) out.push({ key: 'x' + p.a.id + p.b.id, kind: 'meeting', id: p.a.id, tone: p.hard ? 'bad' : 'warn', title: `${p.a.title} ↔ ${p.b.title}`, sub: `${p.hard ? 'تداخل زمانی' : 'فاصلهٔ کمتر از حاشیهٔ زمانی'} — ${dateFa(p.a.starts_at)}` })
    for (const m of future) {
      const mi = !m.free_in_mission && m.status !== 'cancelled' && !m.all_day ? missionOn(st.missions, dayKey(new Date(m.starts_at))) : null
      if (mi) out.push({ key: 'm' + m.id, kind: 'meeting', id: m.id, tone: 'bad', title: m.title, sub: `هم‌زمان با مأموریت ${mi.code}` })
    }
    for (const i of st.items) {
      if (!['open', 'in_progress', 'waiting'].includes(i.status) || !i.due_date) continue
      const d = daysFromToday(i.due_date)
      if (d < 0) out.push({ key: 'i' + i.id, kind: 'item', id: i.id, tone: 'bad', title: i.title, sub: `${numFa(-d)} روز از مهلت گذشته${i.owner_name ? ` — ${i.owner_name}` : ''}` })
      else if (d <= 2) out.push({ key: 'i' + i.id, kind: 'item', id: i.id, tone: 'warn', title: i.title, sub: d === 0 ? 'مهلت امروز' : `${numFa(d)} روز تا مهلت` })
    }
    const rank = { bad: 0, warn: 1, info: 2 }
    return out.sort((a, b) => rank[a.tone] - rank[b.tone])
  }, [st.requests, st.meetings, st.items, st.missions, st.settings, boss, now])

  const counts = {
    requests: st.requests.filter((r) => r.status === 'new' || r.status === 'awaiting_decision').length,
    week: st.meetings.filter((m) => (m.status === 'confirmed' || m.status === 'pending') && new Date(m.starts_at).getTime() >= now && new Date(m.starts_at).getTime() < now + 7 * 86400000).length,
    items: st.items.filter((i) => ['open', 'in_progress', 'waiting'].includes(i.status)).length,
    late: st.items.filter((i) => ['open', 'in_progress', 'waiting'].includes(i.status) && i.due_date && daysFromToday(i.due_date) < 0).length,
  }

  return (
    <div className="ofc-dash">
      <section className="ofc-card ofc-today">
        <div className="ofc-card-head">
          <b><CalendarClock size={16} aria-hidden /> برنامهٔ امروز — {dateFa(today)}</b>
          <button type="button" className="ofc-btn is-ghost" onClick={() => printAgenda(today, todays, mission ? `مأموریت ${mission.code}${mission.destination ? ' — ' + mission.destination : ''}` : '')}><Printer size={14} /> چاپ</button>
        </div>
        {mission && <p className="ofc-callout is-warn"><Plane size={14} aria-hidden /> مجری طرح امروز در مأموریت {mission.code}{mission.destination ? ` (${mission.destination})` : ''} است.</p>}
        {todays.length === 0 ? <p className="ofc-hint">امروز جلسه‌ای ثبت نشده است.</p> : (
          <ol className="ofc-agenda">
            {todays.map((m) => {
              const past = new Date(m.ends_at).getTime() < now, live = new Date(m.starts_at).getTime() <= now && !past
              return (
                <li key={m.id} className={`${past ? 'is-past' : ''} ${live ? 'is-live' : ''} ${m === next && !live ? 'is-next' : ''}`}>
                  <button type="button" onClick={() => onOpen('meeting', m.id)}>
                    <span className="ofc-agenda-t ofc-num">{m.all_day ? 'تمام روز' : <>{timeFa(m.starts_at)}<small>{timeFa(m.ends_at)}</small></>}</span>
                    <span className="ofc-agenda-b"><b>{m.confidential && <Lock size={11} aria-hidden />} {m.title}</b><small>{[m.location || (m.online_link ? 'برخط' : ''), m.participants].filter(Boolean).join(' — ')}</small></span>
                    <Chip label={live ? 'در حال برگزاری' : MEETING_STATUS[m.status].fa} c={live ? '#0ea5e9' : MEETING_STATUS[m.status].c} />
                  </button>
                </li>
              )
            })}
          </ol>
        )}
      </section>

      <section className="ofc-kpis" aria-label="خلاصه">
        <button type="button" className="ofc-kpi" style={{ ['--c' as string]: '#0ea5e9' }} onClick={() => onTab('requests')}><small>درخواست‌های باز</small><b>{numFa(counts.requests)}</b></button>
        <button type="button" className="ofc-kpi" style={{ ['--c' as string]: '#16a34a' }} onClick={() => onTab('meetings')}><small>جلسات ۷ روز آینده</small><b>{numFa(counts.week)}</b></button>
        <button type="button" className="ofc-kpi" style={{ ['--c' as string]: '#6366f1' }} onClick={() => onTab('items')}><small>امور باز</small><b>{numFa(counts.items)}</b></button>
        <button type="button" className="ofc-kpi" style={{ ['--c' as string]: counts.late ? '#ef4444' : '#64748b' }} onClick={() => onTab('items')}><small>مهلت گذشته</small><b>{numFa(counts.late)}</b></button>
      </section>

      <section className="ofc-quick" aria-label="کارهای سریع">
        <button type="button" className="ofc-q" onClick={() => onNew('request')}><PhoneIncoming size={18} aria-hidden /><span>ثبت تماس یا درخواست</span></button>
        <button type="button" className="ofc-q" onClick={() => onNew('meeting')}><CalendarPlus size={18} aria-hidden /><span>جلسهٔ تازه</span></button>
        <button type="button" className="ofc-q" onClick={() => onNew('item')}><ClipboardList size={18} aria-hidden /><span>مورد مهم تازه</span></button>
      </section>

      <section className="ofc-card">
        <div className="ofc-card-head"><b><AlertTriangle size={16} aria-hidden /> نیازمند توجه ({numFa(attention.length)})</b></div>
        {attention.length === 0 ? <p className="ofc-hint">موردی نیازمند توجه نیست.</p> : (
          <ul className="ofc-attn">
            {attention.slice(0, 30).map((a) => (
              <li key={a.key} className={`is-${a.tone}`}><button type="button" onClick={() => onOpen(a.kind, a.id)}><b>{a.title}</b><small>{a.sub}</small></button></li>
            ))}
          </ul>
        )}
        {attention.length > 30 && <p className="ofc-hint">و {numFa(attention.length - 30)} مورد دیگر در جدول‌ها.</p>}
      </section>

      {st.items.some((i) => i.priority === 'critical' && ['open', 'in_progress', 'waiting'].includes(i.status)) && (
        <section className="ofc-card">
          <div className="ofc-card-head"><b>امور بحرانی باز</b></div>
          <ul className="ofc-attn">{st.items.filter((i) => i.priority === 'critical' && ['open', 'in_progress', 'waiting'].includes(i.status)).map((i) => (
            <li key={i.id} className="is-bad"><button type="button" onClick={() => onOpen('item', i.id)}><b>{i.title}</b><small>{PRIORITY.critical.fa}{i.due_date ? ` — مهلت ${dateFa(i.due_date)}` : ''}</small></button></li>
          ))}</ul>
        </section>
      )}
    </div>
  )
}
