import { useRef, useState } from 'react'
import { FileSpreadsheet, GitCompareArrows, Library, Loader2 } from 'lucide-react'
import { Chip, Section, fmtD } from '../../../finance/components/fn'
import { act, rpc, uploadFile, useTemplates } from '../../lib/itp/api'
import { readItpFile, type ItpPoint } from '../../lib/itp/parse'
import { ITP_FA, joinPlans, planDiff, planErrors, type Dossier, type FileRef, type Itp, type Template } from '../../lib/itp/model'
import { PlanEditor, emptyPoint } from './PlanEditor'
import { Area, Field, FileLinks, Files, Sheet, fa } from './bits'

interface Draft { id: string | null; kind: 'ITP' | 'QCP'; title: string; doc_no: string; standard: string; notice_days: number; change_note: string; files: FileRef[]; points: ItpPoint[]; notes: string[] }
const fromItp = (i: Itp, asNew: boolean): Draft => ({ id: asNew ? null : i.id, kind: i.kind, title: i.title, doc_no: i.doc_no, standard: i.standard, notice_days: i.notice_days, change_note: asNew ? '' : i.change_note, files: i.files, points: i.points, notes: [] })

/** The plan of these goods: every revision with its file, who prepared, reviewed and approved it, and what changed. */
export function PlanTab({ d, reload }: { d: Dossier; reload: () => void }) {
  const [draft, setDraft] = useState<Draft | null>(null), [view, setView] = useState<Itp | null>(null), [diff, setDiff] = useState<Itp | null>(null), [ask, setAsk] = useState<{ i: Itp; step: 'review' | 'return' | 'approve' } | null>(null), [lib, setLib] = useState(false), [busy, setBusy] = useState(false), [note, setNote] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const maker = d.sides.includes('maker') && d.status === 'open' && !d.book_locked
  const approved = d.itps.find((i) => i.status === 'approved'), open = d.itps.find((i) => !['approved', 'superseded'].includes(i.status))
  const blank = (x: Partial<Draft>): Draft => ({ id: open?.id ?? null, kind: 'ITP', title: d.title, doc_no: '', standard: '', notice_days: approved?.notice_days ?? 3, change_note: '', files: [], points: [], notes: [], ...x })
  const editable = maker && (!open || open.status === 'draft' || open.status === 'returned')
  const readFile = async (f?: File) => {
    if (input.current) input.current.value = ''
    if (!f) return
    setBusy(true); setNote('')
    try {
      const got = await readItpFile(f), path = got.length ? await uploadFile(d.master_project_id, f) : null
      if (!got.length) setNote('در این فایل جدول ITP با ستون‌های شماره، فعالیت و M، C، T پیدا نشد.')
      else setDraft(blank({ title: got[0].title || d.title, doc_no: got[0].docNo, standard: got[0].standard, points: got.flatMap((g) => g.points), notes: [...got.flatMap((g) => g.notes), ...(got.length > 1 ? [`این فایل ${fa(got.length)} جدول دارد: ${got.map((g) => g.title).join('، ')}؛ ایستگاه‌های نامربوط را حذف کنید`] : [])], files: path ? [{ path, name: f.name }] : [] }))
    } catch { setNote('فایل خوانده نشد؛ یک فایل Excel سالم انتخاب کنید.') } finally { setBusy(false) }
  }
  return (
    <Section title="ITP / QCP کالا" hint="نسخهٔ مصوب تغییر نمی‌کند؛ هر تغییر یک ویرایش تازه است که دوباره بررسی و تصویب می‌شود."
      action={editable && <div className="qd-acts"><button className="im-btn im-btn-sm" onClick={() => setLib(true)}><Library size={14} /> از کتابخانه</button><button className="im-btn im-btn-sm" disabled={busy} onClick={() => input.current?.click()}>{busy ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />} از فایل Excel</button>{!open && <button className="im-btn im-btn-sm" onClick={() => setDraft(approved ? fromItp(approved, true) : blank({ points: [emptyPoint('1', '', '1')] }))}>{approved ? 'ویرایش تازه از نسخهٔ مصوب' : 'ورود دستی'}</button>}</div>}>
      <input ref={input} type="file" hidden accept=".xlsx,.xls,.xlsm" onChange={(e) => void readFile(e.target.files?.[0])} />
      {note && <p className="mt-warn-line" role="alert">{note}</p>}
      {!d.itps.length && <p className="im-helper">هنوز ITP ندارد. آن را از کتابخانه بردارید یا فایل Excel مصوب همین کالا را بارگذاری کنید.</p>}
      <div className="qd-cards">{d.itps.map((i) => {
        const me = d.sides, acts: [string, () => void, boolean?][] = []
        if ((i.status === 'draft' || i.status === 'returned') && maker) { acts.push(['ارسال برای بررسی مشاور', async () => { if (me.includes('employer') && !window.confirm('فرستندهٔ ITP نمی‌تواند خودش آن را تصویب کند؛ اگر شما بفرستید، تصویب با شخص دیگری از کارفرما خواهد بود. ارسال شود؟')) return; if (await act('mtl_itp_step', { p_itp: i.id, p_step: 'submit' }, 'ارسال ITP')) reload() }, true], ['ویرایش جدول', () => setDraft(fromItp(i, false))]); if (!i.submitted_at) acts.push(['حذف پیش‌نویس', async () => { if (window.confirm('این پیش‌نویس حذف شود؟') && await act('mtl_itp_step', { p_itp: i.id, p_step: 'delete' }, 'حذف پیش‌نویس')) reload() }]) }
        if (i.status === 'submitted' && me.includes('consultant')) acts.push(['تأیید فنی', () => setAsk({ i, step: 'review' }), true], ['برگشت', () => setAsk({ i, step: 'return' })])
        if (i.status === 'reviewed' && me.includes('employer')) acts.push(['تصویب', () => setAsk({ i, step: 'approve' }), true], ['برگشت', () => setAsk({ i, step: 'return' })])
        return (
          <article key={i.id}><header><b>{i.kind} ویرایش <bdi dir="ltr">{fa(i.rev)}</bdi> <span dir="auto">{i.title}</span></b><Chip tone={ITP_FA[i.status].tone}>{ITP_FA[i.status].label}</Chip></header>
            <p className="im-helper">{[i.doc_no, `${fa(i.points.length)} ایستگاه`, `مهلت دعوت بازرس ${fa(i.notice_days)} روز`, i.standard].filter(Boolean).join(' · ')}</p>
            <p className="im-helper">{[i.prepared_name && `تهیه: ${i.prepared_name}`, i.reviewed_name && `تأیید فنی: ${i.reviewed_name}`, i.approved_name && `تصویب: ${i.approved_name} · ${fmtD(i.approved_at?.slice(0, 10))}`, i.authority && `مرجع: ${i.authority}${i.approval_ref ? ` (${i.approval_ref})` : ''}`].filter(Boolean).join(' · ')}</p>
            {i.change_note && <p dir="auto">علت تغییر: {i.change_note}</p>}{i.review_note && <p dir="auto">{i.status === 'returned' ? 'علت برگشت' : 'نظر مشاور'}: {i.review_note}</p>}<FileLinks files={i.files} />
            <footer>{acts.map(([l, f, main]) => <button key={l} className={`im-btn im-btn-sm${main ? ' im-btn-primary' : ''}`} onClick={f}>{l}</button>)}<button className="im-btn im-btn-sm" onClick={() => setView(i)}>دیدن جدول</button>{d.itps.some((x) => x.rev < i.rev) && <button className="im-btn im-btn-sm" onClick={() => setDiff(i)}><GitCompareArrows size={13} /> تفاوت با ویرایش قبل</button>}</footer>
          </article>
        )
      })}</div>
      {draft && <DraftSheet d={d} start={draft} rev={d.itps.length && !draft.id ? Math.max(...d.itps.map((i) => i.rev)) + 1 : 0} onClose={() => { setDraft(null); reload() }} />}
      {view && <Sheet wide title={`${view.kind} ویرایش ${fa(view.rev)}`} subtitle={ITP_FA[view.status].label} onClose={() => setView(null)}><PlanEditor points={view.points} /></Sheet>}
      {diff && <DiffSheet to={diff} from={[...d.itps].filter((x) => x.rev < diff.rev).sort((a, b) => b.rev - a.rev)[0]} onClose={() => setDiff(null)} />}
      {ask && <StepSheet {...ask} onClose={() => { setAsk(null); reload() }} />}
      {lib && <LibrarySheet onClose={() => setLib(false)} onPick={(t) => { setLib(false); setDraft(blank({ title: t.title, doc_no: t.code, standard: t.standard, points: t.points ?? [] })) }} />}
    </Section>
  )
}

function DraftSheet({ d, start, rev, onClose }: { d: Dossier; start: Draft; rev: number; onClose: () => void }) {
  const [x, setX] = useState(start), set = (p: Partial<Draft>) => setX((v) => ({ ...v, ...p })), isNew = !x.id && rev > 0, [more, setMore] = useState(false)
  return (
    <Sheet wide title={x.id ? 'ویرایش پیش‌نویس ITP' : isNew ? `ویرایش تازهٔ ITP (${fa(rev)})` : 'ITP کالا'} subtitle="پس از ذخیره، پیش‌نویس را برای بررسی مشاور ارسال کنید." submitLabel="ذخیرهٔ پیش‌نویس" disabled={!x.points.length || planErrors(x.points).length > 0 || (isNew && !x.change_note.trim())} onClose={onClose}
      onSubmit={() => act('mtl_itp_save', { p_dossier: d.id, p_itp: x.id, p: { kind: x.kind, title: x.title, doc_no: x.doc_no, standard: x.standard, notice_days: x.notice_days, change_note: x.change_note, files: x.files, points: x.points } }, 'ذخیرهٔ ITP')}>
      {x.notes.length > 0 && <ul className="qd-notes">{x.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      <div className="fn-form-grid"><Field label="نوع"><select aria-label="نوع" value={x.kind} onChange={(e) => set({ kind: e.target.value as 'ITP' })}><option value="ITP">ITP</option><option value="QCP">QCP</option></select></Field><Field label="شمارهٔ مدرک"><input dir="ltr" value={x.doc_no} onChange={(e) => set({ doc_no: e.target.value })} /></Field>
        <Field label="استاندارد مرجع"><input dir="auto" value={x.standard} onChange={(e) => set({ standard: e.target.value })} /></Field><Field label="مهلت دعوت بازرس (روز)" hint="اگر بازرس با دعوت به‌موقع نیاید، Witness با گزارش سازنده و تأیید مشاور بسته می‌شود"><input type="number" min={0} max={90} dir="ltr" value={x.notice_days} onChange={(e) => set({ notice_days: Math.max(0, Math.min(90, Number(e.target.value) || 0)) })} /></Field>
        {(isNew || x.change_note) && <Field label="علت تغییر" required={isNew} span hint={isNew ? 'ایستگاه‌هایی که عنوان، کد، معیار و مرجع آن‌ها عوض نشود با نتیجهٔ خود می‌مانند؛ بقیه دوباره باز می‌شوند و Waiverهای قبلی اعتبار ندارند.' : undefined}><Area label="علت تغییر" rows={2} value={x.change_note} onChange={(change_note) => set({ change_note })} /></Field>}
        <Field label="فایل اصلی" span><Files projectId={d.master_project_id} files={x.files} onChange={(files) => set({ files })} /></Field></div>
      <PlanEditor points={x.points} onChange={(points) => set({ points })} />
      <button type="button" className="im-btn im-btn-sm" onClick={() => setMore(true)}><Library size={13} /> افزودن ایستگاه‌های یک الگوی دیگر</button><p className="im-helper">مثلاً QCP پوشش پس از QCP ساخت همان لوله. مرحله‌های آن پس از مرحله‌های بالا باز می‌شود.</p>
      {more && <LibrarySheet onClose={() => setMore(false)} onPick={(t) => { setMore(false); set({ points: joinPlans(x.points, t.points ?? []) }) }} />}
    </Sheet>
  )
}
function DiffSheet({ from, to, onClose }: { from?: Itp; to: Itp; onClose: () => void }) {
  const rows = from ? planDiff(from.points, to.points) : [], W = { new: ['تازه', 'good'], gone: ['حذف شد', 'bad'], changed: ['تغییر کرد', 'warn'] } as const
  return <Sheet title={`تفاوت ویرایش ${fa(from?.rev ?? 0)} و ${fa(to.rev)}`} onClose={onClose}>{rows.length ? <ul className="qd-diff">{rows.map((r) => <li key={r.no + r.what}><Chip tone={W[r.what][1]}>{W[r.what][0]}</Chip><b dir="ltr">{r.no}</b><span dir="auto">{r.title}</span>{r.fields.length > 0 && <small>{r.fields.join('، ')}</small>}</li>)}</ul> : <p className="im-helper">ایستگاه‌ها تفاوتی ندارند.</p>}</Sheet>
}
function StepSheet({ i, step, onClose }: { i: Itp; step: 'review' | 'return' | 'approve'; onClose: () => void }) {
  const [note, setNote] = useState(''), [authority, setAuthority] = useState(''), [ref, setRef] = useState('')
  if (step === 'approve') return (
    <Sheet signed title={`تصویب ${i.kind} ویرایش ${fa(i.rev)}`} subtitle="با تصویب، نسخه قفل می‌شود و کالا فقط برابر آن بازرسی و ترخیص می‌شود." submitLabel="امضا و تصویب" disabled={!authority.trim()} onClose={onClose} onSubmit={() => act('mtl_itp_approve', { p_itp: i.id, p: { authority, ref } }, 'تصویب ITP')}>
      <Field label="مرجع تصویب" required hint="واحد یا مقام تصویب‌کننده، مثلاً مدیریت کنترل کیفیت"><input value={authority} onChange={(e) => setAuthority(e.target.value)} /></Field><Field label="شمارهٔ نامه یا مدرک تصویب"><input value={ref} onChange={(e) => setRef(e.target.value)} /></Field>
    </Sheet>
  )
  return <Sheet title={step === 'review' ? 'تأیید فنی ITP' : 'برگشت ITP برای اصلاح'} submitLabel={step === 'review' ? 'تأیید و ارسال به کارفرما' : 'برگشت'} danger={step === 'return'} disabled={step === 'return' && !note.trim()} onClose={onClose} onSubmit={() => act('mtl_itp_step', { p_itp: i.id, p_step: step, p_note: note }, 'ثبت نظر دربارهٔ ITP')}><Field label={step === 'review' ? 'نظر فنی' : 'علت برگشت'} required={step === 'return'}><Area label="نظر" value={note} onChange={setNote} /></Field></Sheet>
}
function LibrarySheet({ onPick, onClose }: { onPick: (t: Template) => void; onClose: () => void }) {
  const { data, loading } = useTemplates(), [q, setQ] = useState('')
  const rows = data.filter((t) => t.status === 'approved' && `${t.code} ${t.title} ${t.maker}`.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <Sheet title="انتخاب از کتابخانه" onClose={onClose}><input type="search" placeholder="کد، نام کالا یا کارخانه" aria-label="جست‌وجو" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="qd-pick">{rows.map((t) => <li key={t.id}><button type="button" onClick={async () => { const r = await rpc<Template>('mtl_itp_template_get', { p_id: t.id }, 'خواندن الگو'); if (r.ok) onPick(r.data) }}><b dir="auto">{t.title}</b>{t.maker && <span dir="auto">{t.maker}</span>}<small><bdi dir="ltr">{t.code} · Rev {t.rev}</bdi> · {fa(t.count)} ایستگاه</small></button></li>)}</ul>
      {!rows.length && <p className="im-helper">{loading ? 'در حال خواندن…' : 'الگوی مصوبی با این نام نیست.'}</p>}</Sheet>
  )
}
