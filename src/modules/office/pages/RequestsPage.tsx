import { useMemo, useState } from 'react'
import { CalendarPlus, FileSpreadsheet, PhoneIncoming, Plus, Printer, SearchX } from 'lucide-react'
import { useOfficeStore, type OfcRequest } from '../store/useOfficeStore'
import { CHANNEL, REQUEST_STATUS, REQ_KIND, URGENCY, dateTimeFa, isMeetingKind, numFa } from '../lib/labels'
import { exportExcel, printTable } from '../lib/officeExport'
import { findConflicts } from '../lib/schedule'
import { useRemembered } from '../../../lib/navMemory'
import { Chip, EmptyArt } from '../components/ui'

/** still waiting on the office or the executive; everything else has been acted on */
const OPEN = new Set(['new', 'awaiting_decision'])
const DONE_STATUS = ['approved', 'rejected', 'referred', 'closed'] as const
type List = 'open' | 'done'
const URGENCY_RANK: Record<string, number> = { urgent: 0, high: 1, normal: 2 }
/** when it was acted on: closing time, else the last change (a decision is the last change of a decided request) */
const actedAt = (r: OfcRequest) => r.closed_at ?? r.updated_at

/**
 * «تماس‌ها و درخواست‌های ملاقات» in two lists: «در انتظار اقدام» (new, or a meeting proposed and waiting for the
 * executive), urgent first; and «اقدام‌شده» (accepted, rejected, referred or closed), most recently acted on first,
 * with what was done. A request moves to the second list by itself as soon as it is decided.
 */
export function RequestsPage({ onOpen, onAsk, onNew }: { onOpen: (id: string) => void; /** straight to «تعیین وقت» */ onAsk: (id: string) => void; onNew: () => void }) {
  const st = useOfficeStore()
  const [list, setList] = useRemembered<List>('ofc-req-list', 'open', (v) => v === 'open' || v === 'done')
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [channel, setChannel] = useState('')

  const counts = useMemo(() => ({
    open: st.requests.filter((r) => OPEN.has(r.status)).length,
    done: st.requests.filter((r) => !OPEN.has(r.status)).length,
  }), [st.requests])
  const meetingAt = useMemo(() => new Map(st.meetings.map((m) => [m.id, m])), [st.meetings])

  const rows = useMemo(() => {
    const s = q.trim()
    const out = st.requests.filter((r) => (list === 'open' ? OPEN.has(r.status) : !OPEN.has(r.status))
      && (list === 'open' || !status || r.status === status)
      && (!channel || r.channel === channel)
      && (!s || [r.code, r.requester_name, r.requester_org, r.requester_role, r.subject, r.details, r.requester_phone, r.decision_note].some((x) => x?.includes(s))))
    return list === 'open'
      ? out.sort((a, b) => (URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency]) || b.received_at.localeCompare(a.received_at))
      : out.sort((a, b) => actedAt(b).localeCompare(actedAt(a)))
  }, [st.requests, q, list, status, channel])

  /** the time asked for, and whether the executive is free then */
  const wanted = (r: OfcRequest) => {
    if (!isMeetingKind(r.kind)) return <span className="ofc-muted">—</span>
    if (r.meeting_id) return <small>وقت پیشنهاد شده</small>
    if (!r.proposed_at) return <span className="ofc-muted">تعیین نشده</span>
    const t = new Date(r.proposed_at).getTime()
    if (t < Date.now()) return <>{dateTimeFa(r.proposed_at)}<small className="ofc-warn-t">گذشته است</small></>
    const c = st.settings ? findConflicts({ starts_at: r.proposed_at, ends_at: new Date(t + r.duration_min * 60000).toISOString() }, st.meetings, st.missions, st.settings) : []
    const hard = c.find((x) => x.kind === 'overlap' || x.kind === 'mission')
    return <>{dateTimeFa(r.proposed_at)}{hard ? <small className="ofc-bad-t">تداخل: {hard.title}</small> : c.length ? <small className="ofc-warn-t">{c[0].kind === 'buffer' ? `نزدیک به ${c[0].title}` : c[0].title}</small> : <small className="ofc-ok-t">آزاد است</small>}</>
  }
  /** what was done, in a few words */
  const actionOf = (r: OfcRequest): string => {
    const m = r.meeting_id ? meetingAt.get(r.meeting_id) : undefined
    if (r.status === 'awaiting_decision') return m ? `وقت پیشنهادی ${dateTimeFa(m.starts_at)} · منتظر تأیید مجری` : 'منتظر تصمیم مجری'
    if (r.status === 'new') return 'هنوز اقدامی نشده'
    if (r.status === 'approved') return m ? `جلسه: ${dateTimeFa(m.starts_at)}` : r.kind === 'call_back' ? 'تماس پذیرفته شد' : 'پذیرفته شد'
    if (r.status === 'referred') return `ارجاع به ${r.referred_to ?? 'واحد مربوط'}`
    return r.decision_note ?? (r.status === 'rejected' ? 'رد شد' : 'بسته شد')
  }

  return (
    <section className="ofc-stack">
      <div className="ofc-toolbar">
        <div className="ofc-seg" role="tablist" aria-label="فهرست">
          <button type="button" role="tab" aria-selected={list === 'open'} className={list === 'open' ? 'is-on' : ''} onClick={() => setList('open')}>در انتظار اقدام ({numFa(counts.open)})</button>
          <button type="button" role="tab" aria-selected={list === 'done'} className={list === 'done' ? 'is-on' : ''} onClick={() => setList('done')}>اقدام‌شده ({numFa(counts.done)})</button>
        </div>
        <div className="ofc-row is-wrap ofc-toolbar-end">
          <button type="button" className="ofc-btn" onClick={() => void exportExcel('requests', rows)}><FileSpreadsheet size={15} /> اکسل</button>
          <button type="button" className="ofc-btn" onClick={() => printTable('requests', rows)}><Printer size={15} /> چاپ</button>
          <button type="button" className="ofc-btn is-primary" onClick={onNew}><Plus size={15} /> ثبت تماس / درخواست</button>
        </div>
      </div>
      <div className="ofc-toolbar">
        <input className="ofc-input ofc-search" type="search" placeholder="جستجو: نام، سازمان، موضوع، تلفن…" aria-label="جستجو" value={q} onChange={(e) => setQ(e.target.value)} />
        {list === 'done' && <select className="ofc-input" aria-label="نتیجه" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">همهٔ نتیجه‌ها</option>{DONE_STATUS.map((k) => <option key={k} value={k}>{REQUEST_STATUS[k].fa}</option>)}
        </select>}
        <select className="ofc-input" aria-label="کانال" value={channel} onChange={(e) => setChannel(e.target.value)}>
          <option value="">همهٔ کانال‌ها</option>{Object.entries(CHANNEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      {rows.length === 0 ? (
        list === 'open' && !q && !channel && st.requests.length > 0
          ? <div className="ofc-calm"><span><b>درخواستی در انتظار اقدام نیست</b><small>مواردی که پذیرفته، رد، ارجاع یا بسته شده‌اند در «اقدام‌شده» هستند.</small></span></div>
          : <div className="ofc-empty"><EmptyArt icon={st.requests.length ? SearchX : PhoneIncoming} /><b>{st.requests.length ? 'موردی با این فیلتر نیست' : 'هنوز تماس یا درخواستی ثبت نشده'}</b><p>هر تماس، درخواست ملاقات یا درخواست جلسه را همین‌جا ثبت کنید تا پیگیری و تصمیم آن گم نشود.</p>
              {!st.requests.length && <button type="button" className="ofc-btn is-primary" onClick={onNew}><Plus size={15} /> ثبت نخستین مورد</button>}</div>
      ) : (
        <div className="ofc-table-wrap">
          <table className="ofc-table">
            <thead><tr>
              <th>کد</th><th>درخواست‌کننده</th><th>موضوع</th><th className="ofc-hide-sm">نوع / کانال</th>
              <th className="ofc-hide-sm">{list === 'open' ? 'دریافت' : 'اقدام'}</th>
              {list === 'open' && <th className="ofc-hide-sm">روز و ساعت درخواستی</th>}
              {list === 'open' && <th>فوریت</th>}<th>وضعیت</th>{list === 'open' && <th className="ofc-hide-sm"><span className="ofc-sr">اقدام</span></th>}
            </tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} className={list === 'open' ? `is-u-${r.urgency}` : ''} tabIndex={0} onClick={() => onOpen(r.id)} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onOpen(r.id) }}>
                <td className="ofc-num">{r.code}</td>
                <td><b>{r.requester_name}</b><small>{[r.requester_role, r.requester_org].filter(Boolean).join(' · ')}</small></td>
                <td>{r.subject}{list === 'open' && r.status === 'awaiting_decision' && <small>{actionOf(r)}</small>}</td>
                <td className="ofc-hide-sm">{REQ_KIND[r.kind]}<small>{CHANNEL[r.channel]}</small></td>
                {list === 'open'
                  ? <td className="ofc-hide-sm ofc-num">{dateTimeFa(r.received_at)}</td>
                  : <td className="ofc-hide-sm">{actionOf(r)}<small className="ofc-num">{dateTimeFa(actedAt(r))}</small></td>}
                {list === 'open' && <td className="ofc-hide-sm ofc-num">{wanted(r)}</td>}
                {list === 'open' && <td><Chip label={URGENCY[r.urgency].fa} c={URGENCY[r.urgency].c} /></td>}
                <td><Chip label={REQUEST_STATUS[r.status].fa} c={REQUEST_STATUS[r.status].c} /></td>
                {list === 'open' && <td className="ofc-hide-sm ofc-req-act">{isMeetingKind(r.kind) && !r.meeting_id && <button type="button" className="ofc-btn is-sm is-ok" onClick={(e) => { e.stopPropagation(); onAsk(r.id) }}><CalendarPlus size={13} /> تعیین وقت</button>}</td>}
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </section>
  )
}
