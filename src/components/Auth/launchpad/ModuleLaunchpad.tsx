import type { ReactElement } from 'react'
import { useAuthStore } from '../../../store/useAuthStore'
import type { ModuleKey } from '../../../store/useModuleStore'
import { ProjectRadarCard } from './cards/ProjectRadarCard'
import { PortfolioManagementCard } from './cards/PortfolioManagementCard'
import { SmartAnalyticsCard } from './cards/SmartAnalyticsCard'
import { TechnicalCompetencyCard } from './cards/TechnicalCompetencyCard'
import { ProjectEstimationCard } from './cards/ProjectEstimationCard'
import { RoutePlannerCard } from './cards/RoutePlannerCard'
import { OfficeCard } from './cards/OfficeCard'
import { UserManagementCard } from './cards/UserManagementCard'
import { MissionDebriefCard } from './cards/MissionDebriefCard'
import { CorrespondenceCard } from './cards/CorrespondenceCard'
import { SupervisionAttendanceCard } from './cards/SupervisionAttendanceCard'
import { InboxHubCard } from '../../../modules/inbox/components/InboxHubCard'
import { aimRadar, type HomeModule, useHomeModules } from './home/homeModules'

type CardComponent = (props: { onSelect: () => void; locked?: boolean; badge?: number }) => ReactElement

/** the tile of every tool; which of them a person sees, and in what order, is home/homeModules.ts */
const CARDS: Record<HomeModule, CardComponent> = {
  executive: PortfolioManagementCard, reporting: SmartAnalyticsCard, estimator: ProjectEstimationCard, routeplanner: RoutePlannerCard, office: OfficeCard,
  correspondence: CorrespondenceCard, missions: MissionDebriefCard, supervision: SupervisionAttendanceCard, competency: TechnicalCompetencyCard, admin: UserManagementCard,
}
/** Signed-out preview grid: areas handed out by position, so there are never holes. */
const AREAS = ['area-a', 'area-b', 'area-c', 'area-d', 'area-e', 'area-f', 'area-g', 'area-h']

/** `embedded`: rendered inside another column (the signed-out hero, under the login card) — no
 * page-level width/padding and no hint line, just the icon grid. */
export function ModuleLaunchpad({ onSelect, embedded }: { onSelect: (key: 'radar' | ModuleKey) => void; embedded?: boolean }) {
  const isAuthed = useAuthStore((s) => s.isAuthed)
  const { visible, countFor, projectCount } = useHomeModules()
  const visibleModules = visible.map((key) => ({ key, Card: CARDS[key] }))
  const locked = !isAuthed
  const openRadar = () => { aimRadar(null); onSelect('radar') }

  if (locked || embedded) {
    return (
      <main className={embedded ? 'relative z-10 mx-auto w-full max-w-sm' : 'relative z-10 mx-auto w-full max-w-4xl py-2'}>
        {!embedded && <p className="lp-hint hub-fade-in mb-3 text-center text-xs font-medium text-secondary">برای ورود به ماژول‌ها ابتدا وارد حساب کاربری خود شوید</p>}
        <div className="launchpad-module-grid">
          <div className="hub-fade-in area-radar" style={{ animationDelay: '140ms' }}>
            <ProjectRadarCard onSelect={() => openRadar()} locked={locked} />
          </div>
          {visibleModules.map(({ key, Card }, i) => (
            <div key={key} className={`hub-fade-in ${AREAS[i]}`} style={{ animationDelay: `${200 + i * 50}ms` }}>
              <Card onSelect={() => onSelect(key)} locked={locked} badge={countFor(key)} />
            </div>
          ))}
        </div>
      </main>
    )
  }

  return (
    <main className="relative z-10 mx-auto w-full max-w-4xl py-2">
      {/* my inbox beside the radar — the home stays quiet: no project list here, the radar has it */}
      <div className="lp-home-top">
        <div className="hub-fade-in" style={{ animationDelay: '100ms' }}>
          <InboxHubCard locked={locked} />
        </div>
        <div className="hub-fade-in" style={{ animationDelay: '140ms' }}>
          <ProjectRadarCard onSelect={() => openRadar()} badge={projectCount} />
        </div>
      </div>

      {visibleModules.length > 0 && (
        <>
          <h2 className="lp-section-title hub-fade-in" style={{ animationDelay: '220ms' }}>
            ابزارهای سازمانی <span>— مستقل از پروژه، برای کل سازمان</span>
          </h2>
          <div className="lp-org-grid">
            {visibleModules.map(({ key, Card }, i) => (
              <div key={key} className={`hub-fade-in ${key === 'executive' ? 'is-wide' : ''}`} style={{ animationDelay: `${240 + i * 40}ms` }}>
                <Card onSelect={() => onSelect(key)} badge={countFor(key)} />
              </div>
            ))}
          </div>
        </>
      )}
    </main>
  )
}
