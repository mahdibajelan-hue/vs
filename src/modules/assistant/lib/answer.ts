/**
 * The answer to a plan, written from the fact sheets. Every figure is taken from a sheet by its id in the dictionary and carries its date, source and
 * formula; what is not recorded is said to be not recorded, never zero, and what the person may not see is said to be closed. No model writes here,
 * so a figure without a source cannot appear. Pure.
 */
import { STATUS_FA } from '../../healthcenter/lib/healthCore'
import { formatJalaliFa } from '../../../lib/jalali'
import type { ModuleKey } from '../../../store/useModuleStore'
import { METRICS, type SheetDomain } from './metrics'
import { BASIS_FA } from '../../reporting/lib/analyticsCore'
import type { Context, Named, Plan, Tool } from './plan'
import type { Fact, Item, SheetFacts } from './sheets'

export interface Page { id: string; name: string; /** the day the figures were counted */ day: string; /** counted just now */ live?: boolean; sheets: Partial<Record<SheetDomain, SheetFacts>> }
export interface Go { module: ModuleKey; tab?: string; projectId?: string | null; /** the record to open there */ record?: string; deep?: 'issues' | 'risk' | 'change' }
export interface Evidence { label: string; value: string; asOf: string | null; source: string; formula: string }
export interface Line { text: string; tone?: 'good' | 'warn' | 'bad'; sub?: string; evidence?: Evidence[]; go?: Go }
export interface Found { kind: string; title: string; project?: string; go?: Go }
export interface Work { title: string; project: string; due: string | null; urgent: boolean; key: string }
export interface Material { today: string; names: Named[]; pages: Page[]; /** the same projects some days ago */ before?: Page[]; work?: Work[]; found?: Found[] }
export interface Reply {
  tool: Tool
  /** what was understood, shown above every answer */
  understood: string
  lead: string
  lines: Line[]
  notes: string[]
  choices: Named[]
  /** a natural next question */
  next: string[]
  /** at most three sentences, for the ear */
  say: string
  context: Context
}

export const fa = (n: number, d = 0) => n.toLocaleString('fa-IR', { maximumFractionDigits: d, minimumFractionDigits: 0 })
const BARE = new Set(['نسبت', 'نسبت به برنامه', 'امتیاز'])
export function say(id: string, v: number): string {
  const m = METRICS[id]
  if (id === 'gap' || id === 'proc_gap') return Math.abs(v) < 0.05 ? 'هم‌گام با برنامه' : `${fa(Math.abs(v), 1)} واحد درصد ${v < 0 ? 'عقب‌تر از' : 'جلوتر از'} برنامه`
  if (m.unit === 'ریال') { const a = Math.abs(v); return a >= 1e9 ? `${fa(v / 1e9, a >= 1e11 ? 0 : 1)} میلیارد ریال` : a >= 1e6 ? `${fa(v / 1e6, 1)} میلیون ریال` : `${fa(v)} ریال` }
  return BARE.has(m.unit) ? fa(v, m.digits) : `${fa(v, m.digits)} ${m.unit}`
}
const nice = (id: string) => METRICS[id].label.replace(/ \(.*\)$/, '')
const quoted = (name: string) => `«${name}»`
const isoIn = (t: string) => t.replace(/\b\d{4}-\d{2}-\d{2}\b/g, (d) => formatJalaliFa(d))

type Got = { state: 'ok'; fact: Fact; value: number } | { state: 'none' | 'closed' }
export function read(p: Page, id: string): Got {
  const s = p.sheets[METRICS[id].domain]
  if (!s) return { state: 'closed' }
  const f = s.values.find((x) => x.id === id)
  return f?.value == null ? { state: 'none' } : { state: 'ok', fact: f, value: f.value }
}
const proof = (id: string, f: Fact): Evidence => ({ label: METRICS[id].label, value: say(id, f.value as number), asOf: f.asOf, source: METRICS[id].source, formula: METRICS[id].formula })
const TONE: Record<string, Line['tone']> = { good: 'good', watch: 'warn', bad: 'bad', critical: 'bad' }
/** one figure as a line; null when it is not there */
function figure(p: Page, id: string, named = false): Line | null {
  const g = read(p, id); if (g.state !== 'ok') return null
  return { text: `${named ? `${quoted(p.name)}: ` : ''}${nice(id)}: ${say(id, g.value)}`, tone: g.fact.status ? TONE[g.fact.status] : undefined, evidence: [proof(id, g.fact)], go: { ...HOME[METRICS[id].domain], projectId: p.id } }
}
const HOME: Record<SheetDomain, { module: ModuleKey }> = { project: { module: 'projectdashboard' }, finance: { module: 'finance' }, risk: { module: 'risk' }, issues: { module: 'issues' }, execution: { module: 'execution' }, quality: { module: 'weldqc' }, supply: { module: 'material' } }
const items = (p: Page, d: SheetDomain, kind: Item['kind']): Item[] => p.sheets[d]?.items.filter((i) => i.kind === kind) ?? []
const lateText = (n: number | null | undefined) => (n == null ? '' : n > 0 ? `${fa(n)} روز از مهلت گذشته` : n === 0 ? 'مهلت امروز است' : `${fa(-n)} روز تا مهلت`)
const LEVEL: Record<string, string> = { critical: 'بحرانی', high: 'مهم', medium: 'متوسط', low: 'کم' }
const WHAT: Partial<Record<Item['kind'], string>> = { decision: 'تصمیم', action: 'اقدام', issue: 'مسئله', risk: 'ریسک', change: 'درخواست تغییر' }
function record(p: Page, i: Item, named: boolean, kind = false): Line {
  const deep = i.kind === 'issue' ? 'issues' : i.kind === 'risk' ? 'risk' : i.kind === 'change' ? 'change' : undefined
  return {
    text: `${kind && WHAT[i.kind] ? `${WHAT[i.kind]}: ` : ''}${isoIn(i.text)}`, tone: i.level === 'critical' || (i.late ?? 0) > 30 ? 'bad' : i.level === 'high' || (i.late ?? 0) > 0 ? 'warn' : undefined,
    sub: [named ? p.name : '', i.kind !== 'change' ? LEVEL[i.level ?? ''] : '', i.kind !== 'change' ? lateText(i.late) : i.late != null ? `${fa(i.late)} روز از ثبت گذشته` : '', i.owner ? `مسئول: ${i.owner}` : i.kind === 'action' || i.kind === 'issue' || i.kind === 'decision' ? 'بدون مسئول' : ''].filter(Boolean).join('، '),
    go: deep && i.id ? { module: deep, projectId: p.id, record: i.id, deep } : { module: i.kind === 'action' || i.kind === 'decision' ? 'reporting' : 'projectdashboard', projectId: p.id, record: i.id },
  }
}

/** the figures compared over time and between projects, most telling first */
const KEY = ['health', 'actual', 'gap', 'spi', 'cpi', 'cons', 'proc', 'eng', 'issues_critical', 'issues_overdue', 'risks_critical', 'act_overdue', 'dec_overdue', 'weld_repair', 'changes_cost']
const step = (id: string) => (METRICS[id].digits >= 2 ? 0.01 : METRICS[id].unit === 'ریال' ? 1 : METRICS[id].digits === 1 ? 0.1 : 1)
const FRESH_DAYS = 14

export function answer(plan: Plan, m: Material): Reply {
  // a note in brackets at the end of a name is left out of the sentences, unless two projects differ only in it
  const bare = (n: string) => n.replace(/\s*\([^)]*\)\s*$/, '') || n, said = new Map<string, number>(); for (const n of m.names) said.set(bare(n.name), (said.get(bare(n.name)) ?? 0) + 1)
  const tidy = (p: Page): Page => ({ ...p, name: (said.get(bare(p.name)) ?? 0) > 1 ? p.name : bare(p.name) })
  const pages = m.pages.map(tidy), one = pages.length === 1 ? pages[0] : null, many = pages.length > 1, limit = plan.n ?? (many ? 6 : 5)
  const out: Reply = { tool: plan.tool, understood: '', lead: '', lines: [], notes: [], choices: [], next: [], say: '', context: { projects: plan.projects, tool: plan.tool, ...(plan.metric ? { metric: plan.metric } : {}) } }
  const about = plan.projects.length ? plan.projects.map((id) => quoted(m.names.find((n) => n.id === id)?.name ?? 'پروژه')).join(' و ') : 'همهٔ پروژه‌های شما'
  const end = (): Reply => {
    const live = pages.filter((p) => p.live).length, days = [...new Set(pages.filter((p) => !p.live).map((p) => p.day))].sort()
    if (pages.length && !['inbox', 'help', 'cannot', 'unknown'].includes(plan.tool)) {
      if (days.length) out.notes.push(days.length === 1 ? `عددها از ثبت شبانهٔ ${formatJalaliFa(days[0])} است.` : `عددها از ثبت شبانهٔ ${formatJalaliFa(days[0])} تا ${formatJalaliFa(days[days.length - 1])} است.`)
      if (live) out.notes.push('عددها همین حالا شمرده شد.')
      const old = days.length && (Date.parse(m.today) - Date.parse(days[0])) / 864e5
      if (old && old > 2) out.notes.push(`${fa(old)} روز است ثبت شبانه برای بخشی از این پروژه‌ها انجام نشده است.`)
      const low = pages.filter((p) => Object.values(p.sheets).some((s) => s?.confidence === 'low'))
      if (low.length) out.notes.push(one ? 'بخشی از داده‌های این پروژه کهنه یا ناقص است؛ با احتیاط استفاده کنید.' : `دادهٔ ${fa(low.length)} پروژه کهنه یا ناقص است.`)
    }
    const known = pages.map((p) => p.id), gone = (plan.projects.length ? plan.projects : plan.all ? m.names.map((n) => n.id) : []).filter((id) => !known.includes(id))
    if (gone.length && !['inbox', 'help', 'cannot', 'unknown', 'find'].includes(plan.tool)) out.notes.push(gone.length <= 2 ? `برای ${gone.map((id) => quoted(m.names.find((n) => n.id === id)?.name ?? '')).join(' و ')} هنوز عددی ثبت نشده است.` : `برای ${fa(gone.length)} پروژه هنوز عددی ثبت نشده است.`)
    const clean = (t: string) => t.replace(/[«»]/g, '').replace(/ \([^)]*سهم\)/g, '').replace(/[.،]+$/, '')
    out.say = [out.lead, ...(plan.tool === 'figure' && one ? [] : plan.tool === 'portfolio' || (plan.tool === 'project' && out.lines[0]?.text.startsWith(nice('health'))) ? out.lines.slice(1, 3) : out.lines.slice(0, 2)).map((l) => l.text)].filter(Boolean).map(clean).slice(0, 3).join('. ')
    return out
  }
  const closed = (d: SheetDomain) => pages.length > 0 && pages.every((p) => !p.sheets[d])
  const shut = (what: string) => { out.lead = `${what} برای شما باز نیست.`; out.notes.push('این را سطح دسترسی یا حوزهٔ عضویت شما در دستیار تعیین می‌کند.'); return end() }

  if (plan.choices?.length) {
    out.understood = 'نام چند پروژه به این پرسش می‌خورد'; out.lead = 'کدام پروژه را می‌گویید؟'
    out.choices = plan.choices.map((id) => m.names.find((n) => n.id === id)).filter((x): x is Named => !!x).slice(0, 6)
    return end()
  }
  if (plan.tool === 'help' || plan.tool === 'unknown') {
    out.understood = plan.tool === 'help' ? 'راهنمای دستیار' : 'منظور پرسش روشن نشد'
    out.lead = plan.tool === 'help' ? 'دربارهٔ وضعیت پروژه‌ها، علت عقب‌ماندگی، مسائل، ریسک‌ها، تعهدهای معوق، وضعیت مالی، مقایسه و تغییر نسبت به گذشته بپرسید.' : 'این پرسش را نفهمیدم یا جوابش در سامانه نیست. پرسش را با نام پروژه و موضوع بنویسید.'
    out.next = ['وضعیت همهٔ پروژه‌ها چطور است؟', 'کدام پروژه بیشترین عقب‌ماندگی را دارد؟', 'چه چیزی منتظر تأیید من است؟']
    return end()
  }
  if (plan.tool === 'cannot') {
    out.understood = plan.why === 'closed' ? 'پرسش دربارهٔ اطلاعات محرمانه' : 'درخواست انجام کار'
    out.lead = plan.why === 'closed' ? 'این موضوع برای همه در دستیار بسته است.' : 'دستیار فقط می‌خواند و پاسخ می‌دهد؛ ثبت، تأیید، ارسال و حذف را خودتان در صفحهٔ همان کار انجام دهید.'
    return end()
  }
  if (plan.tool === 'inbox') {
    const w = m.work ?? []
    out.understood = 'کارتابل شما'
    out.lead = w.length ? `${fa(w.length)} کار منتظر شماست${w.some((x) => x.urgent) ? `؛ ${fa(w.filter((x) => x.urgent).length)} مورد فوری است` : ''}.` : 'کاری منتظر شما نیست.'
    const rows = [...w].sort((a, b) => Number(b.urgent) - Number(a.urgent) || (a.due ?? '9').localeCompare(b.due ?? '9'))
    out.lines = rows.slice(0, plan.n ?? 6).map((x) => ({ text: isoIn(x.title), sub: [x.project, x.due ? `مهلت ${formatJalaliFa(x.due.slice(0, 10))}` : ''].filter(Boolean).join('، '), tone: x.urgent ? 'bad' : undefined }))
    if (rows.length > out.lines.length) out.notes.push(`${fa(rows.length - out.lines.length)} مورد دیگر در کارتابل است.`)
    return end()
  }
  if (plan.tool === 'find') {
    const f = m.found ?? []
    out.understood = `جست‌وجوی «${plan.words ?? ''}»`
    out.lead = f.length ? `${fa(f.length)} مورد پیدا شد.` : 'چیزی با این عبارت پیدا نشد.'
    out.lines = f.slice(0, 10).map((x) => ({ text: x.title, sub: [x.kind, x.project].filter(Boolean).join('، '), go: x.go }))
    out.notes.push('در پروژه‌ها، مسائل، ریسک‌ها و درخواست‌های تغییر گشته شد؛ متن نامه‌ها و مدارک هنوز جست‌وجو نمی‌شود.')
    return end()
  }

  if (!pages.length) { out.understood = `${TITLE[plan.tool] ?? ''} ${about}`.trim(); out.lead = 'هنوز عددی برای این پرسش ثبت نشده است.'; return end() }

  switch (plan.tool) {
    case 'portfolio': {
      const id = plan.metric ?? 'health', x = METRICS[id], best = plan.order === 'best'
      out.understood = `${plan.order ? (best ? 'بهترین پروژه‌ها از نظر' : 'پروژه‌های نیازمند توجه از نظر') : 'مرور پروژه‌ها از نظر'} ${nice(id)}`
      const rows = pages.map((p) => ({ p, g: read(p, id) })), ok = rows.flatMap((r) => (r.g.state === 'ok' ? [{ p: r.p, v: r.g.value, f: r.g.fact }] : []))
      if (!ok.length) return closed(x.domain) ? shut(nice(id)) : ((out.lead = `${nice(id)} برای هیچ پروژه‌ای ثبت نشده است.`), end())
      // the worst first, whichever way is worse for this figure
      const up = x.better !== 'down'
      ok.sort((a, b) => (up ? a.v - b.v : b.v - a.v)); if (best) ok.reverse()
      const top = ok[0]
      out.lead = `${quoted(top.p.name)} ${id === 'gap' || id === 'proc_gap' ? `${say(id, top.v)} است و` : `با ${nice(id)} ${say(id, top.v)}`} ${best ? 'بهترین وضع را دارد' : x.better ? 'بیشترین نیاز به توجه را دارد' : 'در ابتدای فهرست است'}.`
      if (id === 'health') { const n = (s: string) => ok.filter((r) => r.f.status === s).length; const parts = ([[n('critical'), 'بحرانی'], [n('bad'), 'نامطلوب'], [n('watch'), 'زیر نظر'], [n('good'), 'مطلوب']] as [number, string][]).filter(([k]) => k > 0).map(([k, w]) => `${fa(k)} پروژه ${w}`); if (ok.length > 1 && parts.length) out.lead = `از ${fa(ok.length)} پروژه، ${parts.join(' و ')} است. ${out.lead}` }
      out.lines = ok.slice(0, limit).map((r) => ({ text: `${quoted(r.p.name)}: ${say(id, r.v)}${r.f.status && r.f.status !== 'none' ? `، ${STATUS_FA[r.f.status]}` : ''}`, tone: r.f.status ? TONE[r.f.status] : undefined, evidence: [proof(id, r.f)], go: { ...HOME[x.domain], projectId: r.p.id } }))
      if (rows.length > ok.length) out.notes.push(`${fa(rows.length - ok.length)} پروژه این عدد را ندارند و در فهرست نیستند.`)
      out.next = [`چرا ${short(m, top.p)} عقب است؟`, 'مهم‌ترین مسائل باز پروژه‌ها کدام‌اند؟']
      return end()
    }
    case 'project': {
      const p = pages[0], h = read(p, 'health')
      out.understood = `وضعیت ${about}`
      const gap = read(p, 'gap'), act = read(p, 'actual')
      out.lead = [h.state === 'ok' ? `شاخص سلامت ${quoted(p.name)} ${fa(h.value)} از ۱۰۰ و ${STATUS_FA[h.fact.status ?? 'none']} است` : `شاخص سلامت ${quoted(p.name)} ثبت نشده است`, act.state === 'ok' ? `پیشرفت آن ${say('actual', act.value)}${gap.state === 'ok' ? `، ${say('gap', gap.value)}` : ''} است` : ''].filter(Boolean).join('؛ ') + '.'
      out.lines = ['spi', 'cpi', 'eng', 'proc', 'cons', 'issues_critical', 'issues_overdue', 'risks_critical', 'act_overdue', 'dec_overdue'].map((id) => figure(p, id)).filter((x): x is Line => !!x)
      const cause = items(p, 'project', 'cause')[0]; if (cause) out.lines.unshift({ text: `مهم‌ترین علت عقب‌ماندگی: ${isoIn(cause.text)}`, tone: 'bad', go: { module: 'reporting', projectId: p.id } })
      if (h.state === 'ok') out.lines.unshift({ ...(figure(p, 'health') as Line), go: { module: 'healthcenter', projectId: p.id } })
      out.next = ['چرا عقب است؟', 'مسائل مهمش چیست؟', 'نسبت به هفتهٔ پیش چه تغییری کرده؟']
      return end()
    }
    case 'deviations': {
      out.understood = `انحراف‌های ${about} از برنامه`
      const rows = pages.flatMap((p) => ['gap', 'spi', 'proc_gap', 'cpi', 'vac_pct', 'doc_overdue', 'changes_days', 'late_shipments', 'velocity'].map((id) => ({ p, id, g: read(p, id) })))
      const off = rows.flatMap((r) => (r.g.state === 'ok' && (r.g.fact.status === 'bad' || r.g.fact.status === 'critical' || r.g.fact.status === 'watch' || (r.id === 'changes_days' && r.g.value > 0)) ? [figure(r.p, r.id, many) as Line] : []))
      const g = one ? read(one, 'gap') : null
      out.lead = g?.state === 'ok' ? `${quoted(one!.name)} ${say('gap', g.value)} است${off.length ? ` و ${fa(off.length)} شاخص آن خارج از حد مطلوب است` : ''}.` : off.length ? `${fa(off.length)} شاخص خارج از حد مطلوب است.` : rows.some((r) => r.g.state === 'ok') ? 'انحراف مهمی دیده نمی‌شود.' : 'شاخص پیشرفت و هزینه برای این پروژه ثبت نشده است.'
      out.lines = off.slice(0, Math.max(limit, 8)); out.next = ['چرا؟', 'چه تصمیم‌هایی معوق است؟']
      return end()
    }
    case 'causes': {
      out.understood = `علت عقب‌ماندگی ${about}`
      const all = pages.flatMap((p) => (Object.keys(p.sheets) as SheetDomain[]).flatMap((d) => items(p, d, 'cause').map((i) => ({ p, i }))))
      out.lead = all.length ? (one ? `برای ${quoted(one.name)} ${fa(all.length)} علت با پشتوانهٔ داده دیده می‌شود.` : `در ${fa(new Set(all.map((x) => x.p.id)).size)} پروژه علت با پشتوانهٔ داده دیده می‌شود.`) : 'علتی با پشتوانهٔ داده پیدا نشد؛ یا انحراف مهمی نیست، یا توقف‌ها و مسائل مربوط ثبت نشده است.'
      out.lines = (many ? pages.flatMap((p) => all.filter((x) => x.p === p).slice(0, 1)) : all).slice(0, limit).map(({ p, i }) => ({ text: isoIn(i.text), sub: [many ? p.name : '', BASIS_FA[i.basis as keyof typeof BASIS_FA] ?? '', ...(one ? (i.evidence ?? []).slice(0, 2).map(isoIn) : [])].filter(Boolean).join('، '), go: { module: 'reporting', projectId: p.id } }))
      if (all.length) out.notes.push('هم‌زمانی یک رویداد با انحراف، علت را ثابت نمی‌کند؛ نظر کارشناس لازم است.')
      out.next = ['چه تصمیم‌هایی معوق است؟', 'مسائل مهم کدام‌اند؟']
      return end()
    }
    case 'figure': {
      const id = plan.metric as string, x = METRICS[id]
      out.understood = `${nice(id)} ${about}`
      const got = pages.map((p) => ({ p, g: read(p, id) })), ok = got.filter((r) => r.g.state === 'ok')
      if (!ok.length) { if (got.every((r) => r.g.state === 'closed')) return shut(nice(id)); out.lead = `${nice(id)} برای ${about} ثبت نشده است.`; out.lines = [{ text: `منبع این عدد: ${x.source}` }]; return end() }
      if (one && ok[0].g.state === 'ok') { const { value, fact } = ok[0].g; out.lead = `${nice(id)} ${quoted(one.name)} ${say(id, value)}${id === 'gap' || id === 'proc_gap' ? '' : ' است'}${fact.status && fact.status !== 'none' ? `؛ وضعیت: ${STATUS_FA[fact.status]}` : ''}.` }
      else if (x.unit !== 'نسبت' && !x.unit.startsWith('درصد') && x.unit !== 'واحد درصد' && x.unit !== 'از ۱۰۰' && x.unit !== 'امتیاز' && x.digits === 0) out.lead = `جمع ${nice(id)} در ${fa(ok.length)} پروژه ${say(id, ok.reduce((n, r) => n + (r.g.state === 'ok' ? r.g.value : 0), 0))} است.`
      else out.lead = `${nice(id)} در ${fa(ok.length)} پروژه ثبت شده است.`
      ok.sort((a, b) => (a.g.state === 'ok' && b.g.state === 'ok' ? (x.better === 'down' ? b.g.value - a.g.value : a.g.value - b.g.value) : 0))
      out.lines = ok.slice(0, one ? 1 : Math.max(limit, 8)).map((r) => figure(r.p, id, !one) as Line)
      out.next = one ? ['چرا؟', 'نسبت به ماه پیش چه تغییری کرده؟'] : ['کدام پروژه بیشترین عقب‌ماندگی را دارد؟']
      return end()
    }
    case 'issues': case 'risks': {
      const kind = plan.tool === 'issues' ? 'issue' : 'risk', word = plan.tool === 'issues' ? 'مسئله' : 'ریسک'
      out.understood = `${plan.tool === 'issues' ? 'مسائل مهم باز' : 'مهم‌ترین ریسک‌های'} ${about}`
      const D: SheetDomain = plan.tool === 'risks' ? 'risk' : 'issues'
      if (closed(D)) return shut(plan.tool === 'issues' ? 'بخش مسائل' : 'بخش ریسک')
      const sum = (id: string) => pages.reduce((n, p) => { const g = read(p, id); return n + (g.state === 'ok' ? g.value : 0) }, 0), had = pages.some((p) => read(p, `${plan.tool}_open`).state === 'ok')
      if (!had) { out.lead = `${word}‌ای برای ${about} ثبت نشده است.`; return end() }
      const open = sum(`${plan.tool}_open`), crit = sum(`${plan.tool}_critical`)
      out.lead = open ? `${fa(open)} ${word} ${plan.tool === 'issues' ? 'باز' : 'فعال'} هست که ${crit ? `${fa(crit)} مورد بحرانی است` : 'هیچ‌کدام بحرانی نیست'}${plan.tool === 'issues' && sum('issues_overdue') ? ` و ${fa(sum('issues_overdue'))} مورد مهم از مهلت گذشته است` : ''}.` : `${word} ${plan.tool === 'issues' ? 'بازی' : 'فعالی'} ثبت نیست.`
      const rank: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 }
      out.lines = pages.flatMap((p) => items(p, D, kind).map((i) => ({ p, i }))).sort((a, b) => (rank[a.i.level ?? ''] ?? 9) - (rank[b.i.level ?? ''] ?? 9) || (b.i.late ?? -9e3) - (a.i.late ?? -9e3)).slice(0, limit).map(({ p, i }) => record(p, i, many))
      out.next = plan.tool === 'issues' ? ['ریسک‌های مهم کدام‌اند؟', 'چه اقدام‌هایی معوق است؟'] : ['مسائل باز مهم کدام‌اند؟']
      return end()
    }
    case 'overdue': {
      const sum = (id: string) => pages.reduce((n, p) => { const g = read(p, id); return n + (g.state === 'ok' ? g.value : 0) }, 0)
      const kinds = ([['decision', 'dec_overdue', 'تصمیم', 'تصمیم‌ها'], ['action', 'act_overdue', 'اقدام', 'اقدام‌ها'], ['issue', 'issues_overdue', 'مسئلهٔ مهم', 'مسائل مهم']] as const).filter(([k]) => !plan.only || plan.only === k)
      out.understood = `${kinds.map((k) => k[3]).join('، ')}ی از مهلت گذشتهٔ ${about}`.replace('مسائل مهمی', 'مسائل مهم')
      // the longest overdue of each kind, so one kind does not push the others out of sight; issues are the important ones, as they are counted
      const by = kinds.map(([k]) => pages.flatMap((p) => items(p, k === 'issue' ? 'issues' : 'project', k).filter((i) => (i.late ?? 0) > 0 && (k !== 'issue' || i.level === 'critical' || i.level === 'high')).map((i) => ({ p, i }))).sort((a, b) => (b.i.late ?? 0) - (a.i.late ?? 0)))
      const rows: { p: Page; i: Item }[] = []; for (let n = 0; rows.length < limit && by.some((b) => b.length > n); n++) for (const b of by) if (b[n] && rows.length < limit) rows.push(b[n])
      const parts = kinds.filter(([, id]) => sum(id) > 0).map(([, id, w]) => `${fa(sum(id))} ${w}`)
      out.lead = parts.length ? `${parts.join('، ')} از مهلت گذشته است.` : rows.length ? `${fa(rows.length)} مورد از مهلت گذشته است.` : 'مورد معوقی ثبت نشده است.'
      out.lines = rows.map(({ p, i }) => record(p, i, many, kinds.length > 1)); out.next = ['مسائل مهم کدام‌اند؟']
      return end()
    }
    case 'finance': {
      out.understood = `وضعیت مالی و قرارداد ${about}`
      if (closed('finance')) return shut('بخش مالی و قرارداد')
      const ids = ['contract_value', 'cpi', 'vac_pct', 'cash_flow', 'payables', 'changes_cost', 'changes_days', 'changes_open']
      if (one) {
        out.lines = ids.map((id) => figure(one, id)).filter((x): x is Line => !!x)
        const c = read(one, 'cpi')
        out.lead = !out.lines.length ? `عدد مالی برای ${quoted(one.name)} ثبت نشده است.` : c.state === 'ok' ? `شاخص هزینهٔ ${quoted(one.name)} ${say('cpi', c.value)} است؛ ${c.value < 1 ? 'کار انجام‌شده کمتر از هزینهٔ آن ارزش دارد' : 'هزینه در حد کار انجام‌شده است'}.` : `شاخص هزینهٔ ${quoted(one.name)} قابل محاسبه نیست، چون هزینه یا ارزش کار ثبت نشده است.`
        out.lines.push(...items(one, 'finance', 'change').slice(0, 3).map((i) => record(one, i, false, true)))
        const none = ids.filter((id) => read(one, id).state === 'none'); if (none.length && out.lines.length) out.notes.push(`ثبت نشده: ${none.map(nice).join('، ')}.`)
      } else {
        const rows = pages.map((p) => ({ p, g: read(p, 'cpi') })).flatMap((r) => (r.g.state === 'ok' ? [{ p: r.p, v: r.g.value }] : [])).sort((a, b) => a.v - b.v)
        out.lead = rows.length ? `در ${fa(rows.filter((r) => r.v < 1).length)} پروژه از ${fa(rows.length)} پروژه، هزینه بیشتر از ارزش کار انجام‌شده است.` : 'شاخص هزینه برای هیچ پروژه‌ای قابل محاسبه نیست.'
        out.lines = rows.slice(0, limit).map((r) => figure(r.p, 'cpi', true) as Line)
      }
      out.next = ['چه درخواست‌های تغییری باز است؟', 'نسبت به ماه پیش چه تغییری کرده؟']
      return end()
    }
    case 'compare': {
      out.understood = `مقایسهٔ ${about}`
      const set = pages.slice(0, plan.all ? 5 : 4), ids = plan.metric ? [plan.metric] : KEY
      if (set.length < 2) { out.lead = 'برای مقایسه دست‌کم دو پروژهٔ ثبت‌شده لازم است.'; return end() }
      if (pages.length > set.length) { set.length = 0; set.push(...pages.slice().sort((a, b) => (val(a, 'health') ?? 999) - (val(b, 'health') ?? 999)).slice(0, 5)); out.notes.push('پنج پروژهٔ نیازمند توجه‌تر آمده است.') }
      const h = set.map((p) => ({ p, v: val(p, plan.metric ?? 'health') })).filter((x) => x.v != null).sort((a, b) => (METRICS[plan.metric ?? 'health'].better === 'down' ? 1 : -1) * ((a.v as number) - (b.v as number)))
      out.lead = h.length > 1 ? (h[0].v === h[1].v ? `${nice(plan.metric ?? 'health')} ${quoted(h[0].p.name)} و ${quoted(h[1].p.name)} برابر است.` : `${nice(plan.metric ?? 'health')} ${quoted(h[0].p.name)} بهتر از ${h.length > 2 ? 'بقیه' : quoted(h[1].p.name)} است: ${h.map((x) => say(plan.metric ?? 'health', x.v as number)).join(' در برابر ')}.`) : 'عدد کافی برای مقایسه ثبت نشده است.'
      out.lines = ids.map((id) => ({ id, vs: set.map((p) => ({ p, g: read(p, id) })) })).filter((r) => r.vs.filter((v) => v.g.state === 'ok').length > 1).slice(0, 9)
        .map((r) => ({ text: nice(r.id), sub: r.vs.map((v) => `${v.p.name}: ${v.g.state === 'ok' ? say(r.id, v.g.value) : 'ثبت نشده'}`).join('، '), evidence: r.vs.flatMap((v) => (v.g.state === 'ok' ? [{ ...proof(r.id, v.g.fact), label: v.p.name }] : [])) }))
      out.notes.push('پروژه‌ها ممکن است در مرحله‌های متفاوتی باشند.')
      return end()
    }
    case 'change': {
      const days = plan.days ?? 7, old = m.before ?? []
      out.understood = `تغییر ${about} نسبت به ${fa(days)} روز پیش`
      const pairs = pages.flatMap((p) => { const b = old.find((x) => x.id === p.id && x.day < p.day); return b ? [{ p, b }] : [] })
      if (!pairs.length) { out.lead = 'عددی از آن زمان ثبت نشده است تا مقایسه شود. ثبت شبانه تازه آغاز شده و از فردای آن مقایسه ممکن است.'; return end() }
      const moved = pairs.flatMap(({ p, b }) => (plan.metric && plan.metric !== 'health' && plan.metric !== 'actual' ? [plan.metric] : KEY).flatMap((id) => {
        const x = read(p, id), y = read(b, id); if (x.state !== 'ok' || y.state !== 'ok') return []
        const by = Math.round((x.value - y.value) * 100) / 100; if (Math.abs(by) < step(id) - 1e-9) return []
        const better = METRICS[id].better, good = better ? (by > 0) === (better === 'up') : null
        return [{ p, b, id, by, good, line: { text: `${many ? `${quoted(p.name)}: ` : ''}${nice(id)} از ${say(id, y.value)} به ${say(id, x.value)}`, sub: good == null ? undefined : good ? 'بهتر شده' : 'بدتر شده', tone: good == null ? undefined : good ? 'good' as const : 'bad' as const, evidence: [proof(id, y.fact), proof(id, x.fact)], go: { ...HOME[METRICS[id].domain], projectId: p.id } } }]
      }))
      const good = moved.filter((x) => x.good === true).length, bad = moved.filter((x) => x.good === false).length
      out.lead = moved.length ? `${fa(moved.length)} عدد تغییر کرده است: ${fa(good)} مورد بهتر و ${fa(bad)} مورد بدتر.` : 'عددهای اصلی تغییری نکرده است.'
      out.lines = moved.sort((a, b) => Number(a.good ?? true) - Number(b.good ?? true) || KEY.indexOf(a.id) - KEY.indexOf(b.id)).slice(0, Math.max(limit, 8)).map((x) => x.line)
      const from = [...new Set(pairs.map((x) => x.b.day))].sort(), real = Math.round((Date.parse(pairs[0].p.day) - Date.parse(from[0])) / 864e5)
      out.notes.push(from.length === 1 ? `مقایسه با ثبت ${formatJalaliFa(from[0])} است${Math.abs(real - days) > 1 ? `، یعنی ${fa(real)} روز پیش؛ ثبت نزدیک‌تری نبود` : ''}.` : `مقایسه با نزدیک‌ترین ثبت هر پروژه، از ${formatJalaliFa(from[0])} تا ${formatJalaliFa(from[from.length - 1])} است.`)
      if (pairs.length < pages.length) out.notes.push(`${fa(pages.length - pairs.length)} پروژه ثبت قدیمی‌تر ندارد.`)
      out.next = ['چرا؟']
      return end()
    }
    case 'quality': {
      out.understood = `به‌روز و کامل بودن دادهٔ ${about}`
      if (one) {
        const c = read(one, 'coverage'), src = items(one, 'project', 'source'), stale = src.filter((i) => i.level === 'none' || (i.late ?? 0) > FRESH_DAYS)
        const conf = one.sheets.project?.confidence
        out.lead = `${conf === 'high' ? 'به عددهای این پروژه می‌شود تکیه کرد' : conf === 'medium' ? 'عددهای این پروژه با احتیاط قابل استفاده است' : 'عددهای این پروژه برای تصمیم کافی نیست'}${c.state === 'ok' ? `؛ ${fa(c.value)} درصد شاخص‌ها داده دارند` : ''}.`
        out.lines = [...stale, ...src.filter((i) => !stale.includes(i))].slice(0, 8).map((i) => ({ text: i.text, sub: i.level === 'none' ? 'ثبت نشده' : i.due ? `آخرین ثبت ${formatJalaliFa(i.due.slice(0, 10))}${i.late ? `، ${fa(i.late)} روز پیش` : ''}` : 'تاریخ ثبت ندارد', tone: i.level === 'none' ? 'bad' : (i.late ?? 0) > FRESH_DAYS ? 'warn' : 'good' }))
      } else {
        const rows = pages.map((p) => ({ p, c: val(p, 'coverage'), conf: p.sheets.project?.confidence, worst: items(p, 'project', 'source').filter((i) => i.level === 'none' || (i.late ?? 0) > FRESH_DAYS).length })).sort((a, b) => (a.c ?? -1) - (b.c ?? -1)), low = rows.filter((r) => r.conf === 'low').length
        out.lead = low ? `دادهٔ ${fa(low)} پروژه از ${fa(rows.length)} پروژه کهنه یا ناقص است.` : 'دادهٔ هیچ پروژه‌ای در وضع بد نیست.'
        out.lines = rows.slice(0, limit).map((r) => ({ text: `${quoted(r.p.name)}: ${r.c == null ? 'پوشش داده معلوم نیست' : `${fa(r.c)} درصد شاخص‌ها داده دارند`}`, sub: r.worst ? `${fa(r.worst)} منبع کهنه یا ثبت‌نشده` : undefined, tone: r.conf === 'low' ? 'bad' : r.conf === 'medium' ? 'warn' : 'good', go: { module: 'healthcenter', projectId: r.p.id } }))
      }
      return end()
    }
  }
  return end()
}
const val = (p: Page, id: string) => { const g = read(p, id); return g.state === 'ok' ? g.value : null }
const short = (m: Material, p: Page) => m.names.find((n) => n.id === p.id)?.short || p.name
const TITLE: Partial<Record<Tool, string>> = { portfolio: 'مرور', project: 'وضعیت', deviations: 'انحراف‌های', causes: 'علت عقب‌ماندگی', figure: 'مقدار شاخص', issues: 'مسائل', overdue: 'موارد معوق', risks: 'ریسک‌های', finance: 'وضعیت مالی', compare: 'مقایسهٔ', change: 'تغییر', quality: 'کیفیت دادهٔ' }
