import { IcMission } from '../hubIcons'
import { ModuleCard } from '../ModuleCard'
import { MISSIONS_MODULE } from '../../../../modules/missions/integration/manifest'

export function MissionDebriefCard({ onSelect, locked, badge }: { onSelect: () => void; locked?: boolean; badge?: number }) {
  return (
    <ModuleCard
      number="06"
      title={MISSIONS_MODULE.labelFa}
      englishTag={MISSIONS_MODULE.labelEn}
      description={MISSIONS_MODULE.descriptionFa}
      icon={IcMission}
      visual={<span className="lp-tile-logo"><img src={`${import.meta.env.BASE_URL}missions/mission-logo.png`} alt="" width={44} height={44} /></span>}
      accent="#0891b2"
      locked={locked}
      badge={badge}
      onSelect={onSelect}
    />
  )
}
