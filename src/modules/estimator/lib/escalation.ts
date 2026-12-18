import type { EstLifecycleInputs, EstSectionResult } from '../types'

/* ---------------------------------------------------------------------------
 * Phased price escalation — method after the cwicr-escalation skill.
 *
 * Each section's cost is split into material, equipment, labour and services; each category has
 * its own yearly rate; and every euro is escalated from today to the month it is actually spent
 * (engineering during basic design, everything else along the execution S-curve), compounding
 * monthly. Contingency is escalated at the blended rate of the base, the usual AACE practice.
 * ------------------------------------------------------------------------- */

export type EscCategory = 'material' | 'equipment' | 'labor' | 'services'
export type EscRates = Record<EscCategory, number>

export const DEFAULT_ESC_RATES: EscRates = { material: 0.045, equipment: 0.04, labor: 0.06, services: 0.05 }
export const ESC_LABEL: Record<EscCategory, string> = { material: 'مصالح و لوله', equipment: 'تجهیزات و ماشین‌آلات', labor: 'نیروی کار و اجرا', services: 'خدمات مهندسی و مدیریت' }
export const ESC_ORDER: EscCategory[] = ['material', 'equipment', 'labor', 'services']

/** share of each section's cost by category (sums to 1) */
export const CATEGORY_SPLIT: Record<string, EscRates> = {
  onshore: { material: 0.45, equipment: 0.1, labor: 0.4, services: 0.05 },
  offshore: { material: 0.35, equipment: 0.35, labor: 0.25, services: 0.05 },
  coating: { material: 0.6, equipment: 0.05, labor: 0.35, services: 0 },
  compressor: { material: 0.15, equipment: 0.65, labor: 0.2, services: 0 },
  launcher: { material: 0.25, equipment: 0.55, labor: 0.2, services: 0 },
  receiver: { material: 0.25, equipment: 0.55, labor: 0.2, services: 0 },
  blockValve: { material: 0.25, equipment: 0.55, labor: 0.2, services: 0 },
  tieIn: { material: 0.25, equipment: 0.55, labor: 0.2, services: 0 },
  telecom: { material: 0.1, equipment: 0.6, labor: 0.2, services: 0.1 },
}
const FALLBACK: EscRates = { material: 0.35, equipment: 0.3, labor: 0.3, services: 0.05 }

function sCurve(n: number) {
  if (n <= 0) return []
  const raw = Array.from({ length: n }, (_, i) => 1 - Math.cos(((i + 0.5) / n) * Math.PI))
  const s = raw.reduce((a, b) => a + b, 0)
  return raw.map((w) => w / s)
}

/** average escalation (fraction) of money spent along `weights`, starting `startMonth` months from today */
export function windowFactor(rate: number, startMonth: number, weights: number[]) {
  if (!weights.length) return Math.pow(1 + rate, startMonth / 12) - 1
  return weights.reduce((acc, w, i) => acc + w * (Math.pow(1 + rate, (startMonth + i + 0.5) / 12) - 1), 0)
}

export interface EscLine { key: EscCategory | 'contingency'; label: string; rate: number; baseUsd: number; escUsd: number }
export interface EscResult { total: number; lines: EscLine[]; midMonth: number; blendedPct: number }

export function phasedEscalation(args: {
  sections: EstSectionResult[]
  eng: number
  pm: number
  ins: number
  contingency: number
  lifecycle: EstLifecycleInputs
  rates?: Partial<EscRates>
}): EscResult {
  const rates: EscRates = { ...DEFAULT_ESC_RATES, ...(args.rates ?? {}) }
  const L = args.lifecycle
  const designStart = L.consultantSelectionMonths
  const execStart = L.consultantSelectionMonths + L.basicDesignMonths + L.epcContractorSelectionMonths
  const designW = sCurve(L.basicDesignMonths)
  const execW = sCurve(L.executionMonths)

  const pool: EscRates = { material: 0, equipment: 0, labor: 0, services: 0 }
  for (const s of args.sections) {
    const split = CATEGORY_SPLIT[s.key] ?? FALLBACK
    for (const c of ESC_ORDER) pool[c] += s.totalUsd * split[c]
  }
  const execServices = pool.services + args.pm + args.ins

  const lines: EscLine[] = ESC_ORDER.map((c) => {
    if (c === 'services') {
      const esc = execServices * windowFactor(rates.services, execStart, execW) + args.eng * windowFactor(rates.services, designStart, designW)
      return { key: c, label: ESC_LABEL[c], rate: rates[c], baseUsd: execServices + args.eng, escUsd: esc }
    }
    return { key: c, label: ESC_LABEL[c], rate: rates[c], baseUsd: pool[c], escUsd: pool[c] * windowFactor(rates[c], execStart, execW) }
  })
  const baseSum = lines.reduce((a, l) => a + l.baseUsd, 0)
  const escSum = lines.reduce((a, l) => a + l.escUsd, 0)
  const blended = baseSum ? escSum / baseSum : 0
  if (args.contingency > 0) {
    lines.push({ key: 'contingency', label: 'روی ذخیرهٔ پیش‌بینی‌نشده', rate: baseSum ? lines.reduce((a, l) => a + l.rate * l.baseUsd, 0) / baseSum : 0, baseUsd: args.contingency, escUsd: args.contingency * blended })
  }
  const total = lines.reduce((a, l) => a + l.escUsd, 0)
  const midMonth = execStart + L.executionMonths / 2
  return { total, lines, midMonth, blendedPct: blended }
}
