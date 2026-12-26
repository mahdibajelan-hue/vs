import { useEffect, useMemo, useState } from 'react'
import { useRemembered } from '../../../lib/navMemory'
import { useLeaveGuard } from '../../../lib/urlState'
import { ArrowRight, Check, CheckCircle2, CornerUpLeft, History, PenLine, Printer, RotateCcw, X } from 'lucide-react'
import { useMasterDataStore } from '../../masterdata/store/useMasterDataStore'
import { DecInput } from '../../material/components/control/DecInput'
import { useExecutionStore, type ReviewDecision } from '../store/useExecutionStore'
import { useExecutionModel, type ExecutionModel } from '../lib/useExecutionModel'
import { FORM_BY_KEY, ROWS_FORM } from '../lib/formCatalog'
import { cumulative } from '../lib/progress'
import { cumulativeMetrics } from '../lib/forms'
import { DataTable, KpiCard, fmtD, type Col } from '../../finance/components/fn'
import { LineStatusChip, ReportStatusChip, Empty, fa } from '../components/common'
import { SignaturesCard } from '../components/SignaturesCard'
import { useEpcStore as useEpcStoreSig } from '../store/useEpcStore'
import { PaperModal, type PaperCtx } from '../components/ReportPaper'
import type { Report } from '../types'
import { daysBetween } from '../lib/periods'
import { EmployerPanel } from '../components/epc/EmployerPanel'
import { VersionsCard } from '../components/epc/VersionsCard'
import { epcSettings } from '../lib/epcSettings'
import { ReviewSheet, type FixDraft } from '../components/ReviewSheet'
import { useAmendments, useFixStore, useReportFixes } from '../store/useFixStore'
import { useAuthStore } from '../../../store/useAuthStore'
import { byPath, fixItems } from '../lib/reviewFixes'

type Dec = { decision: 'approved' | 'rejected' | 'returned'; qty: number; note: string }

/** The supervision's inbox: every sent report, reviewed line by line — approve (even a smaller quantity), reject or send back, always with a written reason. */
export function ReviewPage({ projectId }: { projectId: string }) {
  const m = useExecutionModel(projectId)
  const orgs = useMasterDataStore((s) => s.organizations)
  const [open, setOpen] = useRemembered<string | null>('r@review', null, (v) => v === null || typeof v === 'string', 'r') // the open report is part of the address
  const focus = useExecutionStore((x) => x.focusReportId)
  useEffect(() => { if (focus) { setOpen(focus); useExecutionStore.getState().setFocus(null) } }, [focus])
  const [scope, setScope] = useState<'wait' | 'done'>('wait')
  const rows = useMemo(() => m.reports.filter((r) => (scope === 'wait' ? r.status === 'submitted' || r.status === 'partially_approved' : r.status === 'approved' || r.status === 'rejected' || r.status === 'returned')).sort((a, b) => (scope === 'wait' ? (a.submittedAt ?? '').localeCompare(b.submittedAt ?? '') : (b.reviewedAt ?? '').localeCompare(a.reviewedAt ?? ''))), [m.reports, scope])
  // bulk approval: only daily work reports whose pending lines raise no doubt (cumulative stays within the contract quantity) are offered
  const [sel, setSel] = useState<Set<string>>(() => new Set())
  const [bulkBusy, setBulkBusy] = useState(false)
  const ex0 = useExecutionStore()
  const clean = useMemo(() => {
    const ok = new Set<string>()
    for (const r of rows) {
      if (r.formKey !== 'work' && r.formKey !== ROWS_FORM) continue
      const ls = (m.linesByReport.get(r.id) ?? []).filter((l) => l.status === 'pending')
      if (!ls.length) continue
      const before = cumulative(m.workReports, m.workLines, { before: r.reportDate, excludeReportId: r.id, mode: 'approved' })
      const used = new Map<string, number>()
      let fine = true
      for (const l of ls) {
        const a = l.activityId ? m.actById.get(l.activityId) : undefined
        if (!a && l.detail.actionKey && l.qty > 0) continue // an action line has no base quantity to check; it is converted at the statement
        if (!a || !(l.qty > 0)) { fine = false; break }
        const tot = (before.get(a.id) ?? 0) + (used.get(a.id) ?? 0) + l.qty; used.set(a.id, (used.get(a.id) ?? 0) + l.qty)
        const base = m.baseOf(a, r.reportDate)
        if (base > 0 && tot > base * (1 + m.settings.overBasePct / 100) + 1e-9) { fine = false; break }
      }
      if (fine) ok.add(r.id)
    }
    return ok
  }, [rows, m])
  const bulkApprove = async () => {
    const ids = [...sel].filter((id) => clean.has(id))
    if (!ids.length || !window.confirm(`${fa(ids.length)} گزارش بدون مغایرت به‌صورت کامل تأیید شود؟ (ردیف‌ها با مقدار ثبت‌شده تأیید می‌شوند)`)) return
    setBulkBusy(true)
    let done = 0
    for (const id of ids) { if (await ex0.decideWhole(id, 'approved', '')) done += 1; else break }
    setBulkBusy(false); setSel(new Set())
    if (done < ids.length) window.alert(`${fa(done)} از ${fa(ids.length)} گزارش تأیید شد؛ در ادامه خطا رخ داد (پیام بالا).`)
  }
  if (open) return <ReviewPanel reportId={open} model={m} onClose={() => setOpen(null)} />
  const orgName = (id: string | null) => orgs.find((o) => o.id === id)?.name ?? '—'
  const canBulk = scope === 'wait' && ex0.can(projectId, 'review')
  const cols: Col<Report>[] = [
    ...(canBulk ? [{ key: 'sel', label: '', render: (r: Report) => (clean.has(r.id) ? <input type="checkbox" checked={sel.has(r.id)} onClick={(e) => e.stopPropagation()} onChange={(e) => setSel((x) => { const n = new Set(x); if (e.target.checked) n.add(r.id); else n.delete(r.id); return n })} aria-label={`انتخاب ${r.reportNo}`} /> : <span className="sub" title="ردیفی از این گزارش نیازمند بررسی دقیق است">بررسی دقیق</span>) } as Col<Report>] : []),
    { key: 'n', label: 'شماره', render: (r) => <span className="strong fn-code">{r.reportNo}</span> },
    { key: 'f', label: 'فرم', render: (r) => (r.formKey === 'work' ? 'وضعیت کارگاه' : FORM_BY_KEY[r.formKey]?.title ?? r.formKey) },
    { key: 'd', label: 'تاریخ گزارش', render: (r) => fmtD(r.reportDate), sort: (r) => r.reportDate },
    { key: 'c', label: 'پیمانکار', render: (r) => orgName(r.contractorOrgId) },
    { key: 'fr', label: 'جبهه', render: (r) => r.front || '—' },
    { key: 'p', label: 'ردیف‌های باقی‌مانده', num: true, render: (r) => { const ls = m.linesByReport.get(r.id) ?? []; return `${fa(ls.filter((l) => l.status === 'pending').length)} از ${fa(ls.length)}` } },
    { key: 'sent', label: 'ارسال', render: (r) => fmtD((r.submittedAt ?? '').slice(0, 10)), sort: (r) => r.submittedAt ?? '' },
    ...(scope === 'wait' ? [{ key: 'age', label: 'در انتظار', num: true, sort: (r: Report) => r.submittedAt ?? '', render: (r: Report) => { const d = r.submittedAt ? daysBetween(r.submittedAt.slice(0, 10), m.today) : 0; const late = d > (m.settings.reviewDays ?? 2); return <span className={late ? 'ex-bad' : undefined} title={late ? `بیش از مهلت بررسی (${fa(m.settings.reviewDays ?? 2)} روز)` : undefined}>{fa(d)} روز{late ? ' — دیرکرد' : ''}</span> } } as Col<Report>] : []),
    { key: 's', label: 'وضعیت', render: (r) => <ReportStatusChip status={r.status} /> },
  ]
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div className="fn-kpis">
        <KpiCard i={0} label="در انتظار بررسی" value={fa(m.reports.filter((r) => r.status === 'submitted').length)} tone={m.reports.some((r) => r.status === 'submitted') ? 'warn' : 'good'} sub={(() => { const late = m.reports.filter((r) => (r.status === 'submitted' || r.status === 'partially_approved') && r.submittedAt && daysBetween(r.submittedAt.slice(0, 10), m.today) > (m.settings.reviewDays ?? 2)).length; return late ? `${fa(late)} گزارش بیش از مهلت ${fa(m.settings.reviewDays ?? 2)} روزه` : `مهلت بررسی ${fa(m.settings.reviewDays ?? 2)} روز` })()} />
        <KpiCard i={1} label="تأیید جزئی" value={fa(m.reports.filter((r) => r.status === 'partially_approved').length)} />
        <KpiCard i={2} label="برگشت‌خورده" value={fa(m.reports.filter((r) => r.status === 'returned').length)} />
        <KpiCard i={3} label="تأییدشده" value={fa(m.reports.filter((r) => r.status === 'approved').length)} tone="good" />
      </div>
      <div className="mt-filters no-print">
        <div className="mt-pills"><button className={`mt-pill${scope === 'wait' ? ' on' : ''}`} onClick={() => setScope('wait')}>در انتظار بررسی</button><button className={`mt-pill${scope === 'done' ? ' on' : ''}`} onClick={() => setScope('done')}>بررسی‌شده</button></div>
        <p className="im-helper" style={{ margin: 0, marginInlineStart: 'auto' }}>تأیید کارکرد روزانه به‌معنای تأیید نهایی کیفیت یا صورت‌وضعیت مالی نیست؛ مبنای گزارش‌های پیشرفت است.</p>
      </div>
      {canBulk && clean.size > 0 && (
        <div className="im-card no-print" style={{ padding: '8px 14px', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span><b>{fa(clean.size)}</b> گزارش بدون مغایرت (مقدار مثبت و در محدودهٔ مقدار پیمان) را می‌شود یکجا تأیید کرد؛ بقیه باید ردیف‌به‌ردیف بررسی شوند.</span>
          <span style={{ marginInlineStart: 'auto', display: 'inline-flex', gap: 6 }}>
            <button className="im-btn im-btn-sm" onClick={() => setSel(sel.size === clean.size ? new Set() : new Set(clean))}>{sel.size === clean.size ? 'برداشتن انتخاب' : 'انتخاب همهٔ بدون مغایرت'}</button>
            <button className="im-btn im-btn-primary im-btn-sm" disabled={bulkBusy || sel.size === 0} onClick={() => void bulkApprove()}><Check size={13} /> {bulkBusy ? 'در حال تأیید…' : `تأیید گروهی (${fa(sel.size)})`}</button>
          </span>
        </div>
      )}
      {rows.length === 0 ? <Empty>{scope === 'wait' ? 'گزارشی در انتظار بررسی نیست.' : 'هنوز گزارشی بررسی نشده است.'}</Empty> : <DataTable cols={cols} rows={rows} rowKey={(r) => r.id} onRow={(r) => setOpen(r.id)} />}
    </div>
  )
}

/** after corrections are recorded: the form goes round its signature chain again, from the contractor */
/** after corrections are recorded (070): in the review every signature stays; only an amendment of a finally approved
 *  report takes them all off and the form goes round its signature chain again, from the contractor */
const fixedMsg = (n: number, amend: boolean) => amend
  ? `${fa(n)} اصلاح در اصلاحیه ثبت شد. همهٔ امضاهای نسخهٔ قبلی پاک شد (در سابقه می‌ماند) و گردش امضا از ابتدا شروع می‌شود: اول پیمانکار، سپس نظارت به ترتیب؛ امضای آخر شما اصلاحیه را ثبت می‌کند.`
  : `${fa(n)} اصلاح ثبت شد؛ امضاهای قبلی سر جایشان می‌ماند. اکنون امضا کنید — امضای سرپرست دستگاه نظارت، تأیید نهایی با اعداد اصلاح‌شده است.`

function ReviewPanel({ reportId, model: m, onClose }: { reportId: string; model: ExecutionModel; onClose: () => void }) {
  const ex = useExecutionStore()
  const orgs = useMasterDataStore((s) => s.organizations)
  const project = useMasterDataStore((s) => s.projects.find((p) => p.id === m.projectId))
  const r = m.reports.find((x) => x.id === reportId)
  const [dec, setDec] = useState<Record<string, Dec>>({})
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [paper, setPaper] = useState(false)
  const actions = useEpcStoreSig((x) => x.workActions)
  // the supervision's decision on the whole report: accept as sent · correct figures, then sign · return to the contractor
  const [mode, setMode] = useState<'' | 'accept' | 'fix' | 'return'>('')
  const [draft, setDraft] = useState<FixDraft>({})
  const [fixNote, setFixNote] = useState('')
  const [retNote, setRetNote] = useState('')
  const [msg, setMsg] = useState('')
  const fixList = useReportFixes(reportId)
  const fixes = useMemo(() => byPath(fixList), [fixList])
  const amends = useAmendments(reportId)
  const me = useAuthStore((x) => x.session?.user.id), isAdmin = useAuthStore((x) => Boolean(x.profile?.isAdmin))
  const [amReason, setAmReason] = useState(''), [amOpenForm, setAmOpenForm] = useState(false)
  // typed corrections not yet recorded: the browser's back button and a refresh ask first (they would be lost)
  useLeaveGuard(Object.keys(draft).length > 0, 'اصلاحاتی که وارد کرده‌اید هنوز ثبت نشده و با خروج از این صفحه از بین می‌رود. خارج شوید؟')
  if (!r) return null
  const epc = epcSettings(m.settings as unknown as Record<string, unknown>)
  const empOn = epc.employerStep !== 'off'
  const form = r.formKey === 'work' ? null : FORM_BY_KEY[r.formKey] ?? null
  /** its lines are cells of a paper form; otherwise they are quantities of price-list rows */
  const cellForm = form && form.key !== ROWS_FORM ? form : null
  const lines = m.linesByReport.get(reportId) ?? []
  // approved with the head of supervision's final signature: final for good (the server refuses any change, 062) — only an amendment (067) by the head reopens it
  const slots = useEpcStoreSig((x) => x.signSlots), sigs = useEpcStoreSig((x) => x.signatures)
  const finalSlot = slots.filter((x) => x.projectId === m.projectId && x.formKey === r.formKey && x.active && x.required && x.party !== 'contractor').sort((a, b) => b.sort - a.sort)[0]
  const finalKey = finalSlot?.slotKey
  const isHead = isAdmin || (!!finalSlot && finalSlot.userId === me)
  const openAm = amends.find((a) => a.status === 'open')
  const sentState = r.status === 'submitted' || r.status === 'partially_approved'
  const canReview = sentState && (openAm ? isHead : ex.can(m.projectId, 'review'))
  const finalSigned = r.status === 'approved' && !!finalKey && sigs.some((g) => g.reportId === reportId && g.slotKey === finalKey)
  const canReopen = !finalSigned && ex.can(m.projectId, 'reopen') && (r.status === 'approved' || r.status === 'partially_approved' || r.status === 'rejected')
  const before = cumulative(m.workReports, m.workLines, { before: r.reportDate, excludeReportId: reportId, mode: 'approved' })
  const set = (id: string, p: Partial<Dec>, q: number) => setDec((d) => { const base: Dec = { decision: 'approved', qty: q, note: '' }; return { ...d, [id]: Object.assign(base, d[id], p) } })
  const pending = lines.filter((l) => l.status === 'pending')
  const decided = Object.entries(dec)
  // approving less than reported is a decision on the contractor's quantity: like a return or a rejection it needs a written reason
  const qtyOf = (id: string) => lines.find((l) => l.id === id)?.qty ?? 0
  const cut = (id: string, d: Dec) => d.decision === 'approved' && d.qty < qtyOf(id) - 1e-9
  const needNote = decided.some(([id, d]) => (d.decision !== 'approved' || cut(id, d)) && !d.note.trim())
  const approveAll = () => setDec((d) => { const x = { ...d }; for (const l of pending) if (!x[l.id]) x[l.id] = { decision: 'approved', qty: l.qty, note: '' }; return x })
  const submit = async () => {
    setBusy(true)
    const ds: ReviewDecision[] = decided.map(([lineId, d]) => ({ lineId, decision: d.decision, qty: d.qty, note: d.note }))
    const ok = await ex.reviewReport(reportId, ds, note)
    setBusy(false)
    if (ok) onClose()
  }
  const supSlots = slots.filter((x) => x.projectId === m.projectId && x.formKey === r.formKey && x.active && x.required && x.party !== 'contractor').sort((a, b) => a.sort - b.sort)
  const resOf = m.resources.filter((x) => x.reportId === reportId), stopOf = m.stoppages.filter((x) => x.reportId === reportId)
  // the figure the report holds now at a path (after earlier corrections)
  const currentAt = (path: string): unknown => {
    const a = path.split(':')
    if (a[0] === 'data') return r.data[a[1]]
    if (a[0] === 'res') { const x = resOf.find((y) => y.id === a[1]); const f = Object.entries({ total_qty: 'totalQty', active_qty: 'activeQty', idle_qty: 'idleQty', leave_qty: 'leaveQty', stopped_qty: 'stoppedQty', native_qty: 'nativeQty', nonnative_qty: 'nonnativeQty', repair_qty: 'repairQty', hours: 'hours' }).find(([k]) => k === a[2])?.[1]; return x && f ? (x as unknown as Record<string, unknown>)[f] : undefined }
    if (a[0] === 'stop') return stopOf.find((y) => y.id === a[1])?.hours
    const l = lines.find((y) => y.id === a[1]); if (!l) return undefined
    return a[2] === 'qty' ? l.qty : l.detail[a[3]]
  }
  const pendingFix = fixItems(draft, currentAt, fixes)
  const saveFixes = async () => {
    setBusy(true)
    const err = await useFixStore.getState().save(reportId, pendingFix.map((x) => ({ ...x, note: fixNote.trim() })))
    setBusy(false)
    if (!err) { setDraft({}); setMode('accept'); setMsg(fixedMsg(pendingFix.length, !!openAm)); void useEpcStoreSig.getState().loadSignatures(reportId); document.getElementById('ex-review-signs')?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }
    else setMsg(err)
  }
  const canAmend = !finalSigned && ex.can(m.projectId, 'reopen') && !cellForm && (r.status === 'approved' || r.status === 'partially_approved')
  const amend = async (lineId: string, cur: number, max: number) => {
    const v = window.prompt(`مقدار تأییدشدهٔ جدید (۰ تا ${fa(max, 3)}):`, String(cur)); if (v == null) return
    const q = Number(v.replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٬,]/g, ''))
    if (!Number.isFinite(q) || q < 0 || q > max) { window.alert('مقدار نامعتبر است.'); return }
    const why = window.prompt('علت اصلاح (الزامی؛ در سابقهٔ گزارش ثبت می‌شود):'); if (!why?.trim()) return
    await ex.amendLine(r.id, lineId, q, why.trim())
  }
  const openAmend = async () => { setBusy(true); const err = await useFixStore.getState().openAmend(reportId, amReason.trim()); setBusy(false); if (!err) { setAmOpenForm(false); setAmReason(''); setMode('fix'); setMsg('اصلاحیه باز شد. مقادیر را اصلاح و «ثبت اصلاحات» را بزنید، سپس با امضای تأیید نهایی، اصلاحیه ثبت می‌شود.') } else setMsg(err) }
  const cancelAmend = async () => { const why = window.prompt('علت لغو اصلاحیه (اختیاری):'); if (why === null) return; setBusy(true); const err = await useFixStore.getState().cancelAmend(reportId, why.trim()); setBusy(false); if (!err) { setMode(''); setDraft({}); setMsg('اصلاحیه لغو شد و گزارش به همان صورت تأییدشدهٔ قبلی برگشت.') } else setMsg(err) }
  const reopen = async () => { const why = window.prompt('علت بازگشایی گزارش تأییدشده (الزامی):'); if (why?.trim() && (await ex.reopenReport(reportId, why.trim()))) onClose() }
  const orgName = orgs.find((o) => o.id === r.contractorOrgId)?.name ?? '—'
  const hist = m.history.filter((h) => h.reportId === reportId)
  const paperCtx = (): PaperCtx => ({ signatures: useEpcStoreSig.getState().signatures.filter((g) => g.reportId === reportId), projectName: project?.officialName ?? '', orgName, people: ex.people, report: r, form, lines, resources: m.resources.filter((x) => x.reportId === reportId), stoppages: m.stoppages.filter((x) => x.reportId === reportId), acts: m.actById, prev: before, baseOf: (a) => m.baseOf(a, r.reportDate), metrics: form ? cumulativeMetrics(form, r, lines, m.reports, m.lines) : undefined })
  // action fields are stored under generated keys: show the label the project gave them
  const fieldLabel = (actionKey: string, k: string) => actions.find((a) => a.projectId === m.projectId && a.key === actionKey)?.fields.find((f) => f.key === k)?.label ?? k
  const detailText = (l: (typeof lines)[number]) => (cellForm ? cellForm.columns.slice(0, 5).map((c) => { const v = l.detail[c.key]; const o = c.options?.find((x) => x.value === String(v)); return v == null || v === '' ? '' : `${c.label}: ${o ? o.label : String(v)}` }).filter(Boolean).join(' · ') : '')
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div className="mt-filters no-print">
        <button className="im-btn im-btn-sm" onClick={() => { if (!pendingFix.length || window.confirm(`${fa(pendingFix.length)} اصلاح هنوز ثبت نشده و با خروج از بین می‌رود. خارج شوید؟`)) onClose() }}><ArrowRight size={14} /> بازگشت به کارتابل</button>
        <b style={{ fontSize: 15 }}>{form ? form.title : 'گزارش وضعیت کارگاه'} · <span className="fn-code">{r.reportNo}</span></b>
        <ReportStatusChip status={r.status} />
        <span style={{ marginInlineStart: 'auto', display: 'inline-flex', gap: 6 }}>
          <button className="im-btn im-btn-sm" onClick={() => setPaper(true)}><Printer size={13} /> چاپ</button>
          {canReopen && <button className="im-btn im-btn-sm" onClick={() => void reopen()}><RotateCcw size={13} /> بازگشایی</button>}
        </span>
      </div>
      <div className="im-card" style={{ padding: '10px 14px', display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 13 }}>
        <span>تاریخ: <b>{fmtD(r.reportDate)}</b></span><span>پیمانکار: <b>{orgName}</b></span><span>جبهه: <b>{r.front || '—'}</b></span><span>ارسال‌کننده: <b>{ex.people.get(r.submittedBy ?? '') ?? '—'}</b></span><span>ارسال: <b>{fmtD((r.submittedAt ?? '').slice(0, 10))}</b></span>
      </div>
      {amends.some((a) => a.status !== 'cancelled') && (
        <div className="im-card ex-amends">
          <b>اصلاحیه‌ها</b>
          <ul>{amends.filter((a) => a.status !== 'cancelled').map((a) => <li key={a.id} className={a.status}><span className="ex-am-no">اصلاحیهٔ {fa(a.no)}</span><span>{a.reason}</span><small>{a.openedByName} · {fmtD(a.openedAt.slice(0, 10))} · {a.status === 'open' ? 'در جریان' : 'ثبت و تأیید شده'}</small></li>)}</ul>
        </div>
      )}
      {finalSigned && isHead && !openAm && (
        <section className="im-card ex-dec ex-dec-am no-print" aria-label="ثبت اصلاحیه">
          <h3>ثبت اصلاحیه</h3>
          <p className="ex-dec-note" style={{ margin: 0 }}>این گزارش با امضای سرپرست دستگاه نظارت تأیید نهایی شده و قفل است. برای اصلاح، اصلاحیه ثبت کنید: مقدار قبلی خط‌خورده می‌ماند، مقدار جدید قرمز نمایش داده می‌شود و با امضای دوبارهٔ شما اصلاحیه ثبت و گزارش دوباره قفل می‌شود. سابقهٔ کامل می‌ماند.</p>
          {!amOpenForm ? <button className="im-btn im-btn-primary" style={{ justifySelf: 'start' }} onClick={() => setAmOpenForm(true)}><PenLine size={14} /> ثبت اصلاحیه</button> : (
            <div className="ex-dec-note">
              <label>علت اصلاحیه (الزامی؛ روی برگهٔ چاپی و در سابقه می‌آید)<textarea rows={2} value={amReason} onChange={(e) => setAmReason(e.target.value)} dir="auto" /></label>
              <span style={{ display: 'flex', gap: 8 }}><button className="im-btn im-btn-primary" disabled={busy || !amReason.trim()} onClick={() => void openAmend()}>باز کردن اصلاحیه</button><button className="im-btn" onClick={() => setAmOpenForm(false)}>انصراف</button></span>
            </div>
          )}
          {msg && <p className="ex-dec-msg" role="status">{msg}</p>}
        </section>
      )}
      {openAm && !isHead && <div className="im-card" style={{ padding: '10px 14px', borderInlineStart: '3px solid #d97706' }}><b>اصلاحیهٔ {fa(openAm.no)} در جریان است.</b> فقط سرپرست دستگاه نظارت آن را اصلاح و ثبت می‌کند.</div>}
      {canReview && !finalSigned && (
        <section className={`im-card ex-dec no-print${openAm ? ' ex-dec-am' : ''}`} aria-label="تصمیم دستگاه نظارت">
          <h3>{openAm ? `اصلاحیهٔ ${fa(openAm.no)} — ${openAm.reason}` : 'تصمیم دستگاه نظارت'}</h3>
          {openAm && <p className="ex-dec-note" style={{ margin: 0 }}>مقادیر را در «اصلاح مقادیر» تغییر دهید و ثبت کنید؛ گزارش مثل یک فرم تازه دوباره به امضای پیمانکار و سپس نظارت می‌رسد و امضای «تأیید نهایی» شما در پایان، اصلاحیه را ثبت و گزارش را دوباره قفل می‌کند. با لغو اصلاحیه، اعداد و همهٔ امضاهای قبلی برمی‌گردد. <button className="im-btn im-btn-sm im-btn-danger" disabled={busy} onClick={() => void cancelAmend()}>لغو اصلاحیه</button></p>}
          <div className="ex-dec-opts" role="radiogroup" aria-label="تصمیم">
            <button type="button" role="radio" aria-checked={mode === 'accept'} className={`ex-dec-opt ok${mode === 'accept' ? ' on' : ''}`} onClick={() => { setMode('accept'); setMsg('') }}><CheckCircle2 size={22} aria-hidden /><b>تأیید بدون تغییر</b><small>اعداد پیمانکار همان‌طور که ارسال شده پذیرفته و امضا می‌شود</small></button>
            <button type="button" role="radio" aria-checked={mode === 'fix'} className={`ex-dec-opt fix${mode === 'fix' ? ' on' : ''}`} onClick={() => { setMode('fix'); setMsg('') }}><PenLine size={22} aria-hidden /><b>اصلاح مقادیر و امضا</b><small>هر عددی که مغایرت دارد را اصلاح کنید؛ عدد پیمانکار خط‌خورده می‌ماند و عدد نظارت ملاک می‌شود</small></button>
            {!openAm && <button type="button" role="radio" aria-checked={mode === 'return'} className={`ex-dec-opt back${mode === 'return' ? ' on' : ''}`} onClick={() => { setMode('return'); setMsg('') }}><CornerUpLeft size={22} aria-hidden /><b>برگشت به پیمانکار</b><small>گزارش قابل بررسی نیست؛ پیمانکار آن را اصلاح و دوباره امضا و ارسال می‌کند</small></button>}
          </div>
          {mode === 'accept' && (supSlots.length > 0
            ? <p className="ex-dec-note">برای تأیید، امضای خود را در کادر «امضاها» (پایین همین صفحه) بزنید. ترتیب: {supSlots.map((x) => x.label).join(' ← ')}؛ امضای آخر، تأیید نهایی و قفل گزارش است.{fixList.length > 0 && ' اصلاحاتی که قبلاً ثبت شده، در گزارش می‌ماند.'}</p>
            : <div className="ex-dec-note">امضای نظارت برای این فرم در «تنظیمات ← نقش‌های امضا» تعریف نشده است. <button className="im-btn im-btn-primary im-btn-sm" disabled={busy} onClick={async () => { setBusy(true); const ok = await ex.decideWhole(reportId, 'approved', ''); setBusy(false); if (ok) onClose() }}><Check size={13} /> تأیید گزارش</button></div>)}
          {mode === 'fix' && (
            <div className="ex-dec-note">
              <span>عدد جدید را در خانه‌های جدول زیر بنویسید؛ خانه‌های اصلاح‌شده رنگی می‌شوند و عدد پیمانکار خط‌خورده کنارشان می‌ماند. برای پس گرفتن اصلاح، همان عدد پیمانکار را بنویسید.</span>
              <label>علت / توضیح اصلاح<input value={fixNote} onChange={(e) => setFixNote(e.target.value)} dir="auto" placeholder="مثلاً: بر اساس بازدید میدانی ساعت ۱۰" /></label>
              <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <button className="im-btn im-btn-primary" disabled={busy || pendingFix.length === 0} onClick={() => void saveFixes()}><PenLine size={14} /> ثبت اصلاحات ({fa(pendingFix.length)})</button>
                {Object.keys(draft).length > 0 && <button className="im-btn im-btn-sm" onClick={() => setDraft({})}>پاک کردن تغییرات ثبت‌نشده</button>}
                <small className="ex-warn">{openAm ? 'ثبت اصلاحات در اصلاحیه، همهٔ امضاها (پیمانکار و نظارت) را پاک می‌کند و گزارش از ابتدا دوباره به امضا می‌رسد.' : 'امضاهای پیمانکار و ناظران سر جایشان می‌ماند؛ عدد پیمانکار خط‌خورده کنار عدد اصلاحی نظارت ثبت می‌شود.'}</small>
              </span>
            </div>
          )}
          {mode === 'return' && (
            <div className="ex-dec-note">
              <label>علت برگشت (الزامی؛ برای پیمانکار نمایش داده می‌شود)<textarea rows={2} value={retNote} onChange={(e) => setRetNote(e.target.value)} dir="auto" /></label>
              {fixList.length > 0 && <small className="ex-warn">با برگشت، اصلاحات ثبت‌شدهٔ نظارت کنار گذاشته می‌شود و اعداد خود پیمانکار برمی‌گردد (در سابقه می‌ماند).</small>}
              <button className="im-btn im-btn-danger" disabled={busy || !retNote.trim()} onClick={async () => { setBusy(true); const ok = await ex.decideWhole(reportId, 'returned', retNote.trim()); setBusy(false); if (ok) { void useFixStore.getState().load(reportId); onClose() } }}><CornerUpLeft size={14} /> برگشت به پیمانکار</button>
            </div>
          )}
          {msg && <p className="ex-dec-msg" role="status">{msg}</p>}
        </section>
      )}
      {fixList.length > 0 && <p className="im-helper no-print" style={{ margin: 0 }}><span className="ex-fixmark"><s>۱۲</s><b>۱۰</b></span> = عدد پیمانکار (خط‌خورده) و عدد اصلاحی دستگاه نظارت (قرمز). {fa(fixList.length)} مقدار اصلاح شده است.</p>}
      <ReviewSheet report={r} form={form} lines={lines} resources={m.resources.filter((x) => x.reportId === reportId)} stoppages={m.stoppages.filter((x) => x.reportId === reportId)} acts={m.actById} fixes={fixes} editing={mode === 'fix' && canReview && !finalSigned} draft={draft} onDraft={(path, value, label) => setDraft((d) => ({ ...d, [path]: { value, label } }))} />
      <div id="ex-review-signs">{pendingFix.length > 0 && <p className="ex-dec-msg no-print" style={{ background: 'rgba(217,119,6,.12)' }}>{fa(pendingFix.length)} اصلاح هنوز ثبت نشده است؛ با زدن امضا، ابتدا همین اصلاحات ثبت می‌شود{openAm ? ' و گردش امضا از ابتدا (امضای پیمانکار) شروع می‌شود' : ' و سپس امضای شما ثبت می‌شود'}.</p>}<SignaturesCard report={{ id: reportId, projectId: r.projectId, formKey: r.formKey, status: r.status }} beforeSign={async () => {
        if (!pendingFix.length) return true
        setBusy(true); const err = await useFixStore.getState().save(reportId, pendingFix.map((x) => ({ ...x, note: fixNote.trim() }))); setBusy(false)
        if (err) { setMsg(err); return false }
        // in an amendment the corrections took every signature off: the chain starts again at the contractor, so this
        // signature waits its turn; in the review the signatures stay and this one goes ahead
        setDraft({}); setMode('accept'); setMsg(fixedMsg(pendingFix.length, !!openAm)); void useEpcStoreSig.getState().loadSignatures(reportId); return !openAm
      }} /></div>
      {lines.length > 0 && <div className="im-card" style={{ padding: 0 }}>
        <div style={{ padding: '10px 14px' }}><b>ردیف‌ها — تصمیم ردیف‌به‌ردیف (اختیاری)</b> <span className="im-helper">بدون تصمیم ردیف‌به‌ردیف، امضای نهایی همهٔ ردیف‌های در انتظار را تأیید می‌کند.</span></div>
        <div className="fn-tbl-wrap" style={{ maxHeight: 'none' }}>
          <table className="ex-lines">
            <thead><tr><th>#</th><th>{cellForm ? 'ردیف' : 'فعالیت'}</th><th className="num">{cellForm ? '' : 'کارکرد گزارش‌شده'}</th>{!cellForm && <th>تجمعی تأییدشده تا قبل</th>}<th>وضعیت</th><th className="num">بررسی نظارت</th>{empOn && <th className="num">کارفرما</th>}{canReview && <th>تصمیم شما</th>}</tr></thead>
            <tbody>{lines.map((l, i) => { const a = l.activityId ? m.actById.get(l.activityId) : undefined; const d = dec[l.id]; const prev = l.activityId ? before.get(l.activityId) ?? 0 : 0; const base = a ? m.baseOf(a, r.reportDate) : 0
              return (
                <tr key={l.id}>
                  <td>{fa(i + 1)}</td>
                  <td style={{ minWidth: 220 }}>{a ? <><b>{a.title}</b><span className="sub fn-code">{a.itemNo}{l.location ? ` · ${l.location}` : ''}{l.kmFrom != null ? ` · km ${l.kmFrom}${l.kmTo != null ? `–${l.kmTo}` : ''}` : ''}</span></> : l.detail.actionKey ? <><b>{String(l.detail.actionTitle ?? l.detail.actionKey)}</b><span className="sub">اقدام کارگاهی{l.location ? ` · ${l.location}` : ''}{l.kmFrom != null ? ` · km ${l.kmFrom}${l.kmTo != null ? `–${l.kmTo}` : ''}` : ''}{Object.entries(l.detail).filter(([k, v]) => !k.startsWith('action') && String(v ?? '').trim()).map(([k, v]) => ` · ${fieldLabel(String(l.detail.actionKey), k)}: ${v}`).join('')}</span></> : <span>{detailText(l) || '—'}</span>}{l.note && <small className="sub">{l.note}</small>}</td>
                  <td className="num">{cellForm ? '' : <b>{fa(l.qty, 3)} {a?.unit ?? String(l.detail.actionUnit ?? '')}</b>}</td>
                  {!cellForm && <td><div className="ex-cum"><span>{fa(prev, 2)} {a?.unit}</span>{base > 0 && <span>مبنا: {fa(base, 2)} · باقی: {fa(Math.max(0, base - prev), 2)}</span>}</div></td>}
                  <td><LineStatusChip status={l.status} />{l.status === 'approved' && l.approvedQty != null && l.approvedQty !== l.qty && <small className="ex-warn" style={{ display: 'block' }}>تأییدشده: {fa(l.approvedQty, 3)}</small>}{canAmend && l.status === 'approved' && <button className="im-btn im-btn-sm" style={{ marginInlineStart: 4 }} title="اصلاح مقدار تأییدشدهٔ همین ردیف، بدون بازگشایی کل گزارش" onClick={() => void amend(l.id, l.approvedQty ?? l.qty, l.qty)}>اصلاح ردیف</button>}{l.reviewNote && <small className="sub">{l.reviewNote}</small>}</td>
                  <td className="num">{l.status === 'approved' ? fa(l.approvedQty ?? l.qty, 3) : '—'}</td>
                  {empOn && <td className="num">{l.employerStatus ? fa(l.employerQty ?? 0, 3) : '—'}</td>}
                  {canReview && <td style={{ minWidth: 300 }}>{l.status === 'pending' ? (
                    <div style={{ display: 'grid', gap: 4 }}>
                      <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        <button className={`im-btn im-btn-sm${d?.decision === 'approved' ? ' im-btn-primary' : ''}`} onClick={() => set(l.id, { decision: 'approved' }, l.qty)}><Check size={12} /> تأیید</button>
                        <button className={`im-btn im-btn-sm${d?.decision === 'returned' ? ' im-btn-primary' : ''}`} onClick={() => set(l.id, { decision: 'returned' }, l.qty)}><CornerUpLeft size={12} /> بازگرداندن</button>
                        <button className={`im-btn im-btn-sm${d?.decision === 'rejected' ? ' im-btn-danger' : ''}`} onClick={() => set(l.id, { decision: 'rejected' }, l.qty)}><X size={12} /> رد</button>
                        {d && <button className="im-btn im-btn-sm" onClick={() => setDec((x) => { const y = { ...x }; delete y[l.id]; return y })}>لغو</button>}
                      </span>
                      {d?.decision === 'approved' && !cellForm && <span style={{ display: 'flex', gap: 4, alignItems: 'center', fontSize: 12 }}>مقدار تأییدی: <DecInput value={d.qty} onValue={(n) => set(l.id, { qty: Math.min(n, l.qty) }, l.qty)} label="مقدار تأییدی" className="fn-cell-input" /> از {fa(l.qty, 3)}</span>}
                      {d && (d.decision !== 'approved' || cut(l.id, d)) && <input placeholder={d.decision === 'approved' ? 'علت کاهش مقدار (الزامی)' : 'علت (الزامی)'} value={d.note} onChange={(e) => set(l.id, { note: e.target.value }, l.qty)} dir="auto" aria-label="علت" />}
                    </div>) : <span className="sub">—</span>}</td>}
                </tr>) })}</tbody>
          </table>
        </div>
      </div>}
      {canReview && lines.length > 0 && (
        <div className="im-card" style={{ padding: 14, display: 'grid', gap: 8 }}>
          <label style={{ display: 'grid', gap: 4, fontSize: 12, color: 'var(--im-muted)' }}>توضیحات بازرس دربارهٔ کل گزارش<input value={note} onChange={(e) => setNote(e.target.value)} dir="auto" /></label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="im-btn im-btn-sm" onClick={approveAll} disabled={!pending.length}>تأیید همهٔ ردیف‌های تصمیم‌نگرفته</button>
            <button className="im-btn im-btn-primary" disabled={busy || decided.length === 0 || needNote} onClick={() => void submit()}>ثبت نتیجهٔ بررسی ({fa(decided.length)} ردیف)</button>
            {needNote && <span className="ex-bad" style={{ alignSelf: 'center' }}>برای رد، بازگرداندن یا تأیید با مقدار کمتر، علت را بنویسید.</span>}
            {!needNote && decided.length > 0 && decided.length < pending.length && <span className="ex-warn" style={{ alignSelf: 'center' }}>{fa(pending.length - decided.length)} ردیف بدون تصمیم می‌ماند؛ گزارش «تأیید جزئی» می‌شود.</span>}
          </div>
        </div>
      )}
      {empOn && (!cellForm || cellForm.metrics.length > 0) && <EmployerPanel label={cellForm ? (l) => cellForm.columns.filter((c) => String(l.detail[c.key] ?? '').trim()).slice(0, 4).map((c) => String(l.detail[c.key])).join(' · ') || `ردیف ${l.lineNo}` : undefined} reportId={reportId} lines={lines} actById={m.actById} mode={epc.employerStep as 'advisory' | 'binding'} canDecide={isEmployerSide(m.projectId) && (r.status === 'approved' || r.status === 'partially_approved')} />}
      <VersionsCard reportId={reportId} actTitle={(id) => (id ? m.actById.get(id)?.title ?? '—' : '—')} people={ex.people} />
      <div className="im-card" style={{ padding: 14 }}><b><History size={14} style={{ verticalAlign: -2 }} /> سابقه</b><div className="ex-hist" style={{ marginTop: 8 }}>{hist.length === 0 ? <span className="im-helper">—</span> : hist.map((h) => <div key={h.id}><b>{h.action.startsWith('review:') ? `بررسی (${h.action.slice(7)})` : h.action === 'submit' ? 'ارسال' : h.action === 'reopen' ? 'بازگشایی' : h.action}</b><span>{ex.people.get(h.actor ?? '') ?? 'کاربر'}</span><small>{fmtD(h.at.slice(0, 10))} {new Date(h.at).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })}</small>{h.note && <span>— {h.note}</span>}</div>)}</div></div>
      {paper && <PaperModal c={paperCtx()} onClose={() => setPaper(false)} />}
    </div>
  )
}

/** the employer step is decided by the employer role or a manager/administrator of the project (same rule as the database function ex_is_employer) */
function isEmployerSide(projectId: string): boolean {
  const ex = useExecutionStore.getState()
  return ex.myRoles(projectId).includes('employer') || ex.can(projectId, '*')
}
