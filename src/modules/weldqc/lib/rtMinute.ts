import { useExecutionStore } from '../../execution/store/useExecutionStore'
import { useMasterDataStore } from '../../masterdata/store/useMasterDataStore'
import { projectParties } from '../../execution/lib/projectParties'
import { registerKey } from '../../execution/lib/registers'
import { rtResultRow } from '../../execution/lib/lineWork'
import { todayTehran } from '../../../lib/today'
import type { QcWeld, Defect } from '../repo'
import type { Verdict } from './rules'
import { codeOf } from './useQc'

const num = (v: unknown) => { const x = Number(String(v ?? '').replace('٫', '.')); return String(v ?? '').trim() !== '' && Number.isFinite(x) ? x : null }

/**
 * The film interpretation signed by the NDT inspector goes to the day's radiography report («گزارش رادیوگرافی», rep rt.)
 * of the joint's front — the daily minute every other form lives in, so it is signed and archived like the rest.
 * Returns an explanation when the row could not be written (null when written, or already there).
 */
export async function writeRtResult(projectId: string, weld: QcWeld, verdict: Verdict, round: number, defects: Defect[]): Promise<string | null> {
  const ex = useExecutionStore.getState()
  if (!ex.loaded) await ex.fetchAll()
  const st = useExecutionStore.getState()
  const reports = st.reports.filter((r) => r.projectId === projectId)
  const key = `${registerKey(weld.sec)}|${registerKey(weld.weld)}`
  // the same round of this joint is already on a radiography report: nothing to add
  const rtIds = new Set(reports.filter((r) => r.formKey === 'rt_report').map((r) => r.id))
  if (st.lines.some((l) => rtIds.has(l.reportId) && l.status !== 'rejected' && `${registerKey(l.detail.sec)}|${registerKey(l.detail.weldNo)}` === key && (Number(l.detail.round) || 0) === round && l.detail.source === 'qc')) return null
  const front = reports.find((r) => r.id === weld.welding?.reportId)?.front ?? ''
  const md = useMasterDataStore.getState()
  const project = md.projects.find((p) => p.id === projectId)
  const contractor = projectParties(project, md.organizations).contractor?.id ?? null
  const row = rtResultRow({
    sec: weld.sec, weldNo: weld.weld, reqNo: weld.rtRequest?.reqNo, odIn: num(weld.central.size), thkIn: num(weld.central.thk), round, verdict,
    defects: defects.filter((d) => d.weldId === weld.id && d.round === round && !d.removed).map((d) => ({ code: codeOf(d), lengthMm: d.lengthMm, clock: d.clock, positionMm: d.positionMm, verdict: d.verdict })),
  })
  const res = await st.appendToDay({ projectId, formKey: 'rt_report', date: todayTehran(), front, contractorOrgId: contractor, rows: [row] })
  return 'error' in res ? res.error : null
}
