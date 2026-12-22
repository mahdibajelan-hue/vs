/**
 * The calculation behind a unit's total, line by line, as the NIOC guide builds it — so an estimate can show what each
 * figure is made of and where it comes from. Chapter 5 (crude processing, desalting, CPF) is rebuilt from its own
 * sub-tables: separators (table 5-4), the derrick flare (5-6), export pumps (5-7), desalters (5-10, 5-11) and fired heaters
 * (5-12), plus 31 % commercial costs, as the main share of the unit (tables 5-1, 5-9, 5-14); the other shares follow.
 * With these the guide's total tables 5-8, 5-13 and 5-15… are reproduced to within a few thousand dollars.
 */
import type { Ref } from './guide'

export interface Detail {
  label: string
  /** how the figure is obtained: quantities, rates, formula */
  basis: string
  /** USD per one unit, at the source price year (omitted for engineering information) */
  usd?: number
  ref?: Ref
  /** part = a priced item; sum = a subtotal; share = derived from the cost-composition table; info = engineering data */
  tone: 'part' | 'sum' | 'share' | 'info' | 'check'
}

const lerp = (xs: number[], ys: number[], x: number) => {
  if (x <= xs[0]) return ys[0]
  for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + ((ys[i] - ys[i - 1]) * (x - xs[i - 1])) / (xs[i] - xs[i - 1])
  return ys[ys.length - 1]
}
const fa = (n: number, d = 0) => n.toLocaleString('fa-IR', { maximumFractionDigits: d })
const ref = (table: string, page: number): Ref => ({ chapter: 5, table, page })

/** chapter 5, first edition, Bahman 1396 — the parts of a processing unit */
export const CH5_PARTS = {
  /** جدول ۵-۴ (ص ۶): one carbon-steel separator (A516-70), USD — [bpd][psi][gor] */
  separator: {
    bpd: [25_000, 50_000, 75_000], psi: [700, 180, 75], gor: [2000, 4000, 6000, 8000],
    usd: [
      [[343_604, 343_604, 343_604, 343_604], [137_442, 137_442, 163_906, 247_395], [97_355, 117_393, 136_171, 199_991]],
      [[573_670, 573_670, 597_732, 811_379], [218_541, 293_340, 381_597, 492_742], [156_415, 258_382, 283_847, 414_556]],
      [[830_456, 830_456, 1_220_086, 1_607_315], [295_273, 471_656, 659_720, 860_505], [222_243, 343_604, 538_979, 656_673]],
    ],
    /** separators are about 80 % of the pressure vessels (ص ۳ و ۲۳) */
    shareOfVessels: 0.8,
    count: 2,
  },
  /** جدول ۵-۳ (ص ۵): separator price by weight, USD/kg */
  steelUsdPerKg: [{ maxTon: 10, usd: 17 }, { maxTon: 25, usd: 12 }, { maxTon: 40, usd: 10 }, { maxTon: Infinity, usd: 9 }],
  /** جدول ۵-۶ (ص ۹): flare by gas to be burnt (MMSCFD = bpd × GOR / 10⁶), USD */
  flare: {
    mmscfd: [50, 100, 150, 200, 300, 400, 450, 600],
    self: [286_512, 465_381, 662_034, 878_113, 1_248_086, 1_586_172, 1_797_823, 2_322_547],
    guy: [248_842, 380_103, 524_916, 684_673, 949_555, 1_186_374, 1_339_292, 1_706_158],
    derrick: [288_194, 502_444, 717_394, 936_124, 1_350_901, 1_753_147, 1_966_974, 2_572_614],
  },
  /** جدول ۵-۷ (ص ۱۰): one export pump with its electric motor, USD — [thousand bpd per pump][head bar] */
  exportPump: {
    kbpd: [10, 20, 30], head: [50, 100, 150],
    usd: [[265_381, 292_343, 328_211], [315_300, 420_006, 480_193], [378_618, 512_202, 669_550]],
    /** 3 + 1, each for 40 % of the unit; export pumps are about 60 % of the rotary equipment (ص ۱۰ و ۲۳) */
    running: 3, spare: 1, capacityShare: 0.4, shareOfRotary: 0.6,
  },
  /** جدول ۵-۱۰ و ۵-۱۱ (ص ۱۷): a desalter (one stage) at 35 USD per daily barrel, by API band; two in series */
  desalter: { usdPerBpd: 35, apiFactor: [1, 1.06, 1.1, 1.15], count: 2 },
  /** جدول ۵-۱۲ (ص ۱۸): two crude heaters (50 % each) and one water heater at 35 000 bpd, thousand USD; cost ∝ duty^0.82 */
  heaters: { atBpd: 35_000, crudePairKusd: 986, waterKusd: 232, exponent: 0.82 },
  /** ص ۱۰ و ۱۹: freight, profit, duties, insurance, inspection … on the procured equipment */
  commercial: 0.31,
  /** cost composition (جداول ۵-۱، ۵-۹، ۵-۱۴), percent */
  shares: {
    processing: { main: 21, otherMech: 19, electrical: 7, instrument: 18, construction: 32, em: 3, table: '۵-۱', page: 3 },
    desalting: { main: 24, otherMech: 29, electrical: 9, instrument: 16, construction: 20, em: 2, table: '۵-۹', page: 16 },
    cpf: { main: 31, otherMech: 20, electrical: 8, instrument: 9, construction: 30, em: 2, table: '۵-۱۴', page: 22 },
  },
}

function separatorUsd(bpd: number, psi: number, gor: number) {
  const s = CH5_PARTS.separator
  const pi = Math.max(0, s.psi.indexOf(psi))
  const at = (i: number) => lerp(s.gor, s.usd[i][pi], gor)
  const top = s.bpd.length - 1
  if (bpd > s.bpd[top]) return at(top) * Math.pow(bpd / s.bpd[top], 0.7)
  if (bpd < s.bpd[0]) return at(0) * Math.pow(Math.max(bpd, 1) / s.bpd[0], 0.7)
  return lerp(s.bpd, s.bpd.map((_, i) => at(i)), bpd)
}
function flareUsd(mmscfd: number) {
  const f = CH5_PARTS.flare
  const top = f.mmscfd.length - 1
  if (mmscfd > f.mmscfd[top]) return f.derrick[top] * Math.pow(mmscfd / f.mmscfd[top], 0.7)
  if (mmscfd < f.mmscfd[0]) return f.derrick[0] * Math.pow(Math.max(mmscfd, 1) / f.mmscfd[0], 0.7)
  return lerp(f.mmscfd, f.derrick, mmscfd)
}
function pumpUsd(kbpd: number, head: number) {
  const t = CH5_PARTS.exportPump
  const byK = t.kbpd.map((_, i) => lerp(t.head, t.usd[i], head))
  if (kbpd > 30) return byK[2] * Math.pow(kbpd / 30, 0.7)
  if (kbpd < 10) return byK[0] * Math.pow(Math.max(kbpd, 0.1) / 10, 0.7)
  return lerp(t.kbpd, byK, kbpd)
}
/** the weight a separator price stands for, by the guide's USD/kg bands (table 5-3) */
function impliedTon(usd: number) {
  for (const b of CH5_PARTS.steelUsdPerKg) { const t = usd / b.usd / 1000; if (t < b.maxTon) return t }
  return usd / 9 / 1000
}
/** flare tip diameter and height (ص ۸ و ۹): vented gas of about 1 000 Btu/scf, 400 ft/s, f = 0.23, K = 500 Btu/hr·ft² */
export function flareSize(mmscfd: number) {
  const qFt3s = (mmscfd * 1e6) / 86_400
  const dIn = 12 * Math.sqrt((1.27 * qFt3s) / (0.8 * 400))
  const r = (mmscfd * 1e6 * 1000) / 24
  const lFt = Math.sqrt((0.7 * 0.23 * r) / (4 * Math.PI * 500))
  return { dIn, lFt }
}

interface Ch5Args { bpd: number; psi: number; gor: number; head: number; api: number }

/** the separators + flare + export pumps block of a processing unit or CPF (before commercial costs) */
function processingParts(a: Ch5Args): { lines: Detail[]; sum: number } {
  const P = CH5_PARTS
  const sep = separatorUsd(a.bpd, a.psi, a.gor)
  const vessels = (P.separator.count * sep) / P.separator.shareOfVessels
  const gas = (a.bpd * a.gor) / 1e6
  const flare = flareUsd(gas)
  const { dIn, lFt } = flareSize(gas)
  const perPump = (a.bpd * P.exportPump.capacityShare) / 1000
  const pump = pumpUsd(perPump, a.head)
  const pumps = P.exportPump.running + P.exportPump.spare
  const rotary = (pumps * pump) / P.exportPump.shareOfRotary
  return {
    sum: vessels + flare + rotary,
    lines: [
      { label: 'مخازن تحت فشار', basis: `${fa(P.separator.count)} تفکیک‌گر × ${fa(sep)} دلار (فولاد A516-70، حدود ${fa(impliedTon(sep), 1)} تن) ÷ ۰٫۸ سهم تفکیک‌گرها از مخازن تحت فشار`, usd: vessels, ref: ref('۵-۴', 6), tone: 'part' },
      { label: 'فلر (نوع Derrick)', basis: `گاز سوزاندنی ${fa(gas, 1)} میلیون فوت مکعب در روز (ظرفیت × GOR)`, usd: flare, ref: ref('۵-۶', 9), tone: 'part' },
      { label: 'ابعاد فلر', basis: `قطر نوک حدود ${fa(dIn, 1)} اینچ و ارتفاع حدود ${fa(lFt)} فوت؛ با گاز ۱۰۰۰ Btu/scf، سرعت ۴۰۰ ft/s، f=۰٫۲۳ و K=۵۰۰`, ref: { chapter: 5, table: 'روابط فلر', page: 8 }, tone: 'info' },
      { label: 'تجهیزات دوار', basis: `${fa(pumps)} پمپ صادراتی با الکتروموتور (${fa(P.exportPump.running)}+${fa(P.exportPump.spare)}، هر کدام ${fa(perPump, 1)} هزار بشکه و هد ${fa(a.head)} بار) × ${fa(pump)} دلار ÷ ۰٫۶ سهم پمپ‌های صادراتی از تجهیزات دوار`, usd: rotary, ref: ref('۵-۷', 10), tone: 'part' },
    ],
  }
}

/** the desalters + fired heaters block (before commercial costs) */
function desaltingParts(a: Pick<Ch5Args, 'bpd' | 'api'>): { lines: Detail[]; sum: number } {
  const P = CH5_PARTS
  const f = P.desalter.apiFactor[a.api] ?? 1
  const one = a.bpd * P.desalter.usdPerBpd * f
  const desalters = P.desalter.count * one
  const scale = Math.pow(Math.max(a.bpd, 1) / P.heaters.atBpd, P.heaters.exponent)
  const crude = P.heaters.crudePairKusd * 1000 * scale
  const water = P.heaters.waterKusd * 1000 * scale
  // heat duty: Q = m·c·ΔT·Fu (ص ۱۸); crude SG by API band, 0.159 m³ per barrel
  const sg = [0.85, 0.89, 0.93, 0.97][a.api] ?? 0.85
  const crudeKw = ((0.5 * a.bpd * 0.159 * sg * 1000) / 86_400) * 2.15 * 40 * 1.2
  const waterKw = ((0.1 * a.bpd * 0.159 * 1000) / 86_400) * 4.2 * 40 * 1.1
  return {
    sum: desalters + crude + water,
    lines: [
      { label: 'نمک‌زداها', basis: `${fa(P.desalter.count)} دستگاه سری × ${fa(a.bpd)} بشکه × ${fa(P.desalter.usdPerBpd)} دلار بر بشکه × ضریب API ${fa(f, 2)}`, usd: desalters, ref: ref('۵-۱۱', 17), tone: 'part' },
      { label: 'کوره‌های نفت خام', basis: `دو کوره هر کدام ۵۰٪ ظرفیت؛ بار حرارتی هر کدام حدود ${fa(crudeKw / 1000, 1)} مگاوات (m·c·ΔT·Fu با ΔT=۴۰ و Fu=۱٫۲)`, usd: crude, ref: ref('۵-۱۲', 18), tone: 'part' },
      { label: 'کورهٔ آب رقیق‌کننده', basis: `یک کوره برای آب ۱۰٪ دبی نفت؛ بار حرارتی حدود ${fa(waterKw / 1000, 1)} مگاوات (ΔT=۴۰، Fu=۱٫۱)`, usd: water, ref: ref('۵-۱۲', 18), tone: 'part' },
    ],
  }
}

/** the full line-by-line build-up of a chapter 5 unit; `tableUsd` is the unit's figure from the guide's total table */
export function ch5Detail(kind: 'processing' | 'cpf' | 'desalting', a: Ch5Args, tableUsd: number): Detail[] {
  const P = CH5_PARTS
  const blocks = kind === 'processing' ? [processingParts(a)] : kind === 'desalting' ? [desaltingParts(a)] : [processingParts(a), desaltingParts(a)]
  const equip = blocks.reduce((s, b) => s + b.sum, 0)
  const main = equip * (1 + P.commercial)
  const sh = P.shares[kind]
  const total = main / (sh.main / 100)
  const shRef = ref(sh.table, sh.page)
  const lines: Detail[] = blocks.flatMap((b) => b.lines)
  lines.push(
    { label: 'هزینه‌های بازرگانی', basis: 'حمل، بیمه، عوارض گمرکی، سود بازرگانی و بازرسی: ۳۱٪ تجهیزات بالا', usd: equip * P.commercial, ref: { chapter: 5, table: 'دستورالعمل ۱۳۹۳', page: 10 }, tone: 'part' },
    { label: `جمع تجهیزات اصلی (${fa(sh.main)}٪ واحد)`, basis: 'پایهٔ برآورد بقیهٔ بخش‌ها', usd: main, ref: shRef, tone: 'sum' },
    { label: 'سایر کالای مکانیکی', basis: `${fa(sh.otherMech)}٪ کل واحد (پایپینگ، مخازن اتمسفریک، پکیج‌ها و …)`, usd: total * sh.otherMech / 100, ref: shRef, tone: 'share' },
    { label: 'کالای برق', basis: `${fa(sh.electrical)}٪ کل واحد`, usd: total * sh.electrical / 100, ref: shRef, tone: 'share' },
    { label: 'کالای ابزار دقیق و مخابرات', basis: `${fa(sh.instrument)}٪ کل واحد`, usd: total * sh.instrument / 100, ref: shRef, tone: 'share' },
    { label: 'اجرا', basis: `${fa(sh.construction)}٪ کل واحد`, usd: total * sh.construction / 100, ref: shRef, tone: 'share' },
    { label: 'مهندسی و مدیریت', basis: `${fa(sh.em)}٪ کل واحد`, usd: total * sh.em / 100, ref: shRef, tone: 'share' },
    { label: 'جمع بازسازی‌شده از اجزا', basis: `تجهیزات اصلی ÷ ${fa(sh.main / 100, 2)}`, usd: total, tone: 'sum' },
  )
  const gap = tableUsd ? (total - tableUsd) / tableUsd : 0
  lines.push({ label: 'تطبیق با جدول کل راهنما', basis: Math.abs(gap) < 0.005 ? 'برابر با عدد جدول (اختلاف کمتر از نیم درصد)' : `اختلاف ${fa(Math.abs(gap) * 100, 1)}٪ ${gap > 0 ? 'بیشتر' : 'کمتر'} از جدول؛ عدد جدول مبنای برآورد است`, tone: 'check' })
  return lines
}

// ===================================================================================================== chapter 1
/** outside diameter (mm) of a nominal pipe size (ASME B36.10) */
export const pipeOdMm = (sizeIn: number) => ({ 6: 168.3, 8: 219.1, 10: 273.1, 12: 323.9 } as Record<number, number>)[sizeIn] ?? sizeIn * 25.4
/** wall (mm): standard (table 1-4) and extra strong (table 1-5) */
export const pipeWallMm = (sizeIn: number, xs: boolean) => xs
  ? (({ 6: 10.97, 8: 12.7, 10: 12.7 } as Record<number, number>)[sizeIn] ?? 12.7)
  : (({ 6: 7.11, 8: 8.18, 10: 9.27 } as Record<number, number>)[sizeIn] ?? 9.53)
/** جدول ۱-۲ (ص ۵): the goods of a pipeline project, percent of the project — pipe 50 % and the rest */
export const CH1_GOODS = [['اتصالات', 1.7], ['شیرآلات', 6.4], ['عایق (پوشش)', 3.5], ['پیگ ریسیور و لانچر', 2.3], ['حفاظت کاتدیک', 2.3], ['متفرقه', 3.4]] as [string, number][]

/**
 * an onshore line, per the guide: pipe = weight × steel price (tables 1-3, 1-4, 1-5); the other goods by table 1-2;
 * construction, E&M and testing from table 1-6 or 1-7 (thousand USD/km, `row` = [material, construction, E&M, test, total])
 */
export function onshoreDetail(sizeIn: number, xs: boolean, lengthKm: number, row: [number, number, number, number, number] | null, totalPerKm: number): Detail[] {
  const t = pipeWallMm(sizeIn, xs), od = pipeOdMm(sizeIn)
  const kgM = 0.02466 * t * (od - t)
  const usdKg = sizeIn <= 20 ? 1.4 : 1.5
  const pipe = kgM * 1000 * usdKg * lengthKm
  const r = row ?? [totalPerKm * 0.696, totalPerKm * 0.27, totalPerKm * 0.02, totalPerKm * 0.014, totalPerKm]
  const material = r[0] * 1000 * lengthKm
  const restGoods = Math.max(0, material - pipe)
  const restPct = CH1_GOODS.reduce((a, g) => a + g[1], 0)
  const ref = (table: string, page: number): Ref => ({ chapter: 1, table, page })
  return [
    { label: 'لوله', basis: `${fa(sizeIn)} اینچ، ضخامت ${fa(t, 2)} میلی‌متر، ${fa(kgM, 1)} کیلوگرم بر متر × ${fa(lengthKm, 1)} کیلومتر × ${fa(usdKg, 1)} دلار بر کیلوگرم (API 5L X52)`, usd: pipe, ref: ref(xs ? '۱-۵' : '۱-۴', 6), tone: 'part' },
    ...CH1_GOODS.map(([label, pct]) => ({ label, basis: `${fa(pct, 1)}٪ هزینهٔ پروژه (سهم از بقیهٔ کالا)`, usd: restGoods * pct / restPct, ref: ref('۱-۲', 5), tone: 'share' as const })),
    { label: 'جمع کالا', basis: `ستون کالای جدول ${xs ? '۱-۷' : '۱-۶'}: ${fa(r[0])} هزار دلار بر کیلومتر`, usd: material, ref: ref(xs ? '۱-۷' : '۱-۶', 7), tone: 'sum' },
    { label: 'اجرا', basis: `${fa(r[1])} هزار دلار بر کیلومتر (راه دسترسی، خاکبرداری، جوشکاری، خمکاری و …)`, usd: r[1] * 1000 * lengthKm, ref: ref(xs ? '۱-۷' : '۱-۶', 7), tone: 'part' },
    { label: 'مهندسی و نظارت', basis: `${fa(r[2])} هزار دلار بر کیلومتر`, usd: r[2] * 1000 * lengthKm, ref: ref(xs ? '۱-۷' : '۱-۶', 7), tone: 'part' },
    { label: 'تست و راه‌اندازی', basis: `${fa(r[3])} هزار دلار بر کیلومتر`, usd: r[3] * 1000 * lengthKm, ref: ref(xs ? '۱-۷' : '۱-۶', 7), tone: 'part' },
  ]
}

/** an offshore line: the total per km of tables 1-13 to 1-17 split by table 1-10 */
export function offshoreDetail(lengthKm: number, basePerKm: number, split: Record<string, number>, sizeIn: number, xs: boolean): Detail[] {
  const t = pipeWallMm(sizeIn, xs), od = pipeOdMm(sizeIn)
  const kgM = 0.02466 * t * (od - t)
  const tot = basePerKm * lengthKm
  const ref: Ref = { chapter: 1, table: '۱-۱۰', page: 13 }
  const parts: [string, string][] = [['material', 'کالا (لوله، پوشش بتنی و ضدخوردگی، اتصالات)'], ['offshoreWorks', 'اجرای دریایی (لوله‌گذاری، ترنچینگ، رایزر)'], ['onshoreWorks', 'اجرای خشکی (لندفال)'], ['mob', 'بسیج و برچیدن تجهیزات'], ['em', 'مهندسی و مدیریت'], ['generalServices', 'خدمات عمومی']]
  return [
    { label: 'وزن لوله', basis: `${fa(sizeIn)} اینچ، ضخامت حدود ${fa(t, 2)} میلی‌متر، ${fa(kgM, 1)} کیلوگرم بر متر؛ ${fa(kgM * lengthKm, 0)} تن برای ${fa(lengthKm, 1)} کیلومتر`, tone: 'info' },
    ...parts.filter(([k]) => split[k]).map(([k, label]) => ({ label, basis: `${fa(split[k], 2)}٪ هزینهٔ خط`, usd: tot * split[k] / 100, ref, tone: 'share' as const })),
  ]
}

// ===================================================================================================== chapter 2
export interface TankData {
  capacitiesKbbl: number[]
  weightsTon: { shellA537: number[]; shellA516: (number | null)[]; roofFloating: number[]; roofFixed: number[] }
  steelUsdPerKg: { A537: number; A516: number; A283: number }
  goodsFactor: number; otherMechOfSteel: number
  goodsShares: { mechanical: number; electrical: number; coating: number; misc: number }
  totalShares: { goods: number; works: number; mgmt: number }
}
/** a storage tank rebuilt from its plates (tables 2-3 to 2-7); `tableUsd` is the guide's total for the same tank */
export function tankDetail(d: TankData, kbbl: number, roof: 'floating' | 'fixed', steel: 'A537' | 'A516', tableUsd: number): Detail[] {
  const at = (ys: (number | null)[]) => {
    const pts = d.capacitiesKbbl.map((c, i) => [c, ys[i]] as [number, number | null]).filter((x): x is [number, number] => x[1] != null)
    if (kbbl <= pts[0][0]) return pts[0][1] * kbbl / pts[0][0]
    const last = pts[pts.length - 1]
    if (kbbl >= last[0]) return last[1] * kbbl / last[0]
    return lerp(pts.map((x) => x[0]), pts.map((x) => x[1]), kbbl)
  }
  const shellT = at(steel === 'A516' ? d.weightsTon.shellA516 : d.weightsTon.shellA537)
  const roofT = at(roof === 'floating' ? d.weightsTon.roofFloating : d.weightsTon.roofFixed)
  const shell = shellT * 1000 * d.steelUsdPerKg[steel] * d.goodsFactor
  const roofUsd = roofT * 1000 * d.steelUsdPerKg.A283 * d.goodsFactor
  const other = (shell + roofUsd) * d.otherMechOfSteel
  const mech = shell + roofUsd + other
  const goods = mech / (d.goodsShares.mechanical / 100)
  const total = goods / (d.totalShares.goods / 100)
  const ref = (table: string, page: number): Ref => ({ chapter: 2, table, page })
  const gap = tableUsd ? (total - tableUsd) / tableUsd : 0
  return [
    { label: `ورق دیواره (${steel})`, basis: `${fa(shellT)} تن × ${fa(d.steelUsdPerKg[steel], 2)} دلار بر کیلوگرم × ${fa(d.goodsFactor, 4)} (حمل، بیمه، عوارض، بازرسی)`, usd: shell, ref: ref('۲-۳ و ۲-۴', 4), tone: 'part' },
    { label: `سقف${roof === 'floating' ? ' متحرک' : ' ثابت'}، کف، پلکان و بادگیر (A283)`, basis: `${fa(roofT)} تن × ${fa(d.steelUsdPerKg.A283, 2)} دلار بر کیلوگرم × ${fa(d.goodsFactor, 4)}`, usd: roofUsd, ref: ref('۲-۳ و ۲-۴', 4), tone: 'part' },
    { label: 'سایر تجهیزات مکانیکی', basis: `${fa(d.otherMechOfSteel * 100)}٪ هزینهٔ فولاد (شیرآلات، لوله و …)`, usd: other, ref: ref(steel === 'A516' ? '۲-۵ ب' : '۲-۵ الف', 5), tone: 'part' },
    { label: `کالای مکانیکی (${fa(d.goodsShares.mechanical)}٪ کالا)`, basis: 'جمع بالا', usd: mech, ref: ref('۲-۶', 7), tone: 'sum' },
    { label: 'کالای الکتریکال', basis: `${fa(d.goodsShares.electrical)}٪ کالا (برق، ابزار دقیق، حفاظت کاتدی)`, usd: goods * d.goodsShares.electrical / 100, ref: ref('۲-۲', 3), tone: 'share' },
    { label: 'رنگ و پوشش', basis: `${fa(d.goodsShares.coating)}٪ کالا`, usd: goods * d.goodsShares.coating / 100, ref: ref('۲-۲', 3), tone: 'share' },
    { label: 'ایمنی و متفرقه', basis: `${fa(d.goodsShares.misc)}٪ کالا`, usd: goods * d.goodsShares.misc / 100, ref: ref('۲-۲', 3), tone: 'share' },
    { label: `جمع کالا (${fa(d.totalShares.goods)}٪ مخزن)`, basis: 'کالای مکانیکی ÷ ۰٫۸', usd: goods, ref: ref('۲-۶', 7), tone: 'sum' },
    { label: 'ساخت، نصب، تست و بازرسی', basis: `${fa(d.totalShares.works)}٪ کل`, usd: total * d.totalShares.works / 100, ref: ref('۲-۷', 9), tone: 'share' },
    { label: 'مدیریت و مهندسی', basis: `${fa(d.totalShares.mgmt)}٪ کل`, usd: total * d.totalShares.mgmt / 100, ref: ref('۲-۷', 9), tone: 'share' },
    { label: 'جمع بازسازی‌شده از اجزا', basis: `کالا ÷ ${fa(d.totalShares.goods / 100, 2)}`, usd: total, tone: 'sum' },
    { label: 'تطبیق با جدول کل راهنما', basis: Math.abs(gap) < 0.005 ? 'برابر با عدد جدول ۲-۷ (اختلاف کمتر از نیم درصد)' : `اختلاف ${fa(Math.abs(gap) * 100, 1)}٪ ${gap > 0 ? 'بیشتر' : 'کمتر'} از جدول ۲-۷؛ عدد جدول مبنای برآورد است`, tone: 'check' },
  ]
}
