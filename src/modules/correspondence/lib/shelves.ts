import type { CorLetter } from '../types'

/** the subfolders of a project: a letter, or a document a module has issued, stands in the one of the module it came from */
export type Shelf = 'office' | 'basic' | 'detail' | 'goods' | 'site' | 'money' | 'meet'
export const SHELVES: [Shelf, string][] = [['office', 'نامه‌های اداری'], ['basic', 'طراحی پایه'], ['detail', 'طراحی تفصیلی'], ['goods', 'کالا و انبار'], ['site', 'اجرا و نظارت'], ['money', 'مالی و قرارداد'], ['meet', 'جلسات']]
/** the colours of folders */
export const TINTS = ['#6366f1', '#0ea5e9', '#a855f7', '#eab308', '#ea580c', '#16a34a', '#e11d48']
export const shelfTint = (k: Shelf): string => TINTS[SHELVES.findIndex(([x]) => x === k)]
export const shelfName = (k: Shelf): string => SHELVES.find(([x]) => x === k)![1]
export const shelfOf = (l: Pick<CorLetter, 'sourceModule' | 'about'>): Shelf => {
  const m = l.sourceModule ?? ''
  return m.startsWith('bd_') ? 'basic' : m.startsWith('dd_') ? 'detail' : m.startsWith('mtl_') ? 'goods' : l.about === 'ofc_meeting' ? 'meet' : 'office'
}

/** a document in its module; the row only names it (supabase/correspondence/007) */
export interface ProjectDoc { kind: string; id: string; no: string; title: string; on: string | null; status: string }
export interface DocDay { kind: string; day: string; n: number }
/** in the order they are shown; `many`: they come by the hundred, so they are gathered by months and read when a month is opened */
export const DOC_KINDS: Record<string, { shelf: Shelf; label: string; many?: true }> = {
  bd_freeze: { shelf: 'basic', label: 'گواهی تثبیت طراحی پایه' }, bd_release: { shelf: 'basic', label: 'بستهٔ مدارک مهرشده' }, dd_freeze: { shelf: 'detail', label: 'گواهی تثبیت طراحی تفصیلی' }, dd_release: { shelf: 'detail', label: 'بستهٔ مدارک مهرشده' },
  voucher: { shelf: 'goods', label: 'حوالهٔ انبار' }, inspection: { shelf: 'goods', label: 'درخواست بازرسی' },
  ex_issued: { shelf: 'site', label: 'گزارش رسمی و تأیید مقادیر' }, sv_month: { shelf: 'site', label: 'کارکرد ماهانهٔ نظارت' }, wq_capa: { shelf: 'site', label: 'اقدام اصلاحی جوش' }, ex_report: { shelf: 'site', label: 'گزارش روزانهٔ کارگاه', many: true }, wq_joint: { shelf: 'site', label: 'شناسنامهٔ سرجوش', many: true },
  statement: { shelf: 'money', label: 'صورت‌وضعیت' }, bd_statement: { shelf: 'money', label: 'صورت‌وضعیت طراحی پایه' }, claim: { shelf: 'money', label: 'ادعا' }, change: { shelf: 'money', label: 'درخواست تغییر' },
  minutes: { shelf: 'meet', label: 'صورت‌جلسه' },
}
export const docState = (d: ProjectDoc): string => ({
  superseded: 'جایگزین شده', rejected: 'رد شده', under_review: 'در بررسی', submitted: 'ارسال شده', partially_approved: 'تأیید بخشی', arbitration: 'داوری', evaluating: 'در ارزیابی', awaiting_approval: 'منتظر تصویب', implementing: 'در اجرا', implemented: 'اجرا شده', closed: 'بسته شده', cut_out: 'بریده شده',
} as Record<string, string>)[d.status] ?? ''

export interface ShelfSum { id: Shelf; letters: number; docs: number; unread: number; mine: number }
/** what stands in each subfolder; an empty one is left out. Only letters count as unread */
export function shelvesOf(letters: CorLetter[], docs: ProjectDoc[], days: DocDay[], x: { unread: Set<string>; mine: Set<string> }): ShelfSum[] {
  const by = new Map(SHELVES.map(([id]) => [id, { id, letters: 0, docs: 0, unread: 0, mine: 0 } as ShelfSum]))
  for (const l of letters) { const s = by.get(shelfOf(l))!; s.letters++; if (x.unread.has(l.id)) s.unread++; if (x.mine.has(l.id)) s.mine++ }
  for (const d of docs) { const k = DOC_KINDS[d.kind]; if (k) by.get(k.shelf)!.docs++ }
  for (const d of days) { const k = DOC_KINDS[d.kind]; if (k) by.get(k.shelf)!.docs += d.n }
  return [...by.values()].filter((s) => s.letters + s.docs > 0)
}
/** the days of one kind gathered into months, latest first; `month` gives the key and the name of a day's month, so the calendar stays outside */
export function monthsOf(days: DocDay[], kind: string, month: (day: string) => { key: string; name: string }): { key: string; name: string; n: number; from: string; to: string }[] {
  const by = new Map<string, { key: string; name: string; n: number; from: string; to: string }>()
  for (const d of days) if (d.kind === kind) {
    const m = month(d.day), g = by.get(m.key)
    if (!g) by.set(m.key, { ...m, n: d.n, from: d.day, to: d.day })
    else { g.n += d.n; if (d.day < g.from) g.from = d.day; if (d.day > g.to) g.to = d.day }
  }
  return [...by.values()].sort((a, b) => b.key.localeCompare(a.key))
}
