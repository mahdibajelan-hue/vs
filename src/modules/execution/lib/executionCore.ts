import type { useExecutionStore } from '../store/useExecutionStore'
import type { useEpcStore } from '../store/useEpcStore'
import { centralKey, overlayDetail } from './weldCentral'
import { resolveLines } from './workActions'
import { formWorkRows } from './formProgress'
import { countedReports } from './formLinks'
import { ROWS_FORM } from './formCatalog'
import { physicalProgress, plannedOverall } from './progress'
import { DEFAULT_EX_SETTINGS, type ReportLine } from '../types'
import { todayTehran } from '../../../lib/today'
import { inView, type ProjectKind, type ScopeView } from '../../../lib/projectProfile'

type ExState = Pick<ReturnType<typeof useExecutionStore.getState>, 'settingsByProject' | 'activities' | 'baselines' | 'blines' | 'reports' | 'lines'> & Partial<Pick<ReturnType<typeof useExecutionStore.getState>, 'maps'>>
type EpcState = Pick<ReturnType<typeof useEpcStore.getState>, 'welds' | 'lineWelds' | 'actionRules' | 'workActions'>

/**
 * One project's execution data and its physical progress — the single computation behind the execution module's own
 * figures (useExecutionModel), the radar and the project list, so they can never disagree. Pure: stores in, numbers out.
 */
export function executionCore(st: ExState, epc: EpcState, projectId: string, today = todayTehran(), scope: { kind: ProjectKind; view: ScopeView } = { kind: 'pipeline', view: 'all' }) {
  // a hybrid project shows one scope (pipeline or compressor station) or both; the rows of the other scope are left out of every figure
  const keep = (x: { scope?: string | null }) => inView(x.scope, scope.kind, scope.view)
  const pid = projectId
  const settings = st.settingsByProject.get(pid) ?? DEFAULT_EX_SETTINGS
  const activities = st.activities.filter((a) => a.projectId === pid && keep(a))
  const baselines = st.baselines.filter((b) => b.projectId === pid)
  const baselineIds = new Set(baselines.map((b) => b.id))
  const blines = st.blines.filter((l) => baselineIds.has(l.baselineId))
  const reports = st.reports.filter((r) => r.projectId === pid && keep(r))
  const repIds = new Set(reports.map((r) => r.id))
  let lines = st.lines.filter((l) => repIds.has(l.reportId))
  // project flag «central weld table»: shared weld facts are read from the weld's central record, so every consumer (forms, papers, counters, rules) sees one value
  if ((settings as unknown as { flags?: { centralWeld?: boolean } }).flags?.centralWeld) {
    const central = new Map(epc.welds.filter((w) => w.projectId === pid).map((w) => [w.id, w.central])), weldOf = new Map(epc.lineWelds.filter((x) => x.projectId === pid).map((x) => [x.lineId, x.weldId])), formOf = new Map(reports.map((r) => [r.id, r.formKey]))
    lines = lines.map((l) => { const c = central.get(weldOf.get(l.id) ?? ''); return c && Object.keys(c).length ? { ...l, detail: overlayDetail(formOf.get(l.reportId) ?? '', l.detail, c) } : l })
  }
  const enteredLines = lines
  // lines entered by ACTION are converted to the mapped price-book activity (qty × factor) for every computation; `enteredLines` keeps what was entered
  // a rule may read the weld's facts from the central weld table: the line's linked weld, else the weld it names (section + weld no.)
  const pidWelds = epc.welds.filter((w) => w.projectId === pid && w.status !== 'merged')
  const weldById = new Map(pidWelds.map((w) => [w.id, w])), weldByKey = new Map(pidWelds.map((w) => [`${w.sectionKey}|${w.weldKey}`, w]))
  const linkOf = new Map(epc.lineWelds.filter((x) => x.projectId === pid).map((x) => [x.lineId, x.weldId]))
  const centralOf = (l: Pick<ReportLine, 'id' | 'detail'>) => { const ck = centralKey(l.detail); return (weldById.get(linkOf.get(l.id) ?? '') ?? (ck ? weldByKey.get(ck) : undefined))?.central }
  const res = resolveLines(lines, epc.actionRules.filter((r) => r.projectId === pid), epc.workActions.filter((a) => a.projectId === pid), centralOf)
  lines = res.lines
  // executed quantities live in the site minutes: their counters, mapped to price-list activities, count as work-report rows
  // a minute of price-list rows carries quantities as a work row does; the site-status report of the day stays another thing
  const counted = countedReports(reports).map((r) => (r.formKey === ROWS_FORM ? { ...r, formKey: 'work' } : r))
  const fw = formWorkRows(counted, lines, (st.maps ?? []).filter((x) => x.projectId === pid))
  const base = { activities, baselines, blines, reports: fw.reports.length ? [...counted, ...fw.reports] : counted, lines: fw.lines.length ? [...lines, ...fw.lines] : lines }
  const groupWeights = settings.groupWeights
  const employer = ((settings as unknown as { employerStep?: string }).employerStep === 'binding' ? 'binding' : 'off') as 'binding' | 'off'
  const approved = physicalProgress({ ...base, asOf: today, mode: 'approved', groupWeights, employer })
  const registered = physicalProgress({ ...base, asOf: today, mode: 'registered', groupWeights })
  const planned = plannedOverall({ activities, baselines, blines, asOf: today, groupWeights })
  return { employer, pid, settings, today, activities, baselines, blines, reports, repIds, enteredLines, lines, unmappedActions: res.unmapped, base, approved, registered, planned }
}
