import type { AcqRoute, AgreementStatus, CriticalityLevel, DocStatus, LandType, OwnershipClass, PaymentStatus, StageKey, StageStatus } from '../types'

export const OWNERSHIP_LABEL: Record<OwnershipClass, string> = {
  private: 'زمین شخصی',
  natural_resources: 'ملی / منابع طبیعی',
  exempt: 'مستثنیات',
  governmental: 'دولتی / سازمانی',
  unknown: 'نامشخص',
}
export const OWNERSHIP_CLASSES = Object.keys(OWNERSHIP_LABEL) as OwnershipClass[]

export const LAND_TYPE_LABEL: Record<LandType, string> = {
  agricultural: 'کشاورزی',
  garden: 'باغ',
  rangeland: 'مرتع',
  forest: 'جنگل',
  desert: 'بیابان / بایر',
  urban: 'شهری / مسکونی',
  industrial: 'صنعتی',
  riverbed: 'بستر رودخانه',
  road_rail: 'راه / راه‌آهن',
  other: 'سایر',
  unknown: 'نامشخص',
}
export const LAND_TYPES = Object.keys(LAND_TYPE_LABEL) as LandType[]

export const ROUTE_LABEL: Record<AcqRoute, string> = {
  normal: 'تحصیل عادی (مطابق الزامات قانونی)',
  art9: 'ماده ۹ قانون و تصرف فوری',
  dispute: 'مسیر اختلاف / بحرانی',
}
export const ROUTE_HINT: Record<AcqRoute, string> = {
  normal: 'مسیر معمول: توافق با مالک و پرداخت بر اساس کارشناسی، مطابق مراحل قانونی.',
  art9: 'فوریت اجرای طرح به تشخیص وزیر: تصرف پیش از معامله قطعی با صورت‌مجلس، و پرداخت یا تودیع بهای عادله حداکثر ظرف ۳ ماه.',
  dispute: 'اختلاف، مالکیت نامشخص یا مانع جدی؛ نیازمند پیگیری ویژه.',
}

export const STAGE_LABEL: Record<StageKey, string> = {
  identification: 'شناسایی مالکین',
  survey: 'نقشه‌برداری',
  quantity_list: 'صورت‌برداری',
  case_file: 'تشکیل پرونده',
  cadastre: 'ترسیم کاداستر',
  inquiries: 'استعلامات',
  experts_intro: 'معرفی کارشناسان طرفین',
  expert_visit: 'بازدید هیئت کارشناسان و برآورد خسارات',
  expert_report: 'دریافت گزارش کارشناسی',
  employer_approval: 'تأیید نهایی پرونده توسط نماینده کارفرما',
  docs_handover: 'تحویل مدارک به کارفرما جهت صدور چک',
  payment: 'دریافت چک و پرداخت به مالکین',
  undertaking: 'اخذ اقرارنامه',
  title_deed: 'صدور سند مالکیت (ایستگاه)',
  art9_necessity: 'تشخیص و تأیید ضرورت و فوریت (امضای وزیر)',
  art9_minutes: 'صورت‌جلسه آزادسازی با نماینده دادستانی',
  art9_possession: 'تصرف فوری و شروع عملیات اجرایی',
  art9_payment: 'تعیین بهای عادله و پرداخت یا تودیع (ظرف ۳ ماه)',
}
export const STAGE_STATUS_LABEL: Record<StageStatus, string> = {
  not_started: 'شروع نشده',
  in_progress: 'در جریان',
  done: 'انجام شد',
  blocked: 'متوقف',
  skipped: 'رد شد (لازم نیست)',
}
export const AGREEMENT_LABEL: Record<AgreementStatus, string> = {
  unknown: 'نامشخص',
  not_contacted: 'تماس گرفته نشده',
  negotiating: 'در حال مذاکره',
  agreed: 'توافق شد',
  refused: 'مخالفت',
  legal: 'پیگیری قانونی',
}
export const PAYMENT_LABEL: Record<PaymentStatus, string> = { unpaid: 'پرداخت نشده', partial: 'بخشی پرداخت شد', paid: 'پرداخت شد' }
export const DOC_STATUS_LABEL: Record<DocStatus, string> = { pending: 'در انتظار', submitted: 'ارسال شده', approved: 'تأیید شده', rejected: 'ردشده' }

export const LEVEL_LABEL: Record<CriticalityLevel, string> = { low: 'اهمیت کم', medium: 'اهمیت متوسط', high: 'اهمیت زیاد', critical: 'بحرانی' }
export const LEVEL_LABEL_FA: Record<CriticalityLevel, string> = { low: 'کم', medium: 'متوسط', high: 'زیاد', critical: 'بحرانی' }
export const LEVEL_COLOR: Record<CriticalityLevel, string> = { low: '#22c55e', medium: '#eab308', high: '#f97316', critical: '#ef4444' }

export const FLAG_LABEL = {
  sensitive_area: 'منطقهٔ حساس',
  has_facilities: 'وجود تأسیسات / نهاد خاص',
  past_dispute: 'سابقهٔ اختلاف',
  high_value: 'ارزش بالای زمین',
  critical_for_execution: 'عبور خط از این قطعه برای اجرا حیاتی است',
  residence_livelihood: 'محل سکونت یا ممر اعاشهٔ مالک (۱۵٪ افزایش بها، تبصرهٔ ۱ ماده ۵)',
} as const

export const ACTIVITY_PRESETS: { key: string; name: string }[] = [
  { key: 'clearing', name: 'پاک‌سازی مسیر (Clearing)' },
  { key: 'grading', name: 'تسطیح (Grading)' },
  { key: 'stringing', name: 'ریسه‌کردن لوله (Stringing)' },
  { key: 'welding', name: 'جوشکاری (Welding)' },
  { key: 'lowering', name: 'لوله‌گذاری در ترانشه (Lowering)' },
  { key: 'backfilling', name: 'خاک‌ریزی (Backfilling)' },
  { key: 'reinstatement', name: 'بازسازی مسیر (Reinstatement)' },
]

/** One line of law per Article 9 step, shown under the step in the workflow. */
export const ART9_STEP_HINT: Partial<Record<string, string>> = {
  art9_necessity: 'ضرورت اجرای فوری طرح با ذکر دلایل موجه به تشخیص وزیر دستگاه اجرایی، به‌گونه‌ای که تأخیر موجب ضرر و زیان جبران‌ناپذیر شود.',
  art9_minutes: 'صورت‌مجلس وضع موجود ملک با حضور مالک یا نماینده او، و در غیاب او با حضور نماینده دادستان و کارشناس رسمی تنظیم می‌شود.',
  art9_possession: 'پس از صورت‌مجلس، دستگاه اجرایی پیش از معامله قطعی ملک را تصرف و عملیات اجرایی را آغاز می‌کند.',
  art9_payment: 'قیمت عادله به‌روز طبق این قانون تعیین و حداکثر ظرف سه ماه از تاریخ تصرف پرداخت یا تودیع می‌شود.',
}
