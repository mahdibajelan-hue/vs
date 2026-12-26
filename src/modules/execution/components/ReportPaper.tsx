import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useFormSlots } from './useFormSlots'
import { FileDown, FileSpreadsheet, PenLine, Printer } from 'lucide-react'
import { exportPaperPdf, exportReportXlsx, printPaper } from '../lib/paperExport'
import { ModalPortal } from '../../../components/common/ModalPortal'
import { fmtD } from '../../finance/components/fn'
import { ROWS_FORM, SIGNER_LABEL_FA, STOPPAGE_CATEGORY_FA, addedFields, type FieldDef, type FormDef } from '../lib/formCatalog'
import type { MetricRow } from '../lib/forms'
import { REPORT_STATUS_LABEL_FA, type Activity, type Report, type ReportLine, type ReportResource, type Stoppage } from '../types'
import { fa } from './common'
import { EQUIP_COLS, MAN_COLS, resUsed, type ResField } from '../lib/resourceCatalog'
import { asList, asNext } from './DayNotes'
import { WeldingPaper } from './WeldingPaper'
import { FormPaper, PAPER_FORMS } from './FormPapers'
import { PaperFrame } from './epc/PaperFrame'
import { TemplatePaper } from './TemplatePaper'
import { useEpcStore } from '../store/useEpcStore'
import { useExecutionStore } from '../store/useExecutionStore'
import { paperChoice, printModeOf } from '../forms/printMode'
import type { FormTemplateRow, ReportSignature } from '../epcTypes'
import { sheetSignCells } from '../forms/signBoxes'
import { useAmendments, useReportFixes } from '../store/useFixStore'
import { RES_COL, byPath, fixPath, type ReportFix } from '../lib/reviewFixes'
import { FixMark } from './ReviewSheet'
import { ResourceSheet } from './ResourceSheet'
import { chainText } from '../lib/chainage'
import { PaperFoot, PaperHead, dayTitle } from './PaperHead'

export interface PaperCtx {
  projectName: string; orgName: string; people: Map<string, string>
  report: Report; form: FormDef | null; lines: ReportLine[]; resources: ReportResource[]; stoppages: Stoppage[]
  acts: Map<string, Activity>
  /** work report: cumulative before the date, per activity */
  prev?: Map<string, number>; baseOf?: (a: Activity) => number
  metrics?: MetricRow[]
  /** electronic signatures of the report (frozen images); printed in the template's signature boxes or, without bindings, as a row under the form */
  signatures?: ReportSignature[]
  /** welding / fit-up sheets: a pipe's wall, length, size and bend (register + bend records), by pipe key */
  pipeFacts?: Map<string, { thkIn: number | null; lengthM: number | null; odIn: number | null; bend: string }>
  /** radiography request: a joint's welders' stamps from its welding row, by «sec|weld» */
  weldStamps?: Map<string, Record<string, string>>
  /** weld repair sheet: the RT request made again for a repaired joint, by «sec|weld» */
  reRequests?: Map<string, { reqNo: string; date: string }>
}

const WEATHER_FA: Record<string, string> = { sunny: 'آفتابی', partly: 'نیمه‌ابری', cloudy: 'ابری', rainy: 'بارانی', snowy: 'برفی', stormy: 'طوفانی (باد و خاک)' }
const optLabel = (form: FormDef, key: string, v: unknown): string => {
  const f = [...form.header, ...form.columns].find((x) => x.key === key)
  const o = f?.options?.find((x) => x.value === String(v))
  return o ? o.label : v == null ? '' : String(v)
}

/** The printable, archive-ready paper of a report: title, number/date/status, info grid, table, counters, resources, signatures. */
export function ReportPaper({ c }: { c: PaperCtx }) {
  const templates = useEpcStore((s) => s.templates)
  // the list read leaves the frozen letterhead out: read it for this paper (undefined = not read yet, null = none frozen)
  const storedLh = useExecutionStore((s) => s.reports.find((r) => r.id === c.report.id)?.letterhead)
  const letterhead = c.report.letterhead !== undefined ? c.report.letterhead : storedLh
  useEffect(() => { if (letterhead === undefined) void useExecutionStore.getState().loadLetterhead(c.report.id) }, [letterhead, c.report.id])
  const settings = useExecutionStore((s) => s.settingsByProject.get(c.report.projectId))
  const [preview, setPreview] = useState(false)
  const slots = useFormSlots(c.report.projectId, c.report.formKey), slotKeys = slots.map((x) => x.slotKey)
  // issued once every required signature is on it (a form without signature slots: once approved); until then a draft
  const draft = !isIssued(c.report, slots, c.signatures)
  const approved = c.form ? templates.find((t) => t.formKey === c.form!.key && t.status === 'approved') : undefined
  // the built-in paper stays the default for every form; the approved sheet is used only when the form was switched to template mode after its conformity was signed, or for an explicit experimental preview
  const choice = paperChoice({ mode: c.form ? printModeOf(settings, c.form.key) : 'legacy', hasApproved: !!approved, preview })
  if (choice === 'template' && approved) {
    const experimental = !!c.form && printModeOf(settings, c.form.key) !== 'template'
    return (
      <>
        {experimental && (
          <div className="no-print" style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '6px 10px', background: '#fef3c7', border: '1px solid #f59e0b', marginBottom: 6, fontSize: 12.5 }}>
            <b>پیش‌نمایش آزمایشی با قالب مصوب — انطباق با نمونهٔ مصوب هنوز تأیید نشده؛ برای بایگانی رسمی استفاده نشود.</b>
            <button type="button" className="im-btn im-btn-sm" onClick={() => setPreview(false)}>بازگشت به برگهٔ فعلی</button>
          </div>
        )}
        <TemplatePaper c={c} template={approved} note={experimental ? 'پیش‌نمایش آزمایشی — بایگانی رسمی نیست' : undefined} />
        <FixesTable reportId={c.report.id} />
        {!sheetCarriesSigns(approved, slotKeys) && <SignatureRow c={c} />}
      </>
    )
  }
  return (
    <>
      {approved && (
        <div className="no-print" style={{ marginBottom: 6 }}>
          <button type="button" className="im-btn im-btn-sm" onClick={() => setPreview(true)}>پیش‌نمایش آزمایشی با قالب مصوب</button>
        </div>
      )}
      {letterhead === undefined
        ? <p className="im-helper" role="status" style={{ padding: 16 }}>در حال خواندن سربرگ گزارش…</p>
        : <PaperFrame projectId={c.report.projectId} letterhead={letterhead} draft={draft}><div className={slotKeys.length ? 'ex-has-slots' : undefined}><ReportPaperBody c={c} /><FixesTable reportId={c.report.id} /><SignatureRow c={c} /></div></PaperFrame>}
    </>
  )
}
/** the paper is issued (valid) when every required signature slot is signed; a form without slots, when it is approved */
export function isIssued(r: { status: string }, slots: { slotKey: string; required: boolean }[], signatures?: { slotKey: string }[]) {
  const need = slots.filter((x) => x.required)
  if (!need.length) return r.status === 'approved'
  return need.every((x) => signatures?.some((g) => g.slotKey === x.slotKey))
}
/** the approved sheet holds every signature itself: bound «sign:» cells, or caption + empty box found on the sheet */
export function sheetCarriesSigns(t: FormTemplateRow, slotKeys: string[]) {
  if (!slotKeys.length) return t.bindings.some((b) => b.source.startsWith('sign:'))
  const bound = new Set(t.bindings.filter((b) => b.source.startsWith('sign:')).map((b) => b.source.slice(5)))
  return slotKeys.every((k) => bound.has(k)) || Object.keys(sheetSignCells(t.layout, slotKeys)).length === slotKeys.length
}
/** Every signature of the form in ONE row, in signing order (technical office · site manager · specialist supervisor · head of
 *  supervision): each box carries the role, the person assigned and — once signed — the signature, name and date. Unsigned
 *  boxes stay empty for a wet signature. A form without defined slots prints the signatures it has. */
export function SignatureRow({ c }: { c: PaperCtx }) {
  const slots = useFormSlots(c.report.projectId, c.report.formKey)
  // the date the report was drawn up (first sent, else written) — the report's own day is at the top of the paper
  const prepared = (c.report.submittedAt ?? c.report.createdAt ?? '').slice(0, 10)
  const head = <div className="ex-sign-meta"><span>تاریخ تنظیم گزارش: <b>{prepared ? fmtD(prepared) : '—'}</b></span><span>شمارهٔ گزارش: <b dir="ltr">{c.report.reportNo}</b></span></div>
  if (!slots.length) return <div className="ex-sign-block">{head}<SignatureStrip signatures={c.signatures} /></div>
  return (
    <div className="ex-sign-block">{head}
    <div className="ex-sign-row" style={{ gridTemplateColumns: `repeat(${slots.length}, minmax(0, 1fr))` }}>
      {slots.map((sl) => { const g = c.signatures?.find((x) => x.slotKey === sl.slotKey)
        return (
          <div key={sl.slotKey}>
            <b dir="auto">{sl.label}</b>
            <span className="ex-sign-img">{g && <img src={g.image} alt={`امضای ${g.userName}`} />}</span>
            <span dir="auto">{g ? g.userName : sl.userId ? c.people.get(sl.userId) ?? '' : ''}</span>
            <small>{g ? fmtD(g.signedAt.slice(0, 10)) : 'تاریخ و امضا'}</small>
          </div>
        ) })}
    </div>
    </div>
  )
}
/** electronic signatures printed in a row (used where the paper has no bound signature boxes) */
export function SignatureStrip({ signatures }: { signatures?: ReportSignature[] }) {
  if (!signatures?.length) return null
  return (
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14, breakInside: 'avoid' }}>
      {signatures.slice().sort((a, b) => a.signedAt.localeCompare(b.signedAt)).map((g) => (
        <div key={g.id} style={{ flex: '1 1 150px', border: '1px solid #9ca3af', padding: 6, textAlign: 'center', minHeight: 84, fontSize: 11 }}>
          <b dir="auto">{g.label}</b><br /><img src={g.image} alt="" style={{ maxHeight: 44, maxWidth: '100%', objectFit: 'contain' }} /><br />
          <span dir="auto">{g.userName}</span> · {fmtD(g.signedAt.slice(0, 10))}
        </div>))}
    </div>
  )
}
/** every correction of the supervision on one table: what the contractor wrote (struck through) and the figure that counts */
export function FixesTable({ reportId }: { reportId: string }) {
  const fixes = useReportFixes(reportId)
  const amends = useAmendments(reportId).filter((x) => x.status !== 'cancelled')
  if (!fixes.length && !amends.length) return null
  const show = (v: unknown) => (v == null || String(v).trim() === '' ? '—' : Number.isFinite(Number(v)) && String(v).trim() !== '' ? fa(Number(v), 3) : String(v))
  return (
    <>
    {amends.length > 0 && <div className="ex-am-band">{amends.map((x) => <span key={x.id}><b>اصلاحیهٔ {fa(x.no)}</b> — {x.reason} <small>({x.openedByName}، {fmtD(x.openedAt.slice(0, 10))}{x.status === 'open' ? '، در جریان' : ''})</small></span>)}</div>}
    {fixes.length > 0 && <table className="ex-fixes-tbl">
      <thead><tr><th colSpan={4}>اصلاحات دستگاه نظارت</th></tr><tr><th>مورد</th><th className="num">ثبت پیمانکار</th><th className="num">مقدار نهایی (نظارت)</th><th>اصلاح‌کننده / توضیح</th></tr></thead>
      <tbody>{fixes.map((f) => <tr key={f.id}><td>{f.label || f.path}</td><td className="num"><s>{show(f.was)}</s></td><td className="num"><b className="ex-fix-red">{show(f.value)}</b></td><td>{f.fixedByName}{f.fixedAt ? ` · ${fmtD(f.fixedAt.slice(0, 10))}` : ''}{f.note ? ` — ${f.note}` : ''}</td></tr>)}</tbody>
    </table>}
    </>
  )
}
/**
 * «اطلاعات تکمیلی»: the fields a project added to a form that has its own drawn sheet (settings → form library) have no
 * cell on that sheet; they are printed under it — the header ones as a row of cells, the table ones per row.
 */
function AddedFields({ c }: { c: PaperCtx }) {
  const add = c.form ? addedFields(c.form) : []
  if (!add.length) return null
  const head = add.filter((f) => c.form!.header.some((x) => x.key === f.key)), cols = add.filter((f) => c.form!.columns.some((x) => x.key === f.key))
  const val = (f: FieldDef, v: unknown) => { const s = v == null ? '' : String(v); return f.options?.find((o) => o.value === s)?.label ?? (f.kind === 'km' && s ? chainText(s) : s) }
  const rows = c.lines.filter((l) => cols.some((f) => val(f, l.detail[f.key])))
  if (!head.some((f) => val(f, c.report.data[f.key])) && !rows.length) return null
  return (
    <div className="mt-printable fp-wrap fp-added" dir="rtl">
      <div className="fp-band">اطلاعات تکمیلی</div>
      {head.length > 0 && <div className="fp-head-info">{head.map((f) => <span key={f.key}><small>{f.label}</small><b dir="auto">{val(f, c.report.data[f.key]) || '—'}</b></span>)}</div>}
      {rows.length > 0 && <table className="fp-tbl"><thead><tr><th>ردیف</th><th>سکشن</th><th>سرجوش / شماره</th>{cols.map((f) => <th key={f.key}>{f.label}{f.unit ? ` (${f.unit})` : ''}</th>)}</tr></thead>
        <tbody>{rows.map((l) => <tr key={l.id}><td>{fa(c.lines.indexOf(l) + 1)}</td><td dir="ltr">{String(l.detail.sec ?? '')}</td><td dir="ltr">{String(l.detail.weldNo ?? l.detail.jointNo ?? l.detail.pipeNo ?? '')}</td>{cols.map((f) => <td key={f.key} dir="auto">{val(f, l.detail[f.key])}</td>)}</tr>)}</tbody></table>}
    </div>
  )
}
function ReportPaperBody({ c }: { c: PaperCtx }) {
  const { report: r, form } = c
  const fixes = byPath(useReportFixes(r.id))
  const fx = (path: string, node: ReactNode, show: (v: unknown) => ReactNode = (v) => (v == null || v === '' ? '—' : Number.isFinite(Number(v)) ? fa(Number(v), 3) : String(v))) => { const f: ReportFix | undefined = fixes.get(path); return f ? <FixMark fix={f} show={show}>{node}</FixMark> : node }
  if (form?.key === 'welding' || form?.key === 'fitup') return <><WeldingPaper c={c} /><AddedFields c={c} /></>
  if (form && PAPER_FORMS.has(form.key)) return <><FormPaper c={c} /><AddedFields c={c} /></>
  const title = form ? form.title : 'گزارش وضعیت کارگاه'
  const signers = form ? form.signers : (['project_control', 'site_head', 'supervision', 'employer'] as const)
  const who = (u: string | null) => (u ? c.people.get(u) ?? 'کاربر' : '')
  const when = (iso: string | null) => (iso ? `${fmtD(iso.slice(0, 10))} ${new Date(iso).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })}` : '')
  const SITE_FA: Record<string, string> = { active: 'فعال', partial: 'فعالیت محدود', stopped: 'تعطیل' }, GROUND_FA: Record<string, string> = { dry: 'خشک', mud: 'گل', wet: 'خیس', frozen: 'یخ‌زده', snow: 'برفی' }
  const lbl = (m: Record<string, string>) => (v: unknown) => m[String(v ?? '')] ?? '—'
  const n1 = (k: string, unit = '') => (r.data[k] != null && r.data[k] !== '' ? `${fa(Number(r.data[k]), 1)}${unit}` : '—')
  const info: [string, ReactNode][] = [
    // the date is in the paper's head; the site report carries the contractor in the letterhead
    ...(form ? ([['پیمانکار', c.orgName || '—']] as [string, ReactNode][]) : []), ['جبهه کاری', r.front || '—'], ['ایستگاه / محدوده', r.station || '—'],
    ['شیفت', r.shift === 'night' ? 'شب' : 'روز'], ['آب‌وهوا', fx(fixPath.data('weather'), WEATHER_FA[String(r.data.weather ?? '')] ?? '—', lbl(WEATHER_FA))],
    ...(!form ? ([['دمای کمینه (°C)', fx(fixPath.data('tempMin'), n1('tempMin'))], ['دمای بیشینه (°C)', fx(fixPath.data('tempMax'), n1('tempMax'))], ['رطوبت', fx(fixPath.data('humidity'), n1('humidity', '٪'))], ['وضعیت کارگاه', fx(fixPath.data('siteStatus'), SITE_FA[String(r.data.siteStatus ?? '')] ?? '—', lbl(SITE_FA))], ['وضعیت زمین', fx(fixPath.data('groundStatus'), GROUND_FA[String(r.data.groundStatus ?? '')] ?? '—', lbl(GROUND_FA))], ['ساعت کار مفید', fx(fixPath.data('usefulHours'), n1('usefulHours'))]] as [string, ReactNode][]) : []),
    ...(form ? form.header.filter((h) => r.data[h.key] != null && r.data[h.key] !== '').map((h) => [h.label, fx(fixPath.data(h.key), optLabel(form, h.key, r.data[h.key]), (v) => optLabel(form, h.key, v))] as [string, ReactNode]) : []),
  ]
  return (
    <div className="ex-paper mt-printable">
      {form ? (
        <>
          <PaperHead c={c} />
          {r.completionOf && <p className="fp-completion">گزارش تکمیلی</p>}
        </>
      ) : (
        <header className="ex-site-head">
          <div className="ex-site-meta"><span>شمارهٔ گزارش: <b>{r.reportNo}</b></span>{r.completionOf && <span style={{ color: '#9a3412' }}>گزارش تکمیلی</span>}</div>
          <div className="ex-site-title"><small>گزارش روزانه وضعیت کارگاه</small><h2>{c.projectName || title}</h2><span>{dayTitle(r.reportDate)}</span></div>
          <div className="ex-site-meta end"><span>وضعیت: <b>{REPORT_STATUS_LABEL_FA[r.status]}</b></span></div>
        </header>
      )}
      <div className={`ex-paper-info${form ? '' : ' compact'}`}>{info.map(([k, v]) => <div key={k}><small>{k}</small><b>{v}</b></div>)}</div>

      {!form || form.key === ROWS_FORM ? (c.lines.length > 0 &&
        <table>
          <thead><tr><th>ردیف</th><th>ردیف فهرست‌بها</th><th>شرح فعالیت</th><th>واحد</th><th>محل / کیلومتر</th><th className="num">امروز</th><th className="num">تا روز قبل</th><th className="num">تجمعی جدید</th><th className="num">باقی‌مانده</th><th>وضعیت</th></tr></thead>
          <tbody>{c.lines.map((l, i) => { const a = l.activityId ? c.acts.get(l.activityId) : undefined; const prev = c.prev?.get(l.activityId ?? '') ?? 0; const base = a && c.baseOf ? c.baseOf(a) : 0
            return <tr key={l.id}><td className="num">{fa(i + 1)}</td><td>{a?.itemNo}</td><td>{a?.title ?? (l.detail.actionTitle ? String(l.detail.actionTitle) : undefined)}{l.detail.actionKey ? <small style={{ display: 'block', color: '#6b7280' }}>{Object.entries(l.detail).filter(([k, v]) => !k.startsWith('action') && String(v ?? '').trim()).map(([k, v]) => `${k}: ${v}`).join(' · ')}</small> : null}{l.note ? <small style={{ display: 'block', color: '#6b7280' }}>{l.note}</small> : null}</td><td>{a?.unit ?? (l.detail.actionUnit ? String(l.detail.actionUnit) : undefined)}</td><td>{[l.location, l.kmFrom != null ? `km ${chainText(l.kmFrom)}${l.kmTo != null ? `–${chainText(l.kmTo)}` : ''}` : ''].filter(Boolean).join(' · ') || '—'}</td>
              <td className="num"><b>{fx(fixPath.qty(l.id), fa(l.qty, 2))}</b></td><td className="num">{fa(prev, 2)}</td><td className="num">{fa(prev + l.qty, 2)}</td><td className="num">{base ? fa(Math.max(0, base - prev - l.qty), 2) : '—'}</td><td>{l.status === 'approved' ? `تأیید ${fa(l.approvedQty ?? l.qty, 2)}` : l.status === 'pending' ? 'در انتظار' : l.status === 'rejected' ? 'رد' : 'برگشت'}</td></tr> })}</tbody>
        </table>
      ) : form.columns.length > 0 && (
        <table>
          <thead><tr><th>ردیف</th>{form.columns.map((col) => <th key={col.key}>{col.label}</th>)}</tr></thead>
          <tbody>{c.lines.map((l, i) => <tr key={l.id}><td className="num">{fa(i + 1)}</td>{form.columns.map((col) => <td key={col.key} className={col.kind === 'num' || col.kind === 'km' ? 'num' : undefined}>{col.kind === 'date' ? fmtD(String(l.detail[col.key] ?? '')) : col.kind === 'km' ? fx(fixPath.cell(l.id, col.key), chainText(l.detail[col.key]), chainText) : fx(fixPath.cell(l.id, col.key), col.kind === 'num' && l.detail[col.key] !== '' && l.detail[col.key] != null ? fa(Number(l.detail[col.key]), 3) : optLabel(form, col.key, l.detail[col.key]), (v) => optLabel(form, col.key, v))}</td>)}</tr>)}</tbody>
        </table>
      )}

      {c.metrics && c.metrics.length > 0 && (
        <table>
          <thead><tr><th>شاخص</th><th>گروه</th><th className="num">تا روز قبل</th><th className="num">امروز</th><th className="num">تا امروز</th></tr></thead>
          <tbody>{c.metrics.map((m, i) => <tr key={i}><td>{m.metric.label} ({m.metric.unit})</td><td>{m.group || '—'}</td><td className="num">{fa(m.prior, 2)}</td><td className="num"><b>{fa(m.today, 2)}</b></td><td className="num">{fa(m.total, 2)}</td></tr>)}</tbody>
        </table>
      )}

      {!form && (asList(r.data.ops).some((x) => x.trim()) || asList(r.data.obstacles).some((x) => x.trim())) && (
        <table>
          <thead><tr><th style={{ width: 36 }}>ردیف</th><th>شرح عملیات</th></tr></thead>
          <tbody>{asList(r.data.ops).filter((x) => x.trim()).map((x, i) => <tr key={i}><td className="num">{fa(i + 1)}</td><td>{x}</td></tr>)}</tbody>
          {asList(r.data.obstacles).some((x) => x.trim()) && <><thead><tr><th>ردیف</th><th>موانع و مشکلات</th></tr></thead><tbody>{asList(r.data.obstacles).filter((x) => x.trim()).map((x, i) => <tr key={i}><td className="num">{fa(i + 1)}</td><td>{x}</td></tr>)}</tbody></>}
        </table>
      )}
      {/* the site-status report: manpower and machinery as on the contractor's daily sheet (four bands, full list) */}
      {!form && c.resources.length > 0 && <><ResourceSheet rows={c.resources} kind="man" /><ResourceSheet rows={c.resources} kind="equip" /></>}
      {form && (['man', 'equip'] as const).map((kind) => {
        const list = c.resources.filter((x) => x.kind === kind && resUsed(x))
        if (!list.length) return null
        const cols: readonly (readonly [ResField, string])[] = kind === 'man' ? MAN_COLS : EQUIP_COLS
        const sections = [...new Set(list.map((x) => x.section))]
        const tot = (rows: typeof list, f: ResField) => rows.reduce((s, x) => s + x[f], 0)
        return (
          <table key={kind}>
            <thead><tr><th>{kind === 'man' ? 'لیست نیروی انسانی — قسمت / شغل' : 'لیست ماشین‌آلات و تجهیزات — قسمت / تجهیز'}</th>{cols.map(([f, l]) => <th key={f} className="num">{l}</th>)}</tr></thead>
            <tbody>
              {sections.map((sec) => { const rows = list.filter((x) => x.section === sec); return [
                <tr key={'s' + sec} style={{ background: '#f3f4f6' }}><td><b>{sec || '—'}</b></td>{cols.map(([f]) => <td key={f} className="num"><b>{fa(tot(rows, f))}</b></td>)}</tr>,
                ...rows.map((x) => <tr key={x.id}><td style={{ paddingInlineStart: 16 }}>{x.name}</td>{cols.map(([f]) => <td key={f} className="num">{fx(fixPath.res(x.id, RES_COL[f]), x[f] ? fa(x[f]) : '·')}</td>)}</tr>),
              ] })}
              <tr style={{ borderTop: '2px solid #111' }}><td><b>جمع کل</b></td>{cols.map(([f]) => <td key={f} className="num"><b>{fa(tot(list, f))}</b></td>)}</tr>
            </tbody>
          </table>
        )
      })}
      {c.stoppages.length > 0 && (
        <table>
          <thead><tr><th>عامل توقف / مشکل</th><th className="num">ساعت</th><th>شرح</th></tr></thead>
          <tbody>{c.stoppages.map((x) => <tr key={x.id}><td>{STOPPAGE_CATEGORY_FA[x.category]}</td><td className="num">{fx(fixPath.stop(x.id), fa(x.hours, 1))}</td><td>{x.description}</td></tr>)}</tbody>
        </table>
      )}
      {!form && (() => { const nd = asNext(r.data.nextDay); return nd.rows.length > 0 ? (
        <table>
          <thead><tr><th colSpan={7}>پیش‌بینی عملیات اجرایی روز آینده{nd.date ? ` — ${fmtD(nd.date)}` : ''}{nd.hours ? ` · جمع ساعت کار: ${fa(nd.hours, 1)}` : ''}{nd.condition ? ` · ${nd.condition}` : ''}</th></tr><tr><th>نوع عملیات</th><th>کیلومتر از</th><th>تا</th><th>واحد</th><th className="num">مقدار</th><th>نفر / اکیپ</th><th>ملاحظات</th></tr></thead>
          <tbody>{nd.rows.map((x, i) => <tr key={i}><td>{x.op}</td><td className="num">{x.kmFrom ? fa(x.kmFrom, 3) : '—'}</td><td className="num">{x.kmTo ? fa(x.kmTo, 3) : '—'}</td><td>{x.unit}</td><td className="num">{fa(x.qty, 2)}</td><td>{x.crew}</td><td>{x.note}</td></tr>)}</tbody>
        </table>
      ) : null })()}
      {!!(r.notes || r.data.hse || r.data.problems) && <p style={{ margin: 0, padding: '6px 9px', border: '1px dashed #9ca3af' }}>{r.notes && <><b>توضیحات: </b>{r.notes} </>}{r.data.hse ? <><b>HSE: </b>{String(r.data.hse)} </> : null}{r.data.problems ? <><b>مشکلات اجرایی: </b>{String(r.data.problems)}</> : null}</p>}
      {r.reviewNote && <p style={{ margin: 0 }}><b>نظر دستگاه نظارت: </b>{r.reviewNote}</p>}

      <div className="ex-paper-sign">
        {signers.map((s) => (
          <div key={s}>
            <small>{SIGNER_LABEL_FA[s]}</small>
            {s === 'contractor' ? <span>{who(r.submittedBy ?? r.createdBy)}<br /><small>{when(r.submittedAt)}</small></span>
              : s === 'supervision' ? <span>{r.reviewedAt && (r.status === 'approved' || r.status === 'partially_approved') ? <>{who(r.reviewedBy)}<br /><small>{when(r.reviewedAt)}</small></> : <small>— امضا و تأیید پس از بررسی —</small>}</span>
              : s === 'project_control' || s === 'site_head' ? <span>{s === 'site_head' ? who(r.submittedBy ?? r.createdBy) : ''}</span>
              : <span />}
          </div>
        ))}
      </div>
      {form ? <PaperFoot c={c} /> : <footer className="ex-paper-foot"><span>نسخهٔ بایگانی — سامانهٔ فرین</span><span>{r.reportNo}</span><span>چاپ: {new Date().toLocaleDateString('fa-IR')}</span></footer>}
    </div>
  )
}

export function PaperModal({ c, onClose, side, onEdit }: { c: PaperCtx; onClose: () => void; /** shown under the paper, not printed: the signatures of the archive view */ side?: ReactNode; /** the archive's «ویرایش»: to the report's entry page */ onEdit?: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState<'' | 'pdf' | 'xlsx' | 'print'>('')
  const title = c.form ? c.form.title : 'گزارش وضعیت کارگاه'
  // every page of a paper longer than one page says which project and report it belongs to, and its number
  const head = { project: c.projectName, title, reportNo: c.report.reportNo }
  const savePdf = async () => { if (!ref.current) return; setBusy('pdf'); try { await exportPaperPdf(ref.current, `${c.report.reportNo} ${title}`, head) } finally { setBusy('') } }
  // printing goes through its own page (printPaper): the module's screen never reaches the printer, so no blank sheet
  const print = async () => { if (!ref.current) return; setBusy('print'); try { await printPaper(ref.current, head) } finally { setBusy('') } }
  const saveXlsx = async () => { setBusy('xlsx'); try { await exportReportXlsx({ title, projectName: c.projectName, orgName: c.orgName, report: c.report, form: c.form, lines: c.lines, resources: c.resources }) } finally { setBusy('') } }
  return (
    <ModalPortal>
      <div className="im-overlay">
        <div className="im-modal" style={{ maxWidth: 1000 }} role="dialog" aria-modal="true" aria-label="پیش‌نمایش چاپ">
          <div className="im-modal-head"><div><h3 className="im-modal-title">{title} — {c.report.reportNo}</h3></div><button className="im-modal-close" onClick={onClose} aria-label="بستن">✕</button></div>
          <div style={{ padding: '0 18px 8px', overflow: 'auto', maxHeight: '72vh' }}><div ref={ref} style={{ background: '#fff' }}><ReportPaper c={c} /></div>{side && <div className="no-print ex-paper-side">{side}</div>}</div>
          <div className="fn-form-foot no-print">
            <button className="im-btn im-btn-primary" disabled={!!busy} onClick={() => void print()}><Printer size={14} /> {busy === 'print' ? 'آماده‌سازی چاپ…' : 'چاپ'}</button>
            <button className="im-btn" disabled={!!busy} onClick={() => void savePdf()}><FileDown size={14} /> {busy === 'pdf' ? 'در حال ساخت PDF…' : 'ذخیرهٔ PDF'}</button>
            <button className="im-btn" disabled={!!busy} onClick={() => void saveXlsx()} title="فقط داده‌ها، بدون امضا"><FileSpreadsheet size={14} /> {busy === 'xlsx' ? 'در حال ساخت…' : 'ذخیرهٔ اکسل'}</button>
            {onEdit && <button className="im-btn" onClick={onEdit}><PenLine size={14} /> ویرایش</button>}
            <button className="im-btn" onClick={onClose}>بستن</button>
          </div>
        </div>
      </div>
    </ModalPortal>
  )
}
