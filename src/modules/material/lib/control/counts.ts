import type { MtlRole } from '../../types'

/** A store counted by one of the three sides. Rules live in the database (mtl_count_*, material/024); this decides what the screen offers. */
export type CountParty = 'contractor' | 'consultant' | 'employer'
export const COUNT_PARTY_FA: Record<CountParty, string> = { contractor: 'پیمانکار', consultant: 'مشاور', employer: 'کارفرما' }
export type CountScope = 'all' | 'value' | 'sample'
export const COUNT_SCOPE_FA: Record<CountScope, string> = { all: 'همهٔ اقلام انبار', value: 'اقلام گران (۸۰٪ ارزش انبار)', sample: 'نمونهٔ اتفاقی (۱۰ قلم)' }
export type CountStatus = 'counting' | 'signing' | 'closed' | 'cancelled'
export const COUNT_STATUS_FA: Record<CountStatus, string> = { counting: 'در حال شمارش', signing: 'منتظر امضا', closed: 'بسته‌شده', cancelled: 'لغوشده' }
/** same lists as mtl_count_roles() */
export const COUNT_ROLES: Record<CountParty, MtlRole[]> = { contractor: ['storekeeper', 'contractor', 'controller', 'manager'], consultant: ['consultant', 'inspector', 'manager'], employer: ['employer', 'manager'] }

export interface StoreCount { id: string; masterProjectId: string; number: string; party: CountParty; store: string; scope: CountScope; status: CountStatus; note: string; returnNote: string; keeperId: string | null; keeperName: string; keeperAt: string | null; keeperImage: string | null; reviewId: string | null; reviewName: string; reviewAt: string | null; reviewImage: string | null; createdBy: string | null; createdAt: string; closedAt: string | null }
export interface CountLine { id: string; countId: string; materialId: string; bookQty: number | null; firstQty: number | null; countedQty: number | null; tries: number; reason: string }

const EPS = 1e-6
const has = (roles: MtlRole[], side: CountParty) => roles.some((r) => COUNT_ROLES[side].includes(r))
export const partiesOf = (roles: MtlRole[]): CountParty[] => (['contractor', 'consultant', 'employer'] as const).filter((p) => has(roles, p))
/** what this person can do on a count now */
export function countTurn(c: Pick<StoreCount, 'status' | 'party' | 'keeperId'>, roles: MtlRole[], uid: string | null): 'count' | 'keeper' | 'review' | null {
  if (!uid) return null
  if (c.status === 'counting') return has(roles, c.party) ? 'count' : null
  if (c.status !== 'signing') return null
  if (!c.keeperId) return has(roles, 'contractor') ? 'keeper' : null
  if (c.keeperId === uid) return null
  return (c.party === 'contractor' ? has(roles, 'consultant') || has(roles, 'employer') : has(roles, c.party)) ? 'review' : null
}

export type LineState = 'open' | 'ok' | 'again' | 'reason' | 'explained'
export const LINE_STATE_FA: Record<LineState, string> = { open: 'شمرده نشده', ok: 'مطابق دفتر', again: 'دوباره بشمارید', reason: 'اختلاف؛ علت را بنویسید', explained: 'اختلاف با علت' }
export const diffOf = (l: Pick<CountLine, 'bookQty' | 'countedQty'>) => (l.countedQty == null || l.bookQty == null ? 0 : Math.round((l.countedQty - l.bookQty) * 1e6) / 1e6)
export function lineState(l: CountLine): LineState {
  if (l.countedQty == null) return 'open'
  if (Math.abs(diffOf(l)) < EPS) return 'ok'
  return l.tries < 2 ? 'again' : l.reason ? 'explained' : 'reason'
}
export const readyToSubmit = (lines: CountLine[]) => lines.length > 0 && lines.every((l) => { const s = lineState(l); return s === 'ok' || s === 'explained' })

/** The items to count. By value: the dearest until four fifths of the store's value; goods without a price are counted too, since nobody knows what they are worth. */
export function pickItems(rows: { materialId: string; value: number }[], scope: CountScope, rnd: () => number = Math.random): string[] {
  if (scope === 'all') return rows.map((r) => r.materialId)
  if (scope === 'sample') { const a = [...rows]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a.slice(0, 10).map((r) => r.materialId) }
  const total = rows.reduce((s, r) => s + Math.max(0, r.value), 0), out = rows.filter((r) => !(r.value > 0)).map((r) => r.materialId)
  let sum = 0
  for (const r of rows.filter((x) => x.value > 0).sort((x, y) => y.value - x.value)) { if (sum >= total * 0.8 - EPS) break; out.push(r.materialId); sum += r.value }
  return out
}
/** days since each store was last counted and closed; null: never */
export function lastCounts(stores: string[], counts: StoreCount[], today: string): { store: string; count: StoreCount | null; days: number | null }[] {
  return stores.map((store) => {
    const c = counts.filter((x) => x.store === store && x.status === 'closed' && x.closedAt).sort((a, b) => (a.closedAt! < b.closedAt! ? 1 : -1))[0] ?? null
    return { store, count: c, days: c ? Math.max(0, Math.round((Date.parse(today) - Date.parse(c.closedAt!.slice(0, 10))) / 86400000)) : null }
  }).sort((a, b) => (b.days ?? 1e9) - (a.days ?? 1e9))
}
