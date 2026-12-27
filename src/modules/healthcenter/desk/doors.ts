import { goPlace } from '../../../lib/openRecord'
import { useModuleStore, type ModuleKey } from '../../../store/useModuleStore'
import { useModuleAccessStore, hasModuleAccess } from '../../../store/useModuleAccessStore'

/** where an indicator is put right: the module that owns its records, the page there, and what the button says */
const DOOR: Record<string, [module: ModuleKey, tab: string | undefined, text: string]> = {
  gap: ['scheduling', undefined, 'برنامهٔ زمانی'], spi: ['scheduling', undefined, 'برنامهٔ زمانی'], velocity: ['execution', 'progress', 'پیشرفت اجرا'], doc_overdue: ['engineering', 'my', 'مدارک معوق'],
  cpi: ['finance', 'dashboard', 'مالی'], vac_pct: ['finance', 'budget', 'بودجه'], cash_flow: ['finance', 'cash', 'نقدینگی'], payables: ['finance', 'attention', 'صورت‌وضعیت‌ها'], changes_pct: ['change', 'requests', 'تغییرات'],
  manpower_util: ['execution', 'daily', 'گزارش روزانه'], manpower_cap: ['execution', 'daily', 'گزارش روزانه'], equip_util: ['execution', 'daily', 'گزارش روزانه'], resource_balance: ['execution', 'daily', 'گزارش روزانه'], stoppage_rate: ['execution', 'daily', 'گزارش روزانه'], activity_rate: ['execution', 'reports', 'گزارش‌های فنی'], report_compliance: ['execution', 'daily', 'گزارش روزانه'],
  ncr_open: ['weldqc', 'ncr', 'NCRها'], ncr_closure: ['weldqc', 'ncr', 'NCRها'], weld_repair: ['weldqc', 'dash', 'داشبورد جوش'], capa_late: ['weldqc', 'capa', 'پرونده‌های CAPA'], punch_a: ['pssr', undefined, 'پانچ‌ها'], ht_failed: ['testing', undefined, 'آزمایش‌ها'],
  proc_gap: ['material', undefined, 'تأمین کالا'], late_shipments: ['material', undefined, 'محموله‌ها'], mat_disc: ['material', undefined, 'مغایرت‌ها'],
  risk_temp: ['risk', 'response', 'ریسک‌ها'], risk_response: ['risk', 'response', 'ریسک‌ها'], preventive: ['risk', 'response', 'اقدام‌های ریسک'], crp: ['issues', 'issues', 'موانع'], esr: ['issues', 'tracking', 'موانع قدیمی'], platelets: ['issues', 'tracking', 'پیگیری موانع'], recurring: ['issues', 'issues', 'موانع'], recovery: ['issues', 'issues', 'موانع'],
  dec_overdue: ['executive', 'decisions', 'تصمیم‌ها'], act_overdue: ['executive', 'decisions', 'اقدام‌ها'],
}
export interface Door { text: string; go: () => void }
/** the door of an indicator, for a person who may enter that module; the project stays the one in hand */
export function doorOf(id: string | undefined, projectId: string | null): Door | null {
  const d = id ? DOOR[id] : undefined
  if (!d || !hasModuleAccess(useModuleAccessStore.getState().accessibleModules, d[0])) return null
  return { text: d[2], go: () => (d[0] === 'executive' ? goPlace(d[0], d[1], undefined, projectId) : useModuleStore.getState().enterModule(d[0], 'project', d[1])) }
}
