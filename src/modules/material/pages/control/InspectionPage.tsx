import { lightHtml } from '../../../../components/common/DocMark'
import { usePaperParties } from '../../../../lib/paperParties'
import { useMemo, useState } from 'react'
import { free, left } from '../../lib/control/orderTrack'
import { Download, FileText, Plus, Printer, X } from 'lucide-react'
import { ModalPortal } from '../../../../components/common/ModalPortal'
import { openPrintDocument } from '../../../../lib/printWindow'
import { todayTehran } from '../../../../lib/today'
import { useAuthStore } from '../../../../store/useAuthStore'
import { useMasterDataStore } from '../../../masterdata/store/useMasterDataStore'
import { FormModal, type FieldDef } from '../../../finance/components/FormModal'
import { Chip, DataTable, KpiCard, Section, fmtD, type Col } from '../../../finance/components/fn'
import { AnalysisEditor } from '../../components/control/AnalysisEditor'
import { DecInput } from '../../components/control/DecInput'
import { DocFiles, DocLinks, type DocFile } from '../../components/control/DocFiles'
import { fa, qtyText } from '../../components/control/common'
import { openDoc } from '../../lib/control/docs'
import { goodsText } from '../../lib/control/employer'
import { inspectionReportFormHtml, inspectionRequestHtml } from '../../lib/control/formPapers'
import { INSPECTION_POINT_FA, INSPECTION_RESULT_FA, INSPECTION_STAGE_FA, LOG_FA, PAYER_FA, VERDICT_FA, attendText, inspectionCost, inspectionMoves, stageOf, nextNo, payerTotals, type InspectionMove, type PayerTotal } from '../../lib/control/thirdParty'
import { useMaterialModel, type MaterialModel } from '../../lib/control/useMaterialModel'
import { writeXlsx } from '../../lib/control/xlsx'
import { useMaterialControlStore } from '../../store/useMaterialControlStore'
import { openDossier } from '../../lib/itp/place'
import { useTpiRule } from '../../lib/itp/api'
import type { MatTab } from '../../lib/control/nav'
import type { Inspection, InspectionItem } from '../../types'

const print = (html: string, mark?: Promise<string>) => openPrintDocument(html, { print: true, delay: 700, mark })
const options = (x: Record<string, string>) => Object.entries(x).map(([value, label]) => ({ value, label }))
const labels = (x: Record<string, { label: string }>) => Object.entries(x).map(([value, { label }]) => ({ value, label }))
const MOVE_FA: Record<InspectionMove, string> = { edit: 'اصلاح درخواست', assign: 'هماهنگی با شرکت بازرسی', return: 'برگشت به پیمانکار', report: 'ثبت گزارش بازرس', analyse: 'گزارش تحلیلی', decide: 'تصمیم کارفرما', back: 'برگشت به مشاور', attend: 'پاسخ به رونوشت', cost: 'هزینه', cancel: 'لغو' }
const DONE = new Set(['closed', 'cancelled'])
type Flt = 'open' | 'reports' | 'all'
/** a new request, or the one being corrected; `parent` is the visit it repeats */
type Ask = { edit?: Inspection; parent?: Inspection }

/** Third-party inspection: the contractor asks, the agency visits and reports, the consultant writes one page, the employer decides. */
export function InspectionPage({ projectId, onGo }: { projectId: string; onGo: (t: MatTab, s?: string) => void }) {
  const m = useMaterialModel(projectId), cs = useMaterialControlStore()
  const me = useAuthStore((s) => s.profile)
  const project = useMasterDataStore((s) => s.projects.find((p) => p.id === projectId)?.officialName ?? '')
  const parties = usePaperParties(projectId)
  const [flt, setFlt] = useState<Flt>('open')
  const [ask, setAsk] = useState<Ask | null>(null)
  const [act, setAct] = useState<{ i: Inspection; move: Exclude<InspectionMove, 'edit'> } | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const all = cs.inspections.filter((i) => i.masterProjectId === projectId)
  const byId = new Map(all.map((i) => [i.id, i]))
  const poNo = (i: Inspection) => m.data.purchaseOrders.find((p) => p.id === i.poId)?.poNumber
  const ctx = (i: Inspection) => ({ project, parties, poNo: poNo(i), parentNo: byId.get(i.parentId ?? '')?.reqNo })
  const moves = (i: Inspection) => (i.dossierId ? [] : inspectionMoves(i, (a) => cs.can(projectId, a), me?.id ?? null, !!me?.isAdmin))
  // a visit that belongs to the file of its goods goes on there
  const show = (i: Inspection) => { if (i.dossierId) { openDossier(i.dossierId); onGo('make', 'dossiers') } else setOpenId(i.id) }
  const start = (i: Inspection, move: InspectionMove) => (move === 'edit' ? setAsk({ edit: i }) : setAct({ i, move }))
  const canAsk = cs.can(projectId, 'submit_stage') || cs.can(projectId, 'edit_packages')
  const isLate = (i: Inspection) => i.status === 'assigned' && !!i.agreedOn && i.agreedOn < m.today
  const n = (...s: Inspection['status'][]) => all.filter((i) => s.includes(i.status)).length
  const rows = all.filter((i) => (flt === 'all' ? true : flt === 'open' ? !DONE.has(i.status) : !!i.reportNo))
  const totals = payerTotals(all), late = all.filter(isLate).length
  const opened = openId ? byId.get(openId) : undefined
  const cols: Col<Inspection>[] = [
    { key: 'n', label: 'درخواست', render: (i) => <><span className="strong">{i.reqNo}</span><span className="sub">{fmtD(i.requestedAt.slice(0, 10))}{i.parentId ? ` · مجدد ${byId.get(i.parentId)?.reqNo ?? ''}` : ''}</span></>, sort: (i) => i.reqNo },
    { key: 'g', label: 'کالا', render: (i) => <><span className="strong">{i.items[0]?.title}{i.items.length > 1 ? ` و ${fa(i.items.length - 1)} قلم دیگر` : ''}</span><span className="sub">{[INSPECTION_POINT_FA[i.point], i.itpClause && `بند ${i.itpClause}`].filter(Boolean).join(' · ')}</span></> },
    { key: 'p', label: 'سازنده و محل', render: (i) => <>{i.manufacturer}<span className="sub">{i.place}</span></>, sort: (i) => i.manufacturer },
    { key: 'd', label: 'زمان', render: (i) => <span style={{ color: isLate(i) ? 'var(--im-coral)' : undefined }}>{fmtD(i.visitedOn ?? i.agreedOn ?? i.wantedOn)}<span className="sub">{i.visitedOn ? 'انجام شد' : i.agreedOn ? 'هماهنگ‌شده' : 'پیشنهاد پیمانکار'}</span></span>, sort: (i) => i.visitedOn ?? i.agreedOn ?? i.wantedOn ?? '' },
    { key: 'r', label: 'نتیجه و گزارش', render: (i) => (i.result ? <><Chip tone={INSPECTION_RESULT_FA[i.result].tone}>{INSPECTION_RESULT_FA[i.result].label}</Chip><span className="sub">{i.reportNo}</span><DocLinks files={[...i.reportFiles, ...(i.analysisFile ? [{ path: i.analysisFile, name: `گزارش تحلیلی ${i.analysisNo}` }] : [])]} /></> : '—') },
    { key: 'c', label: 'هزینه با', render: (i) => { const c = inspectionCost(i); return <>{i.agency ? PAYER_FA[i.payer] : '—'}{c != null && <span className="sub">{fa(c)} ریال{i.paidOn ? ' · پرداخت شد' : ''}</span>}</> } },
    { key: 's', label: 'وضعیت', render: (i) => { const s = stageOf(i); return <><Chip tone={s.tone}>{s.label}</Chip>{i.decision && <span className="sub">{VERDICT_FA[i.decision].label}</span>}{!i.decision && i.log.at(-1)?.note && ['returned', 'reported', 'cancelled'].includes(i.status) && <span className="sub">{i.log.at(-1)!.note}</span>}</> }, sort: (i) => Object.keys(INSPECTION_STAGE_FA).indexOf(i.status) },
    { key: 'a', label: '', render: (i) => { const next = moves(i)[0]; return next && !DONE.has(i.status) && next !== 'cancel' ? <button className="im-btn im-btn-primary im-btn-sm" onClick={(e) => { e.stopPropagation(); start(i, next) }}>{MOVE_FA[next]}</button> : null } },
  ]
  const toXlsx = () => writeXlsx(rows.map((i) => ({ 'شماره': i.reqNo, 'وضعیت': stageOf(i).label, 'کالا': i.items.map((g) => `${g.title} (${g.qty} ${g.unit})`).join('؛ '), 'سفارش': poNo(i) ?? '', 'سند ITP': i.itpRef, 'بند ITP': i.itpClause, 'نوع بازرسی': INSPECTION_POINT_FA[i.point], 'سازنده': i.manufacturer, 'محل': i.place, 'تاریخ پیشنهادی': fmtD(i.wantedOn), 'تاریخ هماهنگ‌شده': fmtD(i.agreedOn), 'شرکت بازرسی': i.agency, 'بازرس': i.inspector, 'تاریخ انجام': fmtD(i.visitedOn), 'شماره گزارش': i.reportNo, 'نتیجه': i.result ? INSPECTION_RESULT_FA[i.result].label : '', 'گزارش تحلیلی': i.analysisNo, 'تصمیم کارفرما': i.decision ? VERDICT_FA[i.decision].label : '', 'پرداخت‌کننده': i.agency ? PAYER_FA[i.payer] : '', 'نفرروز': i.manDays ?? '', 'نرخ نفرروز (ریال)': i.dayRate ?? '', 'هزینه‌های دیگر (ریال)': i.expenses ?? '', 'جمع (ریال)': inspectionCost(i) ?? '', 'صورتحساب': i.invoiceNo, 'تاریخ پرداخت': fmtD(i.paidOn) })), 'بازرسی-شخص-ثالث.xlsx', 'بازرسی شخص ثالث')
  const totalCols: Col<PayerTotal>[] = [
    { key: 'p', label: 'پرداخت‌کننده', render: (t) => <span className="strong">{PAYER_FA[t.payer]}</span> }, { key: 'v', label: 'بازرسی انجام‌شده', num: true, render: (t) => fa(t.visits) },
    { key: 'd', label: 'نفرروز', num: true, render: (t) => (t.payer === 'contractor' ? '—' : fa(t.manDays, 1)) }, { key: 'c', label: 'هزینه (ریال)', num: true, render: (t) => (t.payer === 'contractor' ? 'در این‌جا حساب نمی‌شود' : fa(t.cost)) },
    { key: 'u', label: 'پرداخت‌نشده (ریال)', num: true, render: (t) => (t.payer === 'contractor' ? '—' : fa(t.unpaid)) }, { key: 'x', label: 'بدون هزینهٔ ثبت‌شده', num: true, render: (t) => (t.unpriced ? <span style={{ color: 'var(--im-coral)' }}>{fa(t.unpriced)}</span> : '—') },
  ]
  const FILTERS: [Flt, string, number][] = [['open', 'در جریان', all.filter((i) => !DONE.has(i.status)).length], ['reports', 'بایگانی گزارش‌ها', all.filter((i) => i.reportNo).length], ['all', 'همه', all.length]]
  return (
    <>
      <div className="fn-kpis">
        <KpiCard i={0} label="درخواست بدون بازرس" value={fa(n('requested'))} tone={n('requested') ? 'warn' : 'good'} sub={n('returned') ? `${fa(n('returned'))} برگشته به پیمانکار` : undefined} />
        <KpiCard i={1} label="هماهنگ‌شده با شرکت بازرسی" value={fa(n('assigned'))} tone={late ? 'bad' : 'neutral'} sub={late ? `${fa(late)} از تاریخ گذشته، بدون گزارش` : undefined} />
        <KpiCard i={2} label="منتظر گزارش تحلیلی" value={fa(n('reported'))} tone={n('reported') ? 'warn' : 'good'} sub="نوبت مشاور" />
        <KpiCard i={3} label="منتظر تصمیم کارفرما" value={fa(n('analysed'))} tone={n('analysed') ? 'warn' : 'good'} />
      </div>
      <div className="mt-filters no-print">
        <div className="mt-pills">{FILTERS.map(([k, l, c]) => <button key={k} className={`mt-pill${flt === k ? ' on' : ''}`} onClick={() => setFlt(k)}>{l}<em>{fa(c)}</em></button>)}</div>
        <span style={{ marginInlineStart: 'auto', display: 'inline-flex', gap: 6 }}>
          {canAsk && <button className="im-btn im-btn-primary im-btn-sm" onClick={() => setAsk({})}><Plus size={13} /> درخواست بازرسی</button>}
          <button className="im-btn im-btn-sm" disabled={!rows.length} onClick={() => void toXlsx()}><Download size={13} /> اکسل</button>
        </span>
      </div>
      <DataTable cols={cols} rows={rows} rowKey={(i) => i.id} onRow={show} empty={all.length ? 'موردی در این فهرست نیست.' : 'هنوز درخواستی ثبت نشده است. پیمانکار پس از اعلام آمادگی سازنده، درخواست بازرسی را طبق ITP ثبت می‌کند.'} />
      {totals.length > 0 && <Section title="بازرسی‌ها و هزینه به تفکیک پرداخت‌کننده" hint="هر بازرسی پس از ثبت گزارش شمرده می‌شود"><DataTable cols={totalCols} rows={totals} rowKey={(t) => t.payer} /></Section>}
      {opened && <Details i={opened} poNo={poNo(opened)} moves={moves(opened)} onMove={(k) => { setOpenId(null); start(opened, k) }} onAgain={canAsk && (opened.result === 'not_done' || opened.decision === 'reinspect' || opened.decision === 'hold') && opened.status === 'closed' && !all.some((x) => x.parentId === opened.id && x.status !== 'cancelled') ? () => { setOpenId(null); setAsk({ parent: opened }) } : undefined}
        onPrint={() => print(inspectionRequestHtml(opened, ctx(opened)), lightHtml('mtl_inspections', opened.id))} onForm={() => print(inspectionReportFormHtml(opened, ctx(opened)))} onClose={() => setOpenId(null)} />}
      {ask && <RequestForm {...ask} projectId={projectId} model={m} used={all.map((i) => i.reqNo)} onClose={() => setAsk(null)} />}
      {act?.move === 'analyse' && <AnalysisEditor projectId={projectId} i={act.i} ctx={ctx(act.i)} no={act.i.analysisNo || nextNo('IAR', all.map((x) => x.analysisNo))} onClose={() => setAct(null)} />}
      {act && act.move !== 'analyse' && <MoveForm key={act.i.id + act.move} projectId={projectId} i={act.i} move={act.move} onClose={() => setAct(null)} />}
    </>
  )
}

function Details({ i, poNo, moves, onMove, onAgain, onPrint, onForm, onClose }: { i: Inspection; poNo?: string; moves: InspectionMove[]; onMove: (m: InspectionMove) => void; onAgain?: () => void; onPrint: () => void; onForm: () => void; onClose: () => void }) {
  const names = useMaterialControlStore((s) => s.people), s = stageOf(i), cost = inspectionCost(i)
  const kv = (k: string, v: string | null | undefined) => (v ? <div key={k}><span>{k}</span><b>{v}</b></div> : null)
  return (
    <ModalPortal>
      <div className="im-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
        <div className="im-modal fn-form" style={{ maxWidth: 860 }} role="dialog" aria-modal="true" aria-label={`بازرسی ${i.reqNo}`}>
          <div className="im-modal-head"><div><div className="im-modal-title">بازرسی {i.reqNo}</div><p className="im-helper" style={{ margin: 0 }}><Chip tone={s.tone}>{s.label}</Chip>{s.who && ` نوبت ${s.who}`}</p></div><button className="im-modal-close" onClick={onClose} aria-label="بستن"><X size={16} /></button></div>
          <div style={{ display: 'grid', gap: 14, fontSize: 13 }}>
            <div className="mt-kv">{kv('سفارش خرید', poNo)}{kv('سند ITP', i.itpRef)}{kv('بند ITP', i.itpClause)}{kv('نوع بازرسی', INSPECTION_POINT_FA[i.point])}{kv('سازنده', i.manufacturer)}{kv('محل', i.place)}{kv('رابط', i.contact)}{kv('استاندارد', i.standards)}{kv('تاریخ پیشنهادی', `${fmtD(i.wantedOn)} ${i.wantedTime}`)}{kv('شرکت بازرسی', i.agency)}{kv('بازرس', i.inspector)}{i.agreedOn && kv('تاریخ هماهنگ‌شده', fmtD(i.agreedOn))}{i.visitedOn && kv('تاریخ انجام', fmtD(i.visitedOn))}{i.agency && kv('هزینه با', PAYER_FA[i.payer])}{i.agency && i.arranger === 'contractor' && kv('رونوشت مشاور', attendText(i.attend, i.attendNote))}{cost != null && kv('جمع هزینه', `${fa(cost)} ریال`)}</div>
            <div className="fn-tbl-wrap"><table className="fn-tbl"><thead><tr><th>کالا</th><th>مقدار</th></tr></thead><tbody>{i.items.map((g, n) => <tr key={n}><td><span className="strong">{g.title}</span><span className="sub">{g.specs}</span></td><td>{qtyText(g.qty, g.unit)}</td></tr>)}</tbody></table></div>
            <div><b style={{ fontSize: 12.5 }}>محدودهٔ بازرسی</b><p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{i.scope}</p>{i.readyNote && <p className="im-helper" style={{ whiteSpace: 'pre-wrap' }}>آمادگی سازنده: {i.readyNote}</p>}</div>
            {i.result && <div><b style={{ fontSize: 12.5 }}>گزارش بازرس {i.reportNo}</b> <Chip tone={INSPECTION_RESULT_FA[i.result].tone}>{INSPECTION_RESULT_FA[i.result].label}</Chip>{i.reportNote && <p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{i.reportNote}</p>}</div>}
            {i.decision && <div><b style={{ fontSize: 12.5 }}>تصمیم کارفرما</b> <Chip tone={VERDICT_FA[i.decision].tone}>{VERDICT_FA[i.decision].label}</Chip>{i.decisionNote && <p style={{ margin: '4px 0 0' }}>{i.decisionNote}</p>}</div>}
            <div className="mt-files"><DocLinks files={[...i.attachments, ...i.reportFiles]} />{i.analysisFile && <button type="button" className="im-btn im-btn-sm" onClick={() => void openDoc(i.analysisFile!)}><FileText size={13} /> گزارش تحلیلی {i.analysisNo}</button>}</div>
            <div><b style={{ fontSize: 12.5 }}>گردش</b><ul className="im-helper" style={{ margin: '4px 0 0', paddingInlineStart: 18 }}>{i.log.map((l, n) => <li key={n}>{fmtD(l.at.slice(0, 10))} · {LOG_FA[l.step] ?? l.step}{l.by && names.get(l.by) ? ` · ${names.get(l.by)}` : ''}{l.note ? ` · ${l.note}` : ''}</li>)}</ul></div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 16 }}>
            {moves.map((k, n) => <button key={k} className={`im-btn im-btn-sm${n === 0 && !DONE.has(i.status) && k !== 'cancel' ? ' im-btn-primary' : ''}`} onClick={() => onMove(k)}>{MOVE_FA[k]}</button>)}
            {onAgain && <button className="im-btn im-btn-primary im-btn-sm" onClick={onAgain}>درخواست بازرسی مجدد</button>}
            <span style={{ marginInlineStart: 'auto', display: 'inline-flex', gap: 6 }}><button className="im-btn im-btn-sm" onClick={onPrint}><Printer size={13} /> فرم درخواست</button>{i.agency && <button className="im-btn im-btn-sm" onClick={onForm}><Printer size={13} /> فرم خام گزارش بازرس</button>}</span>
          </div>
        </div>
      </div>
    </ModalPortal>
  )
}

/** The contractor's request, after the maker has said the goods are ready. */
export function RequestForm({ edit, parent, po: fromPo, projectId, model: m, used, onClose }: Ask & { po?: string; projectId: string; model: MaterialModel; used: string[]; onClose: () => void }) {
  const save = useMaterialControlStore((s) => s.inspectionSave)
  const from = edit ?? parent, own = useTpiRule(projectId).data?.arranger === 'contractor', call = useMaterialControlStore((s) => s.inspectionStep)
  const [files, setFiles] = useState<DocFile[]>(edit?.attachments ?? [])
  const [po, setPo] = useState(from?.poId ?? fromPo ?? '')
  const [err, setErr] = useState('')
  const byId = useMemo(() => new Map(m.materials.map((x) => [x.id, x])), [m.materials])
  const pos = m.data.purchaseOrders.filter((p) => p.status !== 'cancelled')
  const make = (id: string, qty: number): InspectionItem => { const x = byId.get(id); return { materialId: id, title: x?.description || x?.materialCode || '', specs: [x?.materialCode, goodsText(x)].filter(Boolean).join(' · '), qty, unit: x?.unit ?? '' } }
  // what is ready at the maker and not inspected yet; before anything is ready, the whole order
  const itemsOf = (id: string) => { const ls = m.track.byPo.get(id)?.lines ?? [], due = ls.filter((l) => free(l, 'inspection') > 0); return due.length ? due.map((l) => make(l.materialId, free(l, 'inspection'))) : ls.map((l) => make(l.materialId, left(l, 'inspection') || l.ordered)) }
  const [items, setItems] = useState<InspectionItem[]>(() => from?.items ?? (fromPo ? itemsOf(fromPo) : []))
  const pickPo = (id: string) => { setPo(id); setErr(''); if (id) setItems(itemsOf(id)) }
  const set = (n: number, p: Partial<InspectionItem>) => setItems(items.map((x, k) => (k === n ? { ...x, ...p } : x)))
  const need = (key: string, label: string, x: Partial<FieldDef> = {}): FieldDef => ({ key, label, kind: 'text', required: true, ...x })
  return (
    <FormModal title={edit ? `اصلاح درخواست ${edit.reqNo}` : parent ? `بازرسی مجدد ${parent.reqNo}` : 'درخواست بازرسی شخص ثالث'} subtitle={edit?.status === 'returned' ? `علت برگشت: ${edit.log.at(-1)?.note ?? ''}` : 'پس از اعلام آمادگی سازنده و طبق ITP مصوب تکمیل شود'} submitLabel={own ? 'ثبت و رونوشت به مشاور' : 'ارسال به مشاور'} onClose={onClose}
      fields={[
        need('req_no', 'شمارهٔ درخواست'), need('point', 'نوع بازرسی در ITP', { kind: 'select', options: options(INSPECTION_POINT_FA) }),
        need('itp_ref', 'شمارهٔ سند ITP'), { key: 'itp_clause', label: 'بند یا فعالیت ITP', kind: 'text' },
        need('scope', 'محدودهٔ بازرسی (Scope)', { kind: 'area', span: 2, hint: 'چه چیزی، با چه درصدی و چه آزمونی؛ مثلاً: شاهد تست هیدرو ۱۰۰٪، کنترل ابعادی ۱۰٪ و مرور گواهی مواد' }),
        need('manufacturer', 'سازنده یا کارخانه'), { key: 'contact', label: 'فرد رابط و تلفن', kind: 'text' }, need('place', 'نشانی محل بازرسی', { span: 2 }),
        need('wanted_on', 'تاریخ پیشنهادی', { kind: 'date' }), { key: 'wanted_time', label: 'ساعت حضور', kind: 'text' }, { key: 'wanted_days', label: 'مدت (روز)', kind: 'num' }, { key: 'standards', label: 'استاندارد و مشخصات مرجع', kind: 'text' },
        ...(own ? [{ key: 'agency', label: 'شرکت بازرسی', kind: 'text', hint: 'بازرس با پیمانکار است: با نوشتن نام شرکت، دعوت برای تاریخ بالا ثبت می‌شود و رونوشت برای مشاور می‌رود. اگر هنوز مشخص نیست، خالی بگذارید.' } as FieldDef] : []),
        { key: 'ready_note', label: 'آمادگی سازنده و کنترل‌های داخلی انجام‌شده', kind: 'area', span: 2 },
      ]}
      initial={{ req_no: edit?.reqNo ?? nextNo('TPI', used), point: from?.point ?? 'witness', itp_ref: from?.itpRef ?? '', itp_clause: from?.itpClause ?? '', scope: from?.scope ?? '', manufacturer: from?.manufacturer ?? '', contact: from?.contact ?? '', place: from?.place ?? '', wanted_on: edit?.wantedOn ?? null, wanted_time: from?.wantedTime ?? '', wanted_days: from?.wantedDays ?? 1, standards: from?.standards ?? '', ready_note: edit?.readyNote ?? '' }}
      extra={<div style={{ display: 'grid', gap: 10 }}>
        <div className="im-field"><label htmlFor="iq-po">سفارش خرید</label><select id="iq-po" value={po} onChange={(e) => pickPo(e.target.value)}><option value="">بدون سفارش</option>{pos.map((p) => <option key={p.id} value={p.id}>{p.poNumber}</option>)}</select><p className="im-helper" style={{ margin: '3px 0 0' }}>با انتخاب سفارش، قلم‌های آن می‌آید؛ قلم‌هایی را که آماده نیست بردارید و مقدار را اصلاح کنید.</p></div>
        <div className="im-field"><label>کالاهای مورد بازرسی *</label>
          {items.length > 0 && <div className="fn-tbl-wrap" style={{ maxHeight: 260 }}><table className="fn-tbl"><tbody>{items.map((g, n) => <tr key={`${g.materialId}${n}`}><td><span className="strong">{g.title}</span><span className="sub">{g.specs}</span></td><td style={{ width: 120 }}><DecInput label="مقدار" value={g.qty} onValue={(q) => set(n, { qty: q })} /></td><td>{g.unit}</td><td style={{ width: 34 }}><button type="button" className="mt-linkbtn" aria-label={`برداشتن ${g.title}`} onClick={() => setItems(items.filter((_, k) => k !== n))}><X size={13} /></button></td></tr>)}</tbody></table></div>}
          <select value="" aria-label="افزودن کالا" style={{ marginTop: 6 }} onChange={(e) => { setErr(''); if (e.target.value) setItems([...items, make(e.target.value, 0)]) }}><option value="">افزودن کالا از بانک متریال…</option>{m.materials.filter((x) => !items.some((g) => g.materialId === x.id)).map((x) => <option key={x.id} value={x.id}>{[x.materialCode, x.description, x.size].filter(Boolean).join(' · ')}</option>)}</select></div>
        <div className="im-field"><label>پیوست (ITP، نقشه، گواهی مواد، نامهٔ آمادگی سازنده)</label><DocFiles projectId={projectId} files={files} onChange={setFiles} /></div>
        {err && <div className="im-err" role="alert">{err}</div>}</div>}
      onSubmit={async (v) => {
        if (!items.length) { setErr('دست‌کم یک کالا انتخاب کنید.'); return false }
        if (items.some((g) => !(g.qty > 0))) { setErr('مقدار همهٔ کالاها باید بیشتر از صفر باشد.'); return false }
        const { agency, ...rest } = v, id = await save(projectId, edit?.id ?? null, { ...rest, wanted_days: v.wanted_days || 1, parent_id: edit?.parentId ?? parent?.id ?? null, po_id: po || null, items: items.map(({ materialId, ...g }) => ({ ...g, material_id: materialId })), attachments: files })
        if (id && own && String(agency ?? '').trim()) await call(id, 'assign', { agency, agreed_on: v.wanted_on })
        return !!id
      }} />
  )
}

function MoveForm({ projectId, i, move, onClose }: { projectId: string; i: Inspection; move: Exclude<InspectionMove, 'edit' | 'analyse'>; onClose: () => void }) {
  const step = useMaterialControlStore((s) => s.inspectionStep)
  const [files, setFiles] = useState<DocFile[]>(i.reportFiles)
  const [err, setErr] = useState('')
  const base = { title: `${MOVE_FA[move]} — ${i.reqNo}`, onClose }
  const paid = (v: Record<string, unknown>) => v.payer !== 'contractor'
  if (move === 'assign') return <FormModal {...base} subtitle={`پیشنهاد پیمانکار: ${fmtD(i.wantedOn)} ${i.wantedTime}`} submitLabel="ثبت هماهنگی"
    fields={[{ key: 'agency', label: 'شرکت بازرسی', kind: 'text', required: true }, { key: 'agreed_on', label: 'تاریخ قطعی بازرسی', kind: 'date', required: true }, { key: 'inspector', label: 'نام بازرس', kind: 'text' }, ...(i.arranger === 'contractor' ? [] : [{ key: 'payer', label: 'هزینهٔ بازرسی با', kind: 'select', required: true, options: options(PAYER_FA), hint: 'اگر با پیمانکار باشد، هزینه در این بخش حساب نمی‌شود' } as FieldDef]), { key: 'note', label: 'توضیح برای شرکت بازرسی', kind: 'area', span: 2 }]}
    initial={{ agency: i.agency, agreed_on: i.agreedOn ?? i.wantedOn, inspector: i.inspector, payer: i.agency ? i.payer : 'consultant', note: i.callNote }} onSubmit={(v) => step(i.id, 'assign', v)} />
  if (move === 'attend') return <FormModal {...base} subtitle="این بازرسی را پیمانکار هماهنگ کرده است و منتظر پاسخ شما نمی‌ماند." submitLabel="ثبت پاسخ" fields={[{ key: 'attend', label: 'حضور در بازرسی', kind: 'select', required: true, options: [{ value: 'true', label: 'شرکت می‌کنم' }, { value: 'false', label: 'شرکت نمی‌کنم' }] }, { key: 'note', label: 'توضیح', kind: 'area', span: 2 }]} initial={{ attend: i.attend == null ? '' : String(i.attend), note: i.attendNote ?? '' }} onSubmit={(v) => step(i.id, 'attend', v)} />
  if (move === 'report') return <FormModal {...base} subtitle={`${i.agency} · ${i.manufacturer}`} submitLabel="ثبت گزارش"
    fields={[{ key: 'report_no', label: 'شمارهٔ گزارش', kind: 'text', required: true }, { key: 'result', label: 'نتیجهٔ بازرس', kind: 'select', required: true, options: labels(INSPECTION_RESULT_FA) }, { key: 'visited_on', label: 'تاریخ بازرسی', kind: 'date', required: true }, { key: 'report_on', label: 'تاریخ گزارش', kind: 'date' }, { key: 'inspector', label: 'نام بازرس', kind: 'text' }, { key: 'man_days', label: 'نفرروز بازرسی', kind: 'num', show: () => i.payer !== 'contractor' }, { key: 'note', label: 'خلاصهٔ گزارش یا عدم انطباق‌ها', kind: 'area', span: 2 }]}
    initial={{ report_no: i.reportNo, result: i.result ?? '', visited_on: i.visitedOn ?? i.agreedOn ?? todayTehran(), report_on: i.reportOn ?? todayTehran(), inspector: i.inspector, man_days: i.manDays, note: i.reportNote }}
    extra={<div className="im-field"><label>فایل گزارش بازرس *</label><DocFiles projectId={projectId} files={files} onChange={(f) => { setErr(''); setFiles(f) }} />{err && <div className="im-err" role="alert">{err}</div>}</div>}
    onSubmit={(v) => { if (!files.length) { setErr('فایل گزارش بازرس را پیوست کنید.'); return false } return step(i.id, 'report', { ...v, man_days: v.man_days || null, files }) }} />
  if (move === 'decide') return <FormModal {...base} subtitle={i.analysis.verdict ? `پیشنهاد مشاور: ${VERDICT_FA[i.analysis.verdict].label}` : undefined} submitLabel="ثبت تصمیم"
    fields={[{ key: 'decision', label: 'تصمیم', kind: 'select', required: true, options: labels(VERDICT_FA) }, { key: 'note', label: 'شرط‌ها یا توضیح', kind: 'area', span: 2, hint: 'برای هر تصمیمی جز «آزادسازی کالا» لازم است' }]}
    initial={{ decision: i.analysis.verdict, note: '' }} extra={<>{i.analysisFile && <DocLinks files={[{ path: i.analysisFile, name: `گزارش تحلیلی ${i.analysisNo}` }]} />}{err && <div className="im-err" role="alert">{err}</div>}</>}
    onSubmit={(v) => { if (v.decision !== 'release' && !String(v.note ?? '').trim()) { setErr('شرط‌ها یا دلیل تصمیم را بنویسید.'); return false } return step(i.id, 'decide', v) }} />
  if (move === 'cost') return <FormModal {...base} submitLabel="ثبت هزینه"
    fields={[{ key: 'payer', label: 'هزینه با', kind: 'select', required: true, options: options(PAYER_FA) }, { key: 'man_days', label: 'نفرروز', kind: 'num', show: paid }, { key: 'day_rate', label: 'نرخ هر نفرروز (ریال)', kind: 'money', show: paid }, { key: 'expenses', label: 'سفر و هزینه‌های دیگر (ریال)', kind: 'money', show: paid }, { key: 'invoice_no', label: 'شمارهٔ صورتحساب', kind: 'text', show: paid }, { key: 'paid_on', label: 'تاریخ پرداخت', kind: 'date', show: paid }]}
    initial={{ payer: i.payer, man_days: i.manDays, day_rate: i.dayRate, expenses: i.expenses, invoice_no: i.invoiceNo, paid_on: i.paidOn }}
    preview={(v) => (paid(v) ? <p className="im-helper">جمع: <b>{fa((Number(v.man_days) || 0) * (Number(v.day_rate) || 0) + (Number(v.expenses) || 0))}</b> ریال</p> : <p className="im-helper">هزینه با پیمانکار است و در این بخش حساب نمی‌شود.</p>)}
    onSubmit={(v) => step(i.id, 'cost', { ...v, man_days: v.man_days || null, day_rate: v.day_rate || null, expenses: v.expenses || null })} />
  return <FormModal {...base} submitLabel="ثبت" fields={[{ key: 'note', label: 'علت', kind: 'area', required: true, span: 2 }]} initial={{ note: '' }} onSubmit={(v) => step(i.id, move, v)} />
}
