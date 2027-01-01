/** The answers from the library, the modules' own records, the promises, and what a person asked to be kept: the morning, his watches, a page for print, a draft.
 * Each comes only when it is asked for. Nothing is written down here; what may be written waits in `offer` for the person's yes. Pure. */
import { formatJalaliFa } from '../../../lib/jalali'
import type { Found, Reply, Work } from './answer'
import { TOPICS, type Draft } from './asks'
import { dayName, excerpt, type Extra, type Meeting } from './brief'
import { METRICS } from './metrics'
import type { Named, Plan } from './plan'
import { fa, figure, isoIn, lateText, quoted, read, say, nice, type Go, type Line, type Page } from './read'
import { topicSay, type TopicData } from './topics'

export interface Hit { kind: string; ref: string; page: number; project_id: string | null; title: string; piece: string; day: string | null; place: Go; score: number; share: number }
export interface Cover { at: string | null; files: number; text: number; waiting: number }
export interface Promise_ { what: string; who: string; project: string | null; due: string; /** the day first promised, when it was moved */ first: string | null; done: string | null; open: boolean; kind: string; go?: Go }
export interface WatchRow { id: string; project_id: string | null; metric: string; op: 'below' | 'above' | 'silent'; value: number; said: string; useful: number; useless: number }
export type Offer = { kind: 'watch'; row: Omit<WatchRow, 'id' | 'useful' | 'useless'> } | { kind: 'draft'; draft: Draft; projectId: string } | { kind: 'report'; page: Page }
export interface Own { topicData?: TopicData; hits?: Hit[]; cover?: Cover | null; /** the library is not on this server yet */ nolib?: boolean; promises?: Promise_[]; watches?: WatchRow[]; /** the newest site report of each project */ reported?: Record<string, string>; /** parts that could not be read just now */ lost?: string[]; meetings?: Meeting[]; work?: Work[]; found?: Found[] }

const KIND: Record<string, string> = { issue: 'مسئله', lesson: 'درس‌آموخته', risk: 'ریسک', change: 'درخواست تغییر', clause: 'متن قرارداد', letter: 'نامه', resolution: 'مصوبه', topic: 'موضوع جلسه', report: 'گزارش کارگاه', doc: 'مدرک مهندسی', ncr: 'عدم انطباق', capa: 'اقدام اصلاحی', parcel: 'قطعه زمین', crossing: 'تقاطع', order: 'سفارش خرید', shipment: 'محموله', concern: 'نگرانی ذی‌نفعان', talk: 'گفت‌وگو با ذی‌نفعان', finding: 'یافتهٔ بازدید', action: 'اقدام', decision: 'تصمیم', punch: 'پانچ راه‌اندازی', file_letter: 'فایل نامه', file_doc: 'فایل مدرک', file_issue: 'پیوست مسئله' }
const gap = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5)
/** one find as a line: its own words in quotation marks, and where they stand */
export function hitLine(h: Hit, names: Named[], today: string): Line {
  const place = h.place ?? ({ module: 'projectdashboard' } as Go), own = !['resolution', 'topic', 'finding', 'clause'].includes(h.kind)
  return { text: isoIn(h.title), sub: [KIND[h.kind] ?? '', names.find((n) => n.id === h.project_id)?.name ?? '', h.page ? `صفحهٔ ${fa(h.page)}` : '', h.day && h.day <= today ? formatJalaliFa(h.day) : '', h.piece ? `«${excerpt(h.piece, 260)}»` : ''].filter(Boolean).join('، '), go: { ...place, projectId: h.project_id, ...(place.deep && !place.record && own ? { record: h.ref } : {}) } }
}
function reach(c: Cover | null | undefined): string {
  if (!c) return ''
  const none = c.files - c.text - c.waiting
  return [c.at ? `کتابخانه تا ${formatJalaliFa(c.at.slice(0, 10))} به‌روز است` : 'کتابخانه هنوز پر نشده است', c.files ? `متن ${fa(c.text)} فایل از ${fa(c.files)} فایل خوانده شده${c.waiting ? `، ${fa(c.waiting)} فایل در نوبت است` : ''}${none > 0 ? ` و ${fa(none)} فایل متن قابل‌خواندن ندارد (مثل اسکن)` : ''}` : ''].filter(Boolean).join('؛ ') + '.'
}

/** how the promises were kept, and the sentence that says it */
export function kept(rows: Promise_[], today: string): { onTime: Promise_[]; late: Promise_[]; open: Promise_[]; overdue: Promise_[]; moved: Promise_[] } {
  const done = rows.filter((r) => !r.open && r.done), open = rows.filter((r) => r.open)
  return { onTime: done.filter((r) => (r.done as string) <= (r.first ?? r.due)), late: done.filter((r) => (r.done as string) > (r.first ?? r.due)), open, overdue: open.filter((r) => r.due < today), moved: rows.filter((r) => r.first && r.first < r.due) }
}
const OWN = ['topic', 'promises', 'morning', 'watch', 'report', 'draft', 'find', 'unknown']
type M = Own & Pick<Extra, 'shut'> & { today: string; names: Named[]; pages: Page[]; before?: Page[] }

/** is the watched thing so now? null: the figure is not recorded or not open */
export function tripped(w: Pick<WatchRow, 'metric' | 'op' | 'value'>, p: Page, reported: Record<string, string> = {}, today = p.day): { hit: boolean; now: string } | null {
  if (w.op === 'silent') { const d = reported[p.id]; if (!d) return null; const n = gap(d, today); return { hit: n >= w.value, now: n ? `آخرین گزارش کارگاه ${fa(n)} روز پیش است` : 'گزارش کارگاه امروز رسیده است' } }
  const g = METRICS[w.metric] ? read(p, w.metric) : null; if (g?.state !== 'ok') return null
  return { hit: w.op === 'below' ? g.value < w.value : g.value > w.value, now: `اکنون ${say(w.metric, g.value)}` }
}
export const watchText = (w: Pick<WatchRow, 'metric' | 'op' | 'value'>) => (w.op === 'silent' ? `${fa(w.value)} روز گزارشی نیامده باشد` : `${METRICS[w.metric] ? nice(w.metric) : w.metric} ${w.op === 'below' ? 'کمتر' : 'بیشتر'} از ${METRICS[w.metric] && !['gap', 'proc_gap'].includes(w.metric) ? say(w.metric, w.value) : fa(w.value, 2)} باشد`)

/** true when the plan is one of these; `out` is then filled */
export function ownAnswer(plan: Plan, m: M, out: Reply, about: string, shut: (what: string) => Reply): boolean {
  if (!OWN.includes(plan.tool)) return false
  const nameOf = (id: unknown) => m.names.find((n) => n.id === id)?.name ?? '', heads = (head: string, rows: Line[]) => rows.map((l, i) => (i ? l : { ...l, head }))
  if (m.shut) { out.understood = plan.topic ? TOPICS[plan.topic].label : ''; shut(m.shut); return true }
  const hits = m.hits ?? [], lib = (n: number) => hits.slice(0, n).map((h) => hitLine(h, m.names, m.today))

  if (plan.tool === 'find' || plan.tool === 'unknown') {
    const own = new Set((m.found ?? []).map((f) => f.go?.record).filter(Boolean)), old = (m.found ?? []).map((x): Line => ({ text: x.title, sub: [x.kind, x.project].filter(Boolean).join('، '), go: x.go })), rest = hits.filter((h) => !own.has(h.ref)), all = old.length + rest.length, w = plan.words ?? ''
    if (plan.tool === 'unknown' && !w) return false
    out.understood = `${plan.deep ? 'جست‌وجوی عمیق' : 'جست‌وجوی'} «${w}»${plan.projects.length ? ` در ${about}` : ''}`
    // everything that was asked is in it, or only a part of it
    const sure = old.length > 0 || rest.some((h) => h.share > 0.99)
    if (!all) { out.lead = plan.deep ? 'در سابقه‌ها، متن قراردادها و متن فایل‌های خوانده‌شده چیزی با این موضوع پیدا نشد.' : plan.tool === 'unknown' ? 'جواب این پرسش را در داده‌های سامانه پیدا نکردم و حدس هم نمی‌زنم. آن را با نام پروژه و موضوع بنویسید یا جست‌وجوی عمیق را بزنید.' : 'در سابقه‌های ثبت‌شده چیزی با این عبارت پیدا نشد.' }
    else out.lead = `${plan.tool === 'unknown' ? 'برای این پرسش عدد یا گزارش آماده‌ای ندارم؛ ' : ''}${sure ? `${fa(Math.min(all, 12))}${all > 12 ? ' مورد نخست' : ' مورد'} پیدا شد` : 'سابقه‌ای با همهٔ این موضوع پیدا نشد؛ این‌ها بخشی از آن را دارند'}.`
    out.lines = [...old, ...rest.map((h) => hitLine(h, m.names, m.today))].slice(0, 12)
    if (m.nolib) out.notes.push('کتابخانهٔ جست‌وجو هنوز روی سرور آماده نشده است؛ فقط پروژه‌ها، مسائل، ریسک‌ها و درخواست‌های تغییر گشته شد.')
    else { out.notes.push(plan.deep ? reach(m.cover) : 'در رکوردهای ثبت‌شده گشته شد؛ متن فایل‌ها و قراردادها در جست‌وجوی عمیق دیده می‌شود.'); if (!plan.deep) out.deep = w }
    if (!all) out.next = ['چه چیزهایی می‌توانم بپرسم؟']
    return true
  }
  if (plan.tool === 'topic' && plan.topic) {
    const t = TOPICS[plan.topic], words = plan.words ?? ''
    out.understood = `${t.label} ${about}${words ? `، دربارهٔ «${words}»` : ''}`
    const x = topicSay({ topic: plan.topic, late: plan.late, words, today: m.today, about: plan.projects.length ? about : 'پروژه‌های شما', of: (id) => (plan.projects.length === 1 ? '' : nameOf(id)) }, m.topicData ?? { rows: {} })
    Object.assign(out, { lead: x.lead, lines: x.lines, next: x.next }); out.notes.push(...x.notes)
    // a subject inside that part of the app: its finds come first, and the count of the whole part is not given for an answer
    if (words && t.kinds.length) {
      const near = lib(6), all = hits.some((h) => h.share > 0.99)
      if (near.length) { out.lead = `${all ? `${fa(hits.length)} مورد دربارهٔ «${words}» در ${t.label} پیدا شد` : `موردی با همهٔ «${words}» در ${t.label} نبود؛ نزدیک‌ترین‌ها آمده است`}.`; out.lines = near; out.notes = out.notes.filter((n) => /محرمانه/.test(n)) }
      else { out.notes.unshift(`دربارهٔ «${words}» در ${t.label} چیزی پیدا نشد؛ این نمای کلی همان بخش است.`) }
      out.deep = words
    }
    return true
  }
  if (plan.tool === 'promises') {
    const all = m.promises ?? [], k = kept(all, m.today), who = plan.words
    out.understood = `دفتر قول‌ها؛ ${who ? `«${who}»، ` : ''}${about}`
    if (!all.length) { out.lead = who ? `قولی به نام «${who}» در نود روز گذشته پیدا نشد.` : 'قول مهلت‌داری در نود روز گذشته ثبت نشده است.'; out.notes.push('قول‌ها از مصوبه‌ها، اقدام‌ها، مسائل و پیگیری ذی‌نفعان خوانده می‌شود، هر کدام اگر برای شما باز باشد.'); return true }
    const past = k.onTime.length + k.late.length
    out.lead = [past ? `از ${fa(past)} قولِ انجام‌شده، ${fa(k.onTime.length)} مورد سر وقت بود` : '', k.overdue.length ? `${fa(k.overdue.length)} قول از مهلت گذشته و هنوز باز است` : k.open.length ? 'هیچ قولی از مهلت نگذشته است' : ''].filter(Boolean).join('؛ ') + '.'
    const line = (r: Promise_): Line => ({ text: isoIn(r.what), sub: [r.who || 'بدون مسئول', plan.projects.length === 1 ? '' : nameOf(r.project), r.kind, r.open ? lateText(gap(r.due, m.today)) : `انجام ${formatJalaliFa(r.done)}، ${(r.done as string) > (r.first ?? r.due) ? `${fa(gap(r.first ?? r.due, r.done as string))} روز دیر` : 'سر وقت'}`, r.first && r.first < r.due ? `قول نخست ${formatJalaliFa(r.first)} بود` : ''].filter(Boolean).join('، '), tone: r.open ? (gap(r.due, m.today) > 30 ? 'bad' : r.due < m.today ? 'warn' : undefined) : (r.done as string) > (r.first ?? r.due) ? 'warn' : 'good', go: r.go })
    const people = [...all.reduce((g, r) => (r.who ? g.set(r.who, [...(g.get(r.who) ?? []), r]) : g), new Map<string, Promise_[]>())].map(([n, r]) => ({ n, k: kept(r, m.today), all: r.length })).sort((a, b) => b.k.overdue.length + b.k.late.length - a.k.overdue.length - a.k.late.length)
    out.lines = [...heads('از مهلت گذشته و باز', [...k.overdue].sort((a, b) => a.due.localeCompare(b.due)).slice(0, who ? 8 : 5).map(line)),
      ...(plan.late ? [] : [...(who || people.length < 2 ? heads('انجام‌شده‌ها', [...k.late, ...k.onTime].slice(0, 6).map(line)) : heads('به تفکیک نفر', people.slice(0, 6).map((x): Line => ({ text: x.n, sub: [`${fa(x.all)} قول`, `${fa(x.k.onTime.length)} سر وقت`, x.k.late.length ? `${fa(x.k.late.length)} دیر` : '', x.k.overdue.length ? `${fa(x.k.overdue.length)} از مهلت گذشته` : ''].filter(Boolean).join('، '), tone: x.k.overdue.length ? 'warn' : undefined })))),
        ...heads('مهلت‌های هفت روز آینده', k.open.filter((r) => r.due >= m.today && gap(m.today, r.due) <= 7).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 4).map(line))])]
    if (k.moved.length) out.notes.push(`مهلت ${fa(k.moved.length)} قول جابه‌جا شده است؛ سر وقت بودن با نخستین تاریخ سنجیده شد.`)
    out.notes.push('قول‌های نود روز گذشته و قول‌های باز، از مصوبه‌ها، اقدام‌ها، مسائل و پیگیری ذی‌نفعان. دیرشدن، کوتاهی کسی را ثابت نمی‌کند.'); out.next = ['مصوبه‌های از مهلت گذشته کدام‌اند؟']
    return true
  }
  const watches = (m.watches ?? []).map((w) => ({ w, on: m.pages.filter((p) => !w.project_id || p.id === w.project_id).flatMap((p) => { const r = tripped(w, p, m.reported, m.today); return r ? [{ p, ...r }] : [] }) }))
  const rung = watches.flatMap(({ w, on }) => on.filter((x) => x.hit).map((x): Line => ({ text: `${quoted(x.p.name)}: ${watchText(w)}`, sub: x.now, tone: 'bad', go: { module: 'projectdashboard', projectId: x.p.id } })))
  if (plan.tool === 'morning') {
    const meet = (m.meetings ?? []).filter((x) => x.day === m.today), work = m.work ?? [], hot = work.filter((x) => x.urgent || (x.due && x.due.slice(0, 10) <= m.today)), fresh = (m.promises ?? []).filter((r) => r.open && r.due < m.today && gap(r.due, m.today) <= 3)
    const moved = m.pages.flatMap((p) => { const b = (m.before ?? []).find((x) => x.id === p.id && x.day < p.day); return b ? ['health', 'actual', 'issues_critical', 'risks_critical'].flatMap((id) => { const x = read(p, id), y = read(b, id); return x.state === 'ok' && y.state === 'ok' && Math.abs(x.value - y.value) >= (METRICS[id].digits ? 0.1 : 1) ? [{ p, id, a: y.value, b: x.value, bad: (x.value < y.value) === (METRICS[id].better === 'up') }] : [] }) : [] }).sort((a, b) => Number(b.bad) - Number(a.bad))
    out.understood = `خلاصهٔ صبح ${dayName(m.today, '').replace(/^امروز$/, '')}`.trim()
    out.lead = `امروز ${meet.length ? `${fa(meet.length)} جلسه دارید` : 'جلسه‌ای در تقویم شما نیست'} و ${work.length ? `${fa(work.length)} کار منتظر شماست${hot.length ? ` که ${fa(hot.length)} مورد فوری یا سررسیده است` : ''}` : 'کاری منتظر شما نیست'}${rung.length ? `؛ ${fa(rung.length)} دیده‌بان شما هم زنگ زده است` : ''}.`
    out.lines = [...heads('جلسه‌های امروز', meet.slice(0, 5).map((x): Line => ({ text: x.title, quiet: x.confidential, sub: [x.time ? `ساعت ${x.time}` : '', x.place].filter(Boolean).join('، '), go: { module: 'office', record: x.id, deep: 'office' } }))), ...heads('اول این کارها', [...hot, ...work.filter((x) => !hot.includes(x))].slice(0, 4).map((x): Line => ({ text: isoIn(x.title), sub: [x.project, x.due ? `مهلت ${formatJalaliFa(x.due.slice(0, 10))}` : ''].filter(Boolean).join('، '), tone: hot.includes(x) ? 'warn' : undefined }))),
      ...heads('دیده‌بان‌های شما', rung.slice(0, 5)), ...heads('تازه از مهلت گذشته', fresh.slice(0, 4).map((r): Line => ({ text: isoIn(r.what), sub: [r.who || 'بدون مسئول', nameOf(r.project), lateText(gap(r.due, m.today))].filter(Boolean).join('، '), tone: 'warn', go: r.go }))),
      ...heads('تغییر از ثبت پیش', moved.slice(0, 5).map((x): Line => ({ text: `${quoted(x.p.name)}: ${nice(x.id)} از ${say(x.id, x.a)} به ${say(x.id, x.b)}`, sub: x.bad ? 'بدتر شده' : 'بهتر شده', tone: x.bad ? 'bad' : 'good', go: { module: 'projectdashboard', projectId: x.p.id } })))]
    if (m.lost?.length) out.notes.push(`${m.lost.join(' و ')} همین حالا خوانده نشد؛ دوباره بپرسید.`)
    if (m.pages.length && !m.before?.length) out.notes.push('ثبت شبانهٔ پیشین برای مقایسه نیست.')
    out.next = [...(meet.length ? ['برای جلسهٔ بعدی آماده‌ام کن'] : []), 'دفتر قول‌ها را باز کن', 'وضعیت همهٔ پروژه‌ها چطور است؟']
    return true
  }
  if (plan.tool === 'watch') {
    if (plan.watch && (plan.watch.op === 'silent' || plan.metric)) {
      const w = { project_id: plan.projects[0] ?? null, metric: plan.metric ?? 'report_age', op: plan.watch.op, value: plan.watch.value, said: '' }, now = m.pages.flatMap((p) => { const r = tripped(w, p, m.reported, m.today); return r ? [`${m.pages.length > 1 ? `${p.name}: ` : ''}${r.now}`] : [] })
      out.understood = 'دیده‌بان تازه'; out.lead = `زیر نظر بگیرم که در ${plan.projects.length ? about : 'هر یک از پروژه‌های شما'} ${watchText(w)}؟`
      out.lines = now.slice(0, 4).map((text) => ({ text })); if (!now.length) out.notes.push('این عدد هنوز ثبت نشده است؛ دیده‌بان از نخستین ثبت کار می‌کند.')
      out.notes.push('پیامی فرستاده نمی‌شود؛ هر وقت «دیده‌بان‌های من» یا «خلاصهٔ صبح» را بپرسید نتیجه را می‌گویم.'); out.offer = { kind: 'watch', row: w }; return true
    }
    out.understood = 'دیده‌بان‌های شما'
    if (/اگر|زیر نظر|حواست|خبر/.test(plan.words ?? '')) out.notes.push('شرط را کامل نفهمیدم.')
    out.lead = watches.length ? `${fa(watches.length)} دیده‌بان دارید${rung.length ? ` و ${fa(rung.length)} مورد اکنون برقرار است` : ' و هیچ‌کدام برقرار نیست'}.` : 'هنوز دیده‌بانی نساخته‌اید. مثلاً بگویید: اگر شاخص سلامت زیر ۶۰ رفت حواست باشد.'
    out.lines = watches.map(({ w, on }) => ({ text: `${w.project_id ? quoted(nameOf(w.project_id)) : 'همهٔ پروژه‌ها'}: اگر ${watchText(w)}`, sub: on.some((x) => x.hit) ? on.filter((x) => x.hit).slice(0, 3).map((x) => `${w.project_id ? '' : `${x.p.name}: `}${x.now}`).join('، ') : on.length ? (w.project_id ? on[0].now : 'در هیچ پروژه‌ای برقرار نیست') : 'عدد آن ثبت نشده یا برای شما باز نیست', tone: on.some((x) => x.hit) ? 'bad' as const : undefined, watch: w.id }))
    return true
  }
  if (plan.tool === 'report') {
    const p = m.pages[0]
    out.understood = `گزارش یک‌برگی ${about}`
    if (!plan.projects.length) { out.lead = 'گزارش یک‌برگی کدام پروژه را می‌خواهید؟'; out.choices = m.names.slice(0, 12); return true }
    if (!p) { out.lead = 'عددی برای این پروژه ثبت نشده است تا گزارش ساخته شود.'; return true }
    out.lead = `گزارش یک‌برگی ${quoted(p.name)} آماده است؛ هر عدد آن منبع و تاریخ خودش را دارد.`
    out.lines = ['health', 'actual', 'gap', 'issues_critical', 'risks_critical'].map((id) => figure(p, id)).filter((x): x is Line => !!x); out.offer = { kind: 'report', page: p }; out.next = ['وضعیت پروژه چطور است؟']
    return true
  }
  // a draft
  const d = plan.draft; if (!d) return false
  const word = d.kind === 'issue' ? 'مسئله' : d.kind === 'risk' ? 'ریسک' : 'اقدام'
  out.understood = `پیش‌نویس ${word}`
  if (!d.title && (d.kind === 'action' || plan.projects.length)) { out.lead = `چه ${word}‌ای ثبت شود؟ این‌طور بگویید: یک ${word} برای پروژه ثبت کن: متن ${word}.`; return true }
  if (!plan.projects.length) { out.lead = 'برای کدام پروژه؟'; out.choices = m.names.slice(0, 12); if (m.names.length > 12) out.notes.push('اگر پروژه در این فهرست نیست، نام آن را هم بگویید.'); return true }
  out.lead = `این ${word} برای ${about} آماده است؛ هنوز چیزی ثبت نشده.`
  out.lines = [{ text: d.title }, { text: d.due ? `مهلت ${formatJalaliFa(d.due)}` : 'مهلت گفته نشد' }]
  out.notes.push(d.kind !== 'action' ? `فرم ثبت ${word} با همین متن باز می‌شود و خودتان آن را کامل و ثبت می‌کنید.` : 'با زدن «ثبت شود» به نام شما در اقدام‌های پروژه نوشته می‌شود.'); out.offer = { kind: 'draft', draft: d, projectId: plan.projects[0] }
  return true
}
