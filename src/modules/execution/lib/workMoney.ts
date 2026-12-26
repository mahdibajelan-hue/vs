import { buildStatement } from './statement'
import type { ExecutionModel } from './useExecutionModel'

/** contract value of the work done: approved quantities × contract unit price, against the value of the contract quantities; waiting quantities shown apart */
export function workMoney(m: ExecutionModel): { done: number; pending: number; contract: number } {
  const st = buildStatement({ activities: m.activities, reports: m.workReports, lines: m.workLines, baselines: m.baselines, blines: m.blines }, { from: '0000-01-01', to: m.today }, (a, d) => m.baseOf(a, d), () => '', 0, { employer: m.employer }); const contract = m.activities.filter((a) => a.active && a.approval === 'approved').reduce((t, a) => t + m.baseOf(a, m.today) * a.unitPrice, 0); return { done: st.grand.cumAmt, pending: st.grand.pendingAmt, contract }
}
