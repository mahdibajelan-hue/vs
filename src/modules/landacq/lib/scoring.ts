import type { CriticalityLevel, Parcel } from '../types'
import { isReleased, isStarted, stageProgress } from './workflow'
import { legalClocks, stayActive } from './legal'
import { faNum } from './fa'

export interface Factor {
  key: string
  label: string
  points: number
}
export interface Criticality {
  score: number
  level: CriticalityLevel
  factors: Factor[]
  /** Released land no longer carries land risk. */
  resolved: boolean
}

export const LEVEL_THRESHOLDS: { level: CriticalityLevel; min: number }[] = [
  { level: 'critical', min: 75 },
  { level: 'high', min: 50 },
  { level: 'medium', min: 25 },
  { level: 'low', min: 0 },
]
export const levelOf = (score: number): CriticalityLevel => LEVEL_THRESHOLDS.find((t) => score >= t.min)!.level

export const ownerCountOf = (p: Pick<Parcel, 'ownerCountEst' | 'owners'>): number => Math.max(p.ownerCountEst, p.owners.length)

const OWNERSHIP_POINTS = { unknown: 20, natural_resources: 14, governmental: 10, exempt: 8, private: 0 } as const
const LAND_TYPE_POINTS: Record<string, number> = { agricultural: 6, garden: 6, forest: 10, riverbed: 8, urban: 10, industrial: 10, road_rail: 8 }
const FLAG_POINTS = { sensitive_area: 10, has_facilities: 8, past_dispute: 12, high_value: 8, critical_for_execution: 14 } as const
const FLAG_LABEL = { sensitive_area: 'منطقهٔ حساس', has_facilities: 'تأسیسات یا نهاد خاص', past_dispute: 'سابقهٔ اختلاف', high_value: 'ارزش بالای زمین', critical_for_execution: 'حیاتی برای اجرا' } as const

/**
 * Land Criticality Score 0..100 — transparent, additive, and explainable (every point has a named factor).
 * The score of land that is already being acquired shrinks with workflow progress (up to −40%), because the
 * uncertainty is being retired; released land scores 0.
 */
/**
 * Article 9: land taken into possession is free for the works, but if the owners are not paid within the legal 3 months they can ask the
 * court to stop the works. So released Art. 9 land whose payment clock is due soon or already missed still carries a live risk.
 */
export function art9PaymentRisk(p: Parcel, today: string | undefined): 'overdue' | 'due_soon' | null {
  if (!today || p.acquisitionRoute !== 'art9') return null
  const c = legalClocks(p, today).find((x) => x.key === 'art9_payment')
  return c?.status === 'overdue' ? 'overdue' : c?.status === 'due_soon' ? 'due_soon' : null
}

/**
 * Has anybody looked at this land yet? A parcel cut from the route by length alone has no owner, no type and no step: its low score
 * means «nothing is known», not «nothing to worry about».
 */
export const isAssessed = (p: Parcel): boolean => p.ownershipClass !== 'unknown' || p.landType !== 'unknown' || p.owners.length > 0 || isStarted(p)

/** Land whose acquisition should already have begun is at least of high importance, however little is known about it. */
export const LATE_START_POINTS = 35
export function withLateStart(c: Criticality, late: boolean): Criticality {
  if (!late || c.resolved) return c
  const score = Math.min(100, Math.max(c.score + LATE_START_POINTS, 50))
  return { ...c, score, level: levelOf(score), factors: [{ key: 'late_start', label: 'زمان شروع تحصیل گذشته و هنوز شروع نشده', points: score - c.score }, ...c.factors] }
}

export function criticality(p: Parcel, today?: string): Criticality {
  // An owner's court stay of the works (Article 9 note) is a live construction stopper even though possession was taken.
  if (stayActive(p)) return { score: 90, level: 'critical', factors: [{ key: 'stay', label: 'عملیات اجرایی به دستور دادگاه متوقف است (تبصرهٔ ماده ۹)', points: 90 }], resolved: false }
  if (isReleased(p)) {
    const pay = art9PaymentRisk(p, today)
    if (pay === 'overdue') return { score: 80, level: 'critical', factors: [{ key: 'art9_unpaid', label: 'مهلت سه‌ماههٔ پرداخت پس از تصرف (ماده ۹) گذشته؛ مالک می‌تواند توقف عملیات بگیرد', points: 80 }], resolved: false }
    if (pay === 'due_soon') return { score: 55, level: 'high', factors: [{ key: 'art9_unpaid', label: 'مهلت پرداخت پس از تصرف (ماده ۹) نزدیک است', points: 55 }], resolved: false }
    return { score: 0, level: 'low', factors: [], resolved: true }
  }
  const f: Factor[] = []
  const add = (key: string, label: string, points: number) => points > 0 && f.push({ key, label, points })

  add('ownership', p.ownershipClass === 'unknown' ? 'مالکیت نامشخص' : p.ownershipClass === 'natural_resources' ? 'منابع طبیعی / ملی' : p.ownershipClass === 'governmental' ? 'اراضی دولتی / سازمانی' : p.ownershipClass === 'exempt' ? 'مستثنیات' : '', OWNERSHIP_POINTS[p.ownershipClass])
  const n = ownerCountOf(p)
  add('owners', `تعدد مالکین (${faNum(n)} نفر)`, n <= 1 ? 0 : n <= 3 ? 6 : n <= 7 ? 12 : n <= 15 ? 18 : 22)
  if (p.ownershipClass === 'private' && !p.ownerKnown) add('owner_unknown', 'مالک هنوز شناسایی نشده', 10)
  add('dispute', `احتمال اختلاف (${faNum(p.disputeProbability)}٪)`, Math.round(p.disputeProbability * 0.22))
  add('complexity', `پیچیدگی ${faNum(p.complexity)} از ۵`, (p.complexity - 1) * 3)
  add('land_type', 'نوع / کاربری حساس زمین', LAND_TYPE_POINTS[p.landType] ?? 0)
  for (const k of Object.keys(FLAG_POINTS) as (keyof typeof FLAG_POINTS)[]) if (p.flags[k]) add(k, FLAG_LABEL[k], FLAG_POINTS[k])
  if (p.custodian.trim()) add('custodian', 'دخالت دستگاه متولی', 4)

  const raw = f.reduce((s, x) => s + x.points, 0)
  const discount = 1 - 0.4 * stageProgress(p)
  const score = Math.max(0, Math.min(100, Math.round(raw * discount)))
  f.sort((a, b) => b.points - a.points)
  return { score, level: levelOf(score), factors: f, resolved: false }
}
