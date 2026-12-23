/**
 * The circulation of documents (list approval, transmittals, comments, technical validity, design freeze) is written once,
 * for basic design, and serves detailed design too. What differs is kept here:
 *  - the parties: in basic design the design consultant makes and the employer reviews; in detailed design the contractor
 *    makes and the supervision consultant reviews (the employer only gives opinions, see opinions/);
 *  - the database: every ex_bd_* table and function has a twin ex_dd_* (supabase/execution/085, ex_bd_mirror);
 *  - the project settings: bdMode, bdReviewDays … have their own ddMode, ddReviewDays ….
 * The app shows one register at a time and says which one with setStream, before its pages are drawn.
 */
import type { EngStream } from '../execution/epcTypes'

let stream: EngStream = 'basic'
export const setStream = (s: EngStream) => { stream = s }
export const curStream = () => stream
export const isDetail = () => stream === 'detail'

/** the same words as ex_bd_say on the server; only fixed texts pass through it, never what people have written */
export const detailWords = (t: string): string => t
  .replace(/مشاور محترم طراح|مشاور طراح|مشاور/g, (m) => (m.includes('محترم') ? '§C محترم' : '§C'))
  .replace(/رئیس مهندسی( و طراحی( پروژه| طرح)?)?/g, 'مدیر §S')
  .replace(/کارفرماست/g, '§S است').replace(/کارفرمای /g, '§S ').replace(/کارفرما/g, '§S')
  .replace(/طراحی پایه/g, 'طراحی تفصیلی').replace(/AFD/g, 'AFC').replace(/Approved For Design/gi, 'Approved For Construction')
  .replace(/Design consultant|Consultant/g, 'Contractor').replace(/Employer/g, 'Consultant').replace(/Basic Design/g, 'Detailed Design')
  .replace(/§C/g, 'پیمانکار').replace(/§S/g, 'مشاور نظارت')

/** a fixed text of these pages in the words of the register on screen; as a template tag only the fixed parts change */
export function W(t: string | TemplateStringsArray, ...v: unknown[]): string {
  const f = (s: string) => (stream === 'detail' ? detailWords(s) : s)
  return typeof t === 'string' ? f(t) : t.reduce((a, s, i) => a + f(s) + (i < v.length ? String(v[i]) : ''), '')
}

const seen = new WeakMap<object, object>()
/** a constant table of texts, read in the words of the register on screen at that moment */
export function WT<X extends object>(o: X): X {
  const had = seen.get(o); if (had) return had as X
  const p = new Proxy(o, { get(t, k, r) { const v: unknown = Reflect.get(t, k, r); return typeof v === 'string' ? W(v) : v && typeof v === 'object' && !('$$typeof' in v) && (Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype) ? WT(v) : v } })
  seen.set(o, p); return p as X
}

/** the table, function or browser key of the register on screen */
export const T = (name: string): string => (stream === 'detail' ? name.replace(/^ex_bd_/, 'ex_dd_').replace(/^bd-/, 'dd-') : name)

/** the settings as these pages know them (bd…), read from the keys of the register on screen */
export function streamSettings<S extends object>(s: S): S {
  if (stream === 'basic') return s
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(s)) { if (/^bd[A-Z]/.test(k)) continue; out[/^dd[A-Z]/.test(k) ? `bd${k.slice(2)}` : k] = v }
  // projects that had their limits before the circulation came to detailed design
  out.bdReviewDays ??= out.engConsultantDays; out.bdReplyDays ??= out.engCommentDays
  return out as S
}
/** and back, before they are saved */
export function streamPatch<S extends object>(p: S): S {
  if (stream === 'basic') return p
  return Object.fromEntries(Object.entries(p).map(([k, v]) => [/^bd[A-Z]/.test(k) ? `dd${k.slice(2)}` : k, v])) as S
}

/** the documents of the register on screen, out of the store that keeps both */
export const streamDocs = <X>(s: { basicDocs: X; engDocs: X }): X => (stream === 'detail' ? s.engDocs : s.basicDocs)
