import { Fragment, useEffect, useState } from 'react'
import { ArrowRight, Ban, FilePlus2, FileSpreadsheet, Loader2, Printer, RefreshCw, Send, Undo2 } from 'lucide-react'
import { JalaliDateInput } from '../../components/common/JalaliDateInput'
import { isoToJalali, jalaliToIso } from '../../lib/jalali'
import { pressable } from '../../lib/pressable'
import { addDays, jalaliText } from '../execution/lib/periods'
import { fa, pct } from '../execution/components/common'
import { Section } from '../finance/components/fn'
import { useMasterDataStore } from '../masterdata/store/useMasterDataStore'
import { canonDiscipline } from '../engineering/lib/disciplines'
import { xlsxDownload } from '../engineering/lib/reportOutput'
import { BD_STATUS_COLOR, BD_STATUS_FA, groupBy, STEP_FA, totalRows, type BdLine, type BdPreview, type BdStatement, type BdStatus, type BdTerms, type BdTotals } from './bdCore'
import { useBdStore } from './useBdStore'
import { SealedButton } from '../../components/common/DocMark'
import { SignPanel } from './StatementSigns'
import './basicdesign.css'

const rial = (n: number) => fa(Math.round(n))
const Chip = ({ s }: { s: BdStatus }) => <span className="bd-status" style={{ ['--c' as string]: BD_STATUS_COLOR[s] }}>{BD_STATUS_FA[s]}</span>

/**
 * «صورت‌وضعیت» — the design consultant picks any cut-off date; the statement is the work done to the end of that day
 * (from the register: submissions, answers and AFD copies up to it) minus the previous approved statement. The draft is
 * checked and sent; then it is signed in turn (StatementSigns) or sent back, and the last signature approves it.
 */
export function BdStatementsPage({ projectId, today, onContract }: { projectId: string; today: string; onContract: () => void }) {
  const bd = useBdStore()
  const [open, setOpen] = useState<string | null>(null)
  const [making, setMaking] = useState(false)
  if (!bd.contract || !(bd.contract.amount > 0)) return <div className="im-card im-empty" style={{ padding: 28, display: 'grid', gap: 10, justifyItems: 'center' }}><b>برای صدور صورت‌وضعیت، ابتدا قرارداد لازم است</b><span className="im-helper" style={{ margin: 0 }}>مبلغ قرارداد و درصد مراحل در بخش «قرارداد» ثبت می‌شود.</span><button type="button" className="im-btn im-btn-primary im-btn-sm" onClick={onContract}>رفتن به قرارداد</button></div>
  const cur = open ? bd.statements.find((s) => s.id === open) : null
  if (cur) return <Detail key={cur.id} s={cur} today={today} onBack={() => setOpen(null)} />
  const pending = bd.statements.find((s) => s.status !== 'approved')
  const last = bd.statements.find((s) => s.status === 'approved') ?? null
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {making ? <Maker projectId={projectId} today={today} last={last} onClose={() => setMaking(false)} onSaved={(id) => { setMaking(false); setOpen(id) }} />
        : bd.canWrite && <div className="im-card bd-new"><div><b>صورت‌وضعیت تازه</b><span>{pending ? `صورت‌وضعیت شمارهٔ ${fa(pending.no)} هنوز باز است؛ پس از تأیید یا باطل کردن آن، شمارهٔ بعدی ساخته می‌شود.` : `تاریخ مبنا را انتخاب کنید تا کارکرد تا پایان آن روز محاسبه شود${last ? `؛ آخرین صورت‌وضعیت تأییدشده تا ${jalaliText(last.cutoff)} است` : ''}.`}</span></div>
          {pending ? <button type="button" className="im-btn im-btn-sm" onClick={() => setOpen(pending.id)}>باز کردن شمارهٔ {fa(pending.no)}</button> : <button type="button" className="im-btn im-btn-primary im-btn-sm" onClick={() => setMaking(true)}><FilePlus2 size={14} /> ساخت صورت‌وضعیت</button>}</div>}
      <Section title="صورت‌وضعیت‌های مشاور طراحی پایه" hint="هر صورت‌وضعیت تجمعی است: کارکرد تا تاریخ مبنا، منهای کارکرد تأییدشدهٔ قبلی." flush>
        {!bd.statements.length ? <div className="im-empty" style={{ padding: 24 }}>هنوز صورت‌وضعیتی ساخته نشده است.</div> : (
          <div className="fn-tbl-wrap"><table className="ex-lines bd-table"><thead><tr><th>شماره</th><th>تاریخ مبنا</th><th>وضعیت</th><th className="n">تجمعی (ریال)</th><th className="n">این صورت‌وضعیت (ریال)</th><th className="n">خالص قابل پرداخت (ریال)</th></tr></thead>
            <tbody>{bd.statements.map((s) => <tr key={s.id} data-rec={s.id} data-rec-open="" className="click" {...pressable(() => setOpen(s.id), { row: true })}><td><b>{fa(s.no)}</b></td><td>{jalaliText(s.cutoff)}</td><td><Chip s={s.status} /></td><td className="n">{rial(s.totals.cum)}</td><td className="n">{rial(s.totals.this)}</td><td className="n"><b>{rial(s.totals.payable)}</b></td></tr>)}</tbody></table></div>)}
      </Section>
    </div>
  )
}

/** the last day of the Jalali month before the month of `iso` */
const prevMonthEnd = (iso: string) => { const j = isoToJalali(iso); return j ? addDays(jalaliToIso(j.jy, j.jm, 1), -1) : iso }

function Maker({ projectId, today, last, existing, onClose, onSaved }: { projectId: string; today: string; last: BdStatement | null; existing?: BdStatement; onClose: () => void; onSaved: (id: string) => void }) {
  const bd = useBdStore()
  const [cutoff, setCutoff] = useState(existing?.cutoff ?? today)
  const [note, setNote] = useState(existing?.note ?? '')
  const [p, setP] = useState<BdPreview | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const dateErr = !cutoff ? 'تاریخ مبنا را انتخاب کنید.' : cutoff > today ? 'تاریخ مبنا نمی‌تواند پس از امروز باشد.' : last && cutoff <= last.cutoff ? `تاریخ مبنا باید پس از ${jalaliText(last.cutoff)} (آخرین صورت‌وضعیت تأییدشده) باشد.` : ''
  useEffect(() => {
    setP(null); setErr('')
    if (dateErr) return
    let live = true
    void bd.preview(projectId, cutoff).then((r) => { if (!live) return; if (typeof r === 'string') setErr(r); else setP(r) })
    return () => { live = false }
  }, [projectId, cutoff, dateErr]) // eslint-disable-line react-hooks/exhaustive-deps
  const save = async (send: boolean) => {
    if (send && !window.confirm(`صورت‌وضعیت تا پایان ${jalaliText(cutoff)} برای بررسی و امضا ارسال شود؟ پس از ارسال، تا برگشت یا پس گرفتن تغییر نمی‌کند.`)) return
    setBusy(true); setErr('')
    const r = await bd.save(projectId, cutoff, note, existing?.id)
    if (typeof r === 'string') { setErr(r); setBusy(false); return }
    // the draft is kept even if sending is refused; the reason shows on its page
    if (send) { const e = await bd.act(r.id, 'submitted'); if (e) window.alert(e) }
    setBusy(false); onSaved(r.id)
  }
  const pm = prevMonthEnd(today)
  return (
    <section className="im-card bd-form">
      <h2>{existing ? `محاسبهٔ دوبارهٔ صورت‌وضعیت شمارهٔ ${fa(existing.no)}` : 'صورت‌وضعیت تازه'}</h2>
      <div className="bd-row">
        <label className="ex-lab">تاریخ مبنا (Cut-off)<JalaliDateInput value={cutoff} onChange={setCutoff} /></label>
        <button type="button" className="im-btn im-btn-sm" onClick={() => setCutoff(today)}>امروز</button>
        {(!last || pm > last.cutoff) && <button type="button" className="im-btn im-btn-sm" onClick={() => setCutoff(pm)}>پایان ماه قبل ({jalaliText(pm)})</button>}
        <label className="ex-lab" style={{ flex: '1 1 220px' }}>توضیح<input value={note} dir="auto" onChange={(e) => setNote(e.target.value)} placeholder="اختیاری" /></label>
      </div>
      <p className="im-helper" style={{ margin: 0 }}>ارسال‌ها، پاسخ‌های بررسی و نسخه‌های AFD ثبت‌شده تا پایان این روز محاسبه می‌شوند.</p>
      {(dateErr || err) && <p className="ex-bad" role="alert" style={{ margin: 0 }}>{dateErr || err}</p>}
      {!p && !dateErr && !err && <div style={{ display: 'flex', gap: 8, alignItems: 'center' }} role="status"><Loader2 size={15} className="animate-spin" /> در حال محاسبه…</div>}
      {p && <><Totals t={p.totals} c={p.terms} /><Lines lines={p.lines} /></>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={!p || busy || p.totals.this === 0} onClick={() => void save(true)}><Send size={13} /> ذخیره و ارسال</button>
        <button type="button" className="im-btn im-btn-sm" disabled={!p || busy} onClick={() => void save(false)}>ذخیرهٔ پیش‌نویس</button>
        <button type="button" className="im-btn im-btn-sm" disabled={busy} onClick={onClose}>انصراف</button>
        {p && p.totals.this === 0 && <span className="im-helper" style={{ margin: 0 }}>تا این تاریخ کارکرد تازه‌ای نسبت به صورت‌وضعیت قبل نیست.</span>}
      </div>
    </section>
  )
}

function Detail({ s, today, onBack }: { s: BdStatement; today: string; onBack: () => void }) {
  const bd = useBdStore()
  const project = useMasterDataStore((x) => x.projects.find((p) => p.id === s.projectId)?.officialName ?? '')
  const [lines, setLines] = useState<BdLine[]>([])
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [again, setAgain] = useState(false)
  const [reason, setReason] = useState<string | null>(null)
  useEffect(() => { let live = true; void bd.lines(s.id).then((r) => { if (!live) return; if (typeof r === 'string') setErr(r); else setLines(r) }); return () => { live = false } }, [s.id, s.totals]) // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (st: BdStatus, why?: string) => { setBusy(true); setErr(''); const e = await bd.act(s.id, st, why); setBusy(false); if (e) setErr(e); else { setReason(null); if (st === 'void') onBack() } }
  const last = bd.statements.find((x) => x.status === 'approved') ?? null
  if (again) return <Maker projectId={s.projectId} today={today} last={last} existing={s} onClose={() => setAgain(false)} onSaved={() => setAgain(false)} />
  const excel = () => void xlsxDownload([
    ...lines.map((l, i) => ({ 'ردیف': i + 1, 'شماره مدرک': l.docNo, 'عنوان': l.title, 'رشته': canonDiscipline(l.discipline, l.docNo), 'Rev': l.rev, 'وزن': l.weight, 'سهم (٪)': l.share, 'مبلغ مدرک': l.amount, 'مرحله': STEP_FA[l.step], 'پیشرفت (٪)': l.pct, 'تجمعی': l.cumAmount, 'قبلی': l.prevAmount, 'این صورت‌وضعیت': l.cumAmount - l.prevAmount })),
    ...totalRows(s.totals, s.terms).map((r) => ({ 'عنوان': r.label, 'پیشرفت (٪)': r.rate ?? '', 'این صورت‌وضعیت': r.value })),
  ], `صورت‌وضعیت ${s.no}`, `صورت‌وضعیت ${s.no} طراحی پایه ${s.terms.contractNo}.xlsx`)
  const signs = bd.signs.find((x) => x.statementId === s.id)
  const reviewed = !!signs?.signers.some((x) => x.seq > 1 && x.state === 'signed')
  /** on the reviewer's own turn the button stands beside the signature */
  const myReturn = !!signs?.myTurn && (signs.signers.find((x) => x.state === 'pending')?.seq ?? 0) > 1
  const print = async () => {
    setBusy(true); setErr('')
    const [g, { printBdStatement }] = await Promise.all([bd.signImages(s.projectId, s.id), import('./printStatement')])
    setBusy(false)
    if ('error' in g) { setErr(g.error); return }
    if (!printBdStatement(s, lines, project, g.signs)) setErr('مرورگر پنجرهٔ چاپ را بست؛ اجازهٔ باز شدن پنجره را بدهید.')
  }
  const editable = s.status === 'draft' || s.status === 'rejected'
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <section className="im-card bd-form">
        <div className="bd-head"><button type="button" className="im-btn im-btn-sm" onClick={onBack}><ArrowRight size={13} /> فهرست</button><div><h2>صورت‌وضعیت شمارهٔ {fa(s.no)} — تا پایان {jalaliText(s.cutoff)}</h2><p>{s.terms.consultant || 'مشاور طراحی پایه'}{s.terms.contractNo ? ` · قرارداد ${s.terms.contractNo}` : ''} · {s.prevCutoff ? `از ${jalaliText(addDays(s.prevCutoff, 1))}` : 'از شروع قرارداد'}</p></div><Chip s={s.status} /></div>
        {s.status === 'rejected' && <p className="bd-note is-bad">برگشت داده شد: {s.rejectReason}</p>}
        {s.note && <p className="im-helper" style={{ margin: 0 }}>{s.note}</p>}
        <p className="im-helper" style={{ margin: 0 }}>ساخته‌شده {jalaliText(s.createdAt.slice(0, 10))}{s.submittedAt ? ` · ارسال ${jalaliText(s.submittedAt.slice(0, 10))}` : ''}{s.approvedAt ? ` · تأیید ${jalaliText(s.approvedAt.slice(0, 10))}` : ''}</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {bd.canWrite && s.status === 'draft' && <button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={busy} onClick={() => { if (window.confirm('برای بررسی و امضا ارسال شود؟')) void act('submitted') }}><Send size={13} /> ارسال</button>}
          {bd.canWrite && editable && <button type="button" className="im-btn im-btn-sm" disabled={busy} onClick={() => setAgain(true)}><RefreshCw size={13} /> محاسبهٔ دوباره / تغییر تاریخ</button>}
          {bd.canApprove && s.status === 'submitted' && !myReturn && <button type="button" className="im-btn im-btn-sm im-btn-danger" disabled={busy} onClick={() => setReason('')}><Undo2 size={13} /> برگشت برای اصلاح</button>}
          {bd.canWrite && s.status === 'submitted' && !reviewed && <button type="button" className="im-btn im-btn-sm" disabled={busy} onClick={() => void act('draft')}>پس گرفتن ارسال</button>}
          {s.status === 'approved' && <SealedButton table="ex_bd_statements" id={s.id} when={s.status} className="im-btn im-btn-sm im-btn-primary" />}
          {/* the signed paper is the server's sealed file; the browser's print is for work in progress (and statements from before the signatures) */}
          {!(s.status === 'approved' && signs) && <button type="button" className="im-btn im-btn-sm" disabled={!lines.length || busy} onClick={() => void print()}><Printer size={13} /> چاپ / PDF</button>}
          <button type="button" className="im-btn im-btn-sm" disabled={!lines.length} onClick={excel}><FileSpreadsheet size={13} /> اکسل</button>
          {bd.canWrite && editable && <button type="button" className="im-btn im-btn-sm im-btn-danger" disabled={busy} onClick={() => { if (window.confirm('این صورت‌وضعیت باطل شود؟ شمارهٔ آن آزاد می‌شود.')) void act('void') }}><Ban size={13} /> باطل کردن</button>}
        </div>
        {reason != null && <div className="bd-row"><label className="ex-lab" style={{ flex: '1 1 260px' }}>دلیل برگشت<input autoFocus value={reason} dir="auto" onChange={(e) => setReason(e.target.value)} /></label><button type="button" className="im-btn im-btn-sm im-btn-danger" disabled={busy || !reason.trim()} onClick={() => void act('rejected', reason)}>ثبت برگشت</button><button type="button" className="im-btn im-btn-sm" onClick={() => setReason(null)}>انصراف</button></div>}
        {err && <p className="ex-bad" role="alert" style={{ margin: 0 }}>{err}</p>}
        <Totals t={s.totals} c={s.terms} />
      </section>
      <SignPanel s={s} busy={busy} onReturn={() => setReason('')} />
      <Section title="ریز مدارک" hint="مبلغ هر مدرک از ساختار شکست قرارداد؛ درصد از مرحلهٔ مدرک در پایان تاریخ مبنا." flush><Lines lines={lines} /></Section>
    </div>
  )
}

function Totals({ t, c }: { t: BdTotals; c: BdTerms }) {
  return <table className="bd-totals"><tbody>{totalRows(t, c).map((r) => <tr key={r.label} className={r.kind ? `is-${r.kind}` : undefined}><td>{r.label}</td><td className="n">{r.rate != null ? `${fa(r.rate, 2)}٪` : ''}</td><td className="n">{r.value < 0 ? `(${rial(-r.value)})` : rial(r.value)}</td></tr>)}<tr><td colSpan={3} className="u">مبالغ به ریال{c.amount > 0 ? ` · پیشرفت تجمعی ${pct(t.cum / c.amount, 2)} از ${rial(c.amount)} ریال مبلغ قرارداد` : ''}</td></tr></tbody></table>
}

function Lines({ lines }: { lines: BdLine[] }) {
  const [only, setOnly] = useState(false)
  const shown = only ? lines.filter((l) => l.cumAmount !== l.prevAmount) : lines
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <label className="bd-check"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> فقط مدارک دارای کارکرد در این صورت‌وضعیت ({fa(lines.filter((l) => l.cumAmount !== l.prevAmount).length)} از {fa(lines.length)})</label>
      <div className="fn-tbl-wrap"><table className="ex-lines bd-table">
        <thead><tr><th>شماره</th><th>عنوان</th><th className="n">سهم</th><th className="n">مبلغ مدرک</th><th>مرحله تا تاریخ مبنا</th><th className="n">پیشرفت</th><th className="n">تجمعی</th><th className="n">قبلی</th><th className="n">این صورت‌وضعیت</th></tr></thead>
        <tbody>{groupBy(shown, (l) => canonDiscipline(l.discipline, l.docNo)).map(([g, ls]) => { const sum = (f: (l: BdLine) => number) => rial(ls.reduce((a, l) => a + f(l), 0)); return (
          <Fragment key={g}><tr className="g"><td colSpan={3}>{g} ({fa(ls.length)})</td><td className="n">{sum((l) => l.amount)}</td><td /><td /><td className="n">{sum((l) => l.cumAmount)}</td><td className="n">{sum((l) => l.prevAmount)}</td><td className="n">{sum((l) => l.cumAmount - l.prevAmount)}</td></tr>
            {ls.map((l) => <tr key={l.docId}><td dir="ltr" className="fn-code">{l.docNo}</td><td className="t">{l.title}</td><td className="n">{fa(l.share, 2)}٪</td><td className="n">{rial(l.amount)}</td><td className={l.step === 'no_afd' ? 'ex-bad' : undefined}>{STEP_FA[l.step]}</td><td className="n">{fa(l.pct, 1)}٪</td><td className="n">{rial(l.cumAmount)}</td><td className="n">{rial(l.prevAmount)}</td><td className="n"><b>{rial(l.cumAmount - l.prevAmount)}</b></td></tr>)}</Fragment>) })}
          {!shown.length && <tr><td colSpan={9} style={{ textAlign: 'center', padding: 18 }}>ردیفی نیست.</td></tr>}</tbody>
      </table></div>
    </div>
  )
}
