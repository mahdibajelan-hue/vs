/**
 * The dictionary of figures: every number the managers' assistant may say, with one name, one unit, one formula and one source. It writes no
 * definition of its own where the health centre or the analysis page already has one; it takes theirs, so the assistant and the pages can never
 * mean two things by one word. Pure.
 */
import { DEF, INDICATORS, DEFAULT_SETTINGS } from '../../healthcenter/lib/healthCore'
import { DEFINITIONS } from '../../reporting/lib/analyticsCore'

/** a stored sheet's domain: each is read only by whoever may read the records it was counted from (asst_open) */
export type SheetDomain = 'project' | 'finance' | 'risk' | 'issues' | 'execution' | 'quality' | 'supply'
/** a domain a member is given in the members' list */
export type MemberDomain = 'project' | 'finance' | 'risk' | 'office' | 'documents'
export const MEMBER_DOMAIN_FA: Record<MemberDomain, string> = { project: 'وضعیت پروژه، اجرا، کیفیت و کالا', finance: 'مالی و قرارداد', risk: 'مسائل و ریسک', office: 'دفتر و مصوبه‌ها', documents: 'مدارک' }
/** which of the member's domains opens a sheet */
export const OPENED_BY: Record<SheetDomain, MemberDomain> = { project: 'project', execution: 'project', quality: 'project', supply: 'project', finance: 'finance', risk: 'risk', issues: 'risk' }

export interface Metric {
  id: string
  label: string
  unit: string
  formula: string
  source: string
  domain: SheetDomain
  /** which way is good; null = neither */
  better: 'up' | 'down' | null
  digits: number
  /** other ways managers name it, beside its label */
  words: string[]
}

/** indicators of the health centre whose records belong to another domain than the one they score in */
const HOME: Record<string, SheetDomain> = {
  doc_overdue: 'execution', crp: 'issues', esr: 'issues', platelets: 'issues', recurring: 'issues', recovery: 'issues', dec_overdue: 'project', act_overdue: 'project',
  risk_response: 'risk', preventive: 'risk', resilience: 'risk', spo2: 'execution',
}
const BY_SCORE: Record<string, SheetDomain> = { schedule: 'project', finance: 'finance', execution: 'execution', quality: 'quality', supply: 'supply', risk: 'risk' }
const WORDS: Record<string, string[]> = {
  gap: ['انحراف پیشرفت', 'عقب‌ماندگی', 'تأخیر', 'فاصله از برنامه'], spi: ['شاخص زمان', 'اس پی آی', 'عملکرد زمانی'], cpi: ['شاخص هزینه', 'سی پی آی', 'عملکرد هزینه'], vac_pct: ['انحراف هزینه', 'بیش‌هزینه', 'کسری بودجه'],
  cash_flow: ['نقدینگی', 'جریان نقدی'], payables: ['بدهی', 'مطالبات پیمانکار', 'پرداخت معوق'], changes_pct: ['تغییرات قرارداد', 'افزایش مبلغ قرارداد'], doc_overdue: ['مدارک عقب‌افتاده', 'نقشه‌های معوق'],
  velocity: ['سرعت کار', 'شتاب پیشرفت'], stoppage_rate: ['توقف کار', 'توقفات'], report_compliance: ['ثبت گزارش روزانه'], ncr_open: ['NCR', 'عدم انطباق'], weld_repair: ['تعمیر جوش', 'ریپیر جوش'], proc_gap: ['تأمین کالا', 'خرید'],
  late_shipments: ['محموله‌های دیرکرد', 'تأخیر حمل'], mat_disc: ['مغایرت انبار'], crp: ['مسائل حل‌نشده'], esr: ['عمر مسائل'], dec_overdue: ['تصمیم‌های عقب‌افتاده'], act_overdue: ['اقدام‌های عقب‌افتاده'], risk_temp: ['شدت ریسک'],
  manpower_util: ['بهره‌وری نیرو'], manpower_cap: ['تعداد نیرو'], equip_util: ['بهره‌وری ماشین‌آلات'], punch_a: ['پانچ'], ht_failed: ['هیدروتست'], capa_late: ['CAPA'],
}
const own = (id: string, label: string, unit: string, domain: SheetDomain, better: Metric['better'], source: string, formula: string, words: string[] = [], digits = 0): Metric => ({ id, label, unit, formula, source, domain, better, digits, words })

export const METRICS: Record<string, Metric> = Object.fromEntries([
  own('health', 'شاخص سلامت پروژه', 'از ۱۰۰', 'project', 'up', 'مرکز سلامت پروژه', 'میانگین وزنی امتیاز شش دامنه، با سقف شاخص‌های بحرانی', ['سلامت', 'حال پروژه', 'نمرهٔ پروژه']),
  own('coverage', 'پوشش داده', 'درصد', 'project', 'up', 'مرکز سلامت پروژه', 'سهم شاخص‌هایی که دادهٔ ثبت‌شده دارند', ['کامل بودن داده', 'اعتبار داده']),
  own('actual', 'پیشرفت واقعی', 'درصد', 'project', 'up', DEFINITIONS.gap.source, 'پیشرفت واقعی کل چرخهٔ عمر', ['پیشرفت', 'پیشرفت فیزیکی', 'درصد پیشرفت'], 1),
  own('planned', 'پیشرفت برنامه‌ای', 'درصد', 'project', null, DEFINITIONS.gap.source, 'پیشرفت برنامه‌ای کل چرخهٔ عمر تا امروز', ['برنامه'], 1),
  own('eng', 'پیشرفت مهندسی', 'درصد', 'project', 'up', DEFINITIONS.disc.source, 'پیشرفت واقعی رشتهٔ مهندسی', ['مهندسی', 'طراحی'], 1),
  own('proc', 'پیشرفت تأمین کالا', 'درصد', 'project', 'up', DEFINITIONS.disc.source, 'پیشرفت واقعی رشتهٔ تأمین کالا', ['خرید', 'تدارکات'], 1),
  own('cons', 'پیشرفت اجرا', 'درصد', 'project', 'up', DEFINITIONS.disc.source, 'پیشرفت واقعی رشتهٔ اجرا', ['ساخت', 'کارگاه'], 1),
  own('decisions', 'تصمیم در انتظار', 'تصمیم', 'project', 'down', 'مرکز تصمیم و اقدامات', 'تصمیم‌هایی که هنوز گرفته نشده‌اند', ['تصمیم‌های باز']),
  own('contract_value', 'مبلغ قرارداد', 'ریال', 'finance', null, 'دادهٔ پایهٔ پروژه', 'مبلغ ثبت‌شدهٔ قرارداد', ['ارزش قرارداد', 'مبلغ پیمان']),
  own('changes_cost', 'مبلغ تغییرات تصویب‌شده', 'ریال', 'finance', 'down', 'مدیریت تغییرات', 'جمع مبلغ تصویب‌شدهٔ درخواست‌های تغییر', ['هزینهٔ تغییرات']),
  own('changes_days', 'اثر زمانی تغییرات تصویب‌شده', 'روز', 'finance', 'down', 'مدیریت تغییرات', 'جمع روزهای تصویب‌شدهٔ درخواست‌های تغییر', ['تمدید']),
  own('changes_open', 'درخواست تغییر در جریان', 'درخواست', 'finance', null, 'مدیریت تغییرات', 'درخواست‌های ثبت‌شده‌ای که هنوز تصمیم نهایی ندارند', ['تغییرات باز']),
  own('risks_open', 'ریسک فعال', 'ریسک', 'risk', null, DEFINITIONS.criticalRisks.source, 'ریسک‌های فعال ثبت‌شده', ['ریسک‌ها']),
  own('risks_critical', 'ریسک بحرانی فعال', 'ریسک', 'risk', 'down', DEFINITIONS.criticalRisks.source, DEFINITIONS.criticalRisks.formula, ['ریسک بحرانی', 'بزرگ‌ترین ریسک‌ها']),
  own('issues_open', 'مسئلهٔ باز', 'مسئله', 'issues', 'down', DEFINITIONS.overdueIssues.source, 'مسائل ثبت‌شده‌ای که بسته نشده‌اند', ['مشکلات باز', 'موانع']),
  own('issues_critical', 'مسئلهٔ بحرانی باز', 'مسئله', 'issues', 'down', DEFINITIONS.overdueIssues.source, 'مسائل باز با اولویت بحرانی', ['مشکل بحرانی']),
  own('issues_overdue', 'مسئلهٔ مهمِ معوق', 'مسئله', 'issues', 'down', DEFINITIONS.overdueIssues.source, DEFINITIONS.overdueIssues.formula, ['مشکلات عقب‌افتاده', 'مهلت گذشته']),
  own('stoppage_hours', 'ساعت توقف دوره', 'ساعت', 'execution', 'down', DEFINITIONS.stoppage.source, DEFINITIONS.stoppage.formula, ['توقف']),
  ...INDICATORS.map((d): Metric => {
    const b = DEFAULT_SETTINGS.bands[d.id]
    return { id: d.id, label: d.label, unit: d.unit, formula: d.formula, source: d.source, domain: HOME[d.id] ?? BY_SCORE[d.domain ?? ''], better: b.good > b.bad ? 'up' : 'down', digits: d.digits ?? 1, words: [...(d.medical ? [d.medical] : []), ...(WORDS[d.id] ?? [])] }
  }),
].map((m) => [m.id, m]))

export const metricOf = (id: string): Metric | null => METRICS[id] ?? null
export const isIndicator = (id: string) => id in DEF
