/**
 * Engineering calculators that the estimating guide uses (or that its inputs need): flare size, separator diameter,
 * wall thickness, heater duty, pump and compressor power, line size by velocity, pipe weight and pipe cost, and price
 * escalation. Each one is a plain function of named inputs with its formula, its source and a short text guide, so the
 * page can render them all the same way and the tests can check them against the guide's own numbers.
 */
import { CH1 } from './guide'
import { CH5_PARTS, flareSize } from './detail'

export interface CalcInput { key: string; label: string; unit?: string; def: number; step?: number; min?: number; hint?: string; options?: [number, string][] }
export interface CalcOut { label: string; value: number; unit?: string; digits?: number; strong?: boolean }
export interface CalcRun { out: CalcOut[]; steps: string[]; warn?: string[] }
export interface Calc {
  key: string
  title: string
  group: 'process' | 'mechanical' | 'rotating' | 'pipeline' | 'cost'
  /** the formula(s), written left to right */
  formula: string[]
  /** where it comes from */
  source: string
  /** how to use it and what the result is for */
  guide: string[]
  inputs: CalcInput[]
  run: (v: Record<string, number>) => CalcRun
}

export const CALC_GROUP_FA: Record<Calc['group'], string> = { process: 'فرآیندی', mechanical: 'مکانیکی و مخازن', rotating: 'تجهیزات دوار', pipeline: 'خط لوله', cost: 'هزینه' }

const f = (n: number, d = 1) => (Number.isFinite(n) ? n.toLocaleString('fa-IR', { maximumFractionDigits: d }) : '—')
const R_FT = 10.7316 // psia·ft³/(lbmol·°R)

/** flare tip diameter and flame length (chapter 5, p. 8): v = 0.8 × 400 ft/s, flame radiation method */
export function flareCalc(v: { mmscfd: number; vel: number; lhv: number; fRad: number; tau: number; kAllow: number }) {
  const q = (v.mmscfd * 1e6) / 86_400 // ft³/s
  const dIn = 12 * Math.sqrt((1.27 * q) / v.vel)
  const heat = (v.mmscfd * 1e6 * v.lhv) / 24 // BTU/hr
  const dist = Math.sqrt((v.tau * v.fRad * heat) / (4 * Math.PI * v.kAllow)) // ft
  return { q, dIn, heat, dist }
}

/** Souders–Brown gas capacity of a separator */
export function separatorCalc(v: { mmscfd: number; psig: number; tF: number; z: number; mw: number; rhoL: number; k: number }) {
  const P = v.psig + 14.7, T = v.tF + 460
  const rhoG = (P * v.mw) / (v.z * R_FT * T) // lb/ft³
  const vMax = v.k * Math.sqrt(Math.max(0, (v.rhoL - rhoG) / rhoG)) // ft/s
  const qa = ((v.mmscfd * 1e6) / 86_400) * (14.7 / P) * (T / 520) * v.z // actual ft³/s
  const area = qa / vMax
  const dFt = Math.sqrt((4 * area) / Math.PI)
  return { rhoG, vMax, qa, area, dIn: dFt * 12 }
}

/** ASME VIII-1 shell (UG-27) and ASME B31.8 pipe wall thickness */
export function wallCalc(v: { mode: number; pBar: number; dMm: number; sMpa: number; e: number; fDesign: number; tFactor: number; caMm: number }) {
  const P = v.pBar / 10 // MPa
  if (v.mode === 1) {
    const t = (P * v.dMm) / (2 * v.sMpa * v.fDesign * v.e * v.tFactor)
    return { t, total: t + v.caMm }
  }
  const R = v.dMm / 2
  const t = (P * R) / (v.sMpa * v.e - 0.6 * P)
  return { t, total: t + v.caMm }
}

/** fired-heater duty Q = m·c·ΔT·Fu (chapter 5, p. 18) and its cost scaled from table 5-12 */
export function heaterCalc(v: { bpd: number; api: number; cp: number; dT: number; fu: number; eff: number }) {
  const sg = 141.5 / (131.5 + v.api)
  const kgS = (v.bpd * 0.158987 * sg * 1000) / 86_400
  const kw = kgS * v.cp * v.dT * v.fu
  const fired = kw / v.eff
  const P = CH5_PARTS.heaters
  const costUsd = P.crudePairKusd * 1000 * Math.pow(Math.max(1, v.bpd) / P.atBpd, P.exponent)
  return { sg, kgS, kw, fired, costUsd }
}

/** pump hydraulic and driver power (chapter 4, relations 1 and 3) */
export function pumpCalc(v: { kbpd: number; headBar: number; effP: number; effD: number; api: number; temp: number }) {
  const qM3s = v.kbpd * 1000 * 0.158987 / 86_400
  const hydKw = (qM3s * v.headBar * 1e5) / 1000
  const driverKw = (hydKw / (v.effP * v.effD)) * v.api * v.temp
  return { qM3s, hydKw, driverKw, hp: driverKw / 0.7457 }
}

/** compressor isentropic power (chapter 4, relations 9 and 10) and discharge temperature */
export function compressorCalc(v: { mmscmd: number; p1Bar: number; p2Bar: number; t1C: number; z: number; k: number; eff: number }) {
  const p1 = v.p1Bar * 1e5, p2 = v.p2Bar * 1e5, T1 = v.t1C + 273.15
  const q1 = ((v.mmscmd * 1e6) / 86_400) * (101_325 / p1) * (T1 / 288.15) * v.z
  const r = p2 / p1, e = (v.k - 1) / v.k
  const isoW = (v.k / (v.k - 1)) * p1 * q1 * (Math.pow(r, e) - 1)
  const shaftMw = isoW / v.eff / 1e6
  const t2C = T1 * (1 + (Math.pow(r, e) - 1) / v.eff) - 273.15
  const stages = Math.max(1, Math.ceil(Math.log(r) / Math.log(3)))
  return { q1, ratio: r, isoMw: isoW / 1e6, shaftMw, t2C, stages }
}

/** inner diameter for an allowed velocity: gas at line conditions, or liquid */
export function lineSizeCalc(v: { fluid: number; flow: number; pBar: number; tC: number; z: number; vel: number }) {
  let q: number // actual m³/s
  if (v.fluid === 1) q = (v.flow * 0.158987) / 86_400 // bbl/d
  else q = ((v.flow * 1e6) / 86_400) * (1.01325 / v.pBar) * ((v.tC + 273.15) / 288.15) * v.z // MMSCMD
  const dMm = Math.sqrt((4 * q) / (Math.PI * v.vel)) * 1000
  const nps = CH1.sizesIn.find((s) => s * 25.4 * 0.95 >= dMm) ?? CH1.sizesIn[CH1.sizesIn.length - 1]
  return { q, dMm, nps }
}

/** steel line pipe weight and price per km (chapter 1, p. 4: pipe is half of the goods) */
export function pipeWeightCalc(v: { odMm: number; tMm: number; usdPerKg: number; km: number }) {
  const kgM = 0.02466 * v.tMm * (v.odMm - v.tMm)
  const usdKm = kgM * 1000 * v.usdPerKg
  return { kgM, tonKm: kgM, usdKm, tons: kgM * v.km, usd: usdKm * v.km }
}

export function escalationCalc(v: { cost: number; fromYear: number; toYear: number; pct: number }) {
  const factor = Math.pow(1 + v.pct / 100, v.toYear - v.fromYear)
  return { factor, cost: v.cost * factor }
}

const API_OPTS: [number, string][] = [[35, 'سبک (API ۳۵)'], [28, 'متوسط (API ۲۸)'], [20, 'سنگین (API ۲۰)'], [13, 'فوق سنگین (API ۱۳)']]

export const CALCS: Calc[] = [
  {
    key: 'flare', title: 'قطر و ارتفاع فلر', group: 'process',
    formula: ['d (in) = 12 × √(1.27 × Q / v)', 'R = Q·LHV / 24  ,  D = √(τ·F·R / (4π·K))'],
    source: 'راهنما فصل ۵، ص ۸ (روش API 521)؛ همان روشی که در جزئیات واحد فرآورش به کار رفته است.',
    guide: [
      'دبی گاز فلر را برابر بیشترین گاز تخلیهٔ اضطراری بگیرید؛ در برآورد اولیه معمولاً همهٔ گاز همراه (ظرفیت نفت × GOR) است.',
      'سرعت مجاز سر فلر در راهنما ۰٫۸ × ۴۰۰ فوت بر ثانیه است. D کمترین فاصلهٔ افقی تا نقطه‌ای است که تابش به حد مجاز K می‌رسد و مبنای ارتفاع دکل و حریم فلر است.',
      'K = ۵۰۰ BTU/hr·ft² حد تابش برای حضور کوتاه کارکنان با لباس مناسب است؛ برای حضور دائم ۴۴۰ را به کار ببرید.',
    ],
    inputs: [
      { key: 'mmscfd', label: 'دبی گاز فلر', unit: 'MMSCFD', def: 50, step: 5, hint: 'میلیون فوت مکعب استاندارد در روز' },
      { key: 'vel', label: 'سرعت مجاز سر فلر', unit: 'ft/s', def: 320, step: 10, hint: '۰٫۸ × ۴۰۰' },
      { key: 'lhv', label: 'ارزش حرارتی گاز', unit: 'BTU/scf', def: 1000, step: 50 },
      { key: 'fRad', label: 'کسر تابشی F', def: 0.23, step: 0.01 },
      { key: 'tau', label: 'ضریب عبور جو τ', def: 0.7, step: 0.05 },
      { key: 'kAllow', label: 'تابش مجاز K', unit: 'BTU/hr·ft²', def: 500, step: 20 },
    ],
    run: (v) => {
      const r = flareCalc(v as Parameters<typeof flareCalc>[0])
      return {
        out: [
          { label: 'قطر سر فلر', value: r.dIn, unit: 'اینچ', digits: 1, strong: true },
          { label: 'فاصلهٔ ایمن (طول مؤثر)', value: r.dist, unit: 'فوت', digits: 0, strong: true },
          { label: 'فاصلهٔ ایمن', value: r.dist * 0.3048, unit: 'متر', digits: 0 },
          { label: 'گرمای آزادشده', value: r.heat / 1e6, unit: 'MMBTU/hr', digits: 0 },
        ],
        steps: [`Q = ${f(v.mmscfd)} × ۱۰⁶ ÷ ۸۶۴۰۰ = ${f(r.q, 1)} فوت مکعب بر ثانیه`, `d = ۱۲ × √(۱٫۲۷ × ${f(r.q, 1)} ÷ ${f(v.vel)}) = ${f(r.dIn, 1)} اینچ`, `R = ${f(r.heat / 1e6, 0)} میلیون BTU بر ساعت`],
      }
    },
  },
  {
    key: 'separator', title: 'قطر تفکیک‌گر (ظرفیت گاز)', group: 'process',
    formula: ['ρg = P·MW / (Z·R·T)', 'Vmax = K × √((ρL − ρg) / ρg)', 'A = Qa / Vmax  ,  D = √(4A/π)'],
    source: 'رابطهٔ Souders–Brown (API 12J و GPSA)؛ برای سنجش اندازهٔ تفکیک‌گرهای جدول ۵-۴ راهنما.',
    guide: [
      'K برای تفکیک‌گر عمودی با مش‌پد معمولاً ۰٫۱۸ تا ۰٫۳۵ فوت بر ثانیه و برای افقی ۰٫۴ تا ۰٫۵ است.',
      'نتیجه کمترین قطر داخلی از نظر جدایش قطرات مایع از گاز است؛ ظرفیت مایع (زمان ماند) جدا بررسی می‌شود و ممکن است قطر بزرگ‌تری بخواهد.',
      'با قطر و ضخامت جداره (ماشین‌حساب بعدی) وزن تقریبی و از آن قیمت تفکیک‌گر را می‌توان سنجید.',
    ],
    inputs: [
      { key: 'mmscfd', label: 'دبی گاز', unit: 'MMSCFD', def: 100, step: 5 },
      { key: 'psig', label: 'فشار کاری', unit: 'psig', def: 180, step: 10 },
      { key: 'tF', label: 'دما', unit: '°F', def: 100, step: 5 },
      { key: 'z', label: 'ضریب تراکم‌پذیری Z', def: 0.95, step: 0.01 },
      { key: 'mw', label: 'وزن مولکولی گاز', unit: 'lb/lbmol', def: 20, step: 0.5, hint: 'چگالی نسبی × ۲۸٫۹۷' },
      { key: 'rhoL', label: 'چگالی مایع', unit: 'lb/ft³', def: 52, step: 1 },
      { key: 'k', label: 'ضریب Souders–Brown (K)', unit: 'ft/s', def: 0.35, step: 0.01 },
    ],
    run: (v) => {
      const r = separatorCalc(v as Parameters<typeof separatorCalc>[0])
      return {
        out: [
          { label: 'قطر داخلی لازم', value: r.dIn, unit: 'اینچ', digits: 0, strong: true },
          { label: 'قطر داخلی لازم', value: r.dIn * 25.4, unit: 'میلی‌متر', digits: 0 },
          { label: 'سرعت مجاز گاز', value: r.vMax, unit: 'ft/s', digits: 2 },
          { label: 'چگالی گاز', value: r.rhoG, unit: 'lb/ft³', digits: 2 },
        ],
        steps: [`دبی واقعی گاز = ${f(r.qa, 2)} فوت مکعب بر ثانیه`, `سطح مقطع لازم = ${f(r.area, 2)} فوت مربع`],
      }
    },
  },
  {
    key: 'wall', title: 'ضخامت جدارهٔ مخزن تحت فشار یا لوله', group: 'mechanical',
    formula: ['مخزن (ASME VIII، UG-27):  t = P·R / (S·E − 0.6·P) + CA', 'لوله (ASME B31.8):  t = P·D / (2·S·F·E·T) + CA'],
    source: 'استاندارد ASME Section VIII Div.1 و ASME B31.8؛ برای انتخاب کلاس لوله و وزن مخازن.',
    guide: [
      'S برای مخزن، تنش مجاز ماده (مثلاً SA-516-70 حدود ۱۳۸ مگاپاسکال) و برای لوله، تنش تسلیم کمینه SMYS (مثلاً X65 برابر ۴۴۸ مگاپاسکال) است.',
      'F ضریب طراحی کلاس منطقه است: کلاس ۱ برابر ۰٫۷۲، کلاس ۲ برابر ۰٫۶، کلاس ۳ برابر ۰٫۵ و کلاس ۴ برابر ۰٫۴. T ضریب دما تا ۱۲۰ درجه برابر ۱ است.',
      'CA اضافهٔ خوردگی است (معمولاً ۱٫۵ تا ۳ میلی‌متر؛ در سرویس ترش بیشتر). ضخامت را به نزدیک‌ترین ضخامت استاندارد بالاتر گرد کنید.',
    ],
    inputs: [
      { key: 'mode', label: 'نوع', def: 1, options: [[1, 'لوله (B31.8)'], [0, 'مخزن تحت فشار (ASME VIII)']] },
      { key: 'pBar', label: 'فشار طراحی', unit: 'بار', def: 100, step: 5 },
      { key: 'dMm', label: 'قطر (لوله: خارجی، مخزن: داخلی)', unit: 'میلی‌متر', def: 1066.8, step: 10 },
      { key: 'sMpa', label: 'تنش (SMYS یا مجاز)', unit: 'مگاپاسکال', def: 448, step: 1 },
      { key: 'e', label: 'ضریب جوش E', def: 1, step: 0.05 },
      { key: 'fDesign', label: 'ضریب طراحی F (فقط لوله)', def: 0.72, step: 0.02 },
      { key: 'tFactor', label: 'ضریب دما T (فقط لوله)', def: 1, step: 0.01 },
      { key: 'caMm', label: 'اضافهٔ خوردگی', unit: 'میلی‌متر', def: 1.5, step: 0.5 },
    ],
    run: (v) => {
      const r = wallCalc(v as Parameters<typeof wallCalc>[0])
      const warn = v.mode === 0 && v.pBar / 10 > 0.385 * v.sMpa * v.e ? ['فشار از ۰٫۳۸۵·S·E بیشتر است و رابطهٔ جدارهٔ نازک معتبر نیست (رابطهٔ پیوست ۱-۲ را به کار ببرید).'] : undefined
      return {
        out: [
          { label: 'ضخامت محاسباتی', value: r.t, unit: 'میلی‌متر', digits: 2 },
          { label: 'ضخامت با اضافهٔ خوردگی', value: r.total, unit: 'میلی‌متر', digits: 2, strong: true },
          { label: 'به اینچ', value: r.total / 25.4, unit: 'اینچ', digits: 3 },
        ],
        steps: [`P = ${f(v.pBar)} بار = ${f(v.pBar / 10, 2)} مگاپاسکال`],
        warn,
      }
    },
  },
  {
    key: 'heater', title: 'بار حرارتی و هزینهٔ کورهٔ نفت', group: 'process',
    formula: ['Q = ṁ · c · ΔT · Fu', 'ṁ = bpd × 0.159 × SG × 1000 / 86400', 'هزینه = ۹۸۶ هزار دلار × (bpd / 35000)^0.82'],
    source: 'راهنما فصل ۵، ص ۱۸ و جدول ۵-۱۲ (قیمت ۲۰۱۸).',
    guide: [
      'ΔT اختلاف دمای ورود و خروج نفت در کوره است؛ در نمک‌زدایی معمولاً حدود ۴۰ درجه. Fu ضریب اطمینان طراحی (۱٫۱ تا ۱٫۲) است.',
      'گرمای ویژهٔ نفت خام حدود ۲ تا ۲٫۲ کیلوژول بر کیلوگرم کلوین است. «سوخت لازم» بار حرارتی تقسیم بر راندمان کوره است.',
      'هزینه برای دو کورهٔ نفت خام (هر کدام ۵۰٪) با توان ۰٫۸۲ از ظرفیت ۳۵ هزار بشکه مقیاس می‌شود.',
    ],
    inputs: [
      { key: 'bpd', label: 'دبی نفت', unit: 'بشکه در روز', def: 35000, step: 1000 },
      { key: 'api', label: 'نوع نفت', def: 35, options: API_OPTS },
      { key: 'cp', label: 'گرمای ویژه', unit: 'kJ/kg·K', def: 2.15, step: 0.05 },
      { key: 'dT', label: 'افزایش دما ΔT', unit: '°C', def: 40, step: 5 },
      { key: 'fu', label: 'ضریب طراحی Fu', def: 1.2, step: 0.05 },
      { key: 'eff', label: 'راندمان کوره', def: 0.8, step: 0.05 },
    ],
    run: (v) => {
      const r = heaterCalc(v as Parameters<typeof heaterCalc>[0])
      return {
        out: [
          { label: 'بار حرارتی', value: r.kw / 1000, unit: 'مگاوات', digits: 1, strong: true },
          { label: 'بار حرارتی', value: (r.kw * 3412.14) / 1e6, unit: 'MMBTU/hr', digits: 1 },
          { label: 'گرمای سوخت لازم', value: r.fired / 1000, unit: 'مگاوات', digits: 1 },
          { label: 'هزینهٔ دو کورهٔ نفت (۲۰۱۸)', value: r.costUsd, unit: 'دلار', digits: 0, strong: true },
        ],
        steps: [`SG = ۱۴۱٫۵ ÷ (۱۳۱٫۵ + ${f(v.api)}) = ${f(r.sg, 3)}`, `ṁ = ${f(r.kgS, 1)} کیلوگرم بر ثانیه`],
      }
    },
  },
  {
    key: 'pump', title: 'توان پمپ و الکتروموتور', group: 'rotating',
    formula: ['توان هیدرولیکی (kW) = Q (m³/s) × Δp (Pa) / 1000', 'توان محرک = توان هیدرولیکی ÷ (ηp × ηd) × ضریب API × ضریب دما'],
    source: 'راهنما فصل ۴، روابط ۱ و ۳ (ص ۵)؛ همان محاسبهٔ تلمبه‌خانه در برآورد.',
    guide: [
      'دبی هر پمپ را وارد کنید (دبی کل × سهم هر پمپ از جدول ۴-۲؛ مثلاً در آرایش ۳+۱ هر پمپ ۴۰٪).',
      'راهنما راندمان پمپ را ۰٫۷۵ و محرک را ۰٫۸۵، ضریب API را ۱٫۱ و ضریب دما را ۱٫۰۵ تا ۱٫۱ می‌گیرد.',
      'توان به اسب بخار برای انتخاب موتور از جدول ۴-۶ (TEFC) یا ۴-۷ (TEAAC) به کار می‌رود.',
    ],
    inputs: [
      { key: 'kbpd', label: 'دبی هر پمپ', unit: 'هزار بشکه در روز', def: 60, step: 5 },
      { key: 'headBar', label: 'هد (اختلاف فشار)', unit: 'بار', def: 60, step: 5 },
      { key: 'effP', label: 'راندمان پمپ', def: 0.75, step: 0.01 },
      { key: 'effD', label: 'راندمان محرک', def: 0.85, step: 0.01 },
      { key: 'api', label: 'ضریب API', def: 1.1, step: 0.05 },
      { key: 'temp', label: 'ضریب دما', def: 1.075, step: 0.005 },
    ],
    run: (v) => {
      const r = pumpCalc(v as Parameters<typeof pumpCalc>[0])
      return {
        out: [
          { label: 'توان هیدرولیکی', value: r.hydKw, unit: 'کیلووات', digits: 0 },
          { label: 'توان محرک', value: r.driverKw, unit: 'کیلووات', digits: 0, strong: true },
          { label: 'توان محرک', value: r.hp, unit: 'اسب بخار', digits: 0, strong: true },
        ],
        steps: [`Q = ${f(v.kbpd)} هزار بشکه در روز = ${f(r.qM3s, 3)} مترمکعب بر ثانیه (${f(r.qM3s * 3600, 0)} مترمکعب در ساعت)`],
      }
    },
  },
  {
    key: 'compressor', title: 'توان کمپرسور گاز', group: 'rotating',
    formula: ['P = k/(k−1) · p₁ · Q₁ · [(p₂/p₁)^((k−1)/k) − 1] ÷ η', 'T₂ = T₁ · [1 + ((p₂/p₁)^((k−1)/k) − 1) / η]'],
    source: 'راهنما فصل ۴، روابط ۹ و ۱۰ (ص ۱۷)؛ k = ۱٫۳ و راندمان ۰٫۷ در راهنما.',
    guide: [
      'Q₁ دبی واقعی گاز در شرایط مکش است که از دبی استاندارد، فشار و دمای ورودی و Z به دست می‌آید.',
      'نسبت تراکم هر مرحله معمولاً تا ۳ است؛ اگر بیشتر شد، کمپرسور چندمرحله‌ای با خنک‌کن میانی لازم است. دمای خروجی بالای ۱۵۰ درجه هم نشانهٔ نیاز به مرحلهٔ بیشتر است.',
      'توان کل را بر تعداد واحدهای در کار تقسیم کنید تا توان هر کمپرسور و نوع محرک (الکتروموتور یا توربین گازی) معلوم شود.',
    ],
    inputs: [
      { key: 'mmscmd', label: 'دبی گاز', unit: 'میلیون مترمکعب در روز', def: 30, step: 1 },
      { key: 'p1Bar', label: 'فشار ورودی (مطلق)', unit: 'بار', def: 45, step: 1 },
      { key: 'p2Bar', label: 'فشار خروجی (مطلق)', unit: 'بار', def: 75, step: 1 },
      { key: 't1C', label: 'دمای ورودی', unit: '°C', def: 25, step: 5 },
      { key: 'z', label: 'ضریب تراکم‌پذیری Z', def: 1, step: 0.01, hint: 'برای سازگاری با برآورد، ۱' },
      { key: 'k', label: 'نسبت گرمای ویژه k', def: 1.3, step: 0.01 },
      { key: 'eff', label: 'راندمان آیزنتروپیک', def: 0.7, step: 0.01 },
    ],
    run: (v) => {
      const r = compressorCalc(v as Parameters<typeof compressorCalc>[0])
      const warn: string[] = []
      if (r.ratio <= 1) warn.push('فشار خروجی باید از فشار ورودی بیشتر باشد.')
      if (r.t2C > 150) warn.push('دمای خروجی بالای ۱۵۰ درجه است؛ تراکم چندمرحله‌ای با خنک‌کن میانی را بررسی کنید.')
      return {
        out: [
          { label: 'توان محور کل', value: r.shaftMw, unit: 'مگاوات', digits: 2, strong: true },
          { label: 'توان آیزنتروپیک', value: r.isoMw, unit: 'مگاوات', digits: 2 },
          { label: 'دمای خروجی', value: r.t2C, unit: '°C', digits: 0 },
          { label: 'نسبت تراکم', value: r.ratio, digits: 2 },
          { label: 'تعداد مرحلهٔ پیشنهادی', value: r.stages, digits: 0 },
        ],
        steps: [`Q₁ = ${f(r.q1, 2)} مترمکعب بر ثانیه در شرایط مکش`],
        warn: warn.length ? warn : undefined,
      }
    },
  },
  {
    key: 'linesize', title: 'قطر لوله بر پایهٔ سرعت مجاز', group: 'pipeline',
    formula: ['Q (واقعی) = Q_std × (1.013 / P) × (T / 288) × Z', 'D = √(4·Q / (π·v))'],
    source: 'روش معمول اندازه‌گذاری اولیهٔ خطوط؛ برای انتخاب قطر در قلم‌های خط لوله و خط جریانی.',
    guide: [
      'سرعت معمول گاز در خطوط انتقال ۱۰ تا ۲۰ متر بر ثانیه (برای پرهیز از فرسایش و صدا) و برای نفت و مایعات ۱ تا ۳ متر بر ثانیه است.',
      'این روش فقط قطر اولیه را می‌دهد؛ قطر نهایی از تحلیل هیدرولیکی (افت فشار، ایستگاه‌ها و اقتصاد خط) به دست می‌آید.',
      'نزدیک‌ترین قطر اسمی جدول‌های فصل ۱ که قطر داخلی آن کمتر از نتیجه نباشد پیشنهاد می‌شود.',
    ],
    inputs: [
      { key: 'fluid', label: 'سیال', def: 0, options: [[0, 'گاز (میلیون مترمکعب در روز)'], [1, 'مایع (بشکه در روز)']] },
      { key: 'flow', label: 'دبی', def: 30, step: 1 },
      { key: 'pBar', label: 'فشار خط (فقط گاز، مطلق)', unit: 'بار', def: 70, step: 5 },
      { key: 'tC', label: 'دما (فقط گاز)', unit: '°C', def: 30, step: 5 },
      { key: 'z', label: 'Z (فقط گاز)', def: 0.9, step: 0.01 },
      { key: 'vel', label: 'سرعت مجاز', unit: 'متر بر ثانیه', def: 15, step: 0.5 },
    ],
    run: (v) => {
      const r = lineSizeCalc(v as Parameters<typeof lineSizeCalc>[0])
      return {
        out: [
          { label: 'قطر داخلی لازم', value: r.dMm, unit: 'میلی‌متر', digits: 0 },
          { label: 'قطر داخلی لازم', value: r.dMm / 25.4, unit: 'اینچ', digits: 1 },
          { label: 'قطر اسمی پیشنهادی', value: r.nps, unit: 'اینچ', digits: 0, strong: true },
        ],
        steps: [`دبی واقعی = ${f(r.q, 3)} مترمکعب بر ثانیه`],
      }
    },
  },
  {
    key: 'pipeweight', title: 'وزن و قیمت لوله', group: 'pipeline',
    formula: ['وزن (kg/m) = 0.02466 × t × (OD − t)', 'قیمت هر کیلومتر = وزن × 1000 × قیمت هر کیلوگرم'],
    source: 'راهنما فصل ۱، ص ۴: قیمت لوله ۵۰٪ کالای خط است؛ هر کیلوگرم ۱٫۴ دلار تا ۲۰ اینچ و ۱٫۵ دلار بالاتر (۲۰۲۵).',
    guide: [
      'OD قطر خارجی و t ضخامت به میلی‌متر است؛ مثلاً ۴۲ اینچ برابر ۱۰۶۶٫۸ میلی‌متر و ضخامت استاندارد ۹٫۵۳ میلی‌متر.',
      'وزن کل برای برنامهٔ حمل و قیمت برای کنترل نرخ کیلومتری جدول ۱-۶ به کار می‌رود (قیمت لوله حدود نیمی از کالای خط است).',
    ],
    inputs: [
      { key: 'odMm', label: 'قطر خارجی', unit: 'میلی‌متر', def: 1066.8, step: 10 },
      { key: 'tMm', label: 'ضخامت جداره', unit: 'میلی‌متر', def: 9.53, step: 0.5 },
      { key: 'usdPerKg', label: 'قیمت هر کیلوگرم لوله', unit: 'دلار', def: 1.5, step: 0.05 },
      { key: 'km', label: 'طول خط', unit: 'کیلومتر', def: 100, step: 10 },
    ],
    run: (v) => {
      const r = pipeWeightCalc(v as Parameters<typeof pipeWeightCalc>[0])
      return {
        out: [
          { label: 'وزن هر متر', value: r.kgM, unit: 'کیلوگرم', digits: 1 },
          { label: 'قیمت لوله هر کیلومتر', value: r.usdKm, unit: 'دلار', digits: 0, strong: true },
          { label: 'وزن کل', value: r.tons, unit: 'تن', digits: 0 },
          { label: 'قیمت کل لوله', value: r.usd, unit: 'دلار', digits: 0, strong: true },
        ],
        steps: [`۰٫۰۲۴۶۶ × ${f(v.tMm, 2)} × (${f(v.odMm, 1)} − ${f(v.tMm, 2)}) = ${f(r.kgM, 1)} کیلوگرم بر متر`],
      }
    },
  },
  {
    key: 'escalation', title: 'تعدیل قیمت بین دو سال', group: 'cost',
    formula: ['ضریب = (1 + e)^(سال مقصد − سال مبدأ)', 'هزینهٔ تعدیل‌شده = هزینه × ضریب'],
    source: 'همان رابطه‌ای که برای آوردن جدول‌های هر فصل به سال پایه به کار می‌رود.',
    guide: ['برای جدول‌های دلاری سال میلادی و برای جدول‌های ریالی سال شمسی را بنویسید. نرخ دلاری معمولاً ۲ تا ۴ درصد و ریالی بر پایهٔ شاخص‌های رسمی است.'],
    inputs: [
      { key: 'cost', label: 'هزینه در سال مبدأ', def: 1_000_000, step: 1000 },
      { key: 'fromYear', label: 'سال مبدأ', def: 2018, step: 1 },
      { key: 'toYear', label: 'سال مقصد', def: 2025, step: 1 },
      { key: 'pct', label: 'نرخ تعدیل سالانه', unit: '٪', def: 3, step: 0.5 },
    ],
    run: (v) => {
      const r = escalationCalc(v as Parameters<typeof escalationCalc>[0])
      return { out: [{ label: 'ضریب تعدیل', value: r.factor, digits: 4 }, { label: 'هزینهٔ تعدیل‌شده', value: r.cost, digits: 0, strong: true }], steps: [] }
    },
  },
]

/** the flare size the processing-unit detail uses (kept here so the page can show they agree) */
export const flareAsInDetail = flareSize
