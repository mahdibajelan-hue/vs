import type { MatItem, MatStage } from './stmtCore'

/**
 * What the material records say may be paid by the end of a period — the input of `buildP`.
 *  - an order counts only while it is live (issued, active, completed): drafts and cancelled orders are neither a quantity nor a price;
 *  - goods at site count only from a signed MRS, and only the lines that arrived sound and passed the entry inspection;
 *  - an approved package stage never lifts a quantity above those records;
 *  - prices are brought to the contract's currency; a price that cannot be converted is left out and reported, never read as rials.
 */
export interface SrcMaterial { id: string; code: string; title: string; unit: string; groupId: string | null; groupTitle: string; qty: number; unitPrice: number; currency: string; fxRate: number }
export interface SrcOrder { status: string; date: string | null; currency: string; lines: { materialId: string; qty: number; unitPrice: number }[] }
export interface SrcShipment { date: string | null; lines: { materialId: string; qty: number }[] }
export interface SrcReceipt { date: string | null; /** the day the last MRS signature was given; null = not signed yet */ mrsDate: string | null; lines: { materialId: string; qty: number; condition: string; inspection: string }[] }
export interface SrcStage { materialId: string; stage: string; approvedAt: string | null; status: string; qty: number }
export interface PSource { materials: SrcMaterial[]; orders: SrcOrder[]; shipments: SrcShipment[]; receipts: SrcReceipt[]; stages: SrcStage[] }
export interface PReach { items: MatItem[]; qtyAt: Map<string, Partial<Record<MatStage, number>>>; warnings: string[] }

const LIVE = new Set(['issued', 'active', 'completed'])
const SITE = new Set<string>(['site_receipt', 'entry_inspection'])
const fa = (x: number) => x.toLocaleString('fa-IR')
const cur = (c: string | null | undefined) => { const s = (c ?? '').trim().toUpperCase(); return s === '' || s === 'ریال' ? 'IRR' : s }

/** a sound, accepted line: the only goods an MRS certifies for payment */
export const payableLine = (l: { condition: string; inspection: string }): boolean => l.condition === 'ok' && l.inspection === 'accepted'

/** factor from a price's currency to the contract's; null when no rate is known (a foreign item whose rate is still the default 1 has none) */
export function rateTo(from: string, m: Pick<SrcMaterial, 'currency' | 'fxRate'>, contractCurrency: string): number | null {
  const a = cur(from), b = cur(contractCurrency)
  if (a === b) return 1
  return b === 'IRR' && a === cur(m.currency) && m.fxRate > 0 && m.fxRate !== 1 ? m.fxRate : null
}

export function reachP(src: PSource, to: string, contractCurrency: string): PReach {
  const warnings: string[] = []
  const byId = new Map(src.materials.map((m) => [m.id, m]))
  const qtyAt: PReach['qtyAt'] = new Map()
  const add = (m: string, s: MatStage, q: number) => { const x = qtyAt.get(m) ?? {}; x[s] = (x[s] ?? 0) + q; qtyAt.set(m, x) }

  const ordered = new Map<string, number>(), price = new Map<string, { q: number; v: number }>()
  const noRate = new Set<string>(), mixed = new Set<string>()
  for (const o of src.orders) if (LIVE.has(o.status)) for (const l of o.lines) {
    const m = byId.get(l.materialId); if (!m) continue
    ordered.set(m.id, (ordered.get(m.id) ?? 0) + l.qty)
    if (o.date && o.date <= to) add(m.id, 'po_issue', l.qty)
    const f = rateTo(o.currency, m, contractCurrency)
    if (f == null) noRate.add(m.id)
    else { const p = price.get(m.id) ?? { q: 0, v: 0 }; p.q += l.qty; p.v += l.qty * l.unitPrice * f; price.set(m.id, p) }
    if (cur(o.currency) === 'IRR' && cur(m.currency) !== 'IRR') mixed.add(m.id)
  }
  for (const s of src.shipments) if (s.date && s.date <= to) for (const l of s.lines) if (byId.has(l.materialId)) add(l.materialId, 'shipping', l.qty)

  let unsigned = 0
  for (const r of src.receipts) {
    const mine = r.lines.filter((l) => byId.has(l.materialId))
    if (r.mrsDate && r.mrsDate <= to) { for (const l of mine) if (payableLine(l)) { add(l.materialId, 'site_receipt', l.qty); add(l.materialId, 'entry_inspection', l.qty) } }
    else if (mine.length && r.date && r.date <= to) unsigned++
  }
  if (unsigned) warnings.push(`${fa(unsigned)} رسید انبار تا پایان این دوره MRS امضاشده ندارد و کالای آن پرداخت نمی‌شود (کالا ← موجودی و انبار ← رسید و بازرسی ورودی).`)

  // approved package stages count for the steps that have no record of their own, up to the quantity still on a live order
  const staged = new Map<string, Map<MatStage, number>>()
  for (const s of src.stages) {
    if (s.status !== 'approved' || !s.approvedAt || s.approvedAt.slice(0, 10) > to || SITE.has(s.stage) || !byId.has(s.materialId)) continue
    const x = staged.get(s.materialId) ?? new Map<MatStage, number>(); x.set(s.stage as MatStage, (x.get(s.stage as MatStage) ?? 0) + s.qty); staged.set(s.materialId, x)
  }
  for (const [m, st] of staged) { const x = qtyAt.get(m) ?? {}; for (const [k, v] of st) x[k] = Math.max(x[k] ?? 0, Math.min(v, ordered.get(m) ?? 0)); qtyAt.set(m, x) }

  const items = src.materials.map((m): MatItem => {
    const p = price.get(m.id)
    let unitPrice = 0
    if (noRate.has(m.id)) unitPrice = 0 // an average that leaves one order out would be a wrong price
    else if (p && p.q > 0) unitPrice = p.v / p.q
    else { const f = rateTo(m.currency, m, contractCurrency); if (f == null) noRate.add(m.id); else unitPrice = m.unitPrice * f }
    return { id: m.id, code: m.code, title: m.title, unit: m.unit, groupId: m.groupId, groupTitle: m.groupTitle, qty: m.qty, unitPrice }
  })
  const names = (ids: Set<string>) => { const c = [...ids].map((id) => byId.get(id)!.code || byId.get(id)!.title); return c.slice(0, 5).join('، ') + (c.length > 5 ? '…' : '') }
  if (noRate.size) warnings.push(`نرخ تبدیل ارز ${fa(noRate.size)} قلم معلوم نیست و در صورت‌وضعیت نیامده است (${names(noRate)})؛ ارز و «ضریب تبدیل به ریال» را در بانک متریال وارد کنید.`)
  if (mixed.size) warnings.push(`سفارش ${fa(mixed.size)} قلم ارزی به ریال ثبت شده است (${names(mixed)})؛ ارز و قیمت سفارش را بررسی کنید.`)
  return { items, qtyAt, warnings }
}

/** The materials a contract may bill. With packages chosen: exactly theirs. Without: everything in the project except what another contract has chosen. */
export function scopeP(contractId: string, contracts: { id: string; no: string; packages: string[] | null }[], packages: { id: string; materialIds: string[] }[]): { has: (materialId: string) => boolean; warnings: string[] } {
  const warnings: string[] = []
  const matsOf = (ids: string[]) => new Set(packages.filter((k) => ids.includes(k.id)).flatMap((k) => k.materialIds))
  const own = contracts.find((c) => c.id === contractId)?.packages ?? []
  const others = contracts.filter((c) => c.id !== contractId)
  const taken = matsOf(others.flatMap((c) => c.packages ?? []))
  if (own.length) {
    const mine = matsOf(own), both = [...mine].filter((id) => taken.has(id)).length
    if (both) warnings.push(`${fa(both)} قلم در بسته‌های قرارداد دیگری هم انتخاب شده است؛ خطر پرداخت دوباره — محدودهٔ P را در «تنظیمات» جدا کنید.`)
    return { has: (id) => mine.has(id), warnings }
  }
  if (others.length) warnings.push('برای این قرارداد بستهٔ کالا انتخاب نشده است؛ همهٔ اقلام پروژه، جز بسته‌های قراردادهای دیگر، حساب شده‌اند. محدودهٔ P را در «تنظیمات» مشخص کنید.')
  return { has: (id) => !taken.has(id), warnings }
}
