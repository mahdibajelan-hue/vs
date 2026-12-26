/** the levels of the table, low to high (usermgmt/014) */
export const LEVELS = ['none', 'view', 'entry', 'submit', 'review', 'approve', 'manage'] as const
export type Level = (typeof LEVELS)[number]
export const LEVEL: Record<Level, { short: string; label: string; does: string }> = {
  none: { short: '—', label: 'بدون دسترسی', does: 'ماژول برایش باز نمی‌شود' },
  view: { short: 'م', label: 'مشاهده', does: 'دیدن و گرفتن خروجی' },
  entry: { short: 'ث', label: 'ثبت', does: 'تهیه و ویرایش، بدون ارسال' },
  submit: { short: 'ثا', label: 'ثبت و ارسال', does: 'تهیه، ویرایش و ارسال برای مرحلهٔ بعد' },
  review: { short: 'ب', label: 'بررسی', does: 'بررسی، برگشت برای اصلاح، فرستادن به مرحلهٔ بعد' },
  approve: { short: 'ت', label: 'تأیید', does: 'تأیید، رد یا نگه‌داشتن تصمیم' },
  manage: { short: 'مد', label: 'مدیریت', does: 'همهٔ کارها، از جمله تنظیمات و حذف' },
}
export const isLevel = (v: unknown): v is Level => typeof v === 'string' && (LEVELS as readonly string[]).includes(v)

