import { FORM_BY_KEY, type MetricDef } from './formCatalog'
import { linksOf, sameGroup } from './formLinks'
import type { Coverage, CounterRow } from './linkCoverage'
import type { Activity, FormMap } from '../types'

/**
 * Proposals for the links between the site minutes and the price-list rows, by fixed rules on the words, the unit, the wall
 * thickness and the contract quantity of the project's own rows. Nothing is linked by itself: a person sees the row, the
 * factor and why, and accepts it.
 */
export interface LinkSuggestion {
  key: string; formKey: string; metricKey: string; groupValue: string; activity: Activity; factor: number
  /** what the counters hold that would be carried by this link, in the counter's unit */ amount: number; metric: MetricDef
  why: string
  /** the work is linked already, but to a row whose thickness it exceeds: shown apart, never accepted with the rest */ moves?: Activity
}
type Act = Pick<Activity, 'title' | 'unit' | 'baseQty'>
const fa = (n: number, d = 2) => n.toLocaleString('fa-IR', { maximumFractionDigits: d })
/** one spelling for the letters, digits and spaces a price list writes in several ways */
export const plain = (t: string) => t.replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776)).replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632)).replace(/ي|ى/g, 'ی').replace(/ك/g, 'ک').replace(/ھ|ہ/g, 'ه').replace(/٫/g, '.').replace(/[\u200c\u200f\u200e\s]+/g, ' ').trim()
const isM3 = (u: string) => /متر ?مکعب|m3|m³/i.test(plain(u)), isM = (u: string) => /^(متر( طول)?|m)$/i.test(plain(u)), isJoint = (u: string) => /سر ?جوش|joint/i.test(plain(u))
/** the wall a welding row pays up to, in inches; 0.500 is also written 0/500 */
export const maxWall = (title: string): number | null => { const m = /ضخامت(?: جدار)?(?: تا)? ?(\d)[./](\d{2,4})/.exec(plain(title)); return m ? Number(`${m[1]}.${m[2]}`) : null }

const RULE: Record<string, { is: RegExp; not?: RegExp; unit: (u: string) => boolean; /** the row is paid by volume, the minute counts metres of line */ perMetre?: true }> = {
  'string|length': { is: /ریسه لوله/, unit: isM },
  'welding|joints': { is: /جوشکاری لوله/, unit: isJoint }, 'tie_in|welds': { is: /جوشکاری لوله/, unit: isJoint },
  'rt_report|accepted': { is: /پرتونگاری/, unit: isJoint },
  'lowering|lowM': { is: /قرار ?دادن آن در کانال|لوله ?گذاری در کانال|پایین گذاری لوله/, unit: isM },
  'rock_shield|length': { is: /rock ?shield|محافظ عایق/i, unit: isM },
  'sand|length': { is: /سرند کردن.*(کانال|لوله)/, unit: isM3, perMetre: true },
  'backfill|backfill': { is: /پر ?کردن کانال/, unit: isM3, perMetre: true },
  'trench|soil': { is: /حفاری کانال در زمین غیر ?سنگی.*مکانیکی/, not: /با دست/, unit: isM3 }, 'trench|rock': { is: /حفاری کانال در زمین سنگی.*(مکانیکی|هیدرولیکی)/, not: /با دست|کمپرسور/, unit: isM3 },
}
/** among the rows that fit, the one with the largest contract quantity: the project's own line, not its branches */
const best = <T extends Act>(xs: T[]): T | undefined => [...xs].sort((a, b) => (b.baseQty ?? 0) - (a.baseQty ?? 0))[0]
const fits = (acts: Activity[], id: string) => { const r = RULE[id]; return r ? acts.filter((a) => a.active && a.approval === 'approved' && r.unit(a.unit) && r.is.test(plain(a.title)) && !r.not?.test(plain(a.title)) && !/^اضافه ?بها/.test(plain(a.title))) : [] }

export function suggestLinks(cov: Coverage, activities: Activity[], maps: FormMap[]): LinkSuggestion[] {
  const out: LinkSuggestion[] = []
  const line = best(fits(activities, 'lowering|lowM')) ?? best(fits(activities, 'string|length')), length = line?.baseQty ?? 0
  const row = (k: string): CounterRow | undefined => { const [f, m] = k.split('|'); return cov.rows.find((r) => r.form.key === f && r.metric.key === m) }
  for (const id of Object.keys(RULE)) {
    const r = row(id); if (!r || !r.main || !FORM_BY_KEY[r.form.key]) continue
    const xs = fits(activities, id), rule = RULE[id]; if (!xs.length) continue
    const add = (groupValue: string, a: Activity, amount: number, factor: number, why: string, moves?: Activity) => out.push({ key: `${id}|${groupValue}|${a.id}`, formKey: r.form.key, metricKey: r.metric.key, groupValue, activity: a, factor, amount, metric: r.metric, why, moves })
    if (isJoint(xs[0].unit) && r.metric.groupBy === 'thkIn' && xs.some((a) => maxWall(a.title) != null)) {
      // welding is paid by wall thickness: every thickness belongs to the first row that reaches it
      const top = best(xs)!, size = /قطر (\d+)/.exec(plain(top.title))?.[1], steps = xs.filter((a) => !size || new RegExp(`قطر ${size}(?!\\d)`).test(plain(a.title))).map((a) => ({ a, t: maxWall(a.title) ?? 0 })).sort((x, y) => x.t - y.t || (y.a.baseQty ?? 0) - (x.a.baseQty ?? 0))
      const rowFor = (g: string) => steps.find((s) => s.t >= Number(g.replace('٫', '.')) - 1e-6)
      const plan = r.groups.map((g) => ({ g, to: rowFor(g.group) })), open = plan.filter((p) => p.to && !linksOf(maps, r.form.key, r.metric.key, p.g.group).length)
      const whole = open.length > 0 && open.length === plan.length && open.every((p) => p.to!.a.id === open[0].to!.a.id)
      if (whole) add('', open[0].to!.a, open.reduce((n, p) => n + p.g.approved + p.g.pending, 0), 1, `ضخامت‌های ثبت‌شده تا ${fa(open[0].to!.t, 3)} اینچ در همین ردیف‌اند.`)
      else for (const p of open) add(p.g.group, p.to!.a, p.g.approved + p.g.pending, 1, `ضخامت ${fa(Number(p.g.group), 3)} اینچ در ردیف «تا ${fa(p.to!.t, 3)}» است.`)
      for (const p of plan) for (const l of linksOf(maps, r.form.key, r.metric.key, p.g.group)) {
        const now = steps.find((s) => s.a.id === l.activityId)
        if (p.to && now && now.t && Number(p.g.group) > now.t + 1e-6 && !(l.groupValue && sameGroup(l.groupValue, p.g.group))) add(p.g.group, p.to.a, p.g.approved + p.g.pending, 1, `ضخامت ${fa(Number(p.g.group), 3)} اینچ از سقف ردیف فعلی (${fa(now.t, 3)}) بیشتر است.`, now.a)
      }
      continue
    }
    if (r.loose <= 0 || r.links.length) continue
    const a = best(xs)!
    // the same work seen through another counter of this minute (films / accepted joints) feeds the row already: a second link would pay it twice
    if (maps.some((m) => m.formKey === r.form.key && m.activityId === a.id)) continue
    if (rule.perMetre) {
      if (!(length > 0) || !(a.baseQty && a.baseQty > 0) || !line) continue // no way to turn metres into volume: the person writes the factor
      const factor = Math.round((a.baseQty / length) * 1000) / 1000
      add('', a, r.loose, factor, `صورتجلسه متر خط را می‌شمارد و ردیف، مترمکعب است: ${fa(a.baseQty, 0)} مترمکعب پیمان ÷ ${fa(length, 0)} متر خط = ${fa(factor, 3)}. اگر مقطع اجرایی فرق دارد، ضریب را اصلاح کنید.`)
    } else add('', a, r.loose, 1, r.form.key === 'lowering' && /عایق/.test(plain(a.title)) ? 'این ردیف، پوشش سرجوش و خواباندن لوله را با هم پرداخت می‌کند؛ پوشش سرجوش اتصال جدا نمی‌خواهد.' : 'شرح و واحد ردیف با این صورتجلسه یکی است.')
  }
  return out
}
