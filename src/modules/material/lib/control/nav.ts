/**
 * Pages that moved when the module was put in the order of the work: remembered tabs, copied links, notifications and
 * the inbox may still name the old place. `tab` alone (no sub-view) goes where the old tab's first page went.
 */
const MOVED: Record<string, [tab: string, sub: string]> = {
  'packages:factory': ['track', 'orders'], 'packages:inspection': ['track', 'inspections'], 'packages:shipping': ['track', 'shipments'],
  'stock:receiving': ['track', 'receiving'], 'stock:pipes': ['track', 'pipes'], 'stock:shortage': ['progress', 'shortage'],
  'progress:inbox': ['myTasks', 'inbox'],
  consumption: ['stock', 'usage'], 'consumption:usage': ['stock', 'usage'], 'consumption:weld': ['stock', 'weld'],
  balance: ['progress', 'balance'],
}
export function resolvePlace(tab: string, sub?: string | null): { tab: string; sub?: string } {
  const to = (sub && MOVED[`${tab}:${sub}`]) || MOVED[tab]
  return to ? { tab: to[0], sub: to[1] } : { tab, ...(sub ? { sub } : {}) }
}
