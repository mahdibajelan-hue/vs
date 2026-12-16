import { IcOffice } from '../hubIcons'
import { ModuleCard } from '../ModuleCard'

export function OfficeCard({ onSelect, locked, badge }: { onSelect: () => void; locked?: boolean; badge?: number }) {
  return (
    <ModuleCard
      number="09"
      title="سامانه هوشمند مدیریت دفاتر"
      englishTag="Smart Office Management"
      description="تماس‌ها، درخواست‌های ملاقات و جلسه، جلسات و تقویم شمسی مجری طرح با کنترل تداخل، و پیگیری امور مهم."
      icon={IcOffice}
      accent="#6a5fd0"
      locked={locked}
      badge={badge}
      onSelect={onSelect}
    />
  )
}
