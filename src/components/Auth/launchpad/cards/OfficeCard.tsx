import { IcOffice } from '../hubIcons'
import { ModuleCard } from '../ModuleCard'

export function OfficeCard({ onSelect, locked, badge }: { onSelect: () => void; locked?: boolean; badge?: number }) {
  return (
    <ModuleCard
      number="09"
      title="مدیریت دفتر و زمان مجری طرح"
      englishTag="Executive Office & Time"
      description="تماس‌ها و درخواست‌های ملاقات، جلسات و تقویم شمسی مجری طرح با کنترل تداخل، و پیگیری امور مهم."
      icon={IcOffice}
      accent="#2f5bd3"
      locked={locked}
      badge={badge}
      onSelect={onSelect}
    />
  )
}
