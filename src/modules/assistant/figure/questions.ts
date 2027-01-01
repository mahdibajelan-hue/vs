import type { ModuleKey } from '../../../store/useModuleStore'

/** What Radin offers, by the page he stands on. Each of these must be understood by the assistant's own rules (questions.test.mjs). */
const GENERAL = ['وضعیت پروژه چطور است؟', 'علت عقب‌ماندگی چیست؟', 'مسائل مهم باز کدام‌اند؟']
const BY_MODULE: Partial<Record<ModuleKey, string[]>> = {
  execution: ['پیشرفت اجرا چقدر است؟', 'ساعت توقف دوره چقدر است؟', 'علت عقب‌ماندگی چیست؟'],
  weldqc: ['تعمیر جوش چند درصد است؟', 'عدم انطباق باز چندتاست؟', 'مسائل مهم باز کدام‌اند؟'],
  testing: ['هیدروتست رد شده چندتاست؟', 'عدم انطباق باز چندتاست؟', 'مسائل مهم باز کدام‌اند؟'],
  material: ['پیشرفت تأمین کالا چقدر است؟', 'محموله‌های دیرکرد چندتاست؟', 'مغایرت انبار چقدر است؟'],
  engineering: ['پیشرفت مهندسی چقدر است؟', 'نقشه‌های معوق چندتاست؟', 'علت عقب‌ماندگی چیست؟'],
  basicdesign: ['پیشرفت مهندسی چقدر است؟', 'نقشه‌های معوق چندتاست؟', 'مسائل مهم باز کدام‌اند؟'],
  scheduling: ['انحراف پیشرفت چقدر است؟', 'علت عقب‌ماندگی چیست؟', 'نسبت به هفتهٔ پیش چه تغییر کرده؟'],
  risk: ['مهم‌ترین ریسک‌ها کدام‌اند؟', 'چه کارهایی از مهلت گذشته است؟', 'مسائل مهم باز کدام‌اند؟'],
  finance: ['وضعیت مالی چطور است؟', 'عملکرد هزینه چقدر است؟', 'علت عقب‌ماندگی چیست؟'],
}
export const industrialQuestions = (module: ModuleKey | null): string[] => (module && BY_MODULE[module]) || GENERAL
export const ALL_OFFERED = [...new Set([GENERAL, ...Object.values(BY_MODULE)].flat())]
