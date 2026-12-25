import { LetterNo } from '../../../correspondence/components/LetterField'
import { useMemo, useState } from 'react'
import { Download, FileSpreadsheet, Mail, Trash2, UserCheck } from 'lucide-react'
import { useMasterDataStore } from '../../../masterdata/store/useMasterDataStore'
import { useMaterialControlStore } from '../../store/useMaterialControlStore'
import type { MaterialModel } from '../../lib/control/useMaterialModel'
import { INQUIRY_STAGE_FA, INQUIRY_STATUS_FA, REPLY_COLS, type InquiryRow, type InquiryStage } from '../../lib/control/inquiry'
import { goodsText } from '../../lib/control/employer'
import { writeXlsx } from '../../lib/control/xlsx'
import { openDoc } from '../../lib/control/docs'
import { Chip, DataTable, KpiCard, Section, fmtD, type Col } from '../../../finance/components/fn'
import { FormModal } from '../../../finance/components/FormModal'
import { DocLinks } from '../../components/control/DocFiles'
import { InquiryAnswer } from '../../components/control/InquiryAnswer'
import { InquiryEditor } from '../../components/control/InquiryEditor'
import { ItemDrawer } from '../../components/control/ItemDrawer'
import { fa } from '../../components/control/common'
import type { MatTab } from '../../MaterialApp'
import type { Inquiry } from '../../types'

const STAGES = Object.keys(INQUIRY_STAGE_FA) as InquiryStage[]
/** Goods needed beyond the contract: asked from the employer's stores with one letter, then split between what the employer gives and what the contractor buys. */
export function InquiryPage({ projectId, model: m, rows, inquiries, draftDesign, onGo }: { projectId: string; model: MaterialModel; rows: InquiryRow[]; inquiries: Inquiry[]; draftDesign: boolean; onGo: (t: MatTab, sub?: string) => void }) {
  const cs = useMaterialControlStore()
  const project = useMasterDataStore((s) => s.projects.find((p) => p.id === projectId)?.officialName ?? '')
  const [flt, setFlt] = useState<InquiryStage | ''>('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [edit, setEdit] = useState<Inquiry | 'new' | null>(null)
  const [answer, setAnswer] = useState<Inquiry | null>(null)
  const [drop, setDrop] = useState<Inquiry | null>(null)
  const [hand, setHand] = useState<InquiryRow[] | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const canDecide = cs.can(projectId, 'decide_discrepancy'), canWrite = canDecide || cs.can(projectId, 'approve_change')
  const byId = useMemo(() => new Map(m.materials.map((x) => [x.id, x])), [m.materials])
  const of = (s: InquiryStage) => rows.filter((r) => r.stage === s)
  const ask = of('ask'), rest = of('rest'), shown = rows.filter((r) => !flt || r.stage === flt)
  const chosen = ask.filter((r) => picked.has(r.material.id))
  const linesOf = (i: Inquiry) => cs.inquiryLines.filter((l) => l.inquiryId === i.id)
  const extra = (r: InquiryRow) => (r.material.contractQty ?? 0) > 0 || r.material.unitPrice > 0

  const cols: Col<InquiryRow>[] = [
    ...(canWrite && ask.length ? [{ key: 'x', label: '', w: 34, render: (r: InquiryRow) => (r.stage === 'ask' ? <input type="checkbox" style={{ width: 'auto' }} aria-label={`انتخاب ${r.material.description} برای نامه`} checked={picked.has(r.material.id)} onClick={(e) => e.stopPropagation()} onChange={(e) => { const n = new Set(picked); if (e.target.checked) n.add(r.material.id); else n.delete(r.material.id); setPicked(n) }} /> : null) } as Col<InquiryRow>] : []),
    { key: 'n', label: 'کالا', render: (r) => <><span className="strong">{r.material.description || r.material.materialCode}</span><span className="sub">{[r.material.materialCode, goodsText(r.material)].filter(Boolean).join(' · ')}</span></>, sort: (r) => r.material.description },
    { key: 'v', label: 'طراحی', num: true, hint: 'مقدار طراحی تفصیلی؛ زیر آن مقدار پیمان و تعهد کارفرما', render: (r) => { const p = m.positions.get(r.material.id)!; return <>{fa(p.detailQty ?? 0, 2)}<span className="sub">پیمان {fa(p.contractQty, 2)}{p.employerQty > 0 ? ` · کارفرما ${fa(p.employerQty, 2)}` : ''}</span></> } },
    { key: 'd', label: 'مازاد بر پیمان', num: true, hint: 'طراحی منهای پیمان منهای تعهد کارفرما، در زمان استعلام', render: (r) => <>{fa(r.asked || r.need, 2)}<span className="sub">{r.material.unit}</span></>, sort: (r) => r.asked || r.need },
    { key: 'a', label: 'موجودی انبار', num: true, render: (r) => (r.line?.available == null ? '—' : <>{fa(r.line.available, 2)}{r.line.available > 0 && <span className="sub" style={{ color: r.line.suitable ? undefined : 'var(--im-coral)' }}>{r.line.suitable ? r.line.place || 'مناسب' : `نامناسب: ${r.line.note}`}</span>}</>) },
    { key: 'e', label: 'تأمین کارفرما', num: true, render: (r) => (r.byEmployer > 0 ? <b>{fa(r.byEmployer, 2)}</b> : '—'), sort: (r) => r.byEmployer },
    { key: 'c', label: 'خرید پیمانکار', num: true, render: (r) => (r.byContractor > 0 ? <b>{fa(r.byContractor, 2)}</b> : '—'), sort: (r) => r.byContractor },
    { key: 's', label: 'وضعیت', render: (r) => <><Chip tone={INQUIRY_STAGE_FA[r.stage].tone}>{INQUIRY_STAGE_FA[r.stage].label}</Chip>{(r.inquiry || r.note) && <span className="sub">{[r.inquiry && `نامهٔ ${r.inquiry.letterNo}`, r.note].filter(Boolean).join(' · ')}</span>}</>, sort: (r) => STAGES.indexOf(r.stage) },
    ...(canDecide && rest.length ? [{ key: 'b', label: '', render: (r: InquiryRow) => (r.stage === 'rest' ? <button className="im-btn im-btn-sm no-print" onClick={(e) => { e.stopPropagation(); setHand([r]) }}>سپردن به پیمانکار</button> : null) } as Col<InquiryRow>] : []),
  ]
  const letterCols: Col<Inquiry>[] = [
    { key: 'n', label: 'شماره', render: (i) => <><b>{i.letterNo ? <LetterNo projectId={projectId} no={i.letterNo} /> : '—'}</b><span className="sub">{fmtD(i.letterDate)}</span></>, sort: (i) => i.letterDate ?? '' },
    { key: 's', label: 'موضوع', render: (i) => <>{i.subject}<span className="sub">{fa(linesOf(i).length)} قلم · {i.recipient}</span></> },
    { key: 'r', label: 'پاسخ', render: (i) => (i.status === 'answered' ? <>{i.replyNo ? <LetterNo projectId={projectId} no={i.replyNo} /> : 'بدون شماره'}<span className="sub">{fmtD(i.replyDate)} · {fa(linesOf(i).filter((l) => l.accepted > 0).length)} قلم تأمین شد</span></> : i.status === 'cancelled' ? <span className="sub">{i.replyNote}</span> : i.replyBy ? <span style={{ color: i.status === 'sent' && i.replyBy < m.today ? 'var(--im-coral)' : undefined }}>مهلت {fmtD(i.replyBy)}</span> : '—') },
    { key: 'f', label: 'فایل‌ها', render: (i) => <span style={{ display: 'grid', gap: 2, justifyItems: 'start' }}>{i.filePath && <button className="mt-linkbtn" onClick={() => void openDoc(i.filePath!)}>نامهٔ صادرشده (PDF)</button>}<DocLinks files={[...i.attachments, ...i.replyFiles]} /></span> },
    { key: 'x', label: 'وضعیت', render: (i) => <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}><Chip tone={INQUIRY_STATUS_FA[i.status].tone}>{INQUIRY_STATUS_FA[i.status].label}</Chip>
      {i.status === 'sent' && <button className="im-btn im-btn-sm no-print" title="فایلی که انبار پر می‌کند و هنگام ثبت پاسخ خوانده می‌شود" onClick={() => void replyForm(i)}><FileSpreadsheet size={13} /> فرم پاسخ اکسل</button>}
      {canWrite && <>
        {i.status === 'draft' && <button className="im-btn im-btn-sm no-print" onClick={() => setEdit(i)}>ادامه و صدور</button>}
        {i.status === 'sent' && <><button className="im-btn im-btn-primary im-btn-sm no-print" onClick={() => setAnswer(i)}>ثبت پاسخ</button><button className="im-btn im-btn-sm no-print" onClick={() => setDrop(i)}>پاسخی نیامد</button></>}
        {i.status === 'answered' && <button className="im-btn im-btn-sm no-print" onClick={() => setAnswer(i)}>اصلاح پاسخ</button>}
        {i.status === 'draft' && <button className="im-btn im-btn-sm no-print" aria-label={`حذف پیش‌نویس ${i.letterNo}`} onClick={() => { if (window.confirm('این پیش‌نویس حذف شود؟')) void cs.closeInquiry(i.id, '') }}><Trash2 size={13} /></button>}
      </>}</span> },
  ]
  const replyForm = (i: Inquiry) => writeXlsx(linesOf(i).map((l) => { const x = byId.get(l.materialId); return { [REPLY_COLS.uid]: x?.itemUid ?? '', 'کد': x?.materialCode ?? '', 'شرح': x?.description ?? '', 'مشخصات': goodsText(x), 'واحد': x?.unit ?? '', [REPLY_COLS.qty]: l.qty, [REPLY_COLS.available]: '', [REPLY_COLS.suitable]: '', [REPLY_COLS.place]: '', [REPLY_COLS.test]: '', [REPLY_COLS.note]: '' } }), `inquiry-${i.letterNo.replace(/[^\w.-]+/g, '-')}.xlsx`, 'پاسخ انبار')
  const toXlsx = () => writeXlsx(shown.map((r) => ({ 'کد یکتا': r.material.itemUid, 'کد': r.material.materialCode, 'شرح': r.material.description, 'مشخصات': goodsText(r.material), 'واحد': r.material.unit, 'مقدار طراحی': r.material.detailQty, 'مقدار پیمان': r.material.contractQty ?? 0, 'مازاد بر پیمان': r.asked || r.need, 'موجودی انبار': r.line?.available ?? '', 'مناسب': r.line?.suitable == null ? '' : r.line.suitable ? 'بله' : 'خیر', 'انبار': r.line?.place ?? '', 'تأمین کارفرما': r.byEmployer, 'خرید پیمانکار': r.byContractor, 'وضعیت': INQUIRY_STAGE_FA[r.stage].label, 'نامه': r.inquiry?.letterNo ?? '' })), 'store-inquiry.xlsx', 'استعلام انبار')

  return (
    <>
      <div className="fn-kpis">
        <KpiCard i={0} label="استعلام نشده" value={fa(ask.length)} tone={ask.length ? 'warn' : 'good'} hint="کالایی که طراحی بیش از جمع پیمان و تعهد کارفرما می‌خواهد" onClick={() => setFlt('ask')} />
        <KpiCard i={1} label="منتظر پاسخ انبار" value={fa(of('wait').length)} tone={of('wait').length ? 'warn' : 'good'} onClick={() => setFlt('wait')} />
        <KpiCard i={2} label="تأمین با کارفرما" value={fa(rows.filter((r) => r.byEmployer > 0).length)} sub="کالای خارج از MTO" onClick={() => setFlt('employer')} />
        <KpiCard i={3} label="برای ابلاغ به پیمانکار" value={fa(rest.length)} tone={rest.length ? 'warn' : 'good'} onClick={() => setFlt('rest')} />
      </div>
      {draftDesign && <div className="mt-warn no-print" style={{ alignItems: 'center' }}><div style={{ flex: 1 }}>ویرایش تازهٔ طراحی هنوز نهایی نشده و مقدارهای آن در این فهرست نیست.</div><button className="im-btn im-btn-sm" onClick={() => onGo('mto', 'match')}>ادامهٔ تطبیق</button></div>}
      <div className="mt-filters no-print">
        <div className="mt-pills"><button className={`mt-pill${!flt ? ' on' : ''}`} onClick={() => setFlt('')}>همه<em>{fa(rows.length)}</em></button>{STAGES.filter((s) => of(s).length).map((s) => <button key={s} className={`mt-pill${flt === s ? ' on' : ''}`} onClick={() => setFlt(s)}>{INQUIRY_STAGE_FA[s].label}<em>{fa(of(s).length)}</em></button>)}</div>
        <span style={{ marginInlineStart: 'auto', display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
          <button className="im-btn im-btn-sm" disabled={!shown.length} onClick={() => void toXlsx()}><Download size={13} /> اکسل</button>
          {canDecide && rest.length > 0 && <button className={`im-btn im-btn-sm${ask.length ? '' : ' im-btn-primary'}`} onClick={() => setHand(rest)}><UserCheck size={13} /> سپردن باقی‌مانده به پیمانکار ({fa(rest.length)})</button>}
          {canWrite && ask.length > 0 && <button className="im-btn im-btn-primary im-btn-sm" onClick={() => setEdit('new')}><Mail size={13} /> نامهٔ استعلام ({fa(chosen.length || ask.length)} قلم)</button>}
        </span>
      </div>
      <DataTable cols={cols} rows={shown} rowKey={(r) => r.material.id} onRow={(r) => setOpen(r.material.id)} empty={rows.length ? 'قلمی با این فیلتر نیست.' : 'کالایی مازاد بر پیمان نیاز به خرید ندارد. این فهرست خودکار از مقایسهٔ پیمان، کالای کارفرما و طراحی ساخته می‌شود.'} />
      <Section title="نامه‌های استعلام" hint="نامه به تدارکات کالای کارفرما و پاسخ آن" flush>
        <DataTable cols={letterCols} rows={inquiries} rowKey={(i) => i.id} empty="هنوز نامهٔ استعلامی ساخته نشده است." />
      </Section>
      {edit && <InquiryEditor key={edit === 'new' ? 'new' : edit.id} projectId={projectId} project={project} today={m.today} inquiry={edit === 'new' ? null : edit} rows={rows} picked={chosen.map((r) => r.material.id)} onClose={() => { setEdit(null); setPicked(new Set()) }} />}
      {answer && <InquiryAnswer key={answer.id} projectId={projectId} model={m} inquiry={answer} onClose={() => setAnswer(null)} />}
      {drop && <FormModal title={`کنار گذاشتن نامهٔ ${drop.letterNo}`} subtitle="قلم‌های آن دوباره قابل استعلام می‌شود" submitLabel="ثبت" onClose={() => setDrop(null)} fields={[{ key: 'note', label: 'علت', kind: 'area', required: true, span: 2 }]} initial={{ note: '' }} onSubmit={(v) => cs.closeInquiry(drop.id, String(v.note))} />}
      {hand && <FormModal title="سپردن خرید به پیمانکار" subtitle={`${fa(hand.length)} قلم که کارفرما نمی‌تواند تأمین کند`} submitLabel="ثبت تصمیم" onClose={() => setHand(null)}
        fields={[{ key: 'note', label: 'دلیل تصمیم', kind: 'area', required: true, span: 2 }]} initial={{ note: `پس از استعلام از انبارهای کارفرما (نامهٔ ${[...new Set(hand.map((r) => r.inquiry?.letterNo).filter(Boolean))].join('، ')}) تأمین نشد.` }}
        extra={<ul style={{ margin: 0, paddingInlineStart: 18, display: 'grid', gap: 4, fontSize: 13, maxHeight: 220, overflowY: 'auto' }}>{hand.map((r) => <li key={r.material.id}><b>{r.material.description || r.material.materialCode}</b>: {fa(r.need, 2)} {r.material.unit} — {extra(r) ? 'اضافه کار با قیمت پیمان' : 'اول از پیمانکار قیمت گرفته می‌شود'}</li>)}</ul>}
        preview={() => <span>این تصمیم در «مغایرت‌ها» ثبت می‌شود. اضافه کار پس از تأیید شخص دیگر، و کالای بدون قیمت پس از تأیید قیمت، با نامه به پیمانکار ابلاغ می‌شود.</span>}
        onSubmit={async (v) => { const n = await cs.inquiryToContractor(projectId, hand.map((r) => r.material.id), String(v.note)); if (n == null) return false; onGo('mto', hand.some(extra) ? 'discrepancy' : 'register') }} />}
      {open && <ItemDrawer model={m} materialId={open} onClose={() => setOpen(null)} />}
    </>
  )
}
