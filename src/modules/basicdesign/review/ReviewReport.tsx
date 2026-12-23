import { useEffect, useMemo, useState } from 'react'
import { FileSpreadsheet, Loader2 } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { canonDiscipline } from '../../engineering/lib/disciplines'
import { fa } from '../../execution/components/common'
import { useEpcStore } from '../../execution/store/useEpcStore'
import { useMasterDataStore } from '../../masterdata/store/useMasterDataStore'
import { useBdStore } from '../useBdStore'
import { typeFa, typeOf } from './library'
import { KIND, type Kind } from './reviewCore'
import { reviewStats, type DocRow, type GroupBy, type ReviewRow, type StatComment } from './reviewStats'
import '../basicdesign.css'
import './review.css'
import { T, W, WT, isDetail, streamDocs } from '../words'

const COLS = 'id,project_id,doc_id,cycle_id,parent_id,side,status,sent_at,mandatory,priority,discipline,kind,topic,due_on,answered_at,closed_at,created_at'
const BY: [GroupBy, string][] = WT([['discipline', 'تخصص'], ['type', 'نوع مدرک'], ['kind', 'نوع نظر'], ['project', 'پروژه'], ['consultant', 'مشاور طراح']])
const READY: Record<DocRow['ready'], [string, string]> = WT({ approved: ['تأیید نهایی شده', '#16a34a'], ready: ['آمادهٔ ارسال یا تأیید', '#0d9488'], review: ['در بررسی کارفرما', '#0284c7'], blocked: ['متوقف به‌علت کامنت الزامی', '#dc2626'], none: ['ارسال نشده', '#94a3b8'] })
const d1 = (n: number | null) => (n == null ? '—' : fa(n, 1))

/** «بازبینی و کامنت‌ها» — how the review goes, for one project or all the projects the viewer sees */
export function ReviewReport({ projectId, today }: { projectId: string; today: string }) {
  const own = useBdStore((s) => s.comments), contract = useBdStore((s) => s.contract), openReview = useBdStore((s) => s.openReview), allDocs = useEpcStore(streamDocs), projects = useMasterDataStore((s) => s.projects)
  const [all, setAll] = useState(false), [by, setBy] = useState<GroupBy>('discipline'), [wide, setWide] = useState<{ cs: StatComment[]; who: Map<string, string> } | null>(null), [err, setErr] = useState('')
  useEffect(() => {
    if (!all || wide) return
    void (async () => {
      const cs: StatComment[] = []
      for (let from = 0; ; from += 1000) { const { data, error } = await supabase.from(T('ex_bd_comments')).select(COLS).order('created_at').order('id').range(from, from + 999); if (error) { setErr('اطلاعات پروژه‌های دیگر خوانده نشد.'); return } for (const r of data as any[]) cs.push({ id: r.id, projectId: r.project_id, docId: r.doc_id, cycleId: r.cycle_id, parentId: r.parent_id, side: r.side, status: r.status, sentAt: r.sent_at, mandatory: r.mandatory, priority: r.priority, discipline: r.discipline, kind: r.kind, topic: r.topic, dueOn: r.due_on, answeredAt: r.answered_at, closedAt: r.closed_at, createdAt: r.created_at, body: '' }); if (data.length < 1000) break } // eslint-disable-line @typescript-eslint/no-explicit-any
      const { data } = isDetail() ? { data: null } : await supabase.from('ex_bd_contracts').select('project_id,consultant')
      setWide({ cs, who: new Map(((data ?? []) as { project_id: string; consultant: string }[]).map((x) => [x.project_id, x.consultant])) })
    })()
  }, [all, wide])
  const s = useMemo(() => {
    const docs = allDocs.filter((d) => (all || d.projectId === projectId) && d.status !== 'superseded'), cs = all ? wide?.cs ?? [] : own.map((c) => ({ ...c, projectId }))
    return reviewStats(docs, cs, today, by, { project: (id) => projects.find((p) => p.id === id)?.officialName ?? '—', consultant: (id) => (all ? wide?.who.get(id) : contract?.consultant) || 'بدون قرارداد', discipline: (d, c) => canonDiscipline(c.discipline || d.discipline, d.docNo) })
  }, [all, wide, own, allDocs, projectId, today, by, projects, contract])
  const label = (k: string) => (by === 'type' ? typeFa(k) : by === 'kind' ? KIND[k as Kind]?.fa ?? k : k), t = s.total
  const watch = s.docs.filter((r) => r.ready !== 'none' && (r.open || r.answered || r.ready !== 'approved')).sort((a, b) => b.critical - a.critical || b.mandatoryOpen - a.mandatoryOpen || b.rounds - a.rounds)
  const excel = async () => {
    const { xlsxDownload } = await import('../../engineering/lib/reportOutput')
    await xlsxDownload(s.rows.map((r) => ({ [BY.find((x) => x[0] === by)![1]]: label(r.key), 'تعداد مدرک': r.docs, 'کل کامنت': r.total, 'الزامی': r.mandatory, 'توصیه‌ای': r.advisory, 'منتظر پاسخ': r.open, 'پاسخ داده': r.answered, 'بسته': r.done, 'تأخیر': r.late, 'بحرانی باز': r.critical, 'اصلاح تکراری': r.again, 'میانگین پاسخ (روز)': r.replyDays ?? '', 'میانگین بستن (روز)': r.closeDays ?? '', 'درصد رفع': r.doneRate == null ? '' : Math.round(r.doneRate * 100) })), 'بازبینی', `گزارش بازبینی مدارک ${today}.xlsx`)
  }
  const Row = ({ r, sum }: { r: ReviewRow; sum?: boolean }) => <tr className={sum ? 'g' : undefined}><td className="t">{sum ? 'جمع' : <bdi>{label(r.key)}</bdi>}</td>{[r.docs, r.total, r.mandatory, r.advisory, r.open, r.answered, r.done].map((n, i) => <td key={i} className="n">{fa(n)}</td>)}<td className="n" style={r.late ? { color: '#dc2626', fontWeight: 800 } : undefined}>{fa(r.late)}</td><td className="n">{fa(r.critical)}</td><td className="n">{fa(r.again)}</td><td className="n">{d1(r.replyDays)}</td><td className="n">{d1(r.closeDays)}</td><td className="n">{r.doneRate == null ? '—' : `${fa(Math.round(r.doneRate * 100))}٪`}</td></tr>
  return (
    <div className="im-card" style={{ padding: 16, display: 'grid', gap: 16 }}>
      <div className="rv-line"><h2 style={{ margin: 0, fontSize: 16, fontWeight: 900, flex: 1 }}>بازبینی و کامنت‌های مدارک</h2><label className="rv-check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> همهٔ پروژه‌های من</label><button type="button" className="im-btn im-btn-sm im-btn-ghost" disabled={!s.rows.length} onClick={() => void excel()}><FileSpreadsheet size={13} aria-hidden /> Excel</button></div>
      {err && <p className="ex-bad" role="alert" style={{ margin: 0 }}>{err}</p>}
      {all && !wide && !err ? <p role="status"><Loader2 size={15} className="animate-spin" style={{ display: 'inline' }} aria-hidden /> در حال خواندن همهٔ پروژه‌ها…</p> : <>
        <ul className="rv-meter rv-meter-w">{([[s.inReview, 'مدرک در بررسی'], [t.open, W('منتظر پاسخ مشاور')], [t.answered, W('منتظر بررسی کارفرما')], [t.done, 'بسته‌شده'], [t.late, 'مهلت گذشته', t.late > 0], [d1(t.replyDays), 'میانگین پاسخ (روز)'], [d1(t.closeDays), 'میانگین بستن (روز)'], [t.doneRate == null ? '—' : `${fa(Math.round(t.doneRate * 100))}٪`, 'رفع‌شده']] as [number | string, string, boolean?][]).map(([n, l, b]) => <li key={l} className={b ? 'is-bad' : undefined}><b>{typeof n === 'number' ? fa(n) : n}</b>{l}</li>)}</ul>
        <div><div className="rv-chips" style={{ marginBottom: 10 }}>{BY.filter(([k]) => k !== 'consultant' || !isDetail()).map(([k, l]) => <button key={k} type="button" aria-pressed={by === k} onClick={() => setBy(k)}>به تفکیک {l}</button>)}</div>
          <div className="fn-tbl-wrap" style={{ maxHeight: 'none' }}><table className="ex-lines bd-table"><thead><tr><th>{BY.find((x) => x[0] === by)![1]}</th>{['مدارک', 'کامنت', 'الزامی', 'توصیه‌ای', 'منتظر پاسخ', 'پاسخ داده', 'بسته', 'تأخیر', 'بحرانی', 'اصلاح تکراری', 'پاسخ (روز)', 'بستن (روز)', 'رفع'].map((h) => <th key={h} className="n">{h}</th>)}</tr></thead><tbody>{s.rows.map((r) => <Row key={r.key} r={r} />)}{!s.rows.length && <tr><td colSpan={14} style={{ textAlign: 'center', padding: 18 }}>{W('هنوز کامنتی برای مشاور ارسال نشده است.')}</td></tr>}{s.rows.length > 1 && <Row r={t} sum />}</tbody></table></div></div>
        <div><h3 style={{ margin: '0 0 8px', fontSize: 14 }}>آمادگی مدارک برای تأیید نهایی</h3>
          <div className="fn-tbl-wrap" style={{ maxHeight: 420 }}><table className="ex-lines bd-table"><thead><tr><th>شماره</th><th>عنوان</th><th>نوع</th><th className="n">دور بازبینی</th><th>Rev</th><th className="n">منتظر پاسخ</th><th className="n">پاسخ داده</th><th className="n">الزامی باز</th><th className="n">بحرانی</th><th>آمادگی</th></tr></thead><tbody>{watch.slice(0, 200).map((r) => { const last = [...r.doc.cycles].filter((c) => c.result !== 'withdrawn').sort((a, b) => b.seq - a.seq)[0]; return <tr key={r.doc.id}><td dir="ltr" className="fn-code">{last && r.doc.projectId === projectId ? <button type="button" className="rv-link" onClick={() => openReview({ cycleId: last.id })}>{r.doc.docNo}</button> : r.doc.docNo}</td><td className="t">{r.doc.title}</td><td>{typeFa(typeOf(r.doc.docNo, r.doc.title))}</td><td className="n">{fa(r.rounds)}</td><td dir="ltr">{r.rev}</td><td className="n">{fa(r.open)}</td><td className="n">{fa(r.answered)}</td><td className="n">{fa(r.mandatoryOpen)}</td><td className="n">{fa(r.critical)}</td><td><b style={{ color: READY[r.ready][1] }}>{READY[r.ready][0]}</b></td></tr> })}{!watch.length && <tr><td colSpan={10} style={{ textAlign: 'center', padding: 18 }}>مدرک بازی نیست.</td></tr>}</tbody></table></div></div>
        {s.repeated.length > 0 && <div><h3 style={{ margin: '0 0 8px', fontSize: 14 }}>ایرادهای تکرارشونده</h3><ul className="rv-repeat">{s.repeated.map((r) => <li key={r.topic}><b dir="auto">{r.topic}</b><span>{fa(r.n)} بار در {fa(r.docs.size)} مدرک · <bdi>{r.disc || KIND[r.kind].fa}</bdi></span></li>)}</ul></div>}
      </>}
    </div>)
}
