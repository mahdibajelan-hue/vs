import { IcOffice } from '../hubIcons'
import { ModuleCard } from '../ModuleCard'

export function OfficeCard({ onSelect, locked, badge }: { onSelect: () => void; locked?: boolean; badge?: number }) {
  return (
    <ModuleCard
      number="09"
      title="سامانه هوشمند مدیریت دفتر مجری طرح"
      englishTag="Smart Executive Office"
      description="تماس‌ها، درخواست‌های ملاقات و جلسه، جلسات و تقویم شمسی مجری طرح با کنترل تداخل، و پیگیری امور مهم."
      icon={IcOffice}
      accent="#0e8f84"
      locked={locked}
      badge={badge}
      onSelect={onSelect}
    />
  )
}
