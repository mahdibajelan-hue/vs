/* ---------------------------------------------------------------------------------------------------------------------
 * The plan's financial feasibility (طرح توجیهی), after the UNIDO structure (unido-feasibility-study skill) and the time-
 * value-of-money method (time-value-of-money skill): the capital cost is spent over the construction years, production
 * ramps up to a plateau and then declines, revenue is volume × price, operating cost is a share of the capital cost
 * plus a fixed amount, and the state's take (royalty and tax) comes off the revenue. Everything is in constant USD of
 * the base year; the discount rate is real.
 * ------------------------------------------------------------------------------------------------------------------- */

export interface FinInputs {
  oilBpd: number; oilUsdPerBbl: number
  gasMmscfd: number; gasUsdPerMmbtu: number
  condBpd: number; condUsdPerBbl: number
  /** other yearly revenue (e.g. a transport tariff), USD */
  otherUsdPerYear: number
  /** producing days in a year */
  onstreamDays: number
  /** years to reach the plateau after start-up, plateau length, then yearly decline */
  rampYears: number; plateauYears: number; declinePct: number
  lifeYears: number
  /** operating cost: % of capital cost per year + fixed USD per year */
  opexPctOfCapex: number; opexFixedUsd: number
  /** state take on revenue (royalty, levies) and income tax on profit */
  royaltyPct: number; taxPct: number
  discountPct: number
}

export const DEFAULT_FIN: FinInputs = {
  oilBpd: 0, oilUsdPerBbl: 65, gasMmscfd: 0, gasUsdPerMmbtu: 5, condBpd: 0, condUsdPerBbl: 60, otherUsdPerYear: 0,
  onstreamDays: 330, rampYears: 2, plateauYears: 8, declinePct: 8, lifeYears: 25,
  opexPctOfCapex: 4, opexFixedUsd: 0, royaltyPct: 12.5, taxPct: 25, discountPct: 10,
}

/** 1 MMSCF of natural gas ≈ 1037 MMBtu */
const MMBTU_PER_MMSCF = 1037

export interface FinYear { year: number; capex: number; volume: number; revenue: number; opex: number; royalty: number; tax: number; net: number; cum: number; disc: number }
export interface FinResult {
  rows: FinYear[]
  npv: number; irr: number | null; paybackYears: number | null; discountedPayback: number | null
  /** NPV ÷ discounted capital cost */
  pi: number
  plateauRevenue: number
  /** capital cost per daily barrel of oil equivalent at plateau */
  capexPerBoed: number | null
  hasRevenue: boolean
}

export function npvOf(cash: number[], rate: number): number {
  return cash.reduce((a, c, t) => a + c / Math.pow(1 + rate, t + 0.5), 0)
}
/** IRR by bisection on [-0.99, 3]; null when the cash flows never change sign */
export function irrOf(cash: number[]): number | null {
  if (!cash.some((c) => c < 0) || !cash.some((c) => c > 0)) return null
  let lo = -0.99, hi = 3
  let flo = npvOf(cash, lo), fhi = npvOf(cash, hi)
  if (flo * fhi > 0) return null
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2, f = npvOf(cash, mid)
    if (Math.abs(f) < 1e-6) return mid
    if (f * flo < 0) { hi = mid; fhi = f } else { lo = mid; flo = f }
  }
  return (lo + hi) / 2
}

/** production level (0–1 of plateau) in operating year k (1-based) */
export function level(k: number, f: FinInputs): number {
  if (k <= 0) return 0
  if (k <= f.rampYears) return k / (f.rampYears + 1)
  if (k <= f.rampYears + f.plateauYears) return 1
  return Math.pow(1 - f.declinePct / 100, k - f.rampYears - f.plateauYears)
}

export function feasibility(capex: number, spend: number[], f: FinInputs, scale = { capex: 1, price: 1, volume: 1, opex: 1 }): FinResult {
  const build = spend.length
  const cap = capex * scale.capex
  const plateauRevenue = (
    f.oilBpd * f.oilUsdPerBbl + f.condBpd * f.condUsdPerBbl + f.gasMmscfd * MMBTU_PER_MMSCF * f.gasUsdPerMmbtu
  ) * f.onstreamDays * scale.price * scale.volume + f.otherUsdPerYear * scale.price
  const rows: FinYear[] = []
  let cum = 0
  const r = f.discountPct / 100
  for (let t = 0; t < build + f.lifeYears; t++) {
    const capexT = t < build ? cap * spend[t] : 0
    const lv = level(t - build + 1, f)
    const revenue = plateauRevenue * lv
    const opex = t >= build ? (cap * f.opexPctOfCapex / 100 + f.opexFixedUsd) * scale.opex : 0
    const royalty = revenue * f.royaltyPct / 100
    // straight-line depreciation of the capital cost over 10 years from start-up, for the tax
    const dep = t >= build && t < build + 10 ? cap / 10 : 0
    const taxable = revenue - royalty - opex - dep
    const tax = taxable > 0 ? taxable * f.taxPct / 100 : 0
    const net = revenue - royalty - opex - tax - capexT
    cum += net
    rows.push({ year: t + 1, capex: capexT, volume: lv, revenue, opex, royalty, tax, net, cum, disc: net / Math.pow(1 + r, t + 0.5) })
  }
  const cash = rows.map((x) => x.net)
  const npv = npvOf(cash, r)
  const irr = irrOf(cash)
  const pay = (vals: number[]) => {
    let c = 0
    for (let i = 0; i < vals.length; i++) {
      const prev = c; c += vals[i]
      if (prev < 0 && c >= 0) return i + (vals[i] ? -prev / vals[i] : 0)
    }
    return null
  }
  const discCapex = rows.reduce((a, x) => a + x.capex / Math.pow(1 + r, x.year - 0.5), 0)
  const boed = f.oilBpd + f.condBpd + f.gasMmscfd * 1e6 / 5800
  return {
    rows, npv, irr, paybackYears: pay(cash), discountedPayback: pay(rows.map((x) => x.disc)), pi: discCapex ? npv / discCapex : 0,
    plateauRevenue, capexPerBoed: boed > 0 ? cap / boed : null, hasRevenue: plateauRevenue > 0,
  }
}

export interface TornadoBar { key: string; label: string; low: number; high: number }
/** NPV with each driver moved ±20 % alone, widest first */
export function tornado(capex: number, spend: number[], f: FinInputs, swing = 0.2): TornadoBar[] {
  const one = (k: 'capex' | 'price' | 'volume' | 'opex', v: number) => feasibility(capex, spend, f, { capex: 1, price: 1, volume: 1, opex: 1, [k]: v }).npv
  const bars: TornadoBar[] = [
    { key: 'price', label: 'قیمت فروش', low: one('price', 1 - swing), high: one('price', 1 + swing) },
    { key: 'volume', label: 'حجم تولید', low: one('volume', 1 - swing), high: one('volume', 1 + swing) },
    { key: 'capex', label: 'هزینهٔ سرمایه‌ای', low: one('capex', 1 + swing), high: one('capex', 1 - swing) },
    { key: 'opex', label: 'هزینهٔ عملیاتی', low: one('opex', 1 + swing), high: one('opex', 1 - swing) },
  ]
  const disc: TornadoBar = { key: 'rate', label: 'نرخ تنزیل (±۲ واحد)', low: feasibility(capex, spend, { ...f, discountPct: f.discountPct + 2 }).npv, high: feasibility(capex, spend, { ...f, discountPct: Math.max(0, f.discountPct - 2) }).npv }
  return [...bars, disc].sort((a, b) => Math.abs(b.high - b.low) - Math.abs(a.high - a.low))
}
