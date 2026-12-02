import { useMemo, useRef, useState } from 'react'
import { FileDown, Printer } from 'lucide-react'
import { ModalPortal } from '../../../components/common/ModalPortal'
import { useMasterDataStore } from '../../masterdata/store/useMasterDataStore'
import { useEpcStore } from '../store/useEpcStore'
import { useExecutionStore } from '../store/useExecutionStore'
import type { useExecutionModel } from '../lib/useExecutionModel'
import { drSheet } from '../lib/drSheet'
import { dayHeader, dayReports } from '../lib/dailyDr'
import { DR_HEADS, DR_WIDTHS, drRows, fmtNum, type Cell } from '../lib/reportBuilder'
import { exportPaperPdf, printPaper } from '../lib/paperExport'
import { PaperFrame } from './epc/PaperFrame'
import { PaperFoot, PaperHead } from './PaperHead'
import { SignatureRow, isIssued, type PaperCtx } from './ReportPaper'
import { SignaturesCard } from './SignaturesCard'
import { useFormSlots } from './useFormSlots'
import type { Report } from '../types'

type Model = ReturnType<typeof useExecutionModel>
const TITLE = 'گزارش روزانهٔ عملیات اجرایی'

/**
 * The day's DR sheet («گزارش روزانهٔ عملیات اجرایی») as a paper like the site minutes: the letterhead, the same head
 * (project, title, report number and day, the site and weather of the day) and foot, the sheet, and the signatures. It
 * is the daily sheet of the day's site status report («گزارش وضعیت کارگاه»), so it carries that report's number and
 * signatures — signed there or under this sheet — and stays a draft until they are all on it.
 */
/** the sheet's rows as built now from the minutes and the work reports */
function useDrRows(m: Model, projectId: string, date: string): Cell[][] {
  return useMemo(() => drRows(drSheet({ activities: m.activities, reports: m.workReports, lines: m.workLines, day: date, baseOf: (a) => m.baseOf(a, date), maps: m.maps.filter((x) => x.projectId === projectId), totals: m.settings.drTotals })),
    [m.activities, m.workReports, m.workLines, m.maps, m.settings.drTotals, date, projectId]) // eslint-disable-line react-hooks/exhaustive-deps
}
/** the sheet frozen into the site status report when the contractor signs it (what was signed is what is printed) */
const frozenOf = (site: Report | null): Cell[][] | null => { const d = site?.data?.drSheet as { rows?: Cell[][] } | undefined; return Array.isArray(d?.rows) ? d!.rows! : null }
const draftish = (r: Report | null) => !r || r.status === 'draft' || r.status === 'returned' || r.status === 'incomplete'

export function DrPaper({ m, projectId, date, site }: { m: Model; projectId: string; date: string; /** the day's site status report (its number and signatures) */ site: Report | null }) {
  const ex = useExecutionStore()
  const project = useMasterDataStore((s) => s.projects.find((p) => p.id === projectId))
  const sigs = useEpcStore((s) => s.signatures)
  const slots = useFormSlots(projectId, 'work')
  const live = useDrRows(m, projectId, date)
  // once sent for review the sheet is the one signed; while a draft, the sheet as it stands
  const frozen = frozenOf(site)
  const rows = !draftish(site) && frozen ? frozen : live
  const head = useMemo(() => dayHeader(site?.data ? [site] : dayReports(m.workReports, date)), [site, m.workReports, date])
  const report: Report = site ?? ({ id: '', projectId, formKey: 'work', reportNo: '—', reportDate: date, status: 'draft', data: {}, front: '', station: '', shift: 'day' } as unknown as Report)
  const signatures = site ? sigs.filter((g) => g.reportId === site.id) : []
  const c = { report, projectName: project?.officialName ?? project?.shortName ?? '', signatures, people: ex.people, form: undefined } as unknown as PaperCtx
  const draft = !site || !isIssued(site, slots, signatures)
  const cell = (x: Cell, key: number) => {
    const v = typeof x.v === 'number' ? fmtNum(x.v) : x.v
    return <td key={key} className={[x.n ? 'n' : '', x.b ? 'b' : ''].filter(Boolean).join(' ') || undefined} rowSpan={x.rs && x.rs > 1 ? x.rs : undefined} colSpan={x.cs && x.cs > 1 ? x.cs : undefined}>{v}</td>
  }
  return (
    <PaperFrame projectId={projectId} letterhead={site?.letterhead ?? undefined} draft={draft}>
      <div className="ex-paper mt-printable dr-paper">
        <PaperHead c={c} title={TITLE} en="Daily Progress Report (DR)" info={head.map((h) => [h.label, h.value])} />
        <table className="dr-sheet">
          <colgroup>{DR_WIDTHS.map((w, i) => <col key={i} style={w ? { width: w } : undefined} />)}</colgroup>
          <thead>{DR_HEADS.map((r, i) => <tr key={i}>{r.map((x, j) => <th key={j} rowSpan={x.rs && x.rs > 1 ? x.rs : undefined} colSpan={x.cs && x.cs > 1 ? x.cs : undefined}>{x.v}</th>)}</tr>)}</thead>
          <tbody>{rows.map((r, i) => <tr key={i}>{r.map((x, j) => cell(x, j))}</tr>)}</tbody>
        </table>
        {site ? <SignatureRow c={c} /> : <p className="dr-nosite">گزارش وضعیت کارگاه این روز هنوز ثبت نشده است؛ امضاهای این برگه همان امضاهای گزارش وضعیت کارگاه روز است.</p>}
        <PaperFoot c={c} />
      </div>
    </PaperFrame>
  )
}

/** the DR sheet in a window: print, PDF, and the signatures of the day's site status report under it */
export function DrModal({ m, projectId, date, site, onClose }: { m: Model; projectId: string; date: string; site: Report | null; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const live = useDrRows(m, projectId, date)
  // before a contractor signs, the sheet is written into the site status report: the signature covers these numbers (and the
  // report is not empty when the last contractor signature sends it). Written only when it changed — a change clears the
  // signatures already given, as any change of a signed draft does.
  const freeze = async () => {
    if (!site) return false
    const cur = frozenOf(site)
    if (cur && JSON.stringify(cur) === JSON.stringify(live)) return true
    const had = useEpcStore.getState().signatures.some((g) => g.reportId === site.id)
    const ok = await useExecutionStore.getState().updateReport(site.id, { data: { ...(site.data ?? {}), drSheet: { rows: live, at: new Date().toISOString() } } })
    if (!ok) return false
    await Promise.all([useExecutionStore.getState().reloadReports([site.id]), useEpcStore.getState().loadSignatures(site.id)])
    // the sheet changed after someone signed: their signature covered other numbers and was cleared — sign again in order
    if (had) { window.alert('برگهٔ DR از آخرین امضا تغییر کرده بود و نسخهٔ تازه در گزارش ثبت شد؛ امضاهای قبلی پاک شد. لطفاً به ترتیب دوباره امضا کنید.'); return false }
    return true
  }
  const [busy, setBusy] = useState<'' | 'pdf' | 'print'>('')
  const head = { project: '', title: TITLE, reportNo: site?.reportNo ?? '' }
  const print = async () => { if (!ref.current) return; setBusy('print'); try { await printPaper(ref.current, head) } finally { setBusy('') } }
  const pdf = async () => { if (!ref.current) return; setBusy('pdf'); try { await exportPaperPdf(ref.current, `${site?.reportNo ?? date} ${TITLE}`, head) } finally { setBusy('') } }
  return (
    <ModalPortal>
      <div className="im-overlay">
        <div className="im-modal" style={{ maxWidth: 1180 }} role="dialog" aria-modal="true" aria-label={TITLE}>
          <div className="im-modal-head"><div><h3 className="im-modal-title">{TITLE}{site ? ` — ${site.reportNo}` : ''}</h3></div><button className="im-modal-close" onClick={onClose} aria-label="بستن">✕</button></div>
          <div style={{ padding: '0 18px 8px', overflow: 'auto', maxHeight: '74vh' }}>
            <div ref={ref} style={{ background: '#fff' }}><DrPaper m={m} projectId={projectId} date={date} site={site} /></div>
            {site && <div className="no-print ex-paper-side"><SignaturesCard report={site} beforeContractor={freeze} /></div>}
          </div>
          <div className="fn-form-foot no-print">
            <button className="im-btn im-btn-primary" disabled={!!busy} onClick={() => void print()}><Printer size={14} /> {busy === 'print' ? 'آماده‌سازی چاپ…' : 'چاپ'}</button>
            <button className="im-btn" disabled={!!busy} onClick={() => void pdf()}><FileDown size={14} /> {busy === 'pdf' ? 'در حال ساخت PDF…' : 'ذخیرهٔ PDF'}</button>
            <button className="im-btn" onClick={onClose}>بستن</button>
          </div>
        </div>
      </div>
    </ModalPortal>
  )
}
