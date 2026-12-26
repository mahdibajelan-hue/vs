import { StatementPage } from './StatementPage'
import { DelaysPage } from './DelaysPage'
import { LedgerPage } from './LedgerPage'
import { ContractStatementPage } from './ContractStatementPage'
import { ArchivePage } from './ArchivePage'
import { MgmtReportPage } from './MgmtReportPage'
import { PersonnelReport } from './PersonnelReport'
import { MrsReport } from './MrsReport'
import { ReportBuilderPage } from './ReportBuilderPage'

/**
 * «گزارش‌های دوره‌ای»: the report builder (every period report — daily DR, week, month, any range — previewed, printed and
 * issued), the management report, the statements and the registers. The week / month / cumulative pages that showed the
 * same tables as the builder were merged into it.
 */
export function ReportsRouter({ projectId, sub, onGo }: { projectId: string; sub: string; onGo?: (t: 'settings', s?: string) => void }) {
  if (sub === 'builder' || sub === 'week' || sub === 'month' || sub === 'cum') return <ReportBuilderPage projectId={projectId} initialType={sub === 'week' ? 'weekly' : sub === 'month' ? 'monthly' : sub === 'cum' ? 'volumes' : undefined} />
  if (sub === 'statement') return <StatementPage projectId={projectId} onLinks={onGo && (() => onGo('settings', 'links'))} />
  if (sub === 'mgmt' || sub === 'mgmt-week' || sub === 'mgmt-month') return <MgmtReportPage projectId={projectId} sub={sub} />
  if (sub === 'contract') return <ContractStatementPage projectId={projectId} onLinks={onGo && (() => onGo('settings', 'links'))} />
  if (sub === 'personnel') return <PersonnelReport projectId={projectId} />
  if (sub === 'mrs') return <MrsReport projectId={projectId} />
  if (sub === 'archive') return <ArchivePage projectId={projectId} />
  if (sub === 'ledger') return <LedgerPage projectId={projectId} />
  if (sub === 'delays') return <DelaysPage projectId={projectId} />
  return <ReportBuilderPage projectId={projectId} />
}
