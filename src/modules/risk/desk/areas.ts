import type { RmCategoryDef } from '../types'

/** the places of the picture: the areas of a project's work, in the order it is done */
export type Area = 'design' | 'supply' | 'land' | 'build' | 'money' | 'start'
export const AREAS: [Area, string][] = [['design', 'مهندسی'], ['supply', 'تأمین کالا'], ['land', 'زمین و مجوز'], ['build', 'اجرا'], ['money', 'هزینه و قرارداد'], ['start', 'راه‌اندازی']]
const OF: Record<string, Area> = { engineering: 'design', procurement: 'supply', logistics: 'supply', land: 'land', permits: 'land', stakeholders: 'land', cost: 'money', legal: 'money', commissioning: 'start' }

/** where the cloud of a risk stands: by its category, or by the category that one belongs to; everything else is work on the site */
export function areaOf(category: string, categories: Pick<RmCategoryDef, 'key' | 'parentKey'>[]): Area {
  for (let key: string | null = category, n = 0; key && n < 5; n++) { if (OF[key]) return OF[key]; key = categories.find((c) => c.key === key)?.parentKey ?? null }
  return 'build'
}
