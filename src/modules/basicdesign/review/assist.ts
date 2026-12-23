/** The built-in side of the review assistant: plain rules, working without any AI service. Everything here is a hint for a person; nothing changes a comment. */
import type { BdComment } from '../bdFlow'
import { cleanFa } from './faText'
import { ANSWER, boundsOf, isDone, isLive, KIND } from './reviewCore'
import { W } from '../words'

const STOP = new Set('از به در با را که و یا این آن برای است شود شوند باید می های ها هر بر تا the a an of to in on for and or is are be shall should must please with by as at it this that'.split(' '))
export const wordsOf = (t: string) => cleanFa(t).toLowerCase().replace(/\u200c/g, ' ').replace(/[^\p{L}\p{N}./-]+/gu, ' ').split(' ').map((w) => w.replace(/^[./-]+|[./-]+$/g, '')).filter((w) => w.length > 1 && !STOP.has(w))
/** tags, line numbers, standards: words that say what a comment is about in either language */
export const tagsOf = (t: string) => new Set((cleanFa(t).toUpperCase().match(/[A-Z]{1,5}-?\d[\w/-]*|\b(?:API|ASME|IEC|ISO|NACE|ISA)[ -]?\w[\w.]*/g) ?? []).map((x) => x.replace(/\s/g, '')))
/** how alike two comments are, 0…1: shared words and tags, and whether they stand on the same spot */
export function likeness(a: BdComment, b: BdComment): number {
  const A = new Set(wordsOf(a.body)), B = new Set(wordsOf(b.body)), both = [...A].filter((w) => B.has(w)).length, words = both / Math.max(1, Math.min(A.size, B.size))
  const ta = tagsOf(`${a.body} ${a.quote}`), tb = tagsOf(`${b.body} ${b.quote}`), tags = [...ta].filter((x) => tb.has(x)).length / Math.max(1, Math.min(ta.size, tb.size))
  let near = 0
  if (a.page && a.page === b.page && a.geom && b.geom) {
    const p = boundsOf(a.geom), q = boundsOf(b.geom), ox = Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x), oy = Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y)
    near = ox > 0 && oy > 0 ? Math.min(1, (ox * oy) / Math.max(1e-6, Math.min(p.w * p.h, q.w * q.h))) : Math.max(0, 0.5 - Math.hypot(p.x - q.x, p.y - q.y) * 6)
  }
  return Math.min(1, words * 0.6 + tags * 0.35 + near * 0.35)
}
export function similarPairs(list: BdComment[], min = 0.5): { a: BdComment; b: BdComment; score: number }[] {
  const out: { a: BdComment; b: BdComment; score: number }[] = []
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const score = likeness(list[i], list[j]); if (score >= min) out.push({ a: list[i], b: list[j], score }) }
  return out.sort((x, y) => y.score - x.score).slice(0, 12)
}
/** what makes a comment hard to act on */
export function vagueWhy(body: string, placed: boolean): string | null {
  const t = body.trim(), w = wordsOf(t); if (!t) return null
  if (w.length < 3) return 'متن کوتاه است؛ بنویسید چه چیزی و چگونه اصلاح شود.'
  if (/^(اصلاح|بررسی|بازنگری|چک|کنترل) (شود|گردد|کنید)[.!؟]*$|^(check|revise|correct|clarify)[.!?]*$/i.test(t)) return 'مشخص نیست چه چیزی باید اصلاح شود.'
  if (/(مناسب نیست|درست نیست|مشکل دارد|ایراد دارد|not (ok|correct|acceptable))[.!؟]*$/i.test(t) && w.length < 8) return 'دلیل ایراد یا اقدام موردنظر را هم بنویسید.'
  if (!placed && !tagsOf(t).size && w.length < 7) return W('نه محل روی مدرک دارد و نه تگ یا شمارهٔ مشخص؛ مشاور ممکن است مورد را پیدا نکند.')
  return null
}
/** why an answer probably needs another look before the comment is closed */
export function answerGaps(c: BdComment, replies: BdComment[]): string[] {
  const last = [...replies].reverse().find((r) => r.side === 'designer'); if (!last || !last.answerAct) return []
  const out: string[] = [], n = wordsOf(last.body).length
  if (last.answerAct === 'fixed' && c.kind === 'calc' && !last.filePath && n < 6) out.push('محاسبه یا مستندی خواسته شده، ولی پیوست یا ارجاعی در پاسخ نیست.')
  if (last.answerAct === 'fixed' && n === 0) out.push(W('مشاور فقط «اصلاح شد» را انتخاب کرده و محل اصلاح را ننوشته است؛ با ویرایش تازه مقایسه کنید.'))
  if (last.answerAct === 'not_fixed' && n < 6) out.push('دلیل فنی کوتاه است و ممکن است کافی نباشد.')
  if (last.answerAct === 'next_rev') out.push('اصلاح به ویرایش بعد موکول شده است؛ تا دیدن آن، بستن کامنت زود است.')
  if (last.answerAct === 'decision') out.push('این مورد نیازمند تصمیم یا جلسه است و هنوز حل نشده است.')
  const asked = [...tagsOf(c.body)].filter((x) => !/^(API|ASME|IEC|ISO|NACE|ISA)/.test(x)), said = tagsOf(last.body)
  if (asked.length > 1 && said.size && asked.some((x) => !said.has(x))) out.push(`در پاسخ به ${asked.filter((x) => !said.has(x)).join('، ')} اشاره نشده است.`)
  return out
}
const top = <T,>(xs: T[], n: number) => { const m = new Map<T, number>(); for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]).slice(0, n) }
/** a short account of a review round for a manager, from the counts alone */
export function roundSummary(o: { docNo: string; title: string; rev: string; result: string; roots: BdComment[]; replies: Map<string, BdComment[]>; today: string; fa: (n: number) => string }): string {
  const { roots, fa } = o, live = roots.filter((c) => isLive(c.status)), done = roots.filter((c) => isDone(c.status)), drafts = roots.filter((c) => c.status === 'draft'), mand = roots.filter((c) => c.mandatory && (isLive(c.status) || c.status === 'draft'))
  const all = [...live, ...done, ...drafts]; if (!all.length) return `برای مدرک ${o.docNo} ویرایش ${o.rev} کامنتی ثبت نشده است.`
  const late = live.filter((c) => c.status !== 'answered' && c.dueOn && c.dueOn < o.today), kinds = top(all.map((c) => c.kind), 2), disc = top(all.map((c) => c.discipline).filter(Boolean), 2), acts = top(roots.map((c) => c.answerAct).filter((x) => x != null), 2)
  return [
    `مدرک ${o.docNo} «${o.title}» ویرایش ${o.rev}؛ وضعیت: ${o.result}.`,
    W`در مجموع ${fa(all.length)} کامنت ثبت شده است: ${fa(done.length)} بسته، ${fa(live.filter((c) => c.status === 'answered').length)} پاسخ‌داده و منتظر بررسی، ${fa(live.filter((c) => c.status !== 'answered').length)} منتظر پاسخ مشاور${drafts.length ? ` و ${fa(drafts.length)} پیش‌نویس ارسال‌نشده` : ''}.`,
    mand.length ? `${fa(mand.length)} کامنت الزامی هنوز باز است و مانع Approved شدن مدرک می‌شود.` : 'کامنت الزامی بازی نمانده است و از این نظر مانعی برای تأیید نهایی نیست.',
    `بیشترین موضوع: ${kinds.map(([k, n]) => `${KIND[k].fa} (${fa(n)})`).join('، ')}${disc.length ? `؛ تخصص: ${disc.map(([d, n]) => `${d} (${fa(n)})`).join('، ')}` : ''}.`,
    acts.length ? W`پاسخ غالب مشاور: ${acts.map(([a, n]) => `${ANSWER[a!].fa} (${fa(n)})`).join('، ')}.` : '',
    late.length ? `${fa(late.length)} کامنت از مهلت پاسخ گذشته است.` : '',
  ].filter(Boolean).join('\n')
}
