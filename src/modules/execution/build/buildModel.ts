import type { DeviationDriver } from '../lib/progress'

/** The picture's valley is crossed by forty spans: one is 2.5% of the project's weighted progress. */
export const SPANS = 40
const fa = (n: number, d = 0) => n.toLocaleString('fa-IR', { maximumFractionDigits: d })

/** Spans standing and spans the plan wants by today. Work that was begun shows as one; the last one only stands at the end. */
export function spansOf(approved: number, planned: number | null): { solid: number; planned: number } {
  const n = (x: number) => (x <= 0 ? 0 : x >= 1 - 1e-9 ? SPANS : Math.min(SPANS - 1, Math.max(1, Math.round(x * SPANS))))
  return { solid: n(approved), planned: planned == null ? 0 : n(planned) }
}
/** where a share of the work lies across the picture (0 = its left edge): the pipe runs from the camp at the right to the finish */
export const START = .8377, END = .1693
export const alongX = (p: number) => START - Math.max(0, Math.min(1, p)) * (START - END)

/** Labels that want to stand under their own points, pushed apart just enough: given from right to left, each at least `sep` from the next. */
export function spread(xs: number[], sep: number, lo: number, hi: number): number[] {
  const out = [...xs]
  for (let i = 0; i < out.length; i++) out[i] = Math.min(out[i], i ? out[i - 1] - sep : hi)
  for (let i = out.length - 1; i >= 0; i--) out[i] = Math.max(out[i], i === out.length - 1 ? lo : out[i + 1] + sep)
  return out
}

export interface Finish { date: string | null; /** some work has no forecast yet: the date is the earliest possible */ atLeast: boolean; slip: number | null; weekGain: number | null }
/** The sentence over the picture, by a fixed rule: how far the approved work is from the plan, then when it ends. */
export function headline(a: { approved: number; planned: number | null; finish: Finish | null; started: boolean }): { before: string; strong: string; rest: string; second: string } {
  const f = a.finish, end = !f?.date || f.slip == null ? '' : f.slip > 0 ? `پایان، ${f.atLeast ? 'دست‌کم ' : ''}${fa(f.slip)} روز دیرتر` : f.atLeast ? '' : f.slip < 0 ? `پایان، ${fa(-f.slip)} روز زودتر` : 'پایان، سر موعد'
  if (!a.started) return { before: 'مقدارهای پیمان ', strong: 'هنوز تعریف نشده', rest: ' است', second: '' }
  if (a.approved >= 1 - 1e-9) return { before: 'کار ', strong: 'تمام شده', rest: ' است', second: '' }
  if (a.planned == null) return { before: '', strong: `${fa(a.approved * 100, 1)}٪ کار`, rest: ' تأیید شده؛ برنامه‌ای ثبت نشده است', second: end }
  const gap = Math.round((a.planned - a.approved) * 1000) / 10
  if (gap >= 1) return { before: 'کار، ', strong: `${fa(gap, 1)} واحد عقب‌تر`, rest: ' از برنامه', second: end }
  if (gap <= -1) return { before: 'کار، ', strong: `${fa(-gap, 1)} واحد جلوتر`, rest: ' از برنامه', second: end }
  return { before: 'کار، ', strong: 'هم‌پای برنامه', rest: ' است', second: end }
}

export interface Pace { /** share of the project a week */ need: number | null; crews: number | null; recent: number | null; over: boolean }
/** What a week must bring to finish on the planned day, beside what the crews can and what the last four weeks brought. */
export function pace(a: { approved: number; plannedFinish: string | null; today: string; weekGain: number | null; recentPerDay: number | null }): Pace {
  const days = a.plannedFinish ? Math.round((Date.parse(a.plannedFinish) - Date.parse(a.today)) / 86400000) : null
  return { need: days != null && days > 0 && a.approved < 1 ? (1 - a.approved) / (days / 7) : null, crews: a.weekGain, recent: (a.recentPerDay ?? 0) * 7, over: days != null && days <= 0 && a.approved < 1 }
}

/** the activities behind the gap, with their share of it */
export function behind(drivers: DeviationDriver[]): { list: (DeviationDriver & { share: number })[]; total: number } {
  const xs = drivers.filter((d) => d.points > .0005), total = xs.reduce((s, d) => s + d.points, 0)
  return { list: xs.map((d) => ({ ...d, share: total > 0 ? d.points / total : 0 })), total }
}
