/**
 * The nightly reports of a trip (ms_daily_logs) and how they feed the final debrief — pure text, no I/O.
 *
 * Each night the visitor answers five short prompts (by voice or typing). When the debrief interview opens a topic, its
 * answer template is pre-filled from those notes: the overall picture from the work done, the issues from the issues,
 * the decisions as numbered entries, and for any other topic the sentences that speak about it. The interview then
 * asks again only what is still missing (owner, due date, numbers …), and the report keeps its existing format.
 */

export interface NightlyLog { day: string; done: string; meetings: string; issues: string; decisions: string; tomorrow: string }
export type NightlyField = keyof Omit<NightlyLog, 'day'>

/** the five prompts of the nightly conversation, in order */
export const NIGHTLY_PROMPTS: { key: NightlyField; q: string; hint: string }[] = [
  { key: 'done', q: 'امروز چه کارهایی انجام شد؟', hint: 'بازدیدها، کارهای انجام‌شده، پیشرفتی که دیدید' },
  { key: 'meetings', q: 'با چه کسانی جلسه یا ملاقات داشتید و موضوعش چه بود؟', hint: 'نام شخص / شرکت و موضوع؛ اگر نبود بگویید «جلسه‌ای نبود»' },
  { key: 'issues', q: 'چه مشکل، مانع یا یافتهٔ مهمی دیدید؟', hint: 'هر مورد را جدا بگویید؛ اگر نبود بگویید «موردی نبود»' },
  { key: 'decisions', q: 'چه تصمیم یا توافقی گرفته شد؟', hint: 'هر تصمیم را در یک جمله؛ مسئول و موعد اگر معلوم است' },
  { key: 'tomorrow', q: 'برنامهٔ فردا چیست؟', hint: 'کارها و ملاقات‌های روز بعد' },
]

const faNum = (n: number) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const NOTHING = /^(ندار(م|یم)|نبود|هیچ|موردی نبود|جلسه‌ای نبود|خیر|نه|-|—)[.!\s]*$/u
const meaningful = (t: string) => !!t.trim() && !NOTHING.test(t.trim())

/** split free text into sentences / items (new lines, Persian and Latin full stops, semicolons) */
export function sentences(text: string): string[] {
  return text.split(/[\n\r]+|[.؛;!؟?]+(?=\s|$)/u).map((s) => s.replace(/^[\s\-–—•*\d۰-۹.)]+/u, '').trim()).filter((s) => s.length > 2 && meaningful(s))
}

/** every log sorted by day, with the empty ones dropped */
export function usable(logs: NightlyLog[]): NightlyLog[] {
  return [...logs].sort((a, b) => a.day.localeCompare(b.day)).filter((l) => (['done', 'meetings', 'issues', 'decisions', 'tomorrow'] as NightlyField[]).some((k) => meaningful(l[k])))
}

/** all the items of one field across the trip, without repeats */
export function collect(logs: NightlyLog[], key: NightlyField): string[] {
  const out: string[] = []
  for (const l of usable(logs)) for (const s of sentences(l[key])) if (!out.includes(s)) out.push(s)
  return out
}

const norm = (s: string) => s.replace(/[ي]/g, 'ی').replace(/[ك]/g, 'ک').replace(/‌/g, ' ').toLowerCase()

/** put `value` after `label:` on the first template line that starts with that label and is still empty */
function fillLine(lines: string[], label: string, value: string): boolean {
  if (!value.trim()) return false
  const i = lines.findIndex((l) => {
    const m = l.match(/^([^:：]{1,120})[:：]\s*$/u)
    return !!m && norm(m[1]).startsWith(norm(label))
  })
  if (i < 0) return false
  lines[i] = `${lines[i].replace(/\s*$/u, '')} ${value}`
  return true
}

/**
 * The topic's answer template, pre-filled from the nightly notes. `lexicon` is the topic's own word list: sentences
 * that use one of its words are added under the template as context. Returns the template unchanged when the notes
 * say nothing about the topic.
 */
export function prefillTemplate(topicKey: string, template: string, logs: NightlyLog[], lexicon: string[] = []): string {
  const ok = usable(logs)
  if (!ok.length || !template) return template
  const lines = template.split('\n')
  const used = new Set<string>()
  const put = (label: string, items: string[]) => { if (fillLine(lines, label, items.join('؛ '))) items.forEach((s) => used.add(s)) }

  if (topicKey === 'overview') put('ارزیابی کلی', collect(ok, 'done').slice(0, 4))
  // the merged concerns box (older interviews still carry «مانع یا مشکل مهم…»)
  if (topicKey === 'issues_risks') { const got = collect(ok, 'issues'); if (!fillLine(lines, 'نگرانی، مانع یا ریسک', got.join('؛ '))) put('مانع یا مشکل مهم', got); else got.forEach((x) => used.add(x)) }
  // decisions of the nights become the numbered rows of the one «what · who · by when» table (Persian digits: «اقدام ۱:»)
  if (topicKey === 'decisions' || topicKey === 'actions') {
    const item = topicKey === 'decisions' ? 'مصوبه' : 'اقدام'
    collect(ok, 'decisions').slice(0, 9).forEach((d, i) => {
      if (fillLine(lines, `${item} ${'۰۱۲۳۴۵۶۷۸۹'[i + 1] ?? ''}`, d)) used.add(d)
    })
  }

  // other sentences that speak about this topic go under the template as context for the visitor to sort
  const words = lexicon.map(norm).filter((w) => w.length > 2)
  const related = words.length
    ? (['done', 'meetings', 'issues', 'decisions'] as NightlyField[]).flatMap((k) => collect(ok, k)).filter((s) => !used.has(s) && words.some((w) => norm(s).includes(w)))
    : []
  const extra = [...new Set(related)].slice(0, 6)
  if (!used.size && !extra.length) return template
  return extra.length ? `${lines.join('\n')}\n\nاز گزارش‌های شبانه (در صورت ارتباط، در قالب بالا جا دهید):\n${extra.map((s) => `- ${s}`).join('\n')}` : lines.join('\n')
}

/** a short digest of the trip for the start of the debrief */
export function digest(logs: NightlyLog[], dayLabel: (iso: string) => string): string {
  const ok = usable(logs)
  if (!ok.length) return ''
  const parts = ok.map((l) => {
    const bits = [
      meaningful(l.done) && `کارها: ${sentences(l.done).join('؛ ')}`,
      meaningful(l.meetings) && `ملاقات‌ها: ${sentences(l.meetings).join('؛ ')}`,
      meaningful(l.issues) && `مسائل: ${sentences(l.issues).join('؛ ')}`,
      meaningful(l.decisions) && `تصمیم‌ها: ${sentences(l.decisions).join('؛ ')}`,
    ].filter(Boolean)
    return `${dayLabel(l.day)} — ${bits.join(' | ') || 'بدون شرح'}`
  })
  return `از ${ok.length === 1 ? 'گزارش شبانهٔ' : `${faNum(ok.length)} گزارش شبانهٔ`} شما در طول سفر:\n${parts.join('\n')}\nپاسخ هر موضوع از همین یادداشت‌ها پیش‌پر می‌شود؛ فقط بررسی و کامل کنید.`
}

/** the calendar days of the trip (start..end, inclusive), at most 60 */
export function tripDays(start: string, end: string): string[] {
  const out: string[] = []
  const d = new Date(`${start}T12:00:00Z`), e = new Date(`${(end < start ? start : end)}T12:00:00Z`)
  while (d <= e && out.length < 60) { out.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1) }
  return out
}

/** today in Tehran, as «YYYY-MM-DD» (the nightly reminder is on Tehran time) */
export function tehranToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}
