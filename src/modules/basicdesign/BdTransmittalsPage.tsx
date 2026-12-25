import { partiesOf } from '../../lib/paperParties'
import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, CheckCircle2, FilePlus2, FileSpreadsheet, History, Link2, Loader2, Paperclip, Printer, RotateCcw, ScanEye, PenLine, Send, Undo2, X } from 'lucide-react'
import { JalaliDateInput } from '../../components/common/JalaliDateInput'
import { pressable } from '../../lib/pressable'
import { nextRev } from '../engineering/components/DocCycle'
import { fa } from '../execution/components/common'
import { PURPOSE_FA, RESULT_COLOR, RESULT_FA, type EngDocRow, type EngPurpose } from '../execution/epcTypes'
import { jalaliText } from '../execution/lib/periods'
import { useEpcStore } from '../execution/store/useEpcStore'
import { useExecutionStore } from '../execution/store/useExecutionStore'
import { Section } from '../finance/components/fn'
import { useMasterDataStore } from '../masterdata/store/useMasterDataStore'
import { ACT_FA, defaultPurpose, issuable, RESULT_CHOICES, rowsOf, TR_STATE_COLOR, TR_STATE_FA, trState, type BdTransmittal, type TrRow, type TrState } from './bdFlow'
import { BasisDialog } from './BasisDialog'
import { approvedCycle, reopened, staleLinks } from './validityCore'
import { FilePick } from './FilePick'
import { stageOf, STAGES } from './routeCore'
import { useAuthStore } from '../../store/useAuthStore'
import { supabase } from '../../lib/supabaseClient'
import { useOpenFile } from './BdDocCycle'
import { printTransmittal, type PaperSign } from './printTransmittal'
import { countOf, isOfficial } from './review/reviewCore'
import { BdWorkList, discOf } from './BdWorkList'
import { useBdStore } from './useBdStore'
import './basicdesign.css'
import { T, W, streamDocs, streamSettings } from './words'
import { useStamps } from './stamp/stampStore'
import { OperatorMark } from './stamp/OperatorMark'
import { useNextCode } from './TagCard'

const Chip = ({ s }: { s: TrState }) => <span className="bd-status" style={{ ['--c' as string]: TR_STATE_COLOR[s] }}>{TR_STATE_FA[s]}</span>
const NO_SIGN = 'نمونه‌امضای شما ثبت نشده است؛ آن را در پروفایل خود بارگذاری کنید تا روی برگه بنشیند.'
const PURPOSES = Object.keys(PURPOSE_FA) as EngPurpose[]

/**
 * «ترانسمیتال» — the design consultant picks documents from the approved list and issues them as one package; the
 * employer confirms its receipt and sets each document's status (and, in the full mode, comments on it).
 */
export function BdTransmittalsPage({ projectId, today, onList }: { projectId: string; today: string; onList: () => void }) {
  const { transmittals, lists, routing, shown, openTransmittal, validity } = useBdStore(), canWrite = routing.mayTransmit
  const all = useEpcStore(streamDocs)
  const docs = useMemo(() => all.filter((d) => d.projectId === projectId), [all, projectId])
  const listed = lists.some((l) => l.status === 'approved')
  if (shown === 'new' && canWrite && listed) return <Compose projectId={projectId} docs={docs} today={today} />
  const cur = transmittals.find((t) => t.id === shown)
  if (cur) return <Detail key={cur.id} t={cur} docs={docs} today={today} projectId={projectId} />
  if (!listed && !transmittals.length) return <div className="im-card im-empty" style={{ padding: 28, display: 'grid', gap: 10, justifyItems: 'center' }}><b>{W('ابتدا فهرست مدارک باید به تأیید کارفرما برسد')}</b><span className="im-helper" style={{ margin: 0 }}>مدارک هر ترانسمیتال از فهرست تأییدشده انتخاب می‌شوند.</span><button type="button" className="im-btn im-btn-primary im-btn-sm" onClick={onList}>رفتن به فهرست مدارک</button></div>
  const ready = issuable(docs, reopened(validity)).length
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {canWrite && <div className="im-card bd-new"><div><b>ترانسمیتال تازه</b><span>{ready ? `${fa(ready)} مدرک از فهرست تأییدشده آمادهٔ ارسال است.` : W('همهٔ مدارک نزد کارفرما هستند یا تأیید نهایی شده‌اند.')}</span></div><button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={!ready || !listed} onClick={() => openTransmittal('new')}><FilePlus2 size={14} /> انتخاب مدارک و صدور</button></div>}
      {!canWrite && routing.mayIssue && <p className="im-helper" style={{ margin: 0 }}>{routing.issuers.length ? `صدور ترانسمیتال این پروژه با این اشخاص است: ${routing.issuers.join('، ')}.` : 'هنوز صادرکنندهٔ مجاز ترانسمیتال برای این پروژه تعیین نشده است. مدیر سامانه او را در «مکاتبات ← تنظیمات ← صادرکنندگان ترانسمیتال» مشخص می‌کند.'}</p>}
      <Section title="ترانسمیتال‌ها" hint={W('وزن ارسال هر مدرک پس از تأیید دریافت کارفرما و از تاریخ صدور ترانسمیتال می‌نشیند.')} flush>
        {!transmittals.length ? <div className="im-empty" style={{ padding: 24 }}>هنوز ترانسمیتالی صادر نشده است.</div> : (
          <div className="fn-tbl-wrap"><table className="ex-lines bd-table"><thead><tr><th>شماره</th><th>موضوع</th><th>صدور</th><th>دریافت</th><th className="n">مدارک</th><th className="n">تعیین وضعیت</th><th>وضعیت</th></tr></thead>
            <tbody>{transmittals.map((t) => { const rows = rowsOf(t.id, docs), done = rows.filter((r) => r.cycle.result !== 'pending' && r.cycle.result !== 'withdrawn').length; return (
              <tr key={t.id} className="click" {...pressable(() => openTransmittal(t.id), { row: true })}><td dir="ltr" className="fn-code"><b>{t.code}</b></td><td className="t">{t.subject || '—'}</td><td>{jalaliText(t.issuedOn)}</td><td>{t.receivedOn ? jalaliText(t.receivedOn) : '—'}</td><td className="n">{fa(rows.length)}</td><td className="n">{t.status === 'received' ? `${fa(done)} از ${fa(rows.length)}` : '—'}</td><td><Chip s={trState(t, rows)} /></td></tr>) })}</tbody></table></div>)}
      </Section>
    </div>
  )
}

// ── a new transmittal
type Pick = { change: string; rev: string; purpose: EngPurpose; file: File | null; native: File | null }
function Compose({ projectId, docs, today }: { projectId: string; docs: EngDocRow[]; today: string }) {
  const { step, upload, openTransmittal, basket, setBasket, routing, comments, validity } = useBdStore(), [basisOf, setBasisOf] = useState<string | null>(null)
  const next = useNextCode(projectId)
  const needFile = useExecutionStore((s) => streamSettings(s.settings(projectId)).bdMode) === 'comments'
  const picked = useMemo(() => { const by = new Map(issuable(docs, reopened(validity)).map((d) => [d.id, d])); return basket.flatMap((id) => by.get(id) ?? []) }, [docs, basket, validity])
  const byId = useMemo(() => new Map(docs.map((d) => [d.id, d])), [docs]), undeclared = picked.filter((d) => !validity.basis.has(d.id)), stale = picked.filter((d) => staleLinks(d.id, byId, validity).length > 0)
  // what was entered for a document stays when it leaves the package and comes back
  const [entered, setEntered] = useState<Map<string, Partial<Pick>>>(new Map())
  const of = (d: EngDocRow): Pick => ({ change: '', rev: routing.ready.get(d.id)?.rev ?? nextRev(d), purpose: routing.ready.get(d.id)?.purpose ?? defaultPurpose(d), file: null, native: null, ...entered.get(d.id) })
  const open = useMemo(() => new Set(comments.filter((c) => !c.parentId && (c.status === 'open' || c.status === 'reopened')).map((c) => c.docId)), [comments]), held = picked.filter((d) => open.has(d.id))
  const put = (id: string, p: Partial<Pick>) => setEntered((m) => new Map(m).set(id, { ...m.get(id), ...p }))
  const [subject, setSubject] = useState(''), [note, setNote] = useState(''), [date, setDate] = useState(today)
  const [busy, setBusy] = useState(''), [err, setErr] = useState('')
  const noFile = picked.filter((d) => !of(d).file && !routing.ready.has(d.id)).length
  const silent = picked.filter((d) => approvedCycle(d) && !of(d).change.trim())
  const missing = !routing.hasSign ? NO_SIGN : held.length ? `ابتدا به کامنت‌های باز پاسخ دهید: ${held.map((d) => d.docNo).join('، ')}` : undeclared.length ? `مراجع ${fa(undeclared.length)} مدرک اعلام نشده است.` : stale.length ? `مبنای این مدارک قدیمی است: ${stale.map((d) => d.docNo).join('، ')}` : silent.length ? `بنویسید چه چیزی تغییر کرده است: ${silent.map((d) => d.docNo).join('، ')}` : picked.some((d) => !of(d).rev.trim()) ? 'ویرایش (Rev) همهٔ مدارک را وارد کنید.' : needFile && picked.some((d) => { const f = of(d).file; return f && !/\.pdf$/i.test(f.name) }) ? 'فایل بررسی باید PDF باشد؛ فایل اصلی را در ستون Native بگذارید.' : needFile && noFile ? `فایل ${fa(noFile)} مدرک انتخاب نشده است.` : ''
  const issue = async () => {
    if (!window.confirm(W`ترانسمیتال با ${fa(picked.length)} مدرک برای کارفرما صادر شود؟`)) return
    setErr('')
    const items: Record<string, unknown>[] = []
    for (const [i, d] of picked.entries()) {
      const p = of(d), y = routing.ready.get(d.id)
      let path: string | null = y?.filePath ?? null, native: string | null = y?.nativePath ?? null
      if (p.file) { setBusy(`بارگذاری فایل ${fa(i + 1)} از ${fa(picked.length)}`); const u = await upload(projectId, p.file); if ('error' in u) { setErr(u.error); setBusy(''); return } path = u.path }
      if (p.native) { setBusy(`بارگذاری فایل Native ${fa(i + 1)} از ${fa(picked.length)}`); const u = await upload(projectId, p.native); if ('error' in u) { setErr(u.error); setBusy(''); return } native = u.path }
      items.push({ change: p.change.trim(), doc_id: d.id, rev: p.rev.trim(), purpose: p.purpose, file_path: path, file_name: p.file?.name ?? y?.fileName ?? null, native_path: native, native_name: p.native?.name ?? y?.nativeName ?? null })
    }
    setBusy('در حال صدور')
    const r = await step('ex_bd_transmittal_issue', { p_project: projectId, p_subject: subject, p_note: note, p_date: date || today, p_items: items })
    setBusy('')
    if ('error' in r) setErr(r.error); else { setBasket([]); openTransmittal(r.data as string) }
  }
  return (
    <div className="bd-compose" style={{ display: 'grid', gap: 12 }}>
      <section className="im-card bd-form">
        <div className="bd-head"><button type="button" className="im-btn im-btn-sm" onClick={() => openTransmittal(null)}><ArrowRight size={13} /> فهرست</button><div><h2>ترانسمیتال تازه</h2><p>شمارهٔ خودکار: {next ? <b dir="ltr" style={{ unicodeBidi: 'isolate' }}>{next.code}</b> : 'هنگام صدور داده می‌شود'}</p></div></div>
        <div className="bd-row"><label className="ex-lab" style={{ flex: '2 1 260px' }}>موضوع<input value={subject} dir="auto" onChange={(e) => setSubject(e.target.value)} /></label><label className="ex-lab">تاریخ صدور<JalaliDateInput value={date} onChange={(v) => setDate(v && v <= today ? v : today)} /></label><label className="ex-lab" style={{ flex: '2 1 260px' }}>توضیح<input value={note} dir="auto" placeholder="اختیاری" onChange={(e) => setNote(e.target.value)} /></label></div>
      </section>
      <Section title={`مدارک این ترانسمیتال (${fa(picked.length)})`} hint={needFile ? 'PDF هر مدرک لازم است؛ کامنت‌ها روی همان PDF گذاشته می‌شوند. فایل Native (Word، Excel، DWG…) اختیاری است.' : 'پیوست فایل اختیاری است.'} flush>
        {!picked.length ? <p className="bd-wl-none">هنوز مدرکی انتخاب نشده است؛ از فهرست پایین انتخاب کنید.</p> : <div className="bd-wl-wrap"><table className="bd-wl-t bd-wl-in">
          <thead><tr><th>شماره</th><th className="w">عنوان</th><th className="h">رشته</th><th>Rev</th><th>هدف صدور</th><th>مراجع</th><th>{needFile ? 'PDF' : 'فایل'}</th><th>Native</th><th /></tr></thead>
          <tbody>{picked.map((d) => { const p = of(d); return (
            <tr key={d.id}>
              <td dir="ltr" className="code">{d.docNo}</td><td className="w" title={d.title}>{d.title}</td><td className="h">{discOf(d)}</td>
              <td><input dir="ltr" className="bd-revin" value={p.rev} maxLength={10} aria-label={`ویرایش ${d.docNo}`} onChange={(e) => put(d.id, { rev: e.target.value })} /></td>
              <td><select value={p.purpose} aria-label={`هدف صدور ${d.docNo}`} onChange={(e) => put(d.id, { purpose: e.target.value as EngPurpose })}>{PURPOSES.map((k) => <option key={k} value={k}>{PURPOSE_FA[k]}</option>)}</select></td>
              <td><button type="button" className={`bd-basis${undeclared.includes(d) || stale.includes(d) || silent.includes(d) ? ' is-late' : ''}`} onClick={() => setBasisOf(d.id)}><Link2 size={13} aria-hidden /> {undeclared.includes(d) ? 'اعلام نشده' : stale.includes(d) ? 'مبنا قدیمی است' : silent.includes(d) ? 'شرح تغییر' : (n => (n ? `${fa(n)} مرجع` : 'مرجع ندارد'))(validity.links.filter((l) => l.docId === d.id).length)}</button></td>
              <td><FilePick file={p.file} name={routing.ready.get(d.id)?.fileName} label={`فایل ${d.docNo}`} accept={needFile ? '.pdf,application/pdf' : undefined} onPick={(f) => put(d.id, { file: f })} /></td>
              <td><FilePick file={p.native} name={routing.ready.get(d.id)?.nativeName ?? undefined} label={`فایل Native ${d.docNo}`} onPick={(f) => put(d.id, { native: f })} /></td>
              <td className="a"><button type="button" title="برگرداندن به فهرست" aria-label={`برگرداندن ${d.docNo} به فهرست`} onClick={() => setBasket(basket.filter((x) => x !== d.id))}><X size={14} /></button></td>
            </tr>) })}</tbody></table></div>}
        <div className="bd-bar">
          <b>{fa(picked.length)} مدرک</b><small className="sub">{routing.hasSign ? 'برای صدور، رمز یک‌بارمصرف Google Authenticator شما خواسته می‌شود و امضای شما روی برگه می‌نشیند.' : ''}</small>
          {(err || (picked.length > 0 && missing)) && <span className="ex-bad" role="alert">{err || missing}</span>}
          <button type="button" className="im-btn im-btn-primary" disabled={!picked.length || !!missing || !!busy} onClick={() => void issue()}>{busy ? <><Loader2 size={14} className="animate-spin" /> {busy}</> : <><Send size={14} /> امضا و صدور ترانسمیتال</>}</button>
        </div>
      </Section>
      {basisOf && byId.has(basisOf) && <BasisDialog doc={byId.get(basisOf)!} docs={docs} {...(approvedCycle(byId.get(basisOf)!) ? { change: of(byId.get(basisOf)!).change, onChange: (t: string) => put(basisOf, { change: t }) } : {})} onClose={() => setBasisOf(null)} />}
      <BdWorkList projectId={projectId} today={today} docs={docs} pick />
    </div>
  )
}
// ── one transmittal
type Choice = { result: string; on: string }
function Detail({ t, docs, today, projectId }: { t: BdTransmittal; docs: EngDocRow[]; today: string; projectId: string }) {
  const { step, canWrite, canApprove, comments, contract, openTransmittal, openReview, routing, reviewers } = useBdStore()
  const uid = useAuthStore((s) => s.profile?.id), [signs, setSigns] = useState<PaperSign[]>([]), [seen, setSeen] = useState(0)
  useEffect(() => { let live = true; void supabase.rpc(T('ex_bd_paper_signs'), { p_ref: t.id }).then(({ data }) => { if (live) setSigns((data ?? []) as PaperSign[]) }); return () => { live = false } }, [t.id, t.status, seen])
  // a paper from before the signatures: its own issuer or receiver may put his on it
  const bare = ([['tr_issue', t.issuedBy], ['tr_receive', t.receivedBy]] as const).find(([k, u]) => u && u === uid && !signs.some((x) => x.kind === k && x.image))?.[0]
  const signMine = async (k: string) => { setBusy(true); setErr(''); const { error } = await supabase.rpc(T('ex_bd_sign_mine'), { p_kind: k, p_ref: t.id }); setBusy(false); if (error) setErr(error.message); else setSeen((n) => n + 1) }
  const project = useMasterDataStore((s) => s.projects.find((p) => p.id === projectId)?.officialName ?? '')
  const rows = useMemo(() => rowsOf(t.id, docs), [t.id, docs])
  const state = trState(t, rows)
  const [pick, setPick] = useState<Record<string, Choice>>({})
  const [why, setWhy] = useState<string | null>(null)
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const openFile = useOpenFile()
  const full = t.mode === 'comments'
  const live = t.status === 'issued' || t.status === 'received'
  // the employer sets the final status; the designer may enter it for confirmation when comments are kept outside
  const mayFinal = canApprove && live, mayEnter = !mayFinal && canWrite && live && !full
  const official = comments.filter((c) => !c.parentId && c.sentAt && rows.some((r) => r.cycle.id === c.cycleId))
  const replySheet = async (k: 'xlsx' | 'pdf') => {
    setBusy(true); setErr('')
    try {
      const o = await import('./review/outputs'), under = new Map<string, typeof comments>()
      for (const c of comments) if (c.parentId) under.set(c.parentId, [...(under.get(c.parentId) ?? []), c])
      const sets = rows.map((r) => ({ doc: r.doc, roots: official.filter((c) => c.cycleId === r.cycle.id), replies: under })).filter((s) => s.roots.length), q = { lang: 'fa' as const, project, today, sub: t.code, parties: k === 'pdf' ? await partiesOf(projectId) : undefined }
      if (k === 'xlsx') o.saveFile(await o.sheetXlsx(sets, q), `${t.code}_ReplySheet.xlsx`, o.XLSX); else o.saveFile(await o.sheetPdf(sets, q) as BlobPart, `${t.code}_ReplySheet.pdf`, o.PDF)
    } catch (e) { setErr(e instanceof Error ? e.message : 'ساخت Reply Sheet ناموفق بود.') }
    setBusy(false)
  }
  const choice = (r: TrRow): Choice => pick[r.cycle.id] ?? { result: r.cycle.proposedResult ?? (canApprove ? reviewers.find((x) => x.cycleId === r.cycle.id && x.lead && x.doneAt)?.advice : null) ?? '', on: r.cycle.proposedOn ?? today }
  const openRows = rows.filter((r) => r.cycle.result === 'pending')
  const chosen = openRows.filter((r) => choice(r).result)
  const set = (id: string, c: Partial<Choice>, r: TrRow) => setPick((p) => ({ ...p, [id]: { ...choice(r), ...c } }))
  const run = async (fn: Parameters<typeof step>[0], args: Record<string, unknown>) => { setBusy(true); setErr(''); const r = await step(fn, args); setBusy(false); if ('error' in r) { setErr(r.error); return false } setPick({}); return true }
  const review = (final: boolean) => {
    const list = final ? chosen : openRows.filter((r) => pick[r.cycle.id])
    if (final && !window.confirm(`وضعیت ${fa(list.length)} مدرک تأیید نهایی شود؟ پیشرفت و صورت‌وضعیت با آن حساب می‌شود.`)) return
    void run('ex_bd_review', { p_id: t.id, p_items: list.map((r) => ({ cycle_id: r.cycle.id, result: choice(r).result || null, on: choice(r).on })), p_final: final }).then((ok) => { const ids = final && ok ? list.filter((r) => choice(r).result === 'approved' && r.cycle.filePath?.toLowerCase().endsWith('.pdf')).map((r) => r.doc.id) : []; if (ids.length) useStamps.getState().show(ids) })
  }
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <section className="im-card bd-form">
        <div className="bd-head"><button type="button" className="im-btn im-btn-sm" onClick={() => openTransmittal(null)}><ArrowRight size={13} /> فهرست</button><div><h2><span dir="ltr">{t.code}</span>{t.subject && ` — ${t.subject}`}</h2><p>صدور {jalaliText(t.issuedOn)}{t.receivedOn ? ` · دریافت ${jalaliText(t.receivedOn)}` : ''} · {fa(rows.length)} مدرک · {full ? 'گردش با کامنت' : 'فقط ثبت وضعیت'}</p></div><Chip s={state} /></div>
        {t.note && <p className="im-helper" style={{ margin: 0 }}>{t.note}</p>}
        {t.reason && <p className="bd-note is-bad">{t.status === 'refused' ? 'دلیل نپذیرفتن' : 'دلیل پس گرفتن'}: {t.reason}</p>}
        <div className="bd-row" style={{ gap: 8 }}>
          {routing.mayReceive && t.status === 'issued' && <><button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={busy} onClick={() => void run('ex_bd_transmittal_act', { p_id: t.id, p_act: 'receive' })}><CheckCircle2 size={13} /> تأیید دریافت</button><button type="button" className="im-btn im-btn-sm im-btn-danger" disabled={busy} onClick={() => setWhy('')}><Undo2 size={13} /> نپذیرفتن</button></>}
          {routing.mayIssue && t.status === 'issued' && <button type="button" className="im-btn im-btn-sm" disabled={busy} onClick={() => { if (window.confirm('ترانسمیتال پس گرفته شود؟ مدارک آن دوباره آمادهٔ ارسال می‌شوند.')) void run('ex_bd_transmittal_act', { p_id: t.id, p_act: 'withdraw' }) }}>پس گرفتن ترانسمیتال</button>}
          <button type="button" className="im-btn im-btn-sm" onClick={() => { if (!printTransmittal(t, rows, project, projectId, contract?.consultant ?? '', signs)) setErr('مرورگر پنجرهٔ چاپ را بست؛ اجازهٔ باز شدن پنجره را بدهید.') }}><Printer size={13} /> چاپ / PDF</button>
          {bare && <button type="button" className="im-btn im-btn-sm" disabled={busy} onClick={() => void signMine(bare)}><PenLine size={13} /> درج امضای من</button>}
          {official.length > 0 && (['xlsx', 'pdf'] as const).map((k) => <button key={k} type="button" className="im-btn im-btn-sm" disabled={busy} title="کامنت‌ها و پاسخ‌های همهٔ مدارک این ترانسمیتال" onClick={() => void replySheet(k)}><FileSpreadsheet size={13} /> Reply Sheet ({k === 'xlsx' ? 'Excel' : 'PDF'})</button>)}
        </div>
        {why != null && <div className="bd-row"><label className="ex-lab" style={{ flex: '1 1 260px' }}>دلیل نپذیرفتن<input autoFocus dir="auto" value={why} onChange={(e) => setWhy(e.target.value)} /></label><button type="button" className="im-btn im-btn-sm im-btn-danger" disabled={busy || !why.trim()} onClick={() => void run('ex_bd_transmittal_act', { p_id: t.id, p_act: 'refuse', p_note: why }).then((ok) => ok && setWhy(null))}>ثبت</button><button type="button" className="im-btn im-btn-sm" onClick={() => setWhy(null)}>انصراف</button></div>}
        {state === 'waiting' && <p className="im-helper" style={{ margin: 0 }}>{routing.mayReceive ? `با تأیید دریافت، امضای شما روی برگه درج می‌شود، وزن ارسال مدارک از تاریخ صدور می‌نشیند و هر مدرک خودکار به کارشناسان رشته‌های آن سپرده می‌شود.${routing.hasSign ? '' : ` ${NO_SIGN}`}` : W('وزن ارسال مدارک پس از تأیید دریافت کارفرما می‌نشیند.')}</p>}
        {err && <p className="ex-bad" role="alert" style={{ margin: 0 }}>{err}</p>}
      </section>
      <Section title="مدارک ترانسمیتال" flush>
        {(mayFinal || mayEnter) && openRows.length > 1 && <div className="bd-row" style={{ padding: '10px 14px' }}><label className="ex-lab">وضعیت یکسان برای همهٔ مدارک باز<select value="" onChange={(e) => { const v = e.target.value; if (v) setPick(Object.fromEntries(openRows.map((r) => [r.cycle.id, { ...choice(r), result: v }]))) }}><option value="">انتخاب…</option>{RESULT_CHOICES.map((c) => <option key={c.k} value={c.k}>{c.label}</option>)}</select></label></div>}
        <div className="fn-tbl-wrap" style={{ maxHeight: 'none' }}><table className="ex-lines bd-table">
          <thead><tr><th>شماره</th><th>عنوان</th><th>Rev</th><th>هدف</th><th>فایل</th><th>وضعیت</th><th>تاریخ پاسخ</th><th>بازبینی</th></tr></thead>
          <tbody>{rows.map((r) => { const c = r.cycle, ch = choice(r), ks = comments.filter((x) => x.docId === r.doc.id && !x.parentId), k = countOf(ks, today), here = ks.filter((x) => x.cycleId === c.id && isOfficial(x.status)).length
            const lastOne = !r.doc.cycles.some((x) => x.seq > c.seq && x.result !== 'withdrawn')
            const team = reviewers.filter((x) => x.cycleId === c.id)
            return (
                <tr key={c.id}>
                  <td dir="ltr" className="fn-code">{r.doc.docNo}</td><td className="t">{r.doc.title}<OperatorMark docId={r.doc.id} /></td><td dir="ltr"><b>{c.rev}</b></td><td title={PURPOSE_FA[c.purpose]}>{c.purpose}</td>
                  <td>{c.filePath ? <button type="button" className="im-btn im-btn-sm" title={c.fileName ?? ''} onClick={() => void openFile(c.filePath!)}><Paperclip size={12} /> دریافت</button> : '—'}{c.nativePath && <button type="button" className="im-btn im-btn-sm" title={c.nativeName ?? ''} onClick={() => void openFile(c.nativePath!)}>Native</button>}</td>
                  <td>{c.result === 'pending' && (mayFinal || mayEnter)
                    ? <><select value={ch.result} aria-label={`وضعیت ${r.doc.docNo}`} style={{ color: ch.result ? RESULT_COLOR[ch.result as keyof typeof RESULT_COLOR] : undefined, fontWeight: 700 }} onChange={(e) => set(c.id, { result: e.target.value }, r)}><option value="">تعیین نشده</option>{RESULT_CHOICES.map((x) => <option key={x.k} value={x.k}>{x.label}</option>)}</select>{c.proposedResult && <small className="sub">{mayFinal ? 'واردشده؛ منتظر تأیید شما' : W('منتظر تأیید کارفرما')}</small>}</>
                    : c.result === 'pending' ? <span style={{ color: RESULT_COLOR.pending }}>{c.proposedResult ? W`${RESULT_FA[c.proposedResult]} — منتظر تأیید کارفرما` : 'در انتظار تعیین وضعیت'}</span>
                    : <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><b style={{ color: RESULT_COLOR[c.result] }}>{RESULT_FA[c.result]}</b>{canApprove && t.status === 'received' && lastOne && c.result !== 'withdrawn' && <button type="button" className="im-btn im-btn-sm" disabled={busy} title="برداشتن این وضعیت و بررسی دوباره" aria-label={`برداشتن وضعیت ${r.doc.docNo}`} onClick={() => { if (window.confirm(`وضعیت مدرک ${r.doc.docNo} برداشته شود تا دوباره تعیین شود؟`)) void run('ex_bd_review_undo', { p_cycle: c.id }) }}><RotateCcw size={12} /></button>}</span>}</td>
                  <td>{c.result === 'pending' && (mayFinal || mayEnter) && ch.result ? <JalaliDateInput value={ch.on} onChange={(v) => set(c.id, { on: v && v <= today ? v : today }, r)} /> : c.resultOn && c.result !== 'withdrawn' ? jalaliText(c.resultOn) : '—'}</td>
                  <td>{c.result !== 'withdrawn' && <button type="button" className="im-btn im-btn-sm im-btn-ghost" onClick={() => openReview({ cycleId: c.id })}><ScanEye size={13} aria-hidden /> بازبینی{here > 0 && ` · ${fa(here)} کامنت`}</button>}{k.live + k.answered > 0 && <small className="sub">{[k.live > 0 && `${fa(k.live)} منتظر پاسخ`, k.answered > 0 && `${fa(k.answered)} پاسخ داده`].filter(Boolean).join(' · ')}</small>}{team.length > 0 && c.result === 'pending' && <small className="sub" title={team.map((x) => `${x.userName} (${x.discipline})${x.doneAt ? ' ✓' : ''}`).join('\n')}>{STAGES.find((x) => x.k === stageOf({ result: c.result, received: t.status === 'received', team, today }))!.fa}: {fa(team.filter((x) => x.doneAt).length)} از {fa(team.length)} کارشناس</small>}</td>
                </tr>) })}</tbody></table></div>
        {(mayFinal || mayEnter) && openRows.length > 0 && <div className="bd-bar">
          <b>{fa(chosen.length)} از {fa(openRows.length)} مدرک باز تعیین وضعیت شده</b>
          {busy && <Loader2 size={15} className="animate-spin" aria-label="در حال ثبت" />}
          {mayEnter ? <button type="button" className="im-btn im-btn-primary" disabled={busy || !Object.keys(pick).length} onClick={() => review(false)}><Send size={14} />{W(' ثبت و ارسال برای تأیید کارفرما')}</button>
            : <button type="button" className="im-btn im-btn-primary" disabled={busy || !chosen.length} onClick={() => review(true)}><CheckCircle2 size={14} /> تأیید نهایی وضعیت {fa(chosen.length)} مدرک</button>}
        </div>}
      </Section>
      {t.log.length > 0 && <details className="im-card bd-more" style={{ padding: '10px 14px' }}><summary><History size={12} aria-hidden /> سوابق ترانسمیتال</summary><ul>{[...t.log].reverse().map((g) => <li key={g.at + g.act}>{ACT_FA[g.act] ?? g.act} — {g.name || 'کاربر'}، {jalaliText(g.at.slice(0, 10))}{g.note && (g.act === 'review' || g.act === 'propose' ? ` (${fa(Number(g.note))} مدرک)` : `: ${g.note}`)}</li>)}</ul></details>}
    </div>
  )
}

