import { IcLetter } from '../../radar/industryIcons'
import { ModuleCard } from '../ModuleCard'

export function CorrespondenceCard({ onSelect, locked, badge }: { onSelect: () => void; locked?: boolean; badge?: number }) {
  return (
    <ModuleCard
      number="10"
      title="مکاتبات"
      englishTag="Correspondence"
      description="نامه‌های صادره و وارده، شماره‌گذاری، امضا، ارجاع و بایگانی"
      icon={IcLetter}
      accent="#6366f1"
      locked={locked}
      badge={badge}
      onSelect={onSelect}
    />
  )
}
