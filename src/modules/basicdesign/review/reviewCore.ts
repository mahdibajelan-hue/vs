/** Review of a design document on its PDF: words, states and geometry. The steps themselves are database functions (execution/076). */
import type { BdComment } from '../bdFlow'
import { cleanFa } from './faText'
import { WT } from '../words'

export type CStatus = 'reply' | 'draft' | 'internal' | 'merged' | 'dropped' | 'open' | 'answered' | 'reopened' | 'closed' | 'waived'
export type Shape = 'point' | 'note' | 'highlight' | 'box' | 'cloud' | 'arrow' | 'pen' | 'underline' | 'strike' | 'squiggle' | 'caret' | 'check' | 'cross' | 'line' | 'ellipse' | 'text' | 'callout'
/** markings on the lines of a text: corners in pairs, one pair per line */
export type TextShape = 'highlight' | 'underline' | 'strike' | 'squiggle'
/** markings placed with one click */
export const ONE_CLICK: Shape[] = ['point', 'note', 'caret', 'check', 'cross']
export const ON_TEXT: Shape[] = ['underline', 'strike', 'squiggle']
export type Kind = 'error' | 'standard' | 'contract' | 'unclear' | 'improve' | 'drawing' | 'calc' | 'operation' | 'other'
export type Priority = 'low' | 'normal' | 'high' | 'critical'
export type Answer = 'fixed' | 'not_fixed' | 'decision' | 'next_rev' | 'explained'
/** points as fractions of the page as it is shown (0…1 from its top left); a highlight is pairs of corners, one pair per line */
export type Geom = [number, number][]
export type L2 = { fa: string; en: string }

export const STATUS: Record<CStatus, L2 & { color: string }> = WT({
  reply: { fa: 'پاسخ', en: 'Reply', color: '#64748b' },
  draft: { fa: 'پیش‌نویس کارفرما', en: 'Draft', color: '#7c3aed' }, internal: { fa: 'داخلی', en: 'Internal', color: '#64748b' },
  merged: { fa: 'تجمیع‌شده', en: 'Merged', color: '#94a3b8' }, dropped: { fa: 'کنار گذاشته', en: 'Dropped', color: '#94a3b8' },
  open: { fa: 'منتظر پاسخ مشاور', en: 'Open', color: '#dc2626' }, answered: { fa: 'پاسخ داده شد', en: 'Answered', color: '#0284c7' },
  reopened: { fa: 'برگشت برای اصلاح', en: 'Reopened', color: '#ea580c' }, closed: { fa: 'بسته شد', en: 'Closed', color: '#16a34a' }, waived: { fa: 'عبور با مجوز', en: 'Waived', color: '#0f766e' },
})
export const KIND: Record<Kind, L2> = {
  error: { fa: 'ایراد فنی یا خطای طراحی', en: 'Technical / design error' }, standard: { fa: 'مغایرت با استاندارد', en: 'Non-compliance with standard' }, contract: { fa: 'مغایرت با الزامات قرارداد', en: 'Non-compliance with contract' },
  unclear: { fa: 'ابهام یا نیاز به توضیح', en: 'Clarification required' }, improve: { fa: 'پیشنهاد بهبود', en: 'Improvement' }, drawing: { fa: 'اصلاح نقشه یا مدرک', en: 'Drawing / document correction' },
  calc: { fa: 'درخواست محاسبات یا مستندات', en: 'Calculation / evidence required' }, operation: { fa: 'عدم انطباق با شرایط بهره‌برداری', en: 'Operability' }, other: { fa: 'سایر', en: 'Other' },
}
export const PRIORITY: Record<Priority, L2 & { color: string }> = { low: { fa: 'کم', en: 'Low', color: '#64748b' }, normal: { fa: 'عادی', en: 'Normal', color: '#0284c7' }, high: { fa: 'زیاد', en: 'High', color: '#ea580c' }, critical: { fa: 'بحرانی', en: 'Critical', color: '#dc2626' } }
export const ANSWER: Record<Answer, L2> = {
  fixed: { fa: 'اصلاح انجام شد', en: 'Corrected' }, not_fixed: { fa: 'اصلاح انجام نشد (با دلیل فنی)', en: 'Not corrected (technical reason)' }, decision: { fa: 'نیازمند تصمیم‌گیری یا جلسه', en: 'Decision / meeting required' },
  next_rev: { fa: 'در Revision بعدی اصلاح می‌شود', en: 'To be corrected in next revision' }, explained: { fa: 'توضیح یا مستندات ارائه شد', en: 'Clarification / evidence provided' },
}
export const SHAPE: Record<Shape, L2> = { point: { fa: 'نقطه', en: 'Point' }, note: { fa: 'یادداشت', en: 'Note' }, highlight: { fa: 'هایلایت', en: 'Highlight' }, box: { fa: 'کادر', en: 'Box' }, cloud: { fa: 'ابر اصلاحی', en: 'Revision cloud' }, arrow: { fa: 'فلش', en: 'Arrow' }, pen: { fa: 'قلم آزاد', en: 'Freehand' },
  underline: { fa: 'زیرخط', en: 'Underline' }, strike: { fa: 'خط‌خورده (حذف)', en: 'Strike-out' }, squiggle: { fa: 'خط موج‌دار', en: 'Wavy underline' }, caret: { fa: 'درج متن', en: 'Insert' }, check: { fa: 'چک‌مارک', en: 'Check mark' }, cross: { fa: 'ضربدر', en: 'Cross' }, line: { fa: 'خط', en: 'Line' }, ellipse: { fa: 'بیضی', en: 'Ellipse' }, text: { fa: 'متن روی صفحه', en: 'Text' }, callout: { fa: 'کادر توضیح با پیکان', en: 'Callout' } }
export const MAND: Record<'true' | 'false', L2> = { true: { fa: 'الزامی', en: 'Mandatory' }, false: { fa: 'توصیه‌ای', en: 'Advisory' } }
export const DOC_ACT: Record<string, string> = WT({
  create: 'ثبت نظر', edit: 'ویرایش متن', send: 'ارسال برای مشاور', unsend: 'برگشت به میز کارفرما', drop: 'کنار گذاشتن', restore: 'بازگرداندن', internal: 'نگه‌داشتن به‌صورت داخلی', merge: 'تجمیع با نظر دیگر', conflict: 'علامت تناقض',
  remark: 'یادداشت', answer: 'پاسخ مشاور', close: 'تأیید و بستن', reopen: 'برگشت برای اصلاح', waive: 'عبور با مجوز', plan: 'مسئول و مهلت', place: 'تعیین محل در ویرایش تازه',
})
/** still between the two parties */
export const isLive = (s: CStatus) => s === 'open' || s === 'answered' || s === 'reopened'
export const isDone = (s: CStatus) => s === 'closed' || s === 'waived'
/** part of the official set (sent, or about to be) */
export const isOfficial = (s: CStatus) => s === 'draft' || isLive(s) || isDone(s)

export interface CFilter { q: string; state: '' | 'live' | 'mine' | 'answered' | 'done' | 'draft'; disc: string; kind: '' | Kind; level: '' | 'mandatory' | 'advisory'; aside: boolean }
export const NO_FILTER: CFilter = { q: '', state: '', disc: '', kind: '', level: '', aside: false }
const norm = (t: string) => cleanFa(t).toLowerCase()
export function filterComments(roots: BdComment[], replies: Map<string, BdComment[]>, f: CFilter, uid?: string | null): BdComment[] {
  const q = norm(f.q.trim())
  return roots.filter((c) => (f.aside || (c.status !== 'merged' && c.status !== 'dropped'))
    && (!f.state || (f.state === 'live' ? c.status === 'open' || c.status === 'reopened' : f.state === 'mine' ? c.author === uid : f.state === 'answered' ? c.status === 'answered' : f.state === 'done' ? isDone(c.status) : c.status === 'draft' || c.status === 'internal'))
    && (!f.disc || c.discipline === f.disc) && (!f.kind || c.kind === f.kind) && (!f.level || c.mandatory === (f.level === 'mandatory'))
    && (!q || norm([c.no ?? '', c.body, c.topic, c.quote, c.stdRef, c.discipline, c.authorName, ...(replies.get(c.id) ?? []).map((r) => r.body)].join(' ')).includes(q)))
}
export const byPlace = (a: BdComment, b: BdComment) => (a.no ?? 1e6) - (b.no ?? 1e6) || (a.page ?? 0) - (b.page ?? 0) || (a.geom?.[0]?.[1] ?? 0) - (b.geom?.[0]?.[1] ?? 0) || (a.createdAt < b.createdAt ? -1 : 1)
/** the name of a comment before it gets its official number: its turn among the drafts of the submission */
export function labelsOf(roots: BdComment[]): Map<string, string> {
  const m = new Map<string, string>(), turn = new Map<string, number>()
  for (const c of [...roots].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))) {
    if (c.no != null) { m.set(c.id, String(c.no)); continue }
    const n = (turn.get(c.cycleId) ?? 0) + 1; turn.set(c.cycleId, n); m.set(c.id, `P${n}`)
  }
  return m
}
export interface Counts { total: number; live: number; answered: number; done: number; draft: number; mandatoryOpen: number; late: number; conflicts: number }
export function countOf(roots: BdComment[], today: string): Counts {
  const n = (f: (c: BdComment) => boolean) => roots.filter(f).length
  return { total: n((c) => isOfficial(c.status)), live: n((c) => c.status === 'open' || c.status === 'reopened'), answered: n((c) => c.status === 'answered'), done: n((c) => isDone(c.status)), draft: n((c) => c.status === 'draft'),
    mandatoryOpen: n((c) => c.mandatory && (isLive(c.status) || c.status === 'draft')), late: n((c) => (c.status === 'open' || c.status === 'reopened') && !!c.dueOn && c.dueOn < today),
    conflicts: n((c) => c.status === 'draft' && !!c.conflictsWith && roots.some((x) => x.id === c.conflictsWith && x.status === 'draft')) }
}

// ── geometry
export type Box = { x: number; y: number; w: number; h: number }
export function boundsOf(g: Geom): Box {
  const xs = g.map((p) => p[0]), ys = g.map((p) => p[1]), x = Math.min(...xs), y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}
const r5 = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 1e5) / 1e5
export const roundGeom = (g: Geom): Geom => g.map(([x, y]) => [r5(x), r5(y)])
/** a freehand line with the points that do not change its look left out (at most 400) */
export function thin(g: Geom, eps = 0.0012): Geom {
  const out: Geom = []
  for (const p of g) { const l = out[out.length - 1]; if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) > eps) out.push(p) }
  return out.length > 400 ? out.filter((_, i) => i % Math.ceil(out.length / 400) === 0) : out
}
/** where the numbered pin stands: the start of an arrow, a corner of the others */
export function pinAt(shape: Shape, g: Geom): [number, number] {
  if (shape === 'point' || shape === 'note' || shape === 'arrow' || shape === 'line') return g[0]
  if (ONE_CLICK.includes(shape)) return [g[0][0] + 0.018, g[0][1] - 0.012]
  const b = boundsOf(shape === 'highlight' || ON_TEXT.includes(shape) ? g.slice(0, 2) : shape === 'callout' ? g.slice(1) : g)
  return [b.x + b.w, b.y]
}
/** a revision cloud: arcs of even size bulging outwards round the box, as an SVG path */
export function cloudPath(b: Box, arc = 14): string {
  const side = (x1: number, y1: number, x2: number, y2: number) => {
    const n = Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) / arc)); let s = ''
    for (let i = 1; i <= n; i++) { const r = Math.hypot(x2 - x1, y2 - y1) / n / 1.8; s += `A${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${(x1 + ((x2 - x1) * i) / n).toFixed(2)} ${(y1 + ((y2 - y1) * i) / n).toFixed(2)}` }
    return s
  }
  const { x, y } = b, X = b.x + b.w, Y = b.y + b.h
  return `M${x.toFixed(2)} ${y.toFixed(2)}${side(x, y, X, y)}${side(X, y, X, Y)}${side(X, Y, x, Y)}${side(x, Y, x, y)}Z`
}
/** the two strokes of an arrow head at its end */
export function arrowHead(a: [number, number], b: [number, number], size: number): [[number, number], [number, number]] {
  const t = Math.atan2(b[1] - a[1], b[0] - a[0])
  return [[b[0] - size * Math.cos(t - 0.45), b[1] - size * Math.sin(t - 0.45)], [b[0] - size * Math.cos(t + 0.45), b[1] - size * Math.sin(t + 0.45)]]
}
/** a point of the shown page (fractions, from its top left) in the PDF's own space, whatever the page's rotation */
export function toPdf(p: [number, number], view: { x: number; y: number; w: number; h: number }, rotate: number): [number, number] {
  const [u, v] = p, { x, y, w, h } = view
  switch (((rotate % 360) + 360) % 360) {
    case 90: return [x + v * w, y + u * h]
    case 180: return [x + (1 - u) * w, y + v * h]
    case 270: return [x + (1 - v) * w, y + (1 - u) * h]
    default: return [x + u * w, y + (1 - v) * h]
  }
}
/** the box of a callout beside the point it speaks of: [target, top left, bottom right] */
export function calloutGeom(target: [number, number], at: [number, number]): Geom {
  const w = 0.26, h = 0.07, x = Math.min(1 - w - 0.01, Math.max(0.01, at[0] - w / 2)), y = Math.min(1 - h - 0.01, Math.max(0.01, at[1] - h / 2))
  return [target, [x, y], [x + w, y + h]]
}
/** the box that holds the words of a text or callout marking */
export const wordsBox = (shape: Shape, g: Geom): Box | null => (shape === 'text' ? boundsOf(g) : shape === 'callout' ? boundsOf(g.slice(1)) : null)
type P2 = [number, number]
/** the later markings as plain lines (screen and PDF draw the same ones); `g` in the units of a page `w` wide */
export function linesFor(shape: Shape, g: P2[], w: number): P2[][] {
  const u = Math.max(5, w * 0.011), [x, y] = g[0]
  const pairs = () => Array.from({ length: Math.floor(g.length / 2) }, (_, i) => boundsOf(g.slice(i * 2, i * 2 + 2) as Geom))
  switch (shape) {
    case 'underline': return pairs().map((b) => [[b.x, b.y + b.h], [b.x + b.w, b.y + b.h]])
    case 'strike': return pairs().map((b) => [[b.x, b.y + b.h * 0.55], [b.x + b.w, b.y + b.h * 0.55]])
    case 'squiggle': return pairs().map((b) => { const n = Math.max(2, Math.round(b.w / (u * 0.45))); return Array.from({ length: n + 1 }, (_, i): P2 => [b.x + (b.w * i) / n, b.y + b.h + (i % 2 ? u * 0.22 : 0)]) })
    case 'caret': return [[[x - u * 0.6, y + u * 0.5], [x, y - u * 0.5], [x + u * 0.6, y + u * 0.5]]]
    case 'check': return [[[x - u * 0.8, y], [x - u * 0.2, y + u * 0.7], [x + u, y - u * 0.8]]]
    case 'cross': return [[[x - u * 0.7, y - u * 0.7], [x + u * 0.7, y + u * 0.7]], [[x + u * 0.7, y - u * 0.7], [x - u * 0.7, y + u * 0.7]]]
    case 'line': return [[g[0], g[g.length - 1]]]
    case 'ellipse': { const b = boundsOf(g as Geom); return [Array.from({ length: 49 }, (_, i): P2 => { const t = (i / 48) * 2 * Math.PI; return [b.x + (b.w / 2) * (1 + Math.cos(t)), b.y + (b.h / 2) * (1 + Math.sin(t))] })] }
    case 'text': case 'callout': {
      const b = boundsOf((shape === 'callout' ? g.slice(1) : g) as Geom), X = b.x + b.w, Y = b.y + b.h, box: P2[] = [[b.x, b.y], [X, b.y], [X, Y], [b.x, Y], [b.x, b.y]]
      if (shape === 'text') return [box]
      // the leader starts at the nearest point of the box
      const from: P2 = [Math.min(X, Math.max(b.x, x)), Math.min(Y, Math.max(b.y, y))], [p, q] = arrowHead(from, g[0], u * 0.9)
      return [box, [from, g[0]], [p, g[0], q]]
    }
    default: return []
  }
}
