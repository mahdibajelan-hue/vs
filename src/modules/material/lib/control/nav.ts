/**
 * Where every page of the module stands. The five sections of the goods' way (purchase, making and inspection, receipt,
 * store, consumption) come between the desk and MTO before them and the reports after them. A page keeps its first name
 * (`view`): its code, its help card and old links go by that name, so moving a page changes this list and nothing else.
 */
export type MatTab = 'dashboard' | 'myTasks' | 'mto' | 'packages' | 'make' | 'receive' | 'stock' | 'use' | 'reports' | 'settings'
export interface MatSub { id: string; label: string; term?: string; /** the page's first name, «tab:sub»; default: where it stands now */ view?: string }
export interface MatSection { id: MatTab; label: string; /** 1 before the purchase, 2 the way of the goods, 3 after it */ part: 1 | 2 | 3; subs?: MatSub[] }
export const SECTIONS: MatSection[] = [
  { id: 'dashboard', label: 'داشبورد', part: 1 },
  { id: 'myTasks', label: 'کارهای من', part: 1, subs: [{ id: 'mine', label: 'کارهای من' }, { id: 'inbox', label: 'همهٔ تأییدهای منتظر' }] },
  { id: 'mto', label: 'نیاز و کنترل MTO', part: 1, subs: [{ id: 'match', label: '۱. تطبیق طراحی با پیمان' }, { id: 'compare', label: '۲. مقایسهٔ سه فهرست' }, { id: 'inquiry', label: '۳. استعلام از انبارهای کارفرما' }, { id: 'discrepancy', label: '۴. مغایرت‌ها' }, { id: 'register', label: '۵. اضافه کار، کسر کار و خرید جدید' }, { id: 'employer', label: '۶. کالای کارفرما' }, { id: 'tests', label: '۷. تست، اورهال و تعمیر' }, { id: 'bank', label: 'بانک متریال', view: 'bank' }, { id: 'shortage', label: 'کسری ایستگاه‌ها و جبهه‌ها', term: 'shortage', view: 'progress:shortage' }] },
  { id: 'packages', label: 'خرید و سفارش‌گذاری', part: 2, subs: [{ id: 'packages', label: 'بسته‌های خرید' }, { id: 'orders', label: 'سفارش‌های خرید (PO)' }, { id: 'files', label: 'پروندهٔ سفارش‌ها', view: 'track:orders' }, { id: 'overview', label: 'پیشرفت وزنی', view: 'progress:overview' }, { id: 'late', label: 'مراحل عقب‌افتاده', view: 'progress:late' }] },
  { id: 'make', label: 'ساخت، بازرسی و مدارک', part: 2, subs: [{ id: 'dossiers', label: 'پروندهٔ کالا' }, { id: 'inspections', label: 'همهٔ بازرسی‌ها', view: 'track:inspections' }, { id: 'release', label: 'گواهی ترخیص (Release Note)' }, { id: 'templates', label: 'کتابخانهٔ ITP' }, { id: 'inspectors', label: 'بازرسان' }] },
  { id: 'receive', label: 'محموله و دریافت کالا', part: 2, subs: [{ id: 'shipments', label: 'محموله‌ها', view: 'track:shipments' }, { id: 'receiving', label: 'رسید، بازرسی و MRS', term: 'receipt', view: 'track:receiving' }, { id: 'pipes', label: 'ورود لوله (شاخه‌به‌شاخه)', view: 'track:pipes' }] },
  { id: 'stock', label: 'انبار و گردش کالا', part: 2, subs: [{ id: 'stock', label: 'موجودی', term: 'stock_view' }, { id: 'storage', label: 'انبارش و برچسب' }, { id: 'count', label: 'انبارگردانی' }, { id: 'allocation', label: 'تخصیص (رزرو) به جبهه', term: 'allocation' }, { id: 'vouchers', label: 'حواله انبار', term: 'requisition' }] },
  { id: 'use', label: 'کنترل و تحلیل مصرف', part: 2, subs: [{ id: 'usage', label: 'مصرف واقعی در برابر نیاز', term: 'deviation', view: 'stock:usage' }, { id: 'film', label: 'فیلم رادیوگرافی' }, { id: 'weld', label: 'مبنای محاسبهٔ مصرف', term: 'weld_table', view: 'stock:weld' }, { id: 'balance', label: 'بالانس', view: 'progress:balance' }] },
  { id: 'reports', label: 'گزارش‌ها', part: 3 },
  { id: 'settings', label: 'تنظیمات', part: 3, subs: [{ id: 'roles', label: 'نقش‌ها و دسترسی' }, { id: 'lists', label: 'فهرست‌های پایه' }, { id: 'catalog', label: 'گروه‌ها و واحدها' }, { id: 'stages', label: 'مراحل و وزن‌ها' }, { id: 'rules', label: 'بازرسی، آستانه‌ها و اولویت' }, { id: 'audit', label: 'سابقه' }] },
]
/** the name a page's code and help card go by: [tab, sub] */
export function viewOf(tab: string, sub: string): [tab: string, sub: string] {
  const v = SECTIONS.find((s) => s.id === tab)?.subs?.find((x) => x.id === sub)?.view
  if (!v) return [tab, sub]
  const [t, s = ''] = v.split(':')
  return [t, s]
}

/**
 * Pages that moved: remembered tabs, copied links, notifications and the inbox may still name the old place.
 * A tab named alone goes where its first page went.
 */
const MOVED: Record<string, [tab: string, sub: string]> = {
  'packages:factory': ['packages', 'files'], 'packages:inspection': ['make', 'inspections'], 'packages:shipping': ['receive', 'shipments'],
  'stock:receiving': ['receive', 'receiving'], 'stock:pipes': ['receive', 'pipes'], 'stock:shortage': ['mto', 'shortage'],
  'progress:inbox': ['myTasks', 'inbox'],
  consumption: ['use', 'usage'], 'consumption:usage': ['use', 'usage'], 'consumption:weld': ['use', 'weld'],
  balance: ['use', 'balance'], track: ['packages', 'files'], progress: ['mto', 'shortage'],
  ...Object.fromEntries(SECTIONS.flatMap((s) => (s.subs ?? []).filter((x) => x.view).map((x) => [x.view!, [s.id, x.id]]))),
}
export function resolvePlace(tab: string, sub?: string | null): { tab: string; sub?: string } {
  const to = (sub && MOVED[`${tab}:${sub}`]) || MOVED[tab]
  return to ? { tab: to[0], sub: to[1] } : { tab, ...(sub ? { sub } : {}) }
}
