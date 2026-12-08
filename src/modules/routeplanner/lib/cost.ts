import type { LayerCategory } from './layers.ts'
import type { SpatialResult, TerrainSegment } from './gis.ts'

/**
 * Parametric construction cost of a route (phase 3). Quantities come from the geometry, the spatial analysis and the
 * terrain; unit rates are the project's (rpl_settings), and every default rate is labelled as an assumption to be
 * replaced. The result is split by item and by kilometre; every line says how its quantity was found.
 */

export interface Rates {
  currency: string
  /** line pipe, per tonne of steel delivered to site */
  pipePerTon: number
  /** welding, lowering-in and tie-ins, per inch-diameter per km */
  installPerInchKm: number
  /** trench and bench earthworks, per m³ */
  earthPerM3: number
  /** coating (field joints) and cathodic protection, per km */
  coatingPerKm: number
  /** access road, per km built (needed where the route is farther than accessFreeM from a road) */
  accessRoadPerKm: number
  accessFreeM: number
  /** river crossing (HDD / open cut with weights), per crossing; stream / canal crossing */
  riverCrossing: number
  streamCrossing: number
  /** road crossing (casing or boring), railway crossing, foreign pipeline crossing, power line crossing */
  roadCrossing: number
  railCrossing: number
  pipelineCrossing: number
  powerlineCrossing: number
  /** slope stabilisation and retaining works, per km of steep ground */
  slopePerKm: number
  /** land acquisition and compensation, per hectare of right of way, by land use */
  landPerHa: Partial<Record<LayerCategory | 'default', number>>
  rowWidthM: number
  /** environmental measures, per km inside protected / forest areas */
  environmentPerKm: number
  /** mobilisation & demobilisation, % of the direct cost */
  mobilisationPct: number
  /** contingency, % of everything above */
  contingencyPct: number
}

/** default rates (USD, 2025 order of magnitude): assumptions that must be replaced with the project's own */
export const DEFAULT_RATES: Rates = {
  currency: 'USD',
  pipePerTon: 1300, installPerInchKm: 9000, earthPerM3: 6, coatingPerKm: 18000,
  accessRoadPerKm: 60000, accessFreeM: 1000,
  riverCrossing: 250000, streamCrossing: 25000, roadCrossing: 40000, railCrossing: 120000, pipelineCrossing: 60000, powerlineCrossing: 10000,
  slopePerKm: 150000,
  landPerHa: { default: 2000, agricultural: 25000, residential: 250000, industrial: 120000, forest: 15000 },
  rowWidthM: 20,
  environmentPerKm: 50000,
  mobilisationPct: 5, contingencyPct: 15,
}

export type ItemKey = 'pipe' | 'install' | 'earth' | 'coating' | 'access' | 'river' | 'roadrail' | 'slope' | 'land' | 'environment' | 'mobilisation' | 'contingency'
export const ITEM_FA: Record<ItemKey, string> = {
  pipe: 'تأمین لوله', install: 'جوشکاری و نصب', earth: 'خاک‌برداری و خاک‌ریزی', coating: 'پوشش و حفاظت کاتدی', access: 'جادهٔ دسترسی',
  river: 'عبور از رودخانه و مسیل', roadrail: 'عبور از جاده، راه‌آهن و زیرساخت‌ها', slope: 'تثبیت شیب و سازه‌های نگهبان', land: 'تملک اراضی',
  environment: 'هزینه‌های محیط‌زیستی', mobilisation: 'تجهیز و برچیدن کارگاه', contingency: 'پیش‌بینی‌نشده',
}
export interface CostItem { key: ItemKey; qty: number; unit: string; rate: number; amount: number; basis: string }
export interface CostResult { items: CostItem[]; total: number; perKm: number[]; currency: string; assumptions: string[] }

/** steel mass per metre of pipe (t/m): π · (D − t) · t · 7.85 t/m³ */
export const pipeTonPerM = (diameterIn: number, wallMm: number) => Math.PI * (diameterIn * 0.0254 - wallMm / 1000) * (wallMm / 1000) * 7.85

export function estimate(a: {
  lengthM: number; diameterIn: number; wallMm: number
  spatial: SpatialResult | null; terrain: TerrainSegment[]; steepGradePct?: number; rates?: Rates; ratesAreDefault?: boolean
}): CostResult {
  const R = a.rates ?? DEFAULT_RATES
  const km = a.lengthM / 1000
  const nKm = Math.max(1, Math.ceil(km - 1e-9))
  const perKm = new Array(nKm).fill(0)
  const items: CostItem[] = []
  const assumptions: string[] = []
  const spread = (amount: number) => { for (let i = 0; i < nKm; i++) perKm[i] += (amount * Math.min(1, km - i)) / km }
  const atKm = (m: number, amount: number) => { perKm[Math.min(nKm - 1, Math.max(0, Math.floor(m / 1000)))] += amount }
  const add = (key: ItemKey, qty: number, unit: string, rate: number, basis: string, place?: (amount: number) => void) => {
    const amount = Math.round(qty * rate)
    items.push({ key, qty: Math.round(qty * 100) / 100, unit, rate, amount, basis });
    (place ?? spread)(amount)
  }

  const tons = pipeTonPerM(a.diameterIn, a.wallMm) * a.lengthM * 1.02
  add('pipe', tons, 'تن', R.pipePerTon, `${a.diameterIn}″ × ${a.wallMm} mm، ${km.toFixed(2)} km، ۲٪ ضایعات`)
  add('install', a.diameterIn * km, 'اینچ‌کیلومتر', R.installPerInchKm, `قطر ${a.diameterIn}″ × طول ${km.toFixed(2)} km`)

  if (a.terrain.length) {
    const earth = a.terrain.reduce((t, s) => t + s.earthM3, 0)
    items.push({ key: 'earth', qty: earth, unit: 'مترمکعب', rate: R.earthPerM3, amount: Math.round(earth * R.earthPerM3), basis: 'ترانشه + بنچ شیب عرضی از تحلیل توپوگرافی' })
    a.terrain.forEach((s) => atKm(s.fromM, s.earthM3 * R.earthPerM3))
  } else {
    const perM = (a.diameterIn * 0.0254 + 0.6) * (a.diameterIn * 0.0254 + 1)
    add('earth', perM * a.lengthM, 'مترمکعب', R.earthPerM3, 'فقط ترانشه (پروفیل ارتفاعی نیست؛ شیب عرضی منظور نشده)')
    assumptions.push('عملیات خاکی بدون اثر شیب عرضی برآورد شد (پروفیل ارتفاعی و شیب عرضی ساخته نشده است).')
  }
  add('coating', km, 'کیلومتر', R.coatingPerKm, 'پوشش سر جوش و حفاظت کاتدی')

  const s = a.spatial
  if (s?.has_roads) {
    const far = s.access.filter((x) => x.road_m == null || x.road_m > R.accessFreeM)
    const q = far.length
    items.push({ key: 'access', qty: q, unit: 'کیلومتر', rate: R.accessRoadPerKm, amount: q * R.accessRoadPerKm, basis: `کیلومترهایی که بیش از ${R.accessFreeM} متر از جاده فاصله دارند` })
    far.forEach((x) => atKm(x.km * 1000, R.accessRoadPerKm))
  } else {
    add('access', km * 0.3, 'کیلومتر', R.accessRoadPerKm, 'فرض: ۳۰٪ طول مسیر نیاز به جادهٔ دسترسی دارد (لایهٔ جاده نیست)')
    assumptions.push('لایهٔ جاده بارگذاری نشده؛ جادهٔ دسترسی با فرض ۳۰٪ طول مسیر برآورد شد.')
  }

  const cx = (cats: LayerCategory[]) => (s?.crossings ?? []).filter((c) => cats.includes(c.category))
  const placeEach = (list: { chainage_m: number }[], rate: number) => () => list.forEach((c) => atKm(c.chainage_m, rate))
  const rivers = cx(['river']), streams = cx(['stream', 'canal'])
  if (s && s.layers.some((l) => ['river', 'stream', 'canal'].includes(l.category))) {
    const amount = rivers.length * R.riverCrossing + streams.length * R.streamCrossing
    items.push({ key: 'river', qty: rivers.length + streams.length, unit: 'تقاطع', rate: rivers.length + streams.length ? Math.round(amount / (rivers.length + streams.length)) : R.riverCrossing, amount, basis: `${rivers.length} رودخانه × ${R.riverCrossing.toLocaleString('en-US')} + ${streams.length} مسیل/کانال × ${R.streamCrossing.toLocaleString('en-US')}` })
    placeEach(rivers, R.riverCrossing)(); placeEach(streams, R.streamCrossing)()
  } else assumptions.push('لایهٔ آب‌های سطحی نیست؛ هزینهٔ عبور از رودخانه و مسیل برآورد نشد.')

  const roads = cx(['road']), rails = cx(['railway']), pipes = cx(['pipeline']), power = cx(['powerline'])
  if (s && s.layers.some((l) => ['road', 'railway', 'pipeline', 'powerline'].includes(l.category))) {
    const amount = roads.length * R.roadCrossing + rails.length * R.railCrossing + pipes.length * R.pipelineCrossing + power.length * R.powerlineCrossing
    const n = roads.length + rails.length + pipes.length + power.length
    items.push({ key: 'roadrail', qty: n, unit: 'تقاطع', rate: n ? Math.round(amount / n) : R.roadCrossing, amount, basis: `${roads.length} جاده، ${rails.length} راه‌آهن، ${pipes.length} خط لوله، ${power.length} خط برق` })
    placeEach(roads, R.roadCrossing)(); placeEach(rails, R.railCrossing)(); placeEach(pipes, R.pipelineCrossing)(); placeEach(power, R.powerlineCrossing)()
  } else assumptions.push('لایهٔ زیرساخت‌ها نیست؛ هزینهٔ عبور از جاده، راه‌آهن و خطوط موجود برآورد نشد.')

  if (a.terrain.length) {
    const steep = a.terrain.filter((t) => t.heavy)
    const q = steep.reduce((t, x) => t + (x.toM - x.fromM), 0) / 1000
    items.push({ key: 'slope', qty: q, unit: 'کیلومتر', rate: R.slopePerKm, amount: Math.round(q * R.slopePerKm), basis: `قطعه‌های با شیب طولی یا عرضی بیش از حد مجاز` })
    steep.forEach((x) => atKm(x.fromM, ((x.toM - x.fromM) / 1000) * R.slopePerKm))
  }

  // land: hectares of right of way by land use; the rest at the default rate
  const zoneLen = (cat: LayerCategory) => (s?.zones ?? []).filter((z) => z.category === cat).reduce((t, z) => t + z.length_m, 0)
  const ha = (m: number) => (m * R.rowWidthM) / 10000
  let landAmount = 0, landHa = 0
  const parts: string[] = []
  let covered = 0
  for (const cat of ['agricultural', 'residential', 'industrial', 'forest'] as LayerCategory[]) {
    const L = zoneLen(cat)
    if (!L) continue
    covered += L
    const rate = R.landPerHa[cat] ?? R.landPerHa.default ?? 0
    landAmount += ha(L) * rate; landHa += ha(L); parts.push(`${cat === 'agricultural' ? 'کشاورزی' : cat === 'residential' ? 'مسکونی' : cat === 'industrial' ? 'صنعتی' : 'جنگل'} ${ha(L).toFixed(2)} ha`)
    ;(s?.zones ?? []).filter((z) => z.category === cat).forEach((z) => atKm(z.from_m, ha(z.length_m) * rate))
  }
  const rest = Math.max(0, a.lengthM - covered)
  landAmount += ha(rest) * (R.landPerHa.default ?? 0); landHa += ha(rest)
  spread(ha(rest) * (R.landPerHa.default ?? 0))
  items.push({ key: 'land', qty: landHa, unit: 'هکتار', rate: landHa ? Math.round(landAmount / landHa) : 0, amount: Math.round(landAmount), basis: `حریم ${R.rowWidthM} متری؛ ${parts.join('، ') || 'بدون لایهٔ کاربری اراضی — همه با نرخ پیش‌فرض'}` })
  if (!s?.layers.some((l) => ['agricultural', 'residential', 'industrial', 'forest'].includes(l.category))) assumptions.push('لایهٔ کاربری اراضی نیست؛ همهٔ حریم با نرخ پیش‌فرض تملک حساب شد.')

  const env = (s?.zones ?? []).filter((z) => z.category === 'protected' || z.category === 'forest')
  const envKm = env.reduce((t, z) => t + z.length_m, 0) / 1000
  items.push({ key: 'environment', qty: envKm, unit: 'کیلومتر', rate: R.environmentPerKm, amount: Math.round(envKm * R.environmentPerKm), basis: 'طول مسیر داخل مناطق حفاظت‌شده و جنگل' })
  env.forEach((z) => atKm(z.from_m, (z.length_m / 1000) * R.environmentPerKm))

  const direct = items.reduce((t, i) => t + i.amount, 0)
  add('mobilisation', direct, 'درصد', R.mobilisationPct / 100, `${R.mobilisationPct}٪ هزینهٔ مستقیم`)
  const sub = direct + items.at(-1)!.amount
  add('contingency', sub, 'درصد', R.contingencyPct / 100, `${R.contingencyPct}٪ جمع بالا`)
  if (a.ratesAreDefault) assumptions.unshift('نرخ‌ها پیش‌فرض و تقریبی‌اند (مرتبهٔ بزرگی)؛ پیش از هر تصمیم با نرخ‌های واقعی پروژه جایگزین شوند.')
  const total = items.reduce((t, i) => t + i.amount, 0)
  return { items, total, perKm: perKm.map((x) => Math.round(x)), currency: R.currency, assumptions }
}
