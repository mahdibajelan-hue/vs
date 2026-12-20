import { IcOffice } from '../hubIcons'
import { ModuleCard } from '../ModuleCard'

export function OfficeCard({ onSelect, locked, badge }: { onSelect: () => void; locked?: boolean; badge?: number }) {
  return (
    <ModuleCard
      number="09"
      title="سامانه هوشمند مدیریت دفاتر و صورت‌جلسات"
      englishTag="Smart Office Management"
      description="جلسات من با دعوت‌نامهٔ بله و پیامک، صورت‌جلسات و مصوبات؛ و برای دفتر مجری طرح: تماس‌ها، ملاقات‌ها، تقویم شمسی با کنترل تداخل و پیگیری امور مهم."
      icon={IcOffice}
      accent="#6a5fd0"
      locked={locked}
      badge={badge}
      onSelect={onSelect}
    />
  )
}
