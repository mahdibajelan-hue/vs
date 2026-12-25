import { LetterNo } from '../../../correspondence/components/LetterField'
import { useMemo, useState } from 'react'
import { Download, FilePlus2, Mail, Trash2 } from 'lucide-react'
import { useMasterDataStore } from '../../../masterdata/store/useMasterDataStore'
import { useAuthStore } from '../../../../store/useAuthStore'
import { projectParties } from '../../../execution/lib/projectParties'
import { useMaterialControlStore } from '../../store/useMaterialControlStore'
import type { MaterialModel } from '../../lib/control/useMaterialModel'
import { writeXlsx } from '../../lib/control/xlsx'
import { openDoc } from '../../lib/control/docs'
import { Chip, DataTable, KpiCard, Section, fmtD, type Col } from '../../../finance/components/fn'
import { FormModal } from '../../../finance/components/FormModal'
import { bn, fa } from '../../components/control/common'
import { ItemDrawer } from '../../components/control/ItemDrawer'
import { LetterEditor } from '../../components/control/LetterEditor'
import { DocFiles, type DocFile } from '../../components/control/DocFiles'
import { LETTER_KIND_FA, STAGE_FA, TYPE_LABEL_FA, letterItem, registerTotals, waitsForLetter, type RegisterRow } from '../../lib/control/register'
import type { MtlLetter, RegisterType } from '../../types'

type Flt = 'all' | RegisterType
/** Everything added to, taken out of or bought outside the contract MTO, with its money, letters and documents. */
export function RegisterPage({ projectId, model: m, rows }: { projectId: string; model: MaterialModel; rows: RegisterRow[] }) {
  const cs = useMaterialControlStore()
  const md = useMasterDataStore()
  const uid = useAuthStore((s) => s.profile?.id ?? null)
  const isAdmin = useAuthStore((s) => !!s.profile?.isAdmin)
  const project = md.projects.find((p) => p.id === projectId)
  const parties = projectParties(project, md.organizations)
  const [flt, setFlt] = useState<Flt>('all')
  const [open, setOpen] = useState<string | null>(null)
  const [edit, setEdit] = useState<{ kind: 'notice' | 'price_request'; letter: MtlLetter | null } | null>(null)
  const [record, setRecord] = useState<RegisterRow | 'new' | null>(null)
  const [price, setPrice] = useState<RegisterRow | null>(null)
  const [answer, setAnswer] = useState<{ r: RegisterRow; approve: boolean } | null>(null)
  const t = useMemo(() => registerTotals(rows, m.materials), [rows, m.materials])
  const letters = cs.letters.filter((l) => l.masterProjectId === projectId)
  const canWrite = cs.can(projectId, 'decide_discrepancy') || cs.can(projectId, 'approve_change'), canPrice = cs.can(projectId, 'edit_items') || cs.can(projectId, 'decide_discrepancy'), canApprove = cs.can(projectId, 'approve_change')
  const count = (k: RegisterType) => rows.filter((r) => r.type === k).length
  const tally = (k: RegisterType) => { const n = rows.filter((r) => r.type === k && r.settled).length, w = count(k) - n; return `${fa(n)} قلم تأییدشده${w ? ` · ${fa(w)} مورد دیگر` : ''}` }
  const ready = rows.filter((r) => waitsForLetter(r, 'notice')).length, ask = rows.filter((r) => waitsForLetter(r, 'price_request')).length
  const shown = rows.filter((r) => flt === 'all' || r.type === flt)
  const stop = (f: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); f() }
  const signed = (r: RegisterRow) => (r.type === 'deduct' ? -1 : 1) * r.qty * r.price

  const cols: Col<RegisterRow>[] = [
    { key: 't', label: 'نوع', render: (r) => <><Chip tone={r.type === 'deduct' ? 'warn' : r.type === 'extra' ? 'good' : 'neutral'}>{TYPE_LABEL_FA[r.type]}</Chip>{r.byEmployer && <span className="sub">تأمین با کارفرما</span>}</>, sort: (r) => r.type },
    { key: 'n', label: 'قلم', render: (r) => <><span className="strong">{r.material.description || r.material.materialCode}</span><span className="sub fn-code">{[r.material.materialCode, r.material.size].filter(Boolean).join(' · ')}</span></>, sort: (r) => r.material.description },
    { key: 'v', label: 'پیمان ← جدید', num: true, render: (r) => (r.byEmployer ? '—' : <>{fa(r.from, 2)} ← <b>{fa(r.to, 2)}</b></>) },
    { key: 'q', label: 'مقدار', num: true, render: (r) => <>{r.type === 'deduct' ? '−' : '+'}{fa(r.qty, 2)}<span className="sub">{r.material.unit}</span></>, sort: (r) => r.qty },
    { key: 'p', label: 'قیمت واحد (ریال)', num: true, render: (r) => (r.byEmployer ? '—' : r.price ? <>{fa(r.price, 2)}{r.quote && <span className="sub">{r.stage === 'quote_wait' ? 'پیشنهاد پیمانکار' : 'کشف قیمت'}</span>}</> : <Chip tone="warn">بدون قیمت</Chip>), sort: (r) => r.price },
    { key: 'a', label: 'مبلغ (میلیارد ریال)', num: true, render: (r) => (r.price && !r.byEmployer ? `${signed(r) < 0 ? '−' : '+'}${bn(Math.abs(signed(r)), 3)}` : '—'), sort: signed },
    { key: 'l', label: 'نامه و سند', render: (r) => <>{r.letters.filter((l) => l.status === 'issued').map((l) => <span key={l.id} style={{ display: 'block' }}>{LETTER_KIND_FA[l.kind]}: <b>{l.letterNo}</b></span>)}{r.docRef && <span className="sub">{r.docRef}</span>}{r.quote?.filePath && <button className="mt-linkbtn" onClick={stop(() => void openDoc(r.quote!.filePath!))}>سند قیمت</button>}</> },
    { key: 's', label: 'وضعیت', render: (r) => <><Chip tone={STAGE_FA[r.stage].tone}>{STAGE_FA[r.stage].label}</Chip>{(r.stage === 'ask_price' || r.stage === 'price_wait') && r.quote?.status === 'rejected' && <span className="sub">قیمت قبلی ({fa(r.quote.unitPrice, 2)}) رد شد: {r.quote.decisionNote}</span>}</>, sort: (r) => r.stage },
    { key: 'x', label: 'اقدام', render: (r) => <span className="no-print" style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap' }}>
      {r.stage === 'quote_wait' && canApprove && r.quote && (r.quote.submittedBy !== uid || isAdmin) && <><button className="im-btn im-btn-primary im-btn-sm" onClick={stop(() => setAnswer({ r, approve: true }))}>تأیید قیمت</button><button className="im-btn im-btn-sm" onClick={stop(() => setAnswer({ r, approve: false }))}>رد</button></>}
      {canPrice && (r.stage === 'ask_price' || r.stage === 'price_wait' || (r.stage === 'quote_wait' && r.quote?.submittedBy === uid)) && <button className="im-btn im-btn-sm" onClick={stop(() => setPrice(r))}>{r.stage === 'quote_wait' ? 'اصلاح قیمت' : 'ثبت قیمت پیمانکار'}</button>}
      {(canPrice || canWrite) && <button className="im-btn im-btn-sm" title="افزودن نامه یا سند دربارهٔ این قلم" onClick={stop(() => setRecord(r))}><FilePlus2 size={13} /> سند</button>}
    </span> },
  ]
  const letterCols: Col<MtlLetter>[] = [
    { key: 'k', label: 'نوع', render: (l) => LETTER_KIND_FA[l.kind], sort: (l) => l.kind },
    { key: 'n', label: 'شماره', render: (l) => <b>{l.letterNo ? <LetterNo projectId={projectId} no={l.letterNo} /> : '—'}</b>, sort: (l) => l.letterNo },
    { key: 'd', label: 'تاریخ', render: (l) => fmtD(l.letterDate), sort: (l) => l.letterDate ?? '' },
    { key: 's', label: 'موضوع', render: (l) => <>{l.subject}<span className="sub">{[l.items.length ? `${fa(l.items.length)} قلم` : '', l.recipient].filter(Boolean).join(' · ')}</span></> },
    { key: 'f', label: 'فایل‌ها', render: (l) => <span style={{ display: 'grid', gap: 2, justifyItems: 'start' }}>{l.filePath && <button className="mt-linkbtn" onClick={() => void openDoc(l.filePath!)}>نامهٔ صادرشده (PDF)</button>}{l.attachments.map((f) => <button key={f.path} className="mt-linkbtn" onClick={() => void openDoc(f.path)}>{f.name}</button>)}</span> },
    { key: 'x', label: 'وضعیت', render: (l) => <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><Chip tone={l.kind === 'record' ? 'neutral' : l.status === 'issued' ? 'good' : 'warn'}>{l.kind === 'record' ? 'ثبت شد' : l.status === 'issued' ? 'صادر شد' : 'پیش‌نویس'}</Chip>
      {l.status === 'draft' && canWrite && l.kind !== 'record' && <button className="im-btn im-btn-sm no-print" onClick={() => setEdit({ kind: l.kind as 'notice' | 'price_request', letter: l })}>ادامه و صدور</button>}
      {(l.status === 'draft' || l.kind === 'record') && (canWrite || l.createdBy === uid) && <button className="im-btn im-btn-sm no-print" aria-label={`حذف ${l.letterNo || 'پیش‌نویس'}`} onClick={() => { if (window.confirm(l.kind === 'record' ? `سابقهٔ «${l.subject}» حذف شود؟` : 'این پیش‌نویس حذف شود؟')) void cs.removeLetter(l.id) }}><Trash2 size={13} /></button>}</span> },
  ]
  const toXlsx = () => writeXlsx(shown.map((r) => ({ 'نوع': TYPE_LABEL_FA[r.type], 'تأمین‌کننده': r.byEmployer ? 'کارفرما' : 'پیمانکار', 'کد یکتا': r.material.itemUid, 'کد': r.material.materialCode, 'قلم': r.material.description, 'سایز': r.material.size, 'واحد': r.material.unit, 'مقدار پیمان پیش از تغییر': r.from, 'مقدار جدید': r.to, 'مقدار کسر یا اضافه': r.type === 'deduct' ? -r.qty : r.qty, 'قیمت واحد (ریال)': r.price || '', 'مبلغ (ریال)': r.price && !r.byEmployer ? signed(r) : '', 'وضعیت': STAGE_FA[r.stage].label, 'شمارهٔ نامه‌ها': r.letters.filter((l) => l.status === 'issued').map((l) => l.letterNo).join('، '), 'سند تصمیم': r.docRef, 'دلیل': r.reason })), 'اضافه-کسر-خرید-جدید.xlsx', 'اضافه، کسر و خرید جدید')

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div className="fn-kpis">
        <KpiCard i={0} label="کسر کار" value={bn(t.deduct, 2)} unit="میلیارد ریال" sub={tally('deduct')} onClick={() => setFlt('deduct')} />
        <KpiCard i={1} label="اضافه کار" value={bn(t.extra, 2)} unit="میلیارد ریال" sub={tally('extra')} onClick={() => setFlt('extra')} />
        <KpiCard i={2} label="خرید جدید" value={bn(t.new, 2)} unit="میلیارد ریال" sub={tally('new')} hint="قلم‌هایی که در MTO پیمان نبوده‌اند" onClick={() => setFlt('new')} />
        <KpiCard i={3} label="اثر خالص بر پیمان" value={`${t.net < 0 ? '−' : t.net > 0 ? '+' : ''}${bn(Math.abs(t.net), 2)}`} unit="میلیارد ریال" tone={t.net > 0 ? 'warn' : 'neutral'} sub={t.original > 0 ? `${fa((t.net / t.original) * 100, 1)}٪ مبلغ اولیهٔ MTO پیمان` : undefined} hint="مبلغ‌ها فقط از تغییرهای تأییدشده و با قیمت پیمان (برای خرید جدید، قیمت تأییدشده) حساب می‌شود؛ تعدیل در آن نیست." />
      </div>
      {t.unpriced > 0 && <div className="mt-warn"><div>{fa(t.unpriced)} قلم تأییدشده قیمت واحد ندارد و در مبلغ‌ها نیامده است.</div></div>}
      <div className="mt-filters no-print">
        <div className="mt-pills">{(['all', 'deduct', 'extra', 'new'] as Flt[]).map((k) => <button key={k} className={`mt-pill${flt === k ? ' on' : ''}`} onClick={() => setFlt(k)}>{k === 'all' ? 'همه' : TYPE_LABEL_FA[k]}<em>{fa(k === 'all' ? rows.length : count(k))}</em></button>)}</div>
        <span style={{ marginInlineStart: 'auto', display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
          {rows.length > 0 && <button className="im-btn im-btn-sm" onClick={() => void toXlsx()}><Download size={13} /> اکسل</button>}
          {canWrite && ask > 0 && <button className={`im-btn im-btn-sm${ready ? '' : ' im-btn-primary'}`} onClick={() => setEdit({ kind: 'price_request', letter: null })}><Mail size={13} /> نامهٔ درخواست قیمت ({fa(ask)})</button>}
          {canWrite && ready > 0 && <button className="im-btn im-btn-primary im-btn-sm" onClick={() => setEdit({ kind: 'notice', letter: null })}><Mail size={13} /> نامهٔ ابلاغ به پیمانکار ({fa(ready)})</button>}
        </span>
      </div>
      <DataTable cols={cols} rows={shown} rowKey={(r) => r.ref} onRow={(r) => setOpen(r.material.id)} empty="هنوز کسر کار، اضافه کار یا خرید جدیدی تصویب نشده است. تصمیم‌ها در «مغایرت‌ها» گرفته می‌شود و خودکار اینجا می‌آید." />
      <Section title="نامه‌ها و سوابق" hint="نامه‌هایی که از همین‌جا صادر می‌شود و نامه‌ها و مدارک دیگری که بارگذاری می‌کنید." action={(canPrice || canWrite) ? <button className="im-btn im-btn-sm no-print" onClick={() => setRecord('new')}><FilePlus2 size={13} /> ثبت نامه یا سند</button> : undefined} flush>
        <DataTable cols={letterCols} rows={letters} rowKey={(l) => l.id} empty="نامه یا سندی ثبت نشده است." />
      </Section>

      {edit && <LetterEditor key={edit.letter?.id ?? edit.kind} projectId={projectId} project={project?.officialName ?? ''} contractor={parties.contractor?.name ?? ''} consultant={parties.consultant?.name ?? ''} today={m.today} kind={edit.kind} letter={edit.letter} rows={rows} onClose={() => setEdit(null)} />}
      {record && <RecordForm projectId={projectId} row={record === 'new' ? null : record} today={m.today} onClose={() => setRecord(null)} />}
      {price && <PriceForm projectId={projectId} row={price} onClose={() => setPrice(null)} />}
      {answer?.r.quote && <FormModal title={answer.approve ? 'تأیید قیمت و اجازهٔ خرید' : 'رد قیمت'} subtitle={answer.r.material.description} submitLabel={answer.approve ? 'تأیید قیمت' : 'رد قیمت'} onClose={() => setAnswer(null)}
        fields={[{ key: 'note', label: answer.approve ? 'توضیح (اختیاری)' : 'علت رد', kind: 'area', required: !answer.approve, span: 2 }]} initial={{ note: '' }}
        preview={() => <span>{fa(answer.r.qty, 2)} {answer.r.material.unit} × {fa(answer.r.price, 2)} = <b>{fa(answer.r.qty * answer.r.price)} ریال</b>. {answer.approve ? 'قلم با همین مقدار و قیمت به پیمان اضافه و آمادهٔ ابلاغ می‌شود.' : 'پیمانکار می‌تواند قیمت تازه‌ای ثبت کند.'}</span>}
        onSubmit={(v) => cs.decideQuote(answer.r.quote!.id, answer.approve, String(v.note ?? ''))} />}
      {open && <ItemDrawer model={m} materialId={open} onClose={() => setOpen(null)} />}
    </div>
  )
}

/** the contractor's price for goods outside the contract, with the papers behind it */
function PriceForm({ projectId, row, onClose }: { projectId: string; row: RegisterRow; onClose: () => void }) {
  const submit = useMaterialControlStore((s) => s.submitQuote)
  const [files, setFiles] = useState<DocFile[]>([])
  return <FormModal title="قیمت پیمانکار برای خرید جدید" subtitle={`${row.material.description} · ${fa(row.qty, 2)} ${row.material.unit}`} submitLabel="ثبت و ارسال برای کارفرما" onClose={onClose}
    fields={[{ key: 'price', label: `قیمت واحد (ریال برای هر ${row.material.unit || 'واحد'})`, kind: 'money', required: true }, { key: 'supplier', label: 'فروشنده', kind: 'text' }, { key: 'letter', label: 'شمارهٔ نامهٔ پیمانکار', kind: 'letter', letters: { project: projectId, dir: 'in' } }, { key: 'note', label: 'توضیح (زمان تحویل، اعتبار قیمت، …)', kind: 'area', span: 2 }]}
    initial={{ price: 0, supplier: '', letter: '', note: '' }}
    preview={(v) => <span>مبلغ کل: <b>{fa(row.qty * Number(v.price || 0))} ریال</b></span>}
    extra={<div className="im-field"><label>استعلام یا پیش‌فاکتور</label><DocFiles projectId={projectId} files={files} onChange={setFiles} single /></div>}
    onSubmit={(v) => submit(row.ref.slice(2), { unitPrice: Number(v.price), supplier: String(v.supplier ?? ''), letterNo: String(v.letter ?? ''), note: String(v.note ?? ''), filePath: files[0]?.path ?? '', fileName: files[0]?.name ?? '' })} />
}

/** a letter or document written elsewhere, with its number and files */
function RecordForm({ projectId, row, today, onClose }: { projectId: string; row: RegisterRow | null; today: string; onClose: () => void }) {
  const save = useMaterialControlStore((s) => s.saveLetter)
  const [files, setFiles] = useState<DocFile[]>([])
  return <FormModal title="ثبت نامه یا سند" subtitle={row ? `دربارهٔ ${row.material.description}` : 'نامهٔ دریافتی، صورت‌جلسه، استعلام یا هر سند دیگر'} onClose={onClose}
    fields={[{ key: 'no', label: 'شمارهٔ نامه یا سند', kind: 'letter', letters: { project: projectId, date: 'date' }, required: true }, { key: 'date', label: 'تاریخ', kind: 'date' }, { key: 'subject', label: 'موضوع', kind: 'text', required: true, span: 2 }, { key: 'party', label: 'فرستنده یا گیرنده', kind: 'text', span: 2 }]}
    initial={{ no: '', date: today, subject: '', party: '' }}
    extra={<div className="im-field"><label>فایل‌ها</label><DocFiles projectId={projectId} files={files} onChange={setFiles} /></div>}
    onSubmit={async (v) => !!(await save(projectId, null, { kind: 'record', letterNo: String(v.no), letterDate: (v.date as string) || null, recipient: String(v.party ?? ''), cc: '', subject: String(v.subject), body: '', terms: '', signerName: '', signerTitle: '', replyBy: null, withPrices: true, items: row ? [letterItem(row)] : [], attachments: files }))} />
}
