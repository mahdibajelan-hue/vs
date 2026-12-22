/**
 * The guide's tables as an editable library. The objects in ./guide and ./detail hold the seed values; an admin's
 * changes are stored per table group as a map of path → number (est_guide_tables) and written over the same objects in
 * place, so the engine, the details and the calculators all use them without knowing. A version counter lets the
 * screens recompute after a change.
 */
import { CH1, CH1_OFFSHORE, CH1_ONSHORE_CORRECTIONS, CH2, CH3, CH4, CH4_GAS, CH5, CH5_CPF, CH5_DESALT, CH7, CH8 } from './guide'
import { CH5_PARTS } from './detail'

export const GUIDE_ROOTS = { CH1, CH1_OFFSHORE, CH1_ONSHORE_CORRECTIONS, CH2, CH3, CH4, CH4_GAS, CH5, CH5_DESALT, CH5_CPF, CH5_PARTS, CH7, CH8 }
export type RootKey = keyof typeof GUIDE_ROOTS
export type Overrides = Partial<Record<RootKey, Record<string, number | null>>>

export const ROOT_FA: Record<RootKey, string> = {
  CH1: 'فصل ۱ — خطوط لولهٔ خشکی', CH1_OFFSHORE: 'فصل ۱ — خطوط لولهٔ دریایی', CH1_ONSHORE_CORRECTIONS: 'فصل ۱ — ضرایب اصلاحی خشکی',
  CH2: 'فصل ۲ — مخازن ذخیره', CH3: 'فصل ۳ — حفاری چاه', CH4: 'فصل ۴ — تلمبه‌خانهٔ نفت', CH4_GAS: 'فصل ۴ — تقویت فشار گاز',
  CH5: 'فصل ۵ — فرآورش نفت شیرین', CH5_DESALT: 'فصل ۵ — نمک‌زدایی', CH5_CPF: 'فصل ۵ — CPF', CH5_PARTS: 'فصل ۵ — جدول‌های جزئی (تفکیک‌گر، فلر، پمپ، کوره)',
  CH7: 'فصل ۷ — سکوهای دریایی', CH8: 'فصل ۸ — راه و ابنیه (ریال)',
}

/** titles of the tables (top-level keys) */
export const TABLE_FA: Record<string, string> = {
  'CH1.edition': 'سال قیمت', 'CH1.sizesIn': 'قطرهای اسمی (اینچ)', 'CH1.onshoreStdKusdPerKm': 'جدول ۱-۶: خط خشکی STD، هزار دلار بر کیلومتر',
  'CH1.onshoreXsKusdPerKm': 'جدول ۱-۷: خط خشکی XS، هزار دلار بر کیلومتر', 'CH1.schedules': 'جدول ۱-۸: کلاس‌های سنگین، هزار دلار بر کیلومتر', 'CH1.pipeUsdPerKg': 'جدول ۱-۳: قیمت هر کیلوگرم لوله (دلار)',
  'CH1_OFFSHORE.totalKusdPerKm': 'جداول ۱-۱۳ تا ۱-۱۷: خط دریایی، هزار دلار بر کیلومتر', 'CH1_OFFSHORE.split': 'جدول ۱-۱۰: سهم اجزا (٪)', 'CH1_OFFSHORE.corrections': 'جدول ۱-۱۸: ضرایب اصلاحی (٪)',
  'CH2.edition': 'سال قیمت', 'CH2.totalUsd': 'جدول ۲-۷: هزینهٔ کل هر مخزن (دلار)', 'CH2.weightsTon': 'جدول ۲-۳: وزن ورق (تن)', 'CH2.steelUsdPerKg': 'جدول ۲-۴: قیمت ورق (دلار بر کیلوگرم)',
  'CH2.capacitiesKbbl': 'ظرفیت‌ها (هزار بشکه)', 'CH2.totalShares': 'سهم کالا، اجرا و مدیریت (٪)', 'CH2.goodsShares': 'سهم اجزای کالا (٪)', 'CH2.overhaulKusd': 'جدول ۲-۹: تعمیرات اساسی (هزار دلار)',
  'CH3.edition': 'سال قیمت', 'CH3.kinds': 'جدول‌های ۳-۳ تا ۳-۱۷: نرخ دکل، سهم دکل و روزهای حفاری', 'CH3.corrections': 'جدول ۳-۸: ضرایب اصلاحی (٪)', 'CH3.nisocFieldDays': 'جدول ۳-۵: عمق و روزهای حفاری میدان‌ها',
  'CH4.edition': 'سال قیمت', 'CH4.pumpPrice': 'جدول ۴-۵: قیمت پمپ (دلار) بر حسب دبی و هد', 'CH4.motorUsd': 'جدول ۴-۶ و ۴-۷: قیمت الکتروموتور (دلار)', 'CH4.pumpArrangement': 'جدول ۴-۲: آرایش پمپ‌ها',
  'CH4.pumpStationSplit': 'جدول ۴-۸: سهم اجزای تلمبه‌خانه (٪)',
  'CH4_GAS.compressorUsdPerKw': 'جدول ۴-۱۱: کمپرسور، دلار بر کیلووات بر حسب مگاوات', 'CH4_GAS.turbineUsdPerKw': 'جدول ۴-۱۲: توربین گازی، دلار بر کیلووات', 'CH4_GAS.stationSplit': 'جدول ۴-۱۳: سهم اجزای ایستگاه (٪)',
  'CH5.edition': 'سال قیمت', 'CH5.processing': 'جدول ۵-۸: واحد فرآورش (هزار دلار)', 'CH5_DESALT.totalKusd': 'جدول ۵-۱۳: واحد نمک‌زدایی (هزار دلار)', 'CH5_CPF.head50': 'جداول ۵-۱۵ به بعد: CPF با هد ۵۰ بار (هزار دلار)',
  'CH5_CPF.head100': 'CPF با هد ۱۰۰ بار (هزار دلار)', 'CH5_PARTS.separator': 'جدول ۵-۴: تفکیک‌گر (دلار)', 'CH5_PARTS.flare': 'جدول ۵-۶: فلر (دلار)', 'CH5_PARTS.exportPump': 'جدول ۵-۷: پمپ صادراتی (دلار)',
  'CH5_PARTS.heaters': 'جدول ۵-۱۲: کوره‌ها', 'CH5_PARTS.desalter': 'جدول ۵-۱۱: نمک‌زدا', 'CH5_PARTS.shares': 'جداول ۵-۱، ۵-۹ و ۵-۱۴: سهم اجزا (٪)',
  'CH7.edition': 'سال قیمت', 'CH7.jacketUsdPerKg': 'جدول ۷-۱: پایهٔ سکو (دلار بر کیلوگرم)', 'CH7.topsideSteelUsdPerKg': 'جدول ۷-۳: سازهٔ فوقانی (دلار بر کیلوگرم)', 'CH7.wellheadEquipMusdByBpd': 'جدول ۷-۵: تجهیزات سکوی سرچاهی (میلیون دلار)',
  'CH8.edition': 'سال قیمت', 'CH8.roadRialPerM2': 'جدول ۸-۱: راه (ریال بر مترمربع)', 'CH8.bridgeRialPerM2': 'جدول ۸-۲: پل (ریال بر مترمربع)', 'CH8.tunnelRialPerM2': 'جدول ۸-۳: تونل (ریال بر مترمربع)',
  'CH8.buildings': 'جداول ۸-۴ تا ۸-۱۳: ابنیه (ریال بر مترمربع)', 'CH8.shed': 'جدول ۸-۱۴: سوله (ریال بر مترمربع)',
}

/** axis labels for the big grids: [row labels, column labels] by path (a 3-D table also names its outer index) */
export const AXES: Record<string, { rows?: string[]; cols?: string[]; outer?: string[] }> = {
  'CH1.onshoreStdKusdPerKm': { rows: CH1.sizesIn.map((s) => `${s}″`), cols: ['مصالح', 'اجرا', 'مهندسی', 'آزمایش', 'جمع'] },
  'CH1.onshoreXsKusdPerKm': { rows: CH1.sizesIn.map((s) => `${s}″`), cols: ['مصالح', 'اجرا', 'مهندسی', 'آزمایش', 'جمع'] },
  'CH1_OFFSHORE.totalKusdPerKm': { cols: CH1.sizesIn.map((s) => `${s}″`) },
  'CH2.totalUsd': { cols: CH2.capacitiesKbbl.map((c) => `${c}`) },
  'CH2.weightsTon': { cols: CH2.capacitiesKbbl.map((c) => `${c}`) },
  'CH4.pumpPrice.usd': { rows: CH4.pumpPrice.kbpd.map((k) => `${k} هزار بشکه`), cols: CH4.pumpPrice.headBar.map((h) => `${h} بار`) },
  'CH5.processing.head50': { outer: CH5.processing.bpd.map((b) => `${b} بشکه`), rows: CH5.processing.psi.map((p) => `${p} psi`), cols: CH5.processing.gor.map((g) => `GOR ${g}`) },
  'CH5.processing.head100': { outer: CH5.processing.bpd.map((b) => `${b} بشکه`), rows: CH5.processing.psi.map((p) => `${p} psi`), cols: CH5.processing.gor.map((g) => `GOR ${g}`) },
  'CH5_CPF.head50': { outer: CH5_CPF.bpd.map((b) => `${b} بشکه`), rows: CH5_CPF.psi.map((p) => `${p} psi`), cols: CH5_CPF.gor.map((g) => `GOR ${g}`) },
  'CH5_CPF.head100': { outer: CH5_CPF.bpd.map((b) => `${b} بشکه`), rows: CH5_CPF.psi.map((p) => `${p} psi`), cols: CH5_CPF.gor.map((g) => `GOR ${g}`) },
  'CH5_DESALT.totalKusd': { rows: CH5_DESALT.apiBands.map((a) => `API ${a}`), cols: CH5_DESALT.bpd.map((b) => `${b}`) },
  'CH5_PARTS.separator.usd': { outer: CH5_PARTS.separator.bpd.map((b) => `${b} بشکه`), rows: CH5_PARTS.separator.psi.map((p) => `${p} psi`), cols: CH5_PARTS.separator.gor.map((g) => `GOR ${g}`) },
  'CH5_PARTS.exportPump.usd': { rows: CH5_PARTS.exportPump.kbpd.map((k) => `${k} هزار بشکه`), cols: CH5_PARTS.exportPump.head.map((h) => `${h} بار`) },
}

/** keys that are labels or references, not table values */
const SKIP = new Set(['ref', 'note', 'label', 'platformKinds', 'apiBands', 'walls', 'currency', 'table', 'page', 'compressorRef', 'turbineRef', 'stationRef', 'pumpStationRef', 'onshoreRef', 'totalRef', 'overhaulRef', 'roadRef', 'bridgeRef', 'tunnelRef', 'wellPadRef', 'wellheadEquipRef', 'pogcRef'])
export const isSkipped = (k: string) => SKIP.has(k)

// deep copy that keeps Infinity (structuredClone does)
const clone = <T,>(x: T): T => structuredClone(x)
export const SEED: typeof GUIDE_ROOTS = clone(GUIDE_ROOTS)

export function getAt(obj: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), obj)
}
function setAt(obj: unknown, path: string, v: number | null) {
  const ks = path.split('.')
  const parent = ks.slice(0, -1).reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), obj) as Record<string, unknown> | undefined
  if (parent) parent[ks[ks.length - 1]] = v
}

/** every editable number (or blank) of a table group, as paths */
export function numericPaths(obj: unknown, prefix = ''): string[] {
  if (typeof obj === 'number' || obj === null) return prefix ? [prefix] : []
  if (Array.isArray(obj)) return obj.flatMap((x, i) => numericPaths(x, prefix ? `${prefix}.${i}` : String(i)))
  if (obj && typeof obj === 'object') return Object.entries(obj).flatMap(([k, x]) => (SKIP.has(k) ? [] : numericPaths(x, prefix ? `${prefix}.${k}` : k)))
  return []
}

let version = 0
let current: Overrides = {}
const listeners = new Set<() => void>()
export const guideVersion = () => version
export const currentOverrides = () => current
export function subscribeGuide(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn) } }

/** reset every table to the seed, then write the overrides over it (unknown paths are ignored) */
export function applyOverrides(o: Overrides) {
  for (const key of Object.keys(GUIDE_ROOTS) as RootKey[]) {
    const root = GUIDE_ROOTS[key], seed = SEED[key]
    for (const p of numericPaths(seed)) setAt(root, p, getAt(seed, p) as number | null)
    for (const [p, v] of Object.entries(o[key] ?? {})) {
      const s = getAt(seed, p)
      if ((typeof s === 'number' || s === null) && (v === null || Number.isFinite(v))) setAt(root, p, v)
    }
  }
  current = o
  version++
  listeners.forEach((fn) => fn())
}

/** how many values of a group differ from the guide */
export const changedCount = (o: Overrides, key: RootKey) => Object.entries(o[key] ?? {}).filter(([p, v]) => getAt(SEED[key], p) !== v).length
