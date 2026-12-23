import { useMemo, useState } from 'react'
import { GitCompareArrows, MessageSquare, Plus, ScanEye, Send, Upload, X } from 'lucide-react'
import { canonDiscipline } from '../engineering/lib/disciplines'
import type { EngLens } from '../engineering/lib/roles'
import { fa } from '../execution/components/common'
import { needsAfd, PURPOSE_FA, RESULT_COLOR, type EngCycleResult, type EngDocRow } from '../execution/epcTypes'
import { jalaliText } from '../execution/lib/periods'
import { issuable, type BdComment } from './bdFlow'
import { typeFa, typeOf } from './review/library'
import { countOf } from './review/reviewCore'
import { workRows, type ListKey, type WorkRow } from './turnCore'
import { useBdStore } from './useBdStore'
import { useTurnRule } from './useTurns'
import './basicdesign.css'

type Row = Omit<WorkRow, 'list'> & { list: ListKey | 'afd' }
type Pill = Row['list'] | 'all'
const PILL_FA: Record<Pill, string> = { todo: 'تولیدنشده', employer: 'نزد کارفرما برای کامنت‌گذاری', designer: 'نزد مشاور برای رفع کامنت', afd: 'منتظر نسخهٔ AFD', all: 'همه' }
const STATE_FA: Partial<Record<EngCycleResult, string>> = { pending: 'در بررسی کارفرما', commented: 'کامنت‌دار', rejected: 'ردشده', approved_as_noted: 'تأیید با ملاحظات', approved: 'تأییدشده' }
const tehran = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Tehran' })
export const discOf = (d: EngDocRow) => canonDiscipline(d.discipline, d.docNo) || 'بدون رشته'

/**
 * The documents that wait for one of the two parties, one line each, the least time left first. A document ticked for
 * the next transmittal leaves the list and stands in the basket. `pick`: inside a new transmittal, only what can be sent.
 */
export function BdWorkList({ projectId, today, docs, lens = 'manager', onGo, pick = false }: { projectId: string; today: string; docs: EngDocRow[]; lens?: EngLens; onGo?: (tab: string) => void; pick?: boolean }) {
  const { lists, comments, contract, basket, setBasket, canWrite, openTransmittal, openReview } = useBdStore()
  const { days, lim, unit } = useTurnRule(projectId)
  const listed = lists.some((l) => l.status === 'approved')
  const rows = useMemo(() => {
    // the consultant could begin on a document from the first approved list it stood in
    const since = new Map<string, string>()
    for (const l of [...lists].sort((a, b) => a.rev - b.rev)) if (l.status === 'approved' && l.decidedAt) for (const x of l.items) if (!since.has(x.docId)) since.set(x.docId, tehran(l.decidedAt))
    const out: Row[] = workRows(docs, today, days, lim, (d) => since.get(d.id) ?? contract?.startOn ?? null)
    if (!pick) for (const d of docs) if (needsAfd(d)) { const n = d.actualApproved && d.actualApproved <= today ? days(d.actualApproved, today) : null; out.push({ doc: d, list: 'afd', cycle: [...d.cycles].filter((c) => c.result !== 'withdrawn').sort((a, b) => b.seq - a.seq)[0] ?? null, since: d.actualApproved, days: n, due: null, left: null }) }
    return out
  }, [docs, today, days, lim, lists, contract?.startOn, pick])
  const can = useMemo(() => new Set(canWrite && listed ? issuable(docs).map((d) => d.id) : []), [docs, canWrite, listed])
  const inBasket = useMemo(() => new Set(basket.filter((id) => can.has(id))), [basket, can])
  const roots = useMemo(() => { const m = new Map<string, BdComment[]>(); for (const c of comments) if (!c.parentId) { const g = m.get(c.docId); if (g) g.push(c); else m.set(c.docId, [c]) } return m }, [comments])

  const free = rows.filter((r) => !inBasket.has(r.doc.id) && (!pick || can.has(r.doc.id)))
  const count = (k: Pill) => free.filter((r) => k === 'all' || r.list === k)
  const pills: Pill[] = pick ? ['todo', 'designer', 'all'] : ['todo', 'employer', 'designer', ...(rows.some((r) => r.list === 'afd') ? ['afd' as const] : []), 'all']
  const [on, setOn] = useState<Pill>(() => (pick ? 'all' : lens === 'consultant' || lens === 'manager' ? 'employer' : rows.some((r) => r.list === 'designer') ? 'designer' : 'todo'))
  const [disc, setDisc] = useState(''), [type, setType] = useState(''), [q, setQ] = useState(''), [late, setLate] = useState(false)
  const here = count(on)
  const discs = [...new Set(rows.map((r) => discOf(r.doc)))].sort(), types = [...new Set(rows.map((r) => typeOf(r.doc.docNo, r.doc.title)))].sort()
  const qn = q.trim().toLowerCase()
  const shown = here.filter((r) => (!disc || discOf(r.doc) === disc) && (!type || typeOf(r.doc.docNo, r.doc.title) === type) && (!late || (r.left ?? 0) < 0) && (!qn || `${r.doc.docNo} ${r.doc.title}`.toLowerCase().includes(qn)))
  const tickable = shown.filter((r) => can.has(r.doc.id)), ticks = canWrite && (pick || on !== 'employer') && on !== 'afd'
  const add = (ids: string[]) => setBasket([...new Set([...basket.filter((id) => can.has(id)), ...ids])])
  const picked = docs.filter((d) => inBasket.has(d.id))
  const mode = (r: Row) => !!r.cycle?.filePath
  return (
    <section className="im-card bd-wl" aria-label={pick ? 'انتخاب مدارک' : 'مدارک در گردش'}>
      <div className="bd-wl-bar no-print">
        <div className="mt-pills" role="group" aria-label="فهرست">{pills.map((k) => { const rs = count(k), n = rs.filter((r) => (r.left ?? 0) < 0).length; return <button key={k} type="button" aria-pressed={on === k} className={`mt-pill${on === k ? ' on' : ''}`} {...(on !== k && k !== 'all' && !pick ? { 'data-rec': rs.map((r) => r.doc.id).join(' '), 'data-rec-open': '' } : {})} onClick={() => setOn(k)}>{PILL_FA[k]}<em>{fa(rs.length)}</em>{n > 0 && <i title="از مهلت گذشته">({fa(n)} دیرکرد)</i>}</button> })}</div>
        <div className="bd-wl-f">
          <select value={disc} onChange={(e) => setDisc(e.target.value)} aria-label="رشته"><option value="">همهٔ رشته‌ها</option>{discs.map((x) => <option key={x}>{x}</option>)}</select>
          <select value={type} onChange={(e) => setType(e.target.value)} aria-label="نوع مدرک"><option value="">همهٔ انواع مدرک</option>{types.map((x) => <option key={x} value={x}>{typeFa(x)}</option>)}</select>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="شماره یا عنوان" aria-label="جست‌وجوی مدرک" dir="auto" />
          <label className="bd-check"><input type="checkbox" checked={late} onChange={(e) => setLate(e.target.checked)} /> فقط دیرکردها</label>
        </div>
      </div>
      {!shown.length ? <p className="bd-wl-none">{here.length ? 'مدرکی با این فیلتر نیست.' : pick && inBasket.size ? 'همهٔ مدارک این فهرست انتخاب شده‌اند.' : 'مدرکی در این فهرست نیست.'}</p> : (
        <div className="bd-wl-wrap"><table className="bd-wl-t">
          <thead><tr>{ticks && <th className="k"><input type="checkbox" checked={false} disabled={!tickable.length} onChange={() => add(tickable.map((r) => r.doc.id))} aria-label="انتخاب همهٔ ردیف‌های نمایش‌داده‌شده" title="انتخاب همهٔ ردیف‌های نمایش‌داده‌شده" /></th>}<th>شماره</th><th className="w">عنوان</th><th title={`${unit} از آغاز نوبت`}>انتظار</th><th title={unit}>مهلت</th><th className="h">نوع</th><th className="h">رشته</th><th>Rev</th><th className="h">وضعیت</th><th>کامنت</th><th /></tr></thead>
          <tbody>{shown.map((r) => {
            const d = r.doc, c = r.cycle, k = countOf(roots.get(d.id) ?? [], today), open = k.live + k.answered + k.draft
            const go = c && mode(r) ? () => { const f = (roots.get(d.id) ?? []).find((x) => x.status === (r.list === 'employer' && k.answered ? 'answered' : 'open') || x.status === 'reopened'); openReview(f ? { cycleId: f.cycleId === c.id || r.list === 'employer' ? c.id : f.cycleId, commentId: f.id } : { cycleId: c.id }) } : null
            const older = c && mode(r) && d.cycles.some((x) => x.result !== 'withdrawn' && x.seq < c.seq && x.filePath)
            return (
              <tr key={`${r.list}${d.id}`} data-rec={d.id}>
                {ticks && <td className="k">{can.has(d.id) && <input type="checkbox" checked={false} onChange={() => add([d.id])} aria-label={`افزودن ${d.docNo} به ترانسمیتال`} />}</td>}
                <td className="code" dir="ltr" title={d.docNo}>{d.docNo}</td><td className="w" title={d.title}>{d.critical && <b className="crit" title="بحرانی">●</b>}{d.title}</td>
                <td title={r.since ? `از ${jalaliText(r.since)}` : undefined}>{r.days == null ? '—' : <><b>{fa(r.days)}</b> روز</>}</td>
                <td title={r.due ? `موعد ${jalaliText(r.due)}` : undefined}>{r.left == null ? <small>{r.list === 'afd' ? '—' : 'بی‌موعد'}</small> : <span className={`bd-left${r.left < 0 ? ' is-late' : r.left <= 3 ? ' is-near' : ''}`}>{r.left < 0 ? `${fa(-r.left)} روز دیرکرد` : r.left === 0 ? 'امروز' : `${fa(r.left)} روز مانده`}</span>}</td>
                <td className="h">{typeFa(typeOf(d.docNo, d.title))}</td><td className="h">{discOf(d)}</td>
                <td dir="ltr" title={c ? PURPOSE_FA[c.purpose] : undefined}>{c ? <><b>{c.rev}</b> <small>{c.purpose}</small></> : '—'}</td>
                <td className="h">{c ? <span className="bd-st" style={{ ['--c' as string]: RESULT_COLOR[c.result] }}>{r.list === 'afd' ? 'تأییدشده بدون AFD' : STATE_FA[c.result]}</span> : <span className="bd-st" style={{ ['--c' as string]: '#94a3b8' }}>ارسال نشده</span>}</td>
                <td>{open > 0 ? <button type="button" className={`cm${k.late ? ' is-late' : ''}`} disabled={!go} onClick={go ?? undefined} title={[k.live && `${fa(k.live)} منتظر پاسخ مشاور`, k.answered && `${fa(k.answered)} پاسخ منتظر بررسی کارفرما`, k.draft && `${fa(k.draft)} پیش‌نویس`, k.late && `${fa(k.late)} از مهلت گذشته`].filter(Boolean).join(' · ')}><MessageSquare size={12} aria-hidden />{fa(open)}</button> : k.done ? <span className="ok" title="همهٔ کامنت‌ها بسته شده‌اند">بسته</span> : '—'}</td>
                <td className="a">
                  {older && <button type="button" onClick={() => openReview({ cycleId: c!.id, compare: true })} title="مقایسه با ویرایش قبل" aria-label={`مقایسهٔ ${d.docNo} با ویرایش قبل`}><GitCompareArrows size={14} /></button>}
                  {go && <button type="button" onClick={() => openReview({ cycleId: c!.id })} title="باز کردن مدرک و کامنت‌ها" aria-label={`باز کردن ${d.docNo}`}><ScanEye size={14} /></button>}
                  {!pick && r.list === 'employer' && c?.transmittalId && <button type="button" onClick={() => { openTransmittal(c.transmittalId!); onGo?.('transmittals') }} title="باز کردن ترانسمیتال" aria-label={`ترانسمیتال ${d.docNo}`}><Send size={14} /></button>}
                  {r.list === 'afd' && <button type="button" onClick={() => onGo?.('register')} title="بارگذاری AFD در فهرست مدارک" aria-label={`بارگذاری AFD ${d.docNo}`}><Upload size={14} /></button>}
                  {pick && <button type="button" onClick={() => add([d.id])} title="افزودن به ترانسمیتال" aria-label={`افزودن ${d.docNo}`}><Plus size={14} /></button>}
                </td>
              </tr>) })}</tbody></table></div>)}
      {!pick && picked.length > 0 && <div className="bd-wl-basket" role="region" aria-label="مدارک انتخاب‌شده برای ترانسمیتال">
        <b>{fa(picked.length)} مدرک برای ترانسمیتال بعدی</b>
        <ul>{picked.map((d) => <li key={d.id} title={d.title}><span dir="ltr">{d.docNo}</span><button type="button" aria-label={`برگرداندن ${d.docNo} به فهرست`} onClick={() => setBasket(basket.filter((x) => x !== d.id))}><X size={12} /></button></li>)}</ul>
        <button type="button" className="im-btn im-btn-sm" onClick={() => setBasket([])}>برگرداندن همه</button>
        <button type="button" className="im-btn im-btn-primary im-btn-sm" onClick={() => { openTransmittal('new'); onGo?.('transmittals') }}><Send size={13} /> پیوست فایل و صدور</button>
      </div>}
      {!pick && <p className="bd-wl-note">مهلت بررسی کارفرما {fa(lim.employer)} و مهلت رفع کامنت مشاور {fa(lim.designer)} {unit} است؛ موعد مدارک تولیدنشده از تاریخ برنامه‌ای فهرست می‌آید. {canWrite && !listed ? 'انتخاب مدارک برای ترانسمیتال پس از تأیید فهرست مدارک ممکن می‌شود.' : ''}</p>}
    </section>
  )
}
