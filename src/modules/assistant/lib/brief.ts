/** The answers that prepare a person: the next meeting, a site visit, a claim made in a meeting, a clause of the contract, the open resolutions. Every line is a
 * record of the app or a sentence of the contract, quoted; the questions to ask are written from those records. Pure. */
import { formatJalaliFa } from '../../../lib/jalali'
import { STATUS_FA } from '../../healthcenter/lib/healthCore'
import { check, WORKS, type ClaimRow } from './claim'
import type { Reply } from './answer'
import type { Named, Plan } from './plan'
import { fa, figure, isoIn, items, lateText, proof, quoted, read, say, type Line, type Page } from './read'

export interface Meeting { id: string; title: string; day: string; time: string; place: string; people: string; agenda: string; confidential: boolean; projectId: string | null; /** invited, no answer yet */ waiting: string[]; declined: string[] }
export interface Resolution { id: string; minutesId: string; code: string; text: string; owner: string; due: string | null; late: number | null; done: boolean; /** the day it was approved as done; approved ones cannot be edited any more */ doneOn?: string | null; projectId: string | null; minutes: string; day: string | null }
export interface Clause { docId: string; doc: string; no: string; article: string; heading: string; text: string; projectId: string }
export interface Visit { id: string; code: string; destination: string; start: string; end: string; projectId: string | null; topics: string }
export interface Extra {
  /** the part of the app that is not open to the person */
  shut?: string
  /** this question needs one project: these are the possible ones */
  ask?: Named[]
  meetings?: Meeting[]; meeting?: Meeting | null
  resolutions?: Resolution[]
  /** contracts that were searched */
  clauses?: Clause[]; docs?: number
  visit?: Visit | null; stations?: { title: string; day: string | null; time: string }[]; left?: { title: string; kind: string; severity: string | null; mission: string; date: string }[]
  rows?: ClaimRow[]; /** day of the last approved report, and of the last one entered */ approvedOn?: string | null; enteredOn?: string | null
}

/** at most five questions for the site or the meeting, each from a record of the project; the most telling first */
export function questionsFor(p: Page): Line[] {
  const out: Line[] = [], add = (text: string, why: string, go?: Line['go']) => { if (out.length < 5) out.push({ text: isoIn(text), sub: isoIn(why), go }) }
  const num = (id: string) => { const g = read(p, id); return g.state === 'ok' ? g.value : null }, at = (module: NonNullable<Line['go']>['module']) => ({ module, projectId: p.id })
  const cause = items(p, 'project', 'cause')[0] ?? items(p, 'execution', 'cause')[0]
  if (cause) add('برای رفع مهم‌ترین علت عقب‌ماندگی چه کاری انجام شده و تاریخ پایان آن کی است؟', cause.text, at('reporting'))
  const issue = [...items(p, 'issues', 'issue')].sort((a, b) => Number(b.level === 'critical') - Number(a.level === 'critical') || (b.late ?? -9e3) - (a.late ?? -9e3))[0]
  if (issue) add('چه چیزی مانع بسته‌شدن این مسئله است و چه کسی پاسخ‌گوی آن است؟', [issue.text, lateText(issue.late)].filter(Boolean).join('، '), { module: 'issues', projectId: p.id, record: issue.id, deep: issue.id ? 'issues' : undefined })
  const act = [...items(p, 'project', 'decision'), ...items(p, 'project', 'action')].filter((x) => (x.late ?? 0) > 0).sort((a, b) => (b.late ?? 0) - (a.late ?? 0))[0]
  if (act) add('این تعهد چرا انجام نشده و تاریخ تازهٔ آن چیست؟', [act.text, lateText(act.late)].filter(Boolean).join('، '), at('reporting'))
  const rep = num('weld_repair'); if (rep != null && rep > 5) add('علت تعمیر جوش‌ها چیست و برای کدام جوشکارها اقدام شده است؟', `نرخ تعمیر جوش ${say('weld_repair', rep)}`, at('weldqc'))
  const ship = num('late_shipments'); if (ship) add('کالاهای دیررسیده کدام‌اند و کار کدام جبهه را نگه داشته است؟', `${say('late_shipments', ship)} محمولهٔ دیرکرده`.replace('محموله محمولهٔ', 'محمولهٔ'), at('material'))
  const risk = items(p, 'risk', 'risk').find((r) => r.level === 'critical' || r.level === 'high'); if (risk) add('برای این ریسک در کارگاه چه آمادگی هست؟', risk.text, { module: 'risk', projectId: p.id, record: risk.id, deep: risk.id ? 'risk' : undefined })
  const stale = items(p, 'project', 'source').find((i) => i.level === 'none' || (i.late ?? 0) > 14); if (stale) add('چرا این داده به‌روز نمی‌شود و مسئول ثبت آن کیست؟', `${stale.text}: ${stale.level === 'none' ? 'ثبت نشده' : `${fa(stale.late ?? 0)} روز از آخرین ثبت گذشته`}`, at('healthcenter'))
  const gap = num('gap'); if (gap != null && gap < 0) add('برنامهٔ جبران چیست و چند اکیپ و ماشین برای آن فعال است؟', say('gap', gap), at('execution'))
  return out
}
const heads = (head: string, rows: Line[]): Line[] => rows.map((l, i) => (i ? l : { ...l, head }))
const status = (p: Page): string => { const h = read(p, 'health'), a = read(p, 'actual'), g = read(p, 'gap'); return [h.state === 'ok' ? `سلامت ${fa(h.value)} از ۱۰۰ و ${STATUS_FA[h.fact.status ?? 'none']}` : '', a.state === 'ok' ? `پیشرفت ${say('actual', a.value)}` : '', g.state === 'ok' ? say('gap', g.value) : ''].filter(Boolean).join('، ') }
const resLine = (r: Resolution, names: Named[], named: boolean): Line => ({
  text: isoIn(r.text), tone: (r.late ?? 0) > 30 ? 'bad' : (r.late ?? 0) > 0 ? 'warn' : r.done ? 'good' : undefined,
  sub: [named ? names.find((n) => n.id === r.projectId)?.name ?? '' : '', r.done ? 'انجام و تأیید شده' : lateText(r.late), r.owner ? `مسئول: ${r.owner}` : 'بدون مسئول', `${r.minutes}${r.day ? `، ${formatJalaliFa(r.day)}` : ''}`].filter(Boolean).join('؛ '),
  go: { module: 'office', record: r.minutesId, deep: 'office' },
})
const DAY = ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه']
export function dayName(day: string, today: string): string {
  const n = Math.round((Date.parse(day) - Date.parse(today)) / 864e5)
  return n === 0 ? 'امروز' : n === 1 ? 'فردا' : `${DAY[new Date(`${day}T00:00:00Z`).getUTCDay()]} ${formatJalaliFa(day)}`
}
const when = (x: Meeting, today: string) => `${dayName(x.day, today)}${x.time ? ` ساعت ${x.time}` : ''}`
const WHEN: Record<string, string> = { today: 'امروز', tomorrow: 'فردا', week: 'هفت روز آینده', next: 'سی روز آینده' }

/** answered here, from their own records */
export const SPECIAL: string[] = ['meeting', 'visit', 'claim', 'contract', 'resolutions']

/** true when the plan is one of these; `out` is then filled */
export function brief(plan: Plan, m: Extra & { today: string; names: Named[]; pages: Page[] }, out: Reply, about: string, shut: (what: string) => Reply): boolean {
  if (!SPECIAL.includes(plan.tool)) return false
  const TITLE = { meeting: plan.prep ? 'آماده‌سازی جلسه' : `جلسه‌های ${WHEN[plan.when ?? 'next']}`, visit: 'آماده‌سازی بازدید', claim: 'سنجش یک ادعا', contract: `متن قرارداد دربارهٔ «${plan.words ?? ''}»`, resolutions: 'مصوبه‌ها' }[plan.tool as 'meeting']
  out.understood = TITLE + (plan.projects.length ? `؛ ${about}` : '')
  if (m.shut) { shut(m.shut); return true }
  if (m.ask) {
    out.lead = m.ask.length ? 'کدام پروژه را می‌گویید؟' : plan.tool === 'contract' ? 'متن قراردادی در سامانه بارگذاری نشده است.' : 'پروژه‌ای برای این پرسش باز نیست.'
    out.choices = m.ask.slice(0, 12); if (m.ask.length > 12) out.notes.push('اگر پروژه در این فهرست نیست، نام آن را در پرسش بنویسید.')
    return true
  }
  const p = m.pages[0] as Page | undefined
  if (plan.tool === 'resolutions') {
    const rows = m.resolutions ?? [], late = rows.filter((r) => (r.late ?? 0) > 0), open = rows.filter((r) => !r.done), list = plan.late ? late : rows
    out.understood = `${plan.late ? 'مصوبه‌های از مهلت گذشتهٔ' : plan.words ? `مصوبه‌های «${plan.words}» در` : 'مصوبه‌های باز'} ${about}`
    out.lead = plan.late ? (late.length ? `${fa(late.length)} مصوبه از مهلت گذشته است.` : 'مصوبهٔ از مهلت گذشته‌ای نیست.')
      : plan.words ? (rows.length ? `${fa(rows.length)} مصوبه پیدا شد که ${open.length ? `${fa(open.length)} مورد هنوز باز است` : 'همه بسته شده است'}.` : 'مصوبه‌ای با این موضوع پیدا نشد.')
      : open.length ? `${fa(open.length)} مصوبهٔ باز هست${late.length ? ` و ${fa(late.length)} مورد از مهلت گذشته است` : ' و هیچ‌کدام از مهلت نگذشته است'}.` : 'مصوبهٔ بازی نیست.'
    out.lines = list.slice(0, plan.n ?? 8).map((r) => resLine(r, m.names, !plan.projects.length))
    if (list.length > out.lines.length) out.notes.push(`${fa(list.length - out.lines.length)} مورد دیگر در «صورت‌جلسات و مصوبات» است.`)
    out.notes.push('فقط مصوبه‌های منتشرشدهٔ صورت‌جلسه‌هایی آمده است که شما اجازهٔ دیدن آن‌ها را دارید.')
    out.next = plan.late ? ['مصوبه‌های باز کدام‌اند؟'] : ['مصوبه‌های از مهلت گذشته کدام‌اند؟', 'جلسهٔ بعدی من کی است؟']
    return true
  }
  if (plan.tool === 'contract') {
    const rows = m.clauses ?? []
    if (!m.docs) { out.lead = `متن قرارداد ${about} در سامانه بارگذاری نشده است.`; return true }
    // of a list of contents only the title is there: said once, and said to be only a title
    const bare = (t: string) => t.replace(/[^\p{L}\d]/gu, ''), title = !!rows.length && bare(rows[0].text).length <= bare(rows[0].article || rows[0].heading).length + 12
    if (title) out.notes.push('در متن بارگذاری‌شده فقط عنوان این بخش پیدا شد؛ متن کامل را در خود سند ببینید.')
    out.lead = rows.length ? `${!title && (rows[0].article || rows[0].no) ? `${rows[0].article || rows[0].no}: ` : ''}${excerpt(rows[0].text, 240)}` : 'بندی با این موضوع در متن قرارداد پیدا نشد.'
    out.lines = rows.slice(1, 5).map((c) => ({ text: excerpt(c.text, 260), sub: [c.article || c.no || c.heading, c.doc].filter(Boolean).join('، '), go: { module: 'finance', tab: 'contracts', sub: 'docs', projectId: c.projectId } }))
    if (rows.length) out.lines.unshift({ text: rows[0].article || rows[0].heading || rows[0].no || 'محل این بند', sub: rows[0].doc, go: { module: 'finance', tab: 'contracts', sub: 'docs', projectId: rows[0].projectId } })
    out.notes.push('این‌ها عین متن قرارداد است و تفسیر حقوقی نیست؛ پیش از استناد، متن کامل ماده را بخوانید.')
    out.next = ['وضعیت مالی پروژه چطور است؟']
    return true
  }
  if (plan.tool === 'claim') {
    const w = WORKS.find((x) => x.id === plan.work), claimed = plan.claimed
    const against = (v: number) => (claimed == null ? '' : Math.abs(claimed - v) < 0.5 ? `؛ با ${fa(claimed, 1)} درصدِ گفته‌شده یکی است` : `؛ ${fa(Math.abs(claimed - v), 1)} واحد درصد ${claimed > v ? 'کمتر' : 'بیشتر'} از ${fa(claimed, 1)} درصدِ گفته‌شده`)
    const tone = (v: number): Line['tone'] => (claimed == null ? undefined : claimed - v > 10 ? 'bad' : claimed - v > 2 ? 'warn' : 'good')
    if (w?.metric) {
      out.understood = `سنجش ادعا دربارهٔ ${w.label}؛ ${about}`
      const g = p ? read(p, w.metric) : null
      if (g?.state !== 'ok') { out.lead = `پیشرفت ${w.label} برای ${about} ثبت نشده است.`; return true }
      out.lead = `پیشرفت ثبت‌شدهٔ ${w.label} ${say(w.metric, g.value)} است${against(g.value)}.`
      out.lines = [{ text: `پیشرفت ${w.label}: ${say(w.metric, g.value)}`, tone: tone(g.value), evidence: [proof(w.metric, g.fact)] }, ...(w.metric === 'actual' ? ['cons', 'proc', 'eng'] : []).map((id) => figure(p as Page, id)).filter((x): x is Line => !!x)]
      out.next = ['چرا عقب است؟', 'آخرین گزارش این پروژه کی ثبت شده است؟']
      return true
    }
    const c = check(m.rows ?? [], plan.work, plan.words)
    out.understood = `سنجش ادعا دربارهٔ ${c?.label ?? w?.label ?? `«${plan.words ?? ''}»`}؛ ${about}`
    if (!m.rows?.length) { out.lead = `فعالیت اجرایی برای ${about} ثبت نشده است؛ این ادعا با دادهٔ سامانه سنجیدنی نیست.`; return true }
    if (!c || c.approved == null) { out.lead = 'فعالیتی با این موضوع در فهرست فعالیت‌های پروژه پیدا نشد؛ موضوع را با نام دیگری بگویید.'; out.next = ['لوله‌گذاری ۵۰ درصد انجام شده است؟', 'جوشکاری ۵۰ درصد انجام شده است؟']; return true }
    const amount = (v: number, u: string) => `${fa(v, v < 100 ? 1 : 0)} ${u}`
    out.lead = `مقدار تأییدشدهٔ ${c.label} ${fa(c.approved, 1)} درصد است${c.sum ? ` (${fa(c.sum.done, 0)} از ${amount(c.sum.base, c.sum.unit)})` : ''}${against(c.approved)}.`
    if (c.entered != null && c.entered - c.approved > 0.05) out.lines.push({ text: `با گزارش‌های منتظر تأیید: ${fa(c.entered, 1)} درصد`, sub: 'بخشی از کار ثبت شده ولی هنوز تأیید نشده است', tone: tone(c.entered) })
    out.lines.push({ text: m.approvedOn ? `آخرین گزارش تأییدشده: ${formatJalaliFa(m.approvedOn)}` : 'هیچ گزارش تأییدشده‌ای نیست', sub: m.enteredOn && m.enteredOn !== m.approvedOn ? `آخرین گزارش ثبت‌شده: ${formatJalaliFa(m.enteredOn)}` : undefined, tone: !m.approvedOn || (Date.parse(m.today) - Date.parse(m.approvedOn)) / 864e5 > 14 ? 'warn' : undefined, go: { module: 'execution', projectId: p?.id ?? plan.projects[0] } })
    out.lines.push(...heads('از روی این فعالیت‌ها', c.rows.slice(0, 5).map((r) => ({ text: excerpt(r.title, 130), sub: `${fa(r.done, r.done < 100 ? 1 : 0)} از ${amount(r.base, r.unit)}، ${fa(Math.min(100, (r.done / r.base) * 100), 1)} درصد` }))))
    if (c.rows.length > 5) out.notes.push(`${fa(c.rows.length - 5)} فعالیت دیگر هم در این عدد هست.`)
    if (!c.sum) out.notes.push('واحد این فعالیت‌ها یکسان نیست؛ درصد، میانگین وزنی آن‌هاست.')
    out.notes.push('تفاوت، نادرستی ادعا را ثابت نمی‌کند: کار ممکن است انجام شده و هنوز گزارش یا تأیید نشده باشد. مبنا، مقدار پیمان است.')
    out.next = ['علت عقب‌ماندگی چیست؟', 'مسائل باز مهم کدام‌اند؟']
    return true
  }
  const plus = (q: Page) => { const l = status(q); return l ? [{ text: l, go: { module: 'projectdashboard' as const, projectId: q.id } }] : [] }
  if (plan.tool === 'visit') {
    const v = m.visit
    out.understood = `آماده‌سازی بازدید ${v ? `${v.code}، ${v.destination}` : about}`
    if (!p && !v) { out.lead = 'مأموریت پیش رویی برای شما ثبت نشده است؛ نام پروژه را بگویید تا برای بازدید آن آماده‌تان کنم.'; return true }
    const name = p ? quoted(p.name) : v?.destination ?? ''
    out.lead = `${v ? `بازدید ${name} ${dayName(v.start, m.today)}${v.end > v.start ? ` تا ${formatJalaliFa(v.end)}` : ''} است` : `برای بازدید ${name}`}${p && status(p) ? `${v ? '؛ ' : '، '}${status(p)}` : ''}.`
    const ask = p ? questionsFor(p) : [], left = m.left ?? []
    out.lines = [...heads('در محل بپرسید', ask), ...heads('از بازدیدهای پیش مانده', left.slice(0, 5).map((x) => ({ text: isoIn(x.title), sub: [x.kind, x.mission, x.date ? formatJalaliFa(x.date.slice(0, 10)) : ''].filter(Boolean).join('، '), tone: x.severity === 'critical' || x.severity === 'high' ? 'bad' as const : undefined }))),
      ...heads('برنامهٔ بازدید', (m.stations ?? []).slice(0, 8).map((s) => ({ text: s.title, sub: [s.day ? dayName(s.day, m.today) : '', s.time].filter(Boolean).join('، ') }))), ...(v ? heads('پروندهٔ مأموریت', [{ text: `${v.code}: ${v.destination}`, sub: v.topics || undefined, go: { module: 'missions' as const, record: v.id, deep: 'missions' as const } }]) : [])]
    if (p && !ask.length) out.notes.push('در داده‌های این پروژه موردی نیست که پرسش مشخصی بسازد.')
    if (!v) out.notes.push('مأموریت پیش رویی برای این پروژه به نام شما ثبت نیست.')
    out.next = ['ریسک‌های مهم کدام‌اند؟', 'مصوبه‌های باز کدام‌اند؟']
    return true
  }
  // meetings
  const list = m.meetings ?? [], x = m.meeting
  if (!plan.prep || !x) {
    out.lead = list.length ? `${plan.when === 'today' || plan.when === 'tomorrow' ? '' : 'در '}${WHEN[plan.when ?? 'next']} ${fa(list.length)} جلسه دارید${list.length > 1 ? '؛ نخستین آن' : ':'} ${list[0].confidential ? 'یک جلسهٔ محرمانه' : quoted(list[0].title)}، ${when(list[0], m.today)}.` : `جلسه‌ای برای ${WHEN[plan.when ?? 'next']} در تقویم شما نیست.`
    out.lines = list.slice(0, plan.n ?? 8).map((r) => ({ text: r.title, quiet: r.confidential, sub: [when(r, m.today), r.place, r.people].filter(Boolean).join('، '), go: { module: 'office', record: r.id, deep: 'office' } }))
    if (list.length) out.next = ['برای جلسهٔ بعدی آماده‌ام کن', 'مصوبه‌های از مهلت گذشته کدام‌اند؟']
    return true
  }
  const res = m.resolutions ?? [], late = res.filter((r) => (r.late ?? 0) > 0)
  out.understood = x.confidential ? 'آماده‌سازی یک جلسهٔ محرمانه' : `آماده‌سازی جلسهٔ ${quoted(x.title)}`
  out.lead = `${x.confidential ? 'این جلسهٔ محرمانه' : `جلسهٔ ${quoted(x.title)}`} ${when(x, m.today)}${x.place ? ` در ${x.place}` : ''} است${res.length ? `؛ ${fa(res.length)} مصوبهٔ باز دارد${late.length ? ` که ${fa(late.length)} مورد از مهلت گذشته است` : ''}` : ''}.`
  out.lines = [
    ...heads('خود جلسه', [...(x.agenda ? [{ text: `دستور جلسه: ${excerpt(x.agenda, 300)}` }] : [{ text: 'دستور جلسه نوشته نشده است', tone: 'warn' as const }]), ...(x.people ? [{ text: `حاضران: ${excerpt(x.people, 200)}` }] : []), ...(x.declined.length ? [{ text: `نمی‌آیند: ${x.declined.join('، ')}`, tone: 'warn' as const }] : []), ...(x.waiting.length ? [{ text: `هنوز پاسخ نداده‌اند: ${x.waiting.slice(0, 8).join('، ')}` }] : [])].map((l, i) => ({ ...l, quiet: x.confidential, ...(i ? {} : { go: { module: 'office' as const, record: x.id, deep: 'office' as const } }) }))),
    ...heads('مصوبه‌های باز', [...late, ...res.filter((r) => !late.includes(r))].slice(0, 5).map((r) => ({ ...resLine(r, m.names, false), quiet: x.confidential }))),
    ...(p ? heads(`وضعیت ${p.name}`, plus(p)) : []), ...(p ? heads('پیشنهاد برای پرسیدن', questionsFor(p)) : []),
  ]
  if (!x.projectId) out.notes.push('این جلسه به پروژه‌ای وصل نشده است؛ برای همین وضعیت پروژه نیامده است.')
  const more = list.filter((r) => r.id !== x.id && r.day === x.day); if (more.length) out.notes.push(`همان روز ${fa(more.length)} جلسهٔ دیگر هم دارید.`)
  out.next = [...(p ? ['علت عقب‌ماندگی این پروژه چیست؟'] : []), 'جلسه‌های این هفته کدام‌اند؟']
  return true
}
export function excerpt(t: string, n: number): string { const s = t.replace(/\s+/g, ' ').trim(); return s.length <= n ? s : `${s.slice(0, n).replace(/\s\S*$/, '')}…` }
