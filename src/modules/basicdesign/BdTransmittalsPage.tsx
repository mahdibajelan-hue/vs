import { Fragment, useMemo, useState } from 'react'
import { ArrowRight, CheckCircle2, CornerDownLeft, FilePlus2, History, Loader2, MessageSquarePlus, Paperclip, Printer, RotateCcw, Send, Trash2, Undo2 } from 'lucide-react'
import { JalaliDateInput } from '../../components/common/JalaliDateInput'
import { pressable } from '../../lib/pressable'
import { useAuthStore } from '../../store/useAuthStore'
import { canonDiscipline } from '../engineering/lib/disciplines'
import { nextRev } from '../engineering/components/DocCycle'
import { fa } from '../execution/components/common'
import { PURPOSE_FA, RESULT_COLOR, RESULT_FA, type EngDocRow, type EngPurpose } from '../execution/epcTypes'
import { jalaliText } from '../execution/lib/periods'
import { useEpcStore } from '../execution/store/useEpcStore'
import { useExecutionStore } from '../execution/store/useExecutionStore'
import { Section } from '../finance/components/fn'
import { useMasterDataStore } from '../masterdata/store/useMasterDataStore'
import { ACT_FA, defaultPurpose, issuable, RESULT_CHOICES, rowsOf, TR_STATE_COLOR, TR_STATE_FA, trState, type BdComment, type BdTransmittal, type TrRow, type TrState } from './bdFlow'
import { useOpenFile } from './BdDocCycle'
import { printTransmittal } from './printTransmittal'
import { useBdStore } from './useBdStore'
import './basicdesign.css'

const Chip = ({ s }: { s: TrState }) => <span className="bd-status" style={{ ['--c' as string]: TR_STATE_COLOR[s] }}>{TR_STATE_FA[s]}</span>
const PURPOSES = Object.keys(PURPOSE_FA) as EngPurpose[]

/**
 * «ترانسمیتال» — the design consultant picks documents from the approved list and issues them as one package; the
 * employer confirms its receipt and sets each document's status (and, in the full mode, comments on it).
 */
export function BdTransmittalsPage({ projectId, today, onList }: { projectId: string; today: string; onList: () => void }) {
  const { transmittals, lists, canWrite, shown, openTransmittal } = useBdStore()
  const all = useEpcStore((s) => s.basicDocs)
  const docs = useMemo(() => all.filter((d) => d.projectId === projectId), [all, projectId])
  const listed = lists.some((l) => l.status === 'approved')
  if (shown === 'new' && canWrite && listed) return <Compose projectId={projectId} docs={docs} today={today} />
  const cur = transmittals.find((t) => t.id === shown)
  if (cur) return <Detail key={cur.id} t={cur} docs={docs} today={today} projectId={projectId} />
  if (!listed && !transmittals.length) return <div className="im-card im-empty" style={{ padding: 28, display: 'grid', gap: 10, justifyItems: 'center' }}><b>ابتدا فهرست مدارک باید به تأیید کارفرما برسد</b><span className="im-helper" style={{ margin: 0 }}>مدارک هر ترانسمیتال از فهرست تأییدشده انتخاب می‌شوند.</span><button type="button" className="im-btn im-btn-primary im-btn-sm" onClick={onList}>رفتن به فهرست مدارک</button></div>
  const ready = issuable(docs).length
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {canWrite && <div className="im-card bd-new"><div><b>ترانسمیتال تازه</b><span>{ready ? `${fa(ready)} مدرک از فهرست تأییدشده آمادهٔ ارسال است.` : 'همهٔ مدارک نزد کارفرما هستند یا تأیید نهایی شده‌اند.'}</span></div><button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={!ready || !listed} onClick={() => openTransmittal('new')}><FilePlus2 size={14} /> انتخاب مدارک و صدور</button></div>}
      <Section title="ترانسمیتال‌ها" hint="وزن ارسال هر مدرک پس از تأیید دریافت کارفرما و از تاریخ صدور ترانسمیتال می‌نشیند." flush>
        {!transmittals.length ? <div className="im-empty" style={{ padding: 24 }}>هنوز ترانسمیتالی صادر نشده است.</div> : (
          <div className="fn-tbl-wrap"><table className="ex-lines bd-table"><thead><tr><th>شماره</th><th>موضوع</th><th>صدور</th><th>دریافت</th><th className="n">مدارک</th><th className="n">تعیین وضعیت</th><th>وضعیت</th></tr></thead>
            <tbody>{transmittals.map((t) => { const rows = rowsOf(t.id, docs), done = rows.filter((r) => r.cycle.result !== 'pending' && r.cycle.result !== 'withdrawn').length; return (
              <tr key={t.id} className="click" {...pressable(() => openTransmittal(t.id), { row: true })}><td dir="ltr" className="fn-code"><b>{t.code}</b></td><td className="t">{t.subject || '—'}</td><td>{jalaliText(t.issuedOn)}</td><td>{t.receivedOn ? jalaliText(t.receivedOn) : '—'}</td><td className="n">{fa(rows.length)}</td><td className="n">{t.status === 'received' ? `${fa(done)} از ${fa(rows.length)}` : '—'}</td><td><Chip s={trState(t, rows)} /></td></tr>) })}</tbody></table></div>)}
      </Section>
    </div>
  )
}

// ── a new transmittal
type Pick = { rev: string; purpose: EngPurpose; file: File | null }
function Compose({ projectId, docs, today }: { projectId: string; docs: EngDocRow[]; today: string }) {
  const { step, upload, openTransmittal } = useBdStore()
  const needFile = useExecutionStore((s) => s.settings(projectId).bdMode) === 'comments'
  const list = useMemo(() => issuable(docs), [docs])
  const [sel, setSel] = useState<Map<string, Pick>>(new Map())
  const [q, setQ] = useState(''), [disc, setDisc] = useState(''), [only, setOnly] = useState(false)
  const [subject, setSubject] = useState(''), [note, setNote] = useState(''), [date, setDate] = useState(today)
  const [busy, setBusy] = useState(''), [err, setErr] = useState('')
  const discOf = (d: EngDocRow) => canonDiscipline(d.discipline, d.docNo) || 'بدون رشته'
  const discs = [...new Set(list.map(discOf))].sort()
  const shown = list.filter((d) => (!disc || discOf(d) === disc) && (!only || sel.has(d.id)) && (!q.trim() || `${d.docNo} ${d.title}`.toLowerCase().includes(q.trim().toLowerCase())))
  const put = (id: string, p: Partial<Pick> | null) => setSel((m) => { const n = new Map(m); if (!p) n.delete(id); else n.set(id, { ...(n.get(id) as Pick), ...p }); return n })
  const pick = (d: EngDocRow) => put(d.id, sel.has(d.id) ? null : { rev: nextRev(d), purpose: defaultPurpose(d), file: null })
  const allOn = shown.length > 0 && shown.every((d) => sel.has(d.id))
  const picked = list.filter((d) => sel.has(d.id))
  const missing = picked.find((d) => !sel.get(d.id)!.rev.trim()) ? 'ویرایش (Rev) همهٔ مدارک انتخاب‌شده را وارد کنید.' : needFile && picked.some((d) => !sel.get(d.id)!.file) ? `فایل ${fa(picked.filter((d) => !sel.get(d.id)!.file).length)} مدرک انتخاب نشده است.` : ''
  const issue = async () => {
    if (!window.confirm(`ترانسمیتال با ${fa(picked.length)} مدرک برای کارفرما صادر شود؟`)) return
    setErr('')
    const items: Record<string, unknown>[] = []
    for (const [i, d] of picked.entries()) {
      const p = sel.get(d.id)!
      let path: string | null = null
      if (p.file) { setBusy(`بارگذاری فایل ${fa(i + 1)} از ${fa(picked.length)}`); const u = await upload(projectId, p.file); if ('error' in u) { setErr(u.error); setBusy(''); return } path = u.path }
      items.push({ doc_id: d.id, rev: p.rev.trim(), purpose: p.purpose, file_path: path, file_name: p.file?.name ?? null })
    }
    setBusy('در حال صدور')
    const r = await step('ex_bd_transmittal_issue', { p_project: projectId, p_subject: subject, p_note: note, p_date: date || today, p_items: items })
    setBusy('')
    if ('error' in r) setErr(r.error); else openTransmittal(r.data as string)
  }
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <section className="im-card bd-form">
        <div className="bd-head"><button type="button" className="im-btn im-btn-sm" onClick={() => openTransmittal(null)}><ArrowRight size={13} /> فهرست</button><div><h2>ترانسمیتال تازه</h2><p>شماره هنگام صدور خودکار داده می‌شود.</p></div></div>
        <div className="bd-row"><label className="ex-lab" style={{ flex: '2 1 260px' }}>موضوع<input value={subject} dir="auto" onChange={(e) => setSubject(e.target.value)} /></label><label className="ex-lab">تاریخ صدور<JalaliDateInput value={date} onChange={(v) => setDate(v && v <= today ? v : today)} /></label><label className="ex-lab" style={{ flex: '2 1 260px' }}>توضیح<input value={note} dir="auto" placeholder="اختیاری" onChange={(e) => setNote(e.target.value)} /></label></div>
        <p className="im-helper" style={{ margin: 0 }}>{needFile ? 'گردش این پروژه با کامنت است؛ فایل هر مدرک را هم پیوست کنید.' : 'پیوست فایل اختیاری است.'}</p>
      </section>
      <Section title="انتخاب مدارک از فهرست تأییدشده" flush>
        <div className="mt-filters" style={{ flexWrap: 'wrap', padding: '10px 14px' }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="شماره یا عنوان…" aria-label="جست‌وجوی مدرک" dir="auto" style={{ flex: '1 1 200px', width: 'auto', maxWidth: 360 }} />
          <select value={disc} onChange={(e) => setDisc(e.target.value)} aria-label="رشته"><option value="">همهٔ رشته‌ها</option>{discs.map((x) => <option key={x}>{x}</option>)}</select>
          <label className="bd-check"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> فقط انتخاب‌شده‌ها</label>
        </div>
        <div className="fn-tbl-wrap" style={{ maxHeight: '56vh' }}><table className="ex-lines bd-table bd-pick">
          <thead><tr><th><input type="checkbox" aria-label="انتخاب همهٔ ردیف‌های نمایش‌داده‌شده" checked={allOn} onChange={() => setSel((m) => { const n = new Map(m); for (const d of shown) { if (allOn) n.delete(d.id); else if (!n.has(d.id)) n.set(d.id, { rev: nextRev(d), purpose: defaultPurpose(d), file: null }) } return n })} /></th><th>شماره</th><th>عنوان</th><th>وضعیت قبلی</th><th>Rev</th><th>هدف صدور</th><th>فایل</th></tr></thead>
          <tbody>{shown.map((d) => { const p = sel.get(d.id), last = [...d.cycles].filter((c) => c.result !== 'withdrawn').sort((a, b) => b.seq - a.seq)[0]; return (
            <tr key={d.id} className={p ? 'on' : undefined}>
              <td><input type="checkbox" checked={!!p} onChange={() => pick(d)} aria-label={`انتخاب ${d.docNo}`} /></td>
              <td dir="ltr" className="fn-code">{d.docNo}</td><td className="t">{d.title}</td>
              <td>{last ? <span style={{ color: RESULT_COLOR[last.result] }}>Rev {last.rev} · {RESULT_FA[last.result].replace(/\s*\(.*/, '')}</span> : 'ارسال نشده'}</td>
              <td>{p && <input dir="ltr" className="bd-revin" value={p.rev} maxLength={10} aria-label={`ویرایش ${d.docNo}`} onChange={(e) => put(d.id, { rev: e.target.value })} />}</td>
              <td>{p && <select value={p.purpose} aria-label={`هدف صدور ${d.docNo}`} onChange={(e) => put(d.id, { purpose: e.target.value as EngPurpose })}>{PURPOSES.map((k) => <option key={k} value={k}>{PURPOSE_FA[k]}</option>)}</select>}</td>
              <td>{p && <FilePick file={p.file} label={`فایل ${d.docNo}`} onPick={(f) => put(d.id, { file: f })} />}</td>
            </tr>) })}
            {!shown.length && <tr><td colSpan={7} style={{ textAlign: 'center', padding: 18 }}>{list.length ? 'مدرکی با این جست‌وجو نیست.' : 'همهٔ مدارک نزد کارفرما هستند یا تأیید نهایی شده‌اند.'}</td></tr>}</tbody></table></div>
        <div className="bd-bar">
          <b>{fa(picked.length)} مدرک انتخاب شده</b>
          {(err || (picked.length > 0 && missing)) && <span className="ex-bad" role="alert">{err || missing}</span>}
          <button type="button" className="im-btn im-btn-primary" disabled={!picked.length || !!missing || !!busy} onClick={() => void issue()}>{busy ? <><Loader2 size={14} className="animate-spin" /> {busy}</> : <><Send size={14} /> صدور ترانسمیتال (Issue)</>}</button>
        </div>
      </Section>
    </div>
  )
}
function FilePick({ file, label, onPick }: { file: File | null; label: string; onPick: (f: File | null) => void }) {
  return <label className={`im-btn im-btn-sm bd-file${file ? ' on' : ''}`} title={file?.name}><Paperclip size={12} aria-hidden /><span dir="auto">{file ? file.name : 'انتخاب فایل'}</span><input type="file" aria-label={label} onChange={(e) => { onPick(e.target.files?.[0] ?? null); e.target.value = '' }} /></label>
}

// ── one transmittal
type Choice = { result: string; on: string }
function Detail({ t, docs, today, projectId }: { t: BdTransmittal; docs: EngDocRow[]; today: string; projectId: string }) {
  const { step, canWrite, canApprove, comments, contract, openTransmittal } = useBdStore()
  const project = useMasterDataStore((s) => s.projects.find((p) => p.id === projectId)?.officialName ?? '')
  const rows = useMemo(() => rowsOf(t.id, docs), [t.id, docs])
  const state = trState(t, rows)
  const [pick, setPick] = useState<Record<string, Choice>>({})
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [why, setWhy] = useState<string | null>(null)
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const openFile = useOpenFile()
  const full = t.mode === 'comments'
  const live = t.status === 'issued' || t.status === 'received'
  // the employer sets the final status; the designer may enter it for confirmation when comments are kept outside
  const mayFinal = canApprove && live, mayEnter = !mayFinal && canWrite && live && !full
  const choice = (r: TrRow): Choice => pick[r.cycle.id] ?? { result: r.cycle.proposedResult ?? '', on: r.cycle.proposedOn ?? today }
  const openRows = rows.filter((r) => r.cycle.result === 'pending')
  const chosen = openRows.filter((r) => choice(r).result)
  const set = (id: string, c: Partial<Choice>, r: TrRow) => setPick((p) => ({ ...p, [id]: { ...choice(r), ...c } }))
  const run = async (fn: Parameters<typeof step>[0], args: Record<string, unknown>) => { setBusy(true); setErr(''); const r = await step(fn, args); setBusy(false); if ('error' in r) { setErr(r.error); return false } setPick({}); return true }
  const review = (final: boolean) => {
    const list = final ? chosen : openRows.filter((r) => pick[r.cycle.id])
    if (final && !window.confirm(`وضعیت ${fa(list.length)} مدرک تأیید نهایی شود؟ پیشرفت و صورت‌وضعیت با آن حساب می‌شود.`)) return
    void run('ex_bd_review', { p_id: t.id, p_items: list.map((r) => ({ cycle_id: r.cycle.id, result: choice(r).result || null, on: choice(r).on })), p_final: final })
  }
  const threads = (id: string) => comments.filter((c) => c.cycleId === id)
  const cols = 7 + (full ? 1 : 0)
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <section className="im-card bd-form">
        <div className="bd-head"><button type="button" className="im-btn im-btn-sm" onClick={() => openTransmittal(null)}><ArrowRight size={13} /> فهرست</button><div><h2><span dir="ltr">{t.code}</span>{t.subject && ` — ${t.subject}`}</h2><p>صدور {jalaliText(t.issuedOn)}{t.receivedOn ? ` · دریافت ${jalaliText(t.receivedOn)}` : ''} · {fa(rows.length)} مدرک · {full ? 'گردش با کامنت' : 'فقط ثبت وضعیت'}</p></div><Chip s={state} /></div>
        {t.note && <p className="im-helper" style={{ margin: 0 }}>{t.note}</p>}
        {t.reason && <p className="bd-note is-bad">{t.status === 'refused' ? 'دلیل نپذیرفتن' : 'دلیل پس گرفتن'}: {t.reason}</p>}
        <div className="bd-row" style={{ gap: 8 }}>
          {canApprove && t.status === 'issued' && <><button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={busy} onClick={() => void run('ex_bd_transmittal_act', { p_id: t.id, p_act: 'receive' })}><CheckCircle2 size={13} /> تأیید دریافت</button><button type="button" className="im-btn im-btn-sm im-btn-danger" disabled={busy} onClick={() => setWhy('')}><Undo2 size={13} /> نپذیرفتن</button></>}
          {canWrite && t.status === 'issued' && <button type="button" className="im-btn im-btn-sm" disabled={busy} onClick={() => { if (window.confirm('ترانسمیتال پس گرفته شود؟ مدارک آن دوباره آمادهٔ ارسال می‌شوند.')) void run('ex_bd_transmittal_act', { p_id: t.id, p_act: 'withdraw' }) }}>پس گرفتن ترانسمیتال</button>}
          <button type="button" className="im-btn im-btn-sm" onClick={() => { if (!printTransmittal(t, rows, project, contract?.consultant ?? '')) setErr('مرورگر پنجرهٔ چاپ را بست؛ اجازهٔ باز شدن پنجره را بدهید.') }}><Printer size={13} /> چاپ / PDF</button>
        </div>
        {why != null && <div className="bd-row"><label className="ex-lab" style={{ flex: '1 1 260px' }}>دلیل نپذیرفتن<input autoFocus dir="auto" value={why} onChange={(e) => setWhy(e.target.value)} /></label><button type="button" className="im-btn im-btn-sm im-btn-danger" disabled={busy || !why.trim()} onClick={() => void run('ex_bd_transmittal_act', { p_id: t.id, p_act: 'refuse', p_note: why }).then((ok) => ok && setWhy(null))}>ثبت</button><button type="button" className="im-btn im-btn-sm" onClick={() => setWhy(null)}>انصراف</button></div>}
        {state === 'waiting' && <p className="im-helper" style={{ margin: 0 }}>{canApprove ? 'با تأیید دریافت، وزن ارسال مدارک از تاریخ صدور می‌نشیند. ثبت نهایی وضعیت مدارک هم به‌معنای دریافت است.' : 'وزن ارسال مدارک پس از تأیید دریافت کارفرما می‌نشیند.'}</p>}
        {err && <p className="ex-bad" role="alert" style={{ margin: 0 }}>{err}</p>}
      </section>
      <Section title="مدارک ترانسمیتال" flush>
        {(mayFinal || mayEnter) && openRows.length > 1 && <div className="bd-row" style={{ padding: '10px 14px' }}><label className="ex-lab">وضعیت یکسان برای همهٔ مدارک باز<select value="" onChange={(e) => { const v = e.target.value; if (v) setPick(Object.fromEntries(openRows.map((r) => [r.cycle.id, { ...choice(r), result: v }]))) }}><option value="">انتخاب…</option>{RESULT_CHOICES.map((c) => <option key={c.k} value={c.k}>{c.label}</option>)}</select></label></div>}
        <div className="fn-tbl-wrap" style={{ maxHeight: 'none' }}><table className="ex-lines bd-table">
          <thead><tr><th>شماره</th><th>عنوان</th><th>Rev</th><th>هدف</th><th>فایل</th><th>وضعیت</th><th>تاریخ پاسخ</th>{full && <th>کامنت</th>}</tr></thead>
          <tbody>{rows.map((r) => { const c = r.cycle, ch = choice(r), th = threads(c.id), roots = th.filter((x) => !x.parentId), isOpen = open.has(c.id)
            const lastOne = !r.doc.cycles.some((x) => x.seq > c.seq && x.result !== 'withdrawn')
            return (
              <Fragment key={c.id}>
                <tr>
                  <td dir="ltr" className="fn-code">{r.doc.docNo}</td><td className="t">{r.doc.title}</td><td dir="ltr"><b>{c.rev}</b></td><td title={PURPOSE_FA[c.purpose]}>{c.purpose}</td>
                  <td>{c.filePath ? <button type="button" className="im-btn im-btn-sm" title={c.fileName ?? ''} onClick={() => void openFile(c.filePath!)}><Paperclip size={12} /> باز کردن</button> : '—'}</td>
                  <td>{c.result === 'pending' && (mayFinal || mayEnter)
                    ? <><select value={ch.result} aria-label={`وضعیت ${r.doc.docNo}`} style={{ color: ch.result ? RESULT_COLOR[ch.result as keyof typeof RESULT_COLOR] : undefined, fontWeight: 700 }} onChange={(e) => set(c.id, { result: e.target.value }, r)}><option value="">تعیین نشده</option>{RESULT_CHOICES.map((x) => <option key={x.k} value={x.k}>{x.label}</option>)}</select>{c.proposedResult && <small className="sub">{mayFinal ? 'واردشده؛ منتظر تأیید شما' : 'منتظر تأیید کارفرما'}</small>}</>
                    : c.result === 'pending' ? <span style={{ color: RESULT_COLOR.pending }}>{c.proposedResult ? `${RESULT_FA[c.proposedResult]} — منتظر تأیید کارفرما` : 'در انتظار تعیین وضعیت'}</span>
                    : <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><b style={{ color: RESULT_COLOR[c.result] }}>{RESULT_FA[c.result]}</b>{canApprove && t.status === 'received' && lastOne && c.result !== 'withdrawn' && <button type="button" className="im-btn im-btn-sm" disabled={busy} title="برداشتن این وضعیت و بررسی دوباره" aria-label={`برداشتن وضعیت ${r.doc.docNo}`} onClick={() => { if (window.confirm(`وضعیت مدرک ${r.doc.docNo} برداشته شود تا دوباره تعیین شود؟`)) void run('ex_bd_review_undo', { p_cycle: c.id }) }}><RotateCcw size={12} /></button>}</span>}</td>
                  <td>{c.result === 'pending' && (mayFinal || mayEnter) && ch.result ? <JalaliDateInput value={ch.on} onChange={(v) => set(c.id, { on: v && v <= today ? v : today }, r)} /> : c.resultOn && c.result !== 'withdrawn' ? jalaliText(c.resultOn) : '—'}</td>
                  {full && <td><button type="button" className="im-btn im-btn-sm" aria-expanded={isOpen} onClick={() => setOpen((s) => { const n = new Set(s); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n })}><MessageSquarePlus size={12} /> {fa(roots.length)}{c.result !== 'pending' && roots.some((x) => !th.some((y) => y.parentId === x.id)) ? ' · بی‌پاسخ' : ''}</button></td>}
                </tr>
                {full && isOpen && <tr><td colSpan={cols} className="bd-thread"><Thread projectId={projectId} cycleId={c.id} pending={c.result === 'pending'} live={live} list={th} /></td></tr>}
              </Fragment>) })}</tbody></table></div>
        {(mayFinal || mayEnter) && openRows.length > 0 && <div className="bd-bar">
          <b>{fa(chosen.length)} از {fa(openRows.length)} مدرک باز تعیین وضعیت شده</b>
          {busy && <Loader2 size={15} className="animate-spin" aria-label="در حال ثبت" />}
          {mayEnter ? <button type="button" className="im-btn im-btn-primary" disabled={busy || !Object.keys(pick).length} onClick={() => review(false)}><Send size={14} /> ثبت و ارسال برای تأیید کارفرما</button>
            : <button type="button" className="im-btn im-btn-primary" disabled={busy || !chosen.length} onClick={() => review(true)}><CheckCircle2 size={14} /> تأیید نهایی وضعیت {fa(chosen.length)} مدرک</button>}
        </div>}
      </Section>
      {t.log.length > 0 && <details className="im-card bd-more" style={{ padding: '10px 14px' }}><summary><History size={12} aria-hidden /> سوابق ترانسمیتال</summary><ul>{[...t.log].reverse().map((g) => <li key={g.at + g.act}>{ACT_FA[g.act] ?? g.act} — {g.name || 'کاربر'}، {jalaliText(g.at.slice(0, 10))}{g.note && (g.act === 'review' || g.act === 'propose' ? ` (${fa(Number(g.note))} مدرک)` : `: ${g.note}`)}</li>)}</ul></details>}
    </div>
  )
}

function Thread({ projectId, cycleId, pending, live, list }: { projectId: string; cycleId: string; pending: boolean; live: boolean; list: BdComment[] }) {
  const { step, canApprove, canWrite } = useBdStore()
  const uid = useAuthStore((s) => s.profile?.id)
  const openFile = useOpenFile()
  const [reply, setReply] = useState<string | null>(null)
  const [err, setErr] = useState('')
  const one = (c: BdComment) => (
    <div key={c.id} className={`bd-cm is-${c.side}`}>
      <header><b>{c.side === 'employer' ? 'کارفرما' : 'مشاور طراح'}</b> {c.authorName} · {jalaliText(c.createdAt.slice(0, 10))}</header>
      {c.body && <p dir="auto">{c.body}</p>}
      <div className="bd-row" style={{ gap: 6 }}>
        {c.filePath && <button type="button" className="im-btn im-btn-sm" onClick={() => void openFile(c.filePath!)}><Paperclip size={12} /> {c.fileName || 'فایل'}</button>}
        {!c.parentId && !pending && live && (canWrite || canApprove) && <button type="button" className="im-btn im-btn-sm" onClick={() => setReply(reply === c.id ? null : c.id)}><CornerDownLeft size={12} /> پاسخ</button>}
        {pending && c.author === uid && <button type="button" className="im-btn im-btn-sm" onClick={() => void step('ex_bd_comment_del', { p_id: c.id }).then((r) => 'error' in r && setErr(r.error))}><Trash2 size={12} /> حذف</button>}
      </div>
    </div>)
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {!list.length && !(pending && canApprove) && <span className="sub">{pending ? 'کامنت‌های کارفرما پس از ثبت وضعیت مدرک دیده می‌شود.' : 'کامنتی ثبت نشده است.'}</span>}
      {list.filter((c) => !c.parentId).map((c) => <div key={c.id} style={{ display: 'grid', gap: 6 }}>{one(c)}<div className="bd-replies">{list.filter((x) => x.parentId === c.id).map(one)}{reply === c.id && <Write projectId={projectId} cycleId={cycleId} parent={c.id} onDone={() => setReply(null)} />}</div></div>)}
      {pending && live && canApprove && <Write projectId={projectId} cycleId={cycleId} />}
      {err && <p className="ex-bad" role="alert" style={{ margin: 0 }}>{err}</p>}
    </div>
  )
}
function Write({ projectId, cycleId, parent, onDone }: { projectId: string; cycleId: string; parent?: string; onDone?: () => void }) {
  const { step, upload } = useBdStore()
  const [body, setBody] = useState(''), [file, setFile] = useState<File | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const send = async () => {
    setBusy(true); setErr('')
    let path: string | null = null
    if (file) { const u = await upload(projectId, file); if ('error' in u) { setErr(u.error); setBusy(false); return } path = u.path }
    const r = await step('ex_bd_comment_add', { p_cycle: cycleId, p_body: body, p_parent: parent ?? null, p_file_path: path, p_file_name: file?.name ?? null })
    setBusy(false)
    if ('error' in r) setErr(r.error); else { setBody(''); setFile(null); onDone?.() }
  }
  return (
    <div className="bd-write">
      <textarea rows={2} dir="auto" value={body} onChange={(e) => setBody(e.target.value)} placeholder={parent ? 'پاسخ شما…' : 'کامنت شما…'} aria-label={parent ? 'پاسخ به کامنت' : 'کامنت تازه'} />
      <div className="bd-row" style={{ gap: 6 }}><FilePick file={file} label="فایل پیوست" onPick={setFile} /><button type="button" className="im-btn im-btn-sm im-btn-primary" disabled={busy || (!body.trim() && !file)} onClick={() => void send()}>{busy ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />} {parent ? 'ثبت پاسخ' : 'ثبت کامنت'}</button>{err && <span className="ex-bad" role="alert">{err}</span>}</div>
    </div>
  )
}
