import { useExecutionStore } from '../execution/store/useExecutionStore'
import { covers, insideProject } from '../../lib/projectScope'
import { STOPPAGE_CATEGORY_FA } from '../execution/lib/formCatalog'
import { ensureEpcStores, epcProgressOf, epcWindowOf } from '../epc/epcProgressLoader'
import { weightsFromReport } from '../epc/epcProgress'
import { useFinanceStore } from '../finance/store/useFinanceStore'
import { useFinanceControlStore } from '../finance/store/useFinanceControlStore'
import { currentContractValue } from '../finance/lib/financeCalc'
import { FIN_CONTRACT_ROLE_LABEL_FA } from '../finance/types'
import { fetchProjectIntelligence } from '../reporting/lib/dataAdapter'
import { currentState, isActiveRisk, levelFor } from '../risk/lib/riskScore'
import type { RmRiskAssessment } from '../risk/types'
import { loadLifecycleInputs } from './lifecycleInputs'
import { projectMetrics, type ProjectMetrics, type Slice } from './projectMetricsCore'
import { loadStageGateBundle } from '../lifecycle/lib/stageGateBundleLoader'
import { analyseProject, type ExternalCounts } from '../lifecycle/lib/useProjectAnalysis'
import type { DerivedHealth, OverallHealth } from '../lifecycle/lib/health'
import { todayTehran } from '../../lib/today'

const LEVELS: [string, string][] = [['critical', 'بحرانی'], ['high', 'بالا'], ['medium', 'متوسط'], ['low', 'کم']]

// one in-flight load per scope: inside a project only that project; a portfolio page reads every project at once
const financeLoading = new Map<string, Promise<void>>()
function ensureFinance(projectId?: string): Promise<void> {
  const sc = insideProject() ? (projectId ?? insideProject()) : null
  const f = useFinanceStore.getState(), c = useFinanceControlStore.getState()
  const needF = !covers(f.coverage, sc), needC = !covers(c.coverage, sc)
  if (!needF && !needC) return Promise.resolve()
  const key = sc ?? '*', req = sc ?? 'all'
  let p = financeLoading.get(key)
  if (!p) {
    p = Promise.all([needF ? f.fetchAll({ scope: req }) : null, needC ? c.fetchAll({ scope: req }) : null]).then(() => undefined, () => undefined).finally(() => { financeLoading.delete(key) })
    financeLoading.set(key, p)
  }
  return p
}

const OPEN_ISSUE = new Set(['open', 'in_progress', 'pending_approval'])
interface RiskPicture { slices: Slice[]; openCriticalRisks: number; /** critical ones with no response: neither accepted nor with an action */ bare: number; openCriticalIssues: number; /** could not be read: not the same as «none» */ failed?: boolean }
/** Active risks by level and the critical counts the health engine needs — the same scoring (current state → level)
 * and the same open-issue rule the radar and the risk / issue modules use. */
async function riskPicture(masterProjectId: string): Promise<RiskPicture> {
  try {
    const b = await fetchProjectIntelligence(masterProjectId)
    const risks = (b.risk?.risks ?? []).filter(isActiveRisk)
    const by = new Map<string, RmRiskAssessment[]>()
    for (const a of b.risk?.assessments ?? []) by.set(a.riskId, [...(by.get(a.riskId) ?? []), a])
    const count = new Map<string, number>(), planned = new Set((b.risk?.actions ?? []).filter((a) => a.status !== 'cancelled').map((a) => a.riskId))
    let bare = 0
    for (const r of risks) { const l = levelFor(r, currentState(r, by.get(r.id) ?? []).score); count.set(l, (count.get(l) ?? 0) + 1); if (l === 'critical' && r.responseStrategy !== 'accept' && !planned.has(r.id)) bare++ }
    return {
      slices: LEVELS.map(([key, label]) => ({ key, label, value: count.get(key) ?? 0 })),
      openCriticalRisks: count.get('critical') ?? 0, bare,
      openCriticalIssues: (b.issues?.issues ?? []).filter((i) => OPEN_ISSUE.has(i.status) && i.priority === 'critical').length,
    }
  } catch (e) { console.error('risk picture', e); return { slices: [], openCriticalRisks: 0, bare: 0, openCriticalIssues: 0, failed: true } }
}

export interface ProjectHealth extends OverallHealth { dims: DerivedHealth[]; /** why a gate is blocked (a black verdict) */ blockers: string[] }
export type ProjectSnapshot = ProjectMetrics & { health: ProjectHealth | null }

/** Performance indexes (actual ÷ planned) the health engine scores: each EPC discipline, the lifecycle, the EPC CPI. */
export function perfOf(m: ProjectMetrics): NonNullable<ExternalCounts['perf']> {
  const ratio = (d: { actual: number; planned: number | null } | null | undefined) => (d && d.planned != null && d.planned > 0 ? d.actual / d.planned : null)
  return { engineering: ratio(m.epc.eng), procurement: ratio(m.epc.proc), construction: ratio(m.epc.cons), schedule: ratio(m.lifecycle), cost: m.evm.cpi }
}

/** Everything the project dashboard shows, from the modules' own data and engines. */
export async function loadProjectMetrics(masterProjectId: string): Promise<ProjectSnapshot | null> {
  const [lc, risk, bundle] = await Promise.all([loadLifecycleInputs(masterProjectId), riskPicture(masterProjectId), loadStageGateBundle(masterProjectId).catch(() => null), ensureEpcStores(masterProjectId), ensureFinance(masterProjectId)])
  if (!lc) return null
  const today = todayTehran()
  const weights = weightsFromReport(lc.clientReport)

  // finance: the module's own definitions (live contracts, certified amounts of non-rejected certificates)
  const fin = useFinanceStore.getState(), ctl = useFinanceControlStore.getState()
  const live = fin.contracts.filter((c) => c.masterProjectId === masterProjectId && c.status !== 'draft' && c.status !== 'replaced')
  const ids = new Set(live.map((c) => c.id))
  const certs = fin.certificates.filter((c) => ids.has(c.contractId) && c.status !== 'rejected' && c.status !== 'draft')
  // the EPC contract(s): EVM is measured on the EPC scope only
  const epcLive = live.filter((c) => c.contractRole === 'main_epc' || c.contractType === 'epc')
  const epcIds = new Set(epcLive.map((c) => c.id))
  const typeLabel = (key: string, role: string) => ctl.configItems.find((i) => i.kind === 'contract_type' && i.key === key)?.label ?? FIN_CONTRACT_ROLE_LABEL_FA[role as keyof typeof FIN_CONTRACT_ROLE_LABEL_FA] ?? 'سایر'
  const cat = new Map<string, number>()
  for (const c of certs) { const k = live.find((x) => x.id === c.contractId); const l = k ? typeLabel(k.contractType, k.contractRole) : 'سایر'; cat.set(l, (cat.get(l) ?? 0) + (c.certifiedAmount ?? 0)) }

  // delays: stoppage hours of the project's daily reports by cause
  const ex = useExecutionStore.getState()
  const reps = new Set(ex.reports.filter((r) => r.projectId === masterProjectId).map((r) => r.id))
  const hours = new Map<string, number>()
  for (const s of ex.stoppages) if (reps.has(s.reportId)) hours.set(s.category, (hours.get(s.category) ?? 0) + s.hours)

  const m = projectMetrics({
    lc, today,
    epcAt: (t) => epcProgressOf(masterProjectId, weights, t),
    epcWindow: epcWindowOf(masterProjectId),
    finance: {
      epcContractsValue: epcLive.filter((c) => c.status !== 'terminated').reduce((n, c) => n + currentContractValue(c, fin.amendments), 0),
      epcCertificates: certs.filter((c) => epcIds.has(c.contractId)).map((c) => ({ date: (c.certificateDate ?? '').slice(0, 10), amount: c.certifiedAmount ?? 0 })).filter((c) => c.date),
      byCategory: [...cat].map(([label, value]) => ({ key: label, label, value })),
    },
    risks: risk.slices,
    delays: [...hours].map(([k, v]) => ({ key: k, label: STOPPAGE_CATEGORY_FA[k] ?? k, value: v })),
  })
  // health: the lifecycle health engine, with engineering / procurement / construction / schedule / cost scored from the
  // modules' own performance indexes above — the radar shows exactly this
  let health: ProjectHealth | null = null
  // a verdict without the risks would look healthier than the project is: then none is given
  if (bundle && !risk.failed) {
    const a = analyseProject(bundle, { openCriticalRisks: risk.openCriticalRisks, criticalRisksWithoutMitigation: risk.bare, openCriticalIssues: risk.openCriticalIssues, perf: perfOf(m) })
    const blocked = new Set([...a.gateStatuses].filter(([, st]) => st === 'blocked').map(([k]) => k))
    const blockers = a.readiness.filter((r) => blocked.has(r.stageKey)).flatMap((r) => r.blockers.filter((b) => b.kind === 'critical_issue' || b.kind === 'milestone_not_achieved').map((b) => `${r.stageKey}: ${b.label}`))
    health = { ...a.overall, dims: a.health, blockers }
  }
  return { ...m, health }
}
