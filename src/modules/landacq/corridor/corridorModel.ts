import type { Activity, Crossing, LandType, Parcel } from '../types'
import type { CrossingState } from '../lib/facilities'
import type { Analysis } from '../lib/kpis'
import { addDays, diffDays } from '../lib/dates'
import { faNum, fmtDate } from '../lib/fa'
import { frontKm } from '../lib/schedule'
import { STAGE_LABEL } from '../lib/labels'
import { currentStage, orderOf, stageOf } from '../lib/workflow'

/** How a piece of land stands towards the contractor: the five colours of the page. */
export type Standing = 'free' | 'unpaid' | 'time' | 'late' | 'stuck'
export const STANDING_LABEL: Record<Standing, string> = {
  free: 'آزاد و قابل کار', unpaid: 'آزاد، پول مالک پرداخت نشده', time: 'هنوز وقت دارد', late: 'دیرتر از پیمانکار آزاد می‌شود', stuck: 'گره خورده',
}
/** Same rule as the work fronts (lib/plan readinessOf), told from the land's side: only the free land whose owner waits for money is named apart. */
export function standingOf(a: Analysis): Standing {
  if (a.released) return a.payRisk ? 'unpaid' : 'free'
  if (a.stay || a.crit.level === 'critical' || a.early.state === 'action_required') return 'stuck'
  return a.early.state === 'delay_expected' ? 'late' : 'time'
}

/** The picture drawn for each kind of land. */
export type Ground = 'farm' | 'garden' | 'forest' | 'range' | 'desert' | 'town' | 'river'
export const GROUND: Record<LandType, Ground> = {
  agricultural: 'farm', garden: 'garden', forest: 'forest', rangeland: 'range', desert: 'desert', urban: 'town', industrial: 'town', riverbed: 'river', road_rail: 'desert', other: 'desert', unknown: 'range',
}

/** The activity's Persian name, whether it was typed as «Clearing» or as «پاک‌سازی مسیر (Clearing)». */
const ACT_FA: Record<string, string> = { clearing: 'پاک‌سازی مسیر', grading: 'تسطیح', stringing: 'ریسه‌کردن لوله', welding: 'جوشکاری', lowering: 'لوله‌گذاری', backfilling: 'خاک‌ریزی', reinstatement: 'بازسازی مسیر' }
export const activityName = (a: Pick<Activity, 'name'>): string => ACT_FA[a.name.trim().toLowerCase()] ?? a.name.replace(/\s*\([^)]*\)\s*$/, '')

/** How far the land is free without a break, from the start of the route; a stretch with no parcel counts as not free. */
export function freeUntil(rows: Analysis[], startKm: number, alsoFree: ReadonlySet<string> = new Set()): number {
  let at = startKm
  for (const a of [...rows].sort((x, y) => x.parcel.kmStart - y.parcel.kmStart)) {
    if (a.parcel.kmStart > at + 0.01) break
    if (!a.released && !alsoFree.has(a.parcel.id)) break
    at = Math.max(at, a.parcel.kmEnd)
  }
  return at
}

/** The first activity of the programme and where it should stand today (null before it starts or after it ends). */
export function leader(activities: Activity[], today: string): { activity: Activity; km: number | null } | null {
  const a = [...activities].sort((x, y) => x.startDate.localeCompare(y.startDate) || x.sequence - y.sequence)[0]
  return a ? { activity: a, km: frontKm(a, today) } : null
}

const km = (n: number) => faNum(+n.toFixed(1))
export interface Said { before: string; strong: string; after: string; detail: string }
export function headline(o: { rows: Analysis[]; startKm: number; endKm: number; activities: Activity[]; crossings: { c: Crossing; st: CrossingState }[]; today: string }): Said {
  const { rows, startKm, endKm } = o
  if (!rows.length) return { before: '', strong: 'مسیر', after: ' هنوز به قطعه تقسیم نشده است', detail: 'از بخش «قطعه‌ها» مسیر را به قطعه تقسیم کنید تا وضعیت هر زمین اینجا دیده شود.' }
  const until = freeUntil(rows, startKm), freeKm = rows.filter((r) => r.released).reduce((n, r) => n + r.length, 0), total = `${km(freeKm)} کیلومتر از ${km(endKm - startKm)} کیلومتر آزاد شده.`
  if (until >= endKm - 0.01) {
    const unpaid = rows.filter((r) => r.payRisk).length
    return { before: '', strong: 'همهٔ زمین‌های مسیر', after: ' آزاد است', detail: unpaid ? `پول مالکان ${faNum(unpaid)} زمین هنوز پرداخت نشده است.` : total }
  }
  const l = leader(o.activities, o.today), where = l?.km != null && l.km > startKm ? `طبق برنامه، ${activityName(l.activity)} باید امروز در کیلومتر ${km(l.km)} باشد` : l && o.today < l.activity.startDate ? `${activityName(l.activity)} ${fmtDate(l.activity.startDate)} شروع می‌شود` : ''
  const blocked = o.crossings.filter((x) => x.c.km < until && x.st.status === 'critical').length
  const detail = blocked ? `${total} در بازهٔ آزاد، ${faNum(blocked)} عبور هنوز مجوز ندارد.` : total
  if (until <= startKm + 0.01) return freeKm > 0
    ? { before: 'اولین زمین مسیر ', strong: 'هنوز آزاد نشده', after: where && `؛ ${where}`, detail }
    : { before: '', strong: 'هیچ زمینی', after: ` هنوز آزاد نشده${where && `؛ ${where}`}`, detail }
  return { before: 'زمین تا ', strong: `کیلومتر ${km(until)}`, after: ` آزاد است${where && `؛ ${where}`}`, detail }
}

/** One thing to do today. Everything the module knows about a piece of land is said once, under its most pressing reason. */
export interface Todo { key: string; parcelId?: string; crossingId?: string; title: string; note: string; label: string }
const codes = (L: Analysis[]) => (L.length <= 3 ? L.map((a) => a.parcel.code).join('، ') : `${L.slice(0, 2).map((a) => a.parcel.code).join('، ')} و ${faNum(L.length - 2)} زمین دیگر`)
export function todos(o: { rows: Analysis[]; crossings: { c: Crossing; st: CrossingState }[]; startKm: number; today: string }): Todo[] {
  const out: Todo[] = [], used = new Set<string>(), take = (f: (a: Analysis) => boolean) => { const L = o.rows.filter((a) => !used.has(a.parcel.id) && f(a)); L.forEach((a) => used.add(a.parcel.id)); return L }
  const paid = take((a) => a.paidClosed)
  if (paid.length) {
    const now = freeUntil(o.rows, o.startKm), then = freeUntil(o.rows, o.startKm, new Set(paid.map((a) => a.parcel.id)))
    out.push({ key: 'paid', parcelId: paid[0].parcel.id, title: paid.length > 1 ? `${faNum(paid.length)} زمین پولشان پرداخت شده ولی هنوز بسته‌اند` : `پول ${paid[0].parcel.code} پرداخت شده ولی هنوز بسته است`, note: `${codes(paid)}: مرحلهٔ پرداخت ثبت نشده.${then > now + 0.01 ? ` با ثبت آن، زمین تا کیلومتر ${km(then)} آزاد می‌شود.` : ''}`, label: 'باز کردن پرونده' })
  }
  for (const a of take((x) => x.stay)) { const c = a.clocks.find((x) => x.key === 'art9_payment' && x.status === 'overdue'); out.push({ key: `stay:${a.parcel.id}`, parcelId: a.parcel.id, title: `پرداخت به مالک ${a.parcel.code}، تا توقف دادگاه برداشته شود`, note: `${c ? `${faNum(-c.daysLeft)} روز از مهلت قانونی گذشته و ` : ''}کار از ${fmtDate(a.parcel.legal.stayOrderDate)} متوقف است.`, label: 'باز کردن پرونده' }) }
  for (const a of take((x) => x.released && !!x.payRisk)) { const c = a.clocks.find((x) => x.key === 'art9_payment'); out.push({ key: `pay:${a.parcel.id}`, parcelId: a.parcel.id, title: `پرداخت به مالک ${a.parcel.code}، پیش از شکایت`, note: !c ? 'تصرف شده و پول مالک پرداخت نشده است.' : c.daysLeft < 0 ? `تصرف شده و ${faNum(-c.daysLeft)} روز از مهلت پرداخت گذشته است.` : `تصرف شده و ${faNum(c.daysLeft)} روز تا پایان مهلت پرداخت مانده است.`, label: 'باز کردن پرونده' }) }
  for (const a of take((x) => x.parcel.priceException?.status === 'requested')) out.push({ key: `price:${a.parcel.id}`, parcelId: a.parcel.id, title: `تصمیم دربارهٔ قیمت ${a.parcel.code}`, note: `درخواست قیمت از ${fmtDate(a.parcel.priceException!.requestedAt.slice(0, 10))} منتظر است${a.early.delayDays ? `؛ زمین ${faNum(a.early.delayDays)} روز دیر آزاد می‌شود` : ''}.`, label: 'دیدن درخواست' })
  const start = take((x) => x.early.state === 'action_required').sort((a, b) => (a.early.startBy ?? '').localeCompare(b.early.startBy ?? ''))
  if (start.length > 2) out.push({ key: 'start', parcelId: start[0].parcel.id, title: `شروع تحصیل ${faNum(start.length)} زمین`, note: `زمان شروعشان گذشته و هنوز شروع نشده؛ قدیمی‌ترین ${start[0].parcel.code} از ${fmtDate(start[0].early.startBy)}.`, label: 'باز کردن اولین' })
  else for (const a of start) out.push({ key: `start:${a.parcel.id}`, parcelId: a.parcel.id, title: a.parcel.ownershipClass === 'unknown' ? `پیدا کردن مالک ${a.parcel.code}` : `شروع تحصیل ${a.parcel.code}`, note: `باید از ${fmtDate(a.early.startBy)} شروع می‌شد${a.parcel.owners.length ? '' : ' و هنوز مالکی ثبت نشده'}.`, label: 'باز کردن پرونده' })
  const cross = o.crossings.filter((x) => x.st.status === 'critical').sort((a, b) => a.c.km - b.c.km)
  if (cross.length) out.push({ key: 'cross', crossingId: cross[0].c.id, title: cross.length > 1 ? `پیگیری مجوز ${faNum(cross.length)} عبور` : `پیگیری مجوز ${cross[0].c.name || cross[0].c.code}`, note: `${cross.length > 1 ? `نزدیک‌ترین: ${cross[0].c.name || cross[0].c.code}، ` : ''}کیلومتر ${km(cross[0].c.km)}.`, label: 'دیدن عبور' })
  const late = take((x) => x.early.state === 'delay_expected').sort((a, b) => (a.early.needBy ?? '').localeCompare(b.early.needBy ?? ''))
  if (late.length) { const a = late[0], s = currentStage(a.parcel); out.push({ key: 'late', parcelId: a.parcel.id, title: `جلو انداختن ${late.length > 1 ? `${faNum(late.length)} زمینِ دیرتر از پیمانکار` : a.parcel.code}`, note: `اولین: ${a.parcel.code}، ${faNum(a.early.delayDays)} روز دیر${s ? `؛ نوبت «${STAGE_LABEL[s.key]}»` : ''}.`, label: 'باز کردن اولین' }) }
  return out
}

/** The few names written over the picture, in the order of their weight, never two in the same place. */
export interface Pin { key: string; parcelId: string; at: number; text: string; bad: boolean; below: boolean }
export function pins(rows: Analysis[], startKm: number, total: number, max = 4): Pin[] {
  const c: Omit<Pin, 'below'>[] = [], add = (L: Analysis[], key: string, bad: boolean, text: (a: Analysis) => string) => { for (const a of L) if (!c.some((x) => x.parcelId === a.parcel.id)) c.push({ key: key + a.parcel.id, parcelId: a.parcel.id, at: (a.parcel.kmStart + a.parcel.kmEnd) / 2, text: text(a), bad }) }
  add(rows.filter((a) => a.stay), 's', true, () => 'دادگاه کار را متوقف کرده')
  add(rows.filter((a) => a.released && a.payRisk === 'overdue'), 'p', true, () => 'مهلت پرداخت به مالک گذشته')
  add(rows.filter((a) => a.parcel.priceException?.status === 'requested'), 'x', false, () => 'منتظر تأیید قیمت')
  const nobody = rows.filter((a) => !a.released && a.parcel.ownershipClass === 'unknown')
  add(nobody.length > 3 ? [] : nobody, 'u', true, () => 'مالک معلوم نیست')
  const out: Pin[] = []
  for (const x of c) {
    if (out.length >= max) break
    const u = (x.at - startKm) / total, near = (below: boolean) => out.some((q) => q.below === below && Math.abs((q.at - startKm) / total - u) < 0.17)
    // the right half of the sky belongs to the headline; below the band there is room everywhere but over the last kilometres
    const below = u < 0.5 ? !near(true) : near(false)
    if (!near(below) && u > 0.05 && u < 0.95) out.push({ ...x, below })
  }
  return out
}

/** The steps that matter in the parcel's own route. Article 9 land in possession waits only for the owner's money. */
export function stepsOf(p: Parcel, released: boolean) {
  const keys = p.acquisitionRoute === 'art9' && (released || stageOf(p, 'art9_possession')?.status === 'done') ? (['art9_necessity', 'art9_minutes', 'art9_possession', 'payment'] as const) : orderOf(p)
  const L = keys.map((k) => stageOf(p, k)).filter((s) => !!s && s.status !== 'skipped') as NonNullable<ReturnType<typeof stageOf>>[]
  return { steps: L, next: L.findIndex((s) => s.status !== 'done') }
}

/** Why the land stands as it does, in one or two sentences. */
export function reasonOf(a: Analysis, today: string): string {
  const p = a.parcel
  if (a.stay) return `دادگاه از ${fmtDate(p.legal.stayOrderDate)} کار را در این زمین متوقف کرده است. با پرداخت یا تودیع بها، توقف برداشته می‌شود.`
  if (a.paidClosed) return `هر ${faNum(p.owners.length)} مالک تسویه شده‌اند، اما مرحله‌های آخر ثبت نشده؛ برای همین زمین هنوز بسته به شمار می‌آید.`
  if (a.released) { const c = a.clocks.find((x) => x.key === 'art9_payment'); return a.payRisk && c ? `زمین تصرف شده و باز است، ولی ${c.daysLeft < 0 ? `${faNum(-c.daysLeft)} روز از مهلت پرداخت گذشته` : `فقط ${faNum(c.daysLeft)} روز تا پایان مهلت پرداخت مانده`}. مالک می‌تواند از دادگاه توقف کار بگیرد.` : 'این زمین آزاد است و پیمانکار می‌تواند در آن کار کند.' }
  if (p.priceException?.status === 'requested') return `قیمت این زمین بیرون از محدودهٔ متعارف است و منتظر تصمیم مدیر پروژه مانده.${a.early.delayDays ? ` با روند فعلی ${faNum(a.early.delayDays)} روز دیرتر از رسیدن پیمانکار آزاد می‌شود.` : ''}`
  if (a.early.state === 'action_required') return `${a.assessed ? '' : 'هنوز نوع زمین و مالک آن ثبت نشده. '}تحصیل باید از ${fmtDate(a.early.startBy)} شروع می‌شد.`
  if (!a.early.needBy) return 'هیچ فعالیتی از برنامهٔ پیمانکار به این زمین نمی‌رسد.'
  return a.early.delayDays ? `با روند فعلی ${fmtDate(a.early.projectedRelease)} آزاد می‌شود؛ ${faNum(a.early.delayDays)} روز دیرتر از رسیدن پیمانکار.` : `پیمانکار ${fmtDate(a.early.needBy)} به اینجا می‌رسد${a.early.needBy < today ? ' (گذشته)' : ''} و با روند فعلی زمین به‌موقع آزاد می‌شود.`
}

/** The time–distance drawing: its span of days and five dates to write beside it. */
export function marchSpan(rows: Analysis[], act: Activity | null, today: string) {
  const d = [today, ...rows.flatMap((a) => (a.released || a.stay ? [] : [a.early.projectedRelease])), ...(act ? [act.startDate, act.endDate] : [])].sort()
  const t0 = addDays(d[0], -8), t1 = addDays(d[d.length - 1], 20), span = Math.max(30, diffDays(t1, t0))
  return { t0, span, ticks: Array.from({ length: 5 }, (_, i) => addDays(t0, (span * (i + 0.6)) / 5.4)) }
}
