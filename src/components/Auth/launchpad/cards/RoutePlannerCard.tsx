import { IcRoutePlanner } from '../hubIcons'
import { ModuleCard } from '../ModuleCard'

export function RoutePlannerCard({ onSelect, locked, badge }: { onSelect: () => void; locked?: boolean; badge?: number }) {
  return (
    <ModuleCard
      number="07"
      title="مسیریابی هوشمند خطوط لوله"
      englishTag="Intelligent Pipeline Route Planner"
      description="تعریف پروژهٔ مسیریابی، ورود مسیر از KMZ، KML، GeoJSON و GPX، طول ژئودزیک، نقاط تغییر جهت، نقشه و پروفیل ارتفاعی."
      icon={IcRoutePlanner}
      accent="#0ea5e9"
      locked={locked}
      badge={badge}
      onSelect={onSelect}
    />
  )
}
