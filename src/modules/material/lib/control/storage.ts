import type { Allocation, Material, WarehouseLine } from '../../types'
import type { Cell } from './placeSupply'
import { NO_PLACE, type LocationStock } from './locations.ts'

/** Where a kind of goods is kept. The place follows the kind of goods, not the station: the station's goods are found by address and set out together only when they leave (kitFor). */
export type StoreClass = 'yard' | 'covered' | 'indoor' | 'dry' | 'hazard'
export const STORE_CLASS_FA: Record<StoreClass, string> = { yard: 'محوطهٔ باز', covered: 'سرپوشیده', indoor: 'انبار بسته', dry: 'خشک و کنترل‌شده', hazard: 'جدا و تهویه‌دار' }
export interface StoreRule { cls: StoreClass; how: string[]; apart?: string }

/** General practice of project stores by group code. The maker's instructions and the contract's specification come first; the guide says so. */
export const STORE_RULES: Record<string, StoreRule> = {
  pipe: { cls: 'yard', how: ['روی خرک یا بستر نرم و دور از زمین و آب؛ دو سر با درپوش بسته', 'هر قطر، ضخامت، گرید و ذوب در ردیف جدا؛ ردیف‌ها با گوه مهار شوند', 'لولهٔ پوشش‌دار با بالشتک نرم و زیر پوشش محافظ آفتاب'], apart: 'لولهٔ پوشش‌دار از لولهٔ بدون پوشش' },
  fitting: { cls: 'covered', how: ['روی قفسه یا پالت، به ترتیب سایز، رده و گرید', 'لبهٔ پخ‌خورده محافظ داشته باشد؛ قطعهٔ کوچک در جعبهٔ برچسب‌دار'] },
  flange: { cls: 'covered', how: ['سطح آب‌بندی با درپوش یا روغن محافظ؛ سطح‌ها روی هم کشیده نشوند', 'روی پالت، به ترتیب سایز و کلاس'] },
  valve: { cls: 'indoor', how: ['درپوش دو سر تا زمان نصب باز نشود؛ در همان وضعیت باز یا بستهٔ تحویل سازنده بماند', 'ایستاده روی پالت؛ از فرمان یا عملگر بلند نشود', 'عملگر برقی و تابلو در جای خشک؛ بازدید دوره‌ای ثبت شود'] },
  gasket: { cls: 'indoor', how: ['خوابیده و در بستهٔ اصلی، دور از آفتاب، گرما و روغن', 'به ترتیب انقضا مصرف شود (اول آن‌که زودتر منقضی می‌شود)'] },
  bolt_nut: { cls: 'indoor', how: ['جعبهٔ بسته به تفکیک سایز و گرید؛ ست پیچ و مهره از هم جدا نشود', 'دور از رطوبت'] },
  instrument: { cls: 'dry', how: ['در بستهٔ اصلی با رطوبت‌گیر؛ دور از لرزش و گرد و غبار', 'تاریخ کالیبراسیون کنترل شود'] },
  equipment: { cls: 'covered', how: ['مطابق دستور نگهداری سازنده؛ دهانه‌ها بسته', 'چرخاندن محور و بازدید دوره‌ای ثبت شود'] },
  support: { cls: 'yard', how: ['روی الوار و دور از زمین، به تفکیک نوع'] },
  electrode: { cls: 'dry', how: ['بستهٔ سالم در جای خشک؛ پس از باز شدن در آون نگهداری مطابق برچسب سازنده', 'الکترود مانده یا نم‌کشیده بدون بازپخت مجاز مصرف نشود', 'به ترتیب ورود و با شمارهٔ بچ'] },
  coating: { cls: 'hazard', how: ['در دمای برچسب، دور از آفتاب و شعله', 'به ترتیب انقضا؛ برگهٔ ایمنی (MSDS) در دسترس'], apart: 'الکترود، برق و گاز' },
  rt_film: { cls: 'dry', how: ['دور از پرتو، گرما و رطوبت؛ به ترتیب انقضا'], apart: 'چشمهٔ پرتوزا' },
  gas: { cls: 'hazard', how: ['سیلندر ایستاده، مهارشده و با کلاهک؛ پر و خالی جدا'], apart: 'اکسیژن از گاز سوختنی و مواد روغنی' },
  install_cons: { cls: 'indoor', how: ['قفسهٔ برچسب‌دار'] },
}
export const ruleOf = (groupCode: string | undefined): StoreRule => STORE_RULES[groupCode ?? ''] ?? { cls: 'covered', how: ['مطابق دستور سازنده؛ روی پالت و دور از زمین'] }
const STAINLESS = /(^|[^0-9a-z])((tp|f|wp|ss|aisi|gr\.?)\s*-?\s*)?3(04|16|21|47)(l|h)?([^0-9a-z]|$)|stainless|cf8|cf3/i
/** stainless steel next to carbon steel rusts where iron touches it */
export const isStainless = (m: Pick<Material, 'description' | 'spec'>) => STAINLESS.test(`${m.description} ${m.spec}`)

export interface Bin { materialId: string; store: string; address: string }
export const binKey = (store: string, materialId: string) => `${store}\u0000${materialId}`
export const binMap = (bins: Bin[]) => new Map(bins.map((b) => [binKey(b.store, b.materialId), b.address]))

/** what lies in the stores: the usable stock of each place, and what has arrived and still waits for its inspection */
export interface StoreRow { store: string; materialId: string; qty: number; waiting: number }
export function storeRows(stock: LocationStock[], lines: WarehouseLine[], storeOf: (receiptId: string) => string): StoreRow[] {
  const g = new Map<string, StoreRow>()
  const at = (store: string, materialId: string) => { const k = binKey(store, materialId); let r = g.get(k); if (!r) { r = { store, materialId, qty: 0, waiting: 0 }; g.set(k, r) } return r }
  for (const s of stock) at(s.location, s.materialId).qty += s.qty
  for (const l of lines) if (l.condition === 'ok' && (l.inspectionStatus === 'pending' || l.inspectionStatus === 'quarantine')) at(storeOf(l.receiptId) || NO_PLACE, l.materialId).waiting += l.quantityReceived
  return [...g.values()]
}

export interface KitRow { materialId: string; need: number; pick: number; short: number; stores: { store: string; address: string; qty: number }[] }
/** Goods still to be handed to a place, with the shelf each lies on: what the storekeeper gathers, in the order of the shelves. */
export function kitFor(a: { cells: Cell[]; facility: string; front: string; stock: LocationStock[]; bins: Map<string, string> }): KitRow[] {
  const g = new Map<string, KitRow>()
  for (const c of a.cells) {
    if (c.facility !== a.facility || (a.front && c.front !== a.front)) continue
    const open = c.need - c.consumed; if (open <= 1e-6) continue
    const r = g.get(c.materialId) ?? { materialId: c.materialId, need: 0, pick: 0, short: 0, stores: [] }
    r.need += open; r.pick += Math.min(open, c.ready); g.set(c.materialId, r)
  }
  const r6 = (n: number) => Math.round(n * 1e6) / 1e6
  for (const r of g.values()) {
    r.need = r6(r.need); r.pick = r6(r.pick); r.short = r6(r.need - r.pick)
    r.stores = a.stock.filter((s) => s.materialId === r.materialId && s.qty > 0).map((s) => ({ store: s.location, address: a.bins.get(binKey(s.location, s.materialId)) ?? '', qty: s.qty }))
  }
  const key = (r: KitRow) => (r.pick > 0 && r.stores[0] ? `0${r.stores[0].store}\u0000${r.stores[0].address || '\uffff'}` : '1')
  return [...g.values()].sort((x, y) => key(x).localeCompare(key(y), 'fa', { numeric: true }))
}
/** goods this place reserved but others may draw: only an allocation keeps a kit together */
export const isAllocated = (al: Allocation[], materialId: string, facility: string) => al.some((x) => x.materialId === materialId && x.facility === facility && x.status === 'allocated')

// ── the code on a label
/** «MT-000123» or, for one receipt of the item, «MT-000123.1a2b3c4d» */
export const labelCode = (m: Pick<Material, 'itemUid'>, line?: Pick<WarehouseLine, 'id'>) => `${m.itemUid}${line ? `.${line.id.slice(0, 8)}` : ''}`
const latin = (s: string) => s.replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)))
/** What was scanned or typed: the address in the QR code, the bar code's text, the bare number, or the item's own code or tag. */
export function findScan(text: string, materials: Material[], lines: WarehouseLine[]): { material: Material; line?: WarehouseLine } | null {
  let t = latin(text).trim(); if (!t) return null
  try { t = decodeURIComponent(t) } catch { /* as written */ }
  const hit = /MT-?(\d+)(?:\.([0-9a-f]{8}))?/i.exec(t) ?? (/^\d{1,6}$/.test(t) ? [t, t, undefined] : null)
  if (hit) {
    const uid = `MT-${String(Number(hit[1])).padStart(6, '0')}`, material = materials.find((m) => m.itemUid === uid)
    if (material) return { material, line: hit[2] ? lines.find((l) => l.materialId === material.id && l.id.startsWith(hit[2]!.toLowerCase())) : undefined }
  }
  const same = (s: string | undefined) => !!s && s.trim().toLowerCase() === t.toLowerCase()
  const m = materials.filter((x) => same(x.materialCode) || same(x.tagNumber))
  return m.length === 1 ? { material: m[0] } : null
}
