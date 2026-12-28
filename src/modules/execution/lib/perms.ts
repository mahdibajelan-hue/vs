import type { ExRole, ExSettings } from '../types'

/** Same matrix as ex_default_perms() in the database; the database enforces it, this only decides what the screen offers. */
export const DEFAULT_PERMS: Record<ExRole, string[]> = {
  contractor: ['record', 'submit', 'edit_activities', 'edit_baseline', 'manage_gaps', 'raise', 'notice'],
  site_head: ['record', 'submit', 'manage_gaps', 'raise', 'notice'],
  supervision: ['assistant', 'review', 'reopen', 'manage_gaps', 'raise', 'assess_delay', 'measure'],
  consultant: ['assistant', 'review', 'manage_gaps', 'approve_activity', 'raise', 'assess_delay', 'measure'],
  employer: ['assistant', 'review', 'approve_activity', 'approve_baseline', 'manage_gaps', 'raise', 'assess_delay', 'measure'],
  planner: ['assistant', 'edit_activities', 'edit_baseline', 'manage_gaps', 'raise'],
  claims: ['assess_delay', 'notice', 'manage_gaps', 'raise'],
  payment: ['raise', 'measure'],
  viewer: [],
  approver: ['review', 'approve_activity', 'approve_baseline'],
  // rights only in «مدیریت طراحی پایه» (ex_bd_can_write), none here
  designer: [],
  manager: ['*'],
}
export const ACTIONS: { key: string; label: string }[] = [
  { key: 'record', label: 'ثبت و ویرایش گزارش‌ها' }, { key: 'submit', label: 'ارسال گزارش برای بررسی' }, { key: 'review', label: 'بررسی، تأیید، رد و بازگرداندن' }, { key: 'reopen', label: 'بازگشایی گزارش تأییدشده' },
  { key: 'edit_activities', label: 'ثبت فعالیت‌ها و فهرست‌بها' }, { key: 'approve_activity', label: 'تأیید ردیف ستاره‌دار / خاص' }, { key: 'edit_baseline', label: 'ثبت نسخهٔ مبنا (مقدار و وزن)' }, { key: 'approve_baseline', label: 'تصویب نسخهٔ مبنا' },
  { key: 'manage_gaps', label: 'مدیریت کسری گزارش‌ها' }, { key: 'raise', label: 'ایجاد ریسک و مسئله' },
  { key: 'assess_delay', label: 'ارزیابی مسئولیت و بحرانی‌بودن تأخیر' }, { key: 'notice', label: 'ثبت اخطار کتبی تأخیر' },
  { key: 'assistant', label: 'استفاده از دستیار مدیریتی' },
  { key: 'measure', label: 'ثبت حجم اندازه‌گیری‌شده / صورت‌وضعیت / پرداخت' },
]
export function roleAllows(roles: ExRole[], action: string, settings?: Pick<ExSettings, 'rolePerms'>): boolean {
  return roles.some((r) => { const list = settings?.rolePerms?.[r] ?? DEFAULT_PERMS[r] ?? []; return list.includes('*') || list.includes(action) })
}

/** what the level of the table of positions opens in execution (letters: v e r f g), the same classes as ex_allows in usermgmt/021 */
export function levelAllows(letters: string, action: string): boolean {
  const has = (l: string) => letters.includes(l)
  if (['record', 'submit', 'edit_activities', 'edit_baseline', 'notice'].includes(action)) return has('e')
  if (['review', 'reopen', 'measure', 'assess_delay'].includes(action)) return has('r')
  if (['manage_gaps', 'raise', 'assistant'].includes(action)) return has('e') || has('r')
  if (['approve_activity', 'approve_baseline'].includes(action)) return has('f')
  return has('g')
}
