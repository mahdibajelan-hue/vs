import type { Material } from '../../types'
import type { Position } from './model'
import type { Cell } from './placeSupply'

/** Where a work front's item stands: ready in the site store, at site and to be inspected, ordered and on its way, or short. */
export type LineStatus = 'ready' | 'inspection' | 'inbound' | 'late' | 'partial' | 'replace' | 'employer' | 'not_ordered'
export type FrontVerdict = 'ready' | 'in_transit' | 'blocked'
export type FrontBy = 'facility' | 'area' | 'front' | 'pipeline' | 'usage' | 'project'

export interface ShortageLine {
  materialId: string; itemUid: string; lineNo: string; code: string; description: string; unit: string
  required: number; consumed: number; onHand: number; checking: number; inbound: number; gap: number; uncovered: number
  status: LineStatus; contested: boolean; eta: string | null; needDate: string | null; price: number; urgent: boolean
}
export interface FrontReadiness {
  key: string; label: string; items: number; ready: number; inTransit: number; short: number
  verdict: FrontVerdict; lines: ShortageLine[]
  /** in the base currency: the need, what is ordered or here, what came, what is usable or used, and the gap (urgent / later / nothing covers it) */
  needV: number; coveredV: number; arrivedV: number; readyV: number; urgentV: number; laterV: number; uncoveredV: number
  /** items without a price: they weigh nothing in the values */
  noPrice: number
}

export const FRONT_BY_LABEL_FA: Record<FrontBy, string> = { facility: 'ایستگاه / تأسیسات', area: 'بخش اجرایی (مثلاً عبور از جاده)', front: 'جبهه کاری', pipeline: 'خط لوله', usage: 'محل مصرف', project: 'کل پروژه' }
export const LINE_STATUS_LABEL_FA: Record<LineStatus, string> = { ready: 'آماده در انبار', inspection: 'در کارگاه، منتظر بازرسی', inbound: 'سفارش‌شده، در راه', late: 'در راه ولی دیرتر از نیاز', partial: 'سفارش ناقص', replace: 'نیاز به جایگزین', employer: 'منتظر کالای کارفرما', not_ordered: 'بدون سفارش' }
export const VERDICT_LABEL_FA: Record<FrontVerdict, string> = { ready: 'می‌توان شروع کرد', in_transit: 'منتظر رسیدن اقلام', blocked: 'کسری دارد؛ شروع نکنید' }

const EPS = 1e-6
const HARD = new Set<LineStatus>(['not_ordered', 'partial', 'replace', 'employer', 'late'])

/**
 * Whether a work front can start: every item it needs must be in the site store (net of what this place already consumed) — or at least fully covered by goods awaiting inspection or an order that arrives before it is needed.
 * The quantities are those of the place itself (lib/control/placeSupply.ts): an item used at two stations is short at the one that lacks it, not at a mixture of both.
 */
export function shortageByFront(a: { materials: Material[]; positions: Map<string, Position>; cells: Cell[]; arrival: Map<string, string | null>; by: FrontBy; urgent?: (materialId: string) => boolean }): FrontReadiness[] {
  const mat = new Map(a.materials.map((m) => [m.id, m]))
  const buckets = new Map<string, Map<string, Cell>>()
  for (const c of a.cells) {
    const k = (a.by === 'project' ? 'کل پروژه' : c[a.by]) || '—', b = buckets.get(k) ?? new Map<string, Cell>(), x = b.get(c.materialId)
    if (!x) b.set(c.materialId, { ...c })
    else { for (const f of ['need', 'consumed', 'ready', 'checking', 'inbound', 'gap', 'uncovered', 'employer'] as const) x[f] += c[f]; x.contested ||= c.contested }
    buckets.set(k, b)
  }
  const order: Record<LineStatus, number> = { not_ordered: 0, partial: 1, replace: 2, employer: 3, late: 4, inbound: 5, inspection: 6, ready: 7 }
  return [...buckets].map(([key, cells]) => {
    const lines = [...cells.values()].map((c): ShortageLine => {
      const m = mat.get(c.materialId)!, p = a.positions.get(c.materialId)!, eta = a.arrival.get(c.materialId) ?? null
      const status: LineStatus = c.gap <= EPS ? 'ready'
        : c.uncovered > EPS ? (c.uncovered - c.employer <= EPS ? 'employer' : p.ordered <= 0 ? 'not_ordered' : p.orderGap > EPS ? 'partial' : 'replace')
        : c.inbound <= EPS ? 'inspection' : eta && m.needDate && eta > m.needDate ? 'late' : 'inbound'
      return { materialId: m.id, itemUid: m.itemUid, lineNo: m.lineNo, code: m.materialCode, description: m.description, unit: m.unit, required: c.need, consumed: c.consumed, onHand: c.ready, checking: c.checking, inbound: c.inbound, gap: c.gap, uncovered: c.uncovered, status, contested: c.contested, eta, needDate: m.needDate, price: m.unitPrice * (m.fxRate || 1), urgent: c.gap > EPS && !!a.urgent?.(m.id) }
    }).sort((x, y) => order[x.status] - order[y.status] || (x.needDate ?? '9').localeCompare(y.needDate ?? '9'))
    const sum = (f: (l: ShortageLine) => number) => lines.reduce((n, l) => n + f(l) * l.price, 0)
    const short = lines.filter((l) => HARD.has(l.status)).length, inTransit = lines.filter((l) => l.status === 'inbound' || l.status === 'inspection').length
    return {
      key, label: key === '—' ? 'بدون مشخص‌کردن محل' : key, items: lines.length, ready: lines.length - short - inTransit, inTransit, short, verdict: (short > 0 ? 'blocked' : inTransit > 0 ? 'in_transit' : 'ready') as FrontVerdict, lines,
      needV: sum((l) => l.required), coveredV: sum((l) => l.required - l.uncovered), arrivedV: sum((l) => l.consumed + l.onHand + l.checking), readyV: sum((l) => l.consumed + l.onHand),
      urgentV: sum((l) => (l.urgent ? l.gap : 0)), laterV: sum((l) => (l.urgent ? 0 : l.gap)), uncoveredV: sum((l) => l.uncovered), noPrice: lines.filter((l) => !(l.price > 0)).length,
    }
  }).sort((x, y) => y.short - x.short || y.inTransit - x.inTransit || x.label.localeCompare(y.label, 'fa'))
}
