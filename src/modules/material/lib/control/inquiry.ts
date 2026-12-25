import type { Inquiry, InquiryLine, Material, MtlDiscrepancy } from '../../types'
import type { Detected } from './discrepancies'
import type { RegisterRow } from './register'
import { DECISION_LABEL_FA } from './decisions.ts'
import { readTestNeed } from './employer.ts'
import { parseNum } from '../../../../lib/parseNum.ts'

type Tone = 'bad' | 'warn' | 'good' | 'neutral'
/** what stands in the line number of goods that came to the employer's list from an inquiry (022_store_inquiry.sql) */
export const OUTSIDE_MTO = 'خارج از MTO'

/** ask → wait → the employer gives it / the rest goes to the contractor */
export type InquiryStage = 'ask' | 'wait' | 'rest' | 'contractor' | 'employer' | 'other'
export const INQUIRY_STAGE_FA: Record<InquiryStage, { label: string; tone: Tone }> = {
  ask: { label: 'استعلام نشده', tone: 'bad' }, wait: { label: 'منتظر پاسخ انبار', tone: 'warn' }, rest: { label: 'به پیمانکار ابلاغ شود', tone: 'bad' },
  contractor: { label: 'به پیمانکار سپرده شد', tone: 'good' }, employer: { label: 'کارفرما تأمین می‌کند', tone: 'good' }, other: { label: 'نیاز به خرید ندارد', tone: 'neutral' },
}
export const INQUIRY_STATUS_FA: Record<Inquiry['status'], { label: string; tone: Tone }> = {
  draft: { label: 'پیش‌نویس', tone: 'warn' }, sent: { label: 'منتظر پاسخ', tone: 'warn' }, answered: { label: 'پاسخ ثبت شد', tone: 'good' }, cancelled: { label: 'بی‌پاسخ کنار گذاشته شد', tone: 'neutral' },
}

export interface InquiryRow {
  material: Material
  /** what the project still lacks beyond the contract and the employer's list */
  need: number
  /** the last letter that asked for it, and its line */
  inquiry: Inquiry | null; line: InquiryLine | null
  asked: number; byEmployer: number; byContractor: number
  stage: InquiryStage
  note: string
}

/** The goods that have to be bought beyond the contract, from the comparison of the three lists, each with how far its inquiry has come. */
export function inquiryRows(a: { materials: Material[]; detected: Pick<Detected, 'kind' | 'materialId' | 'diffQty' | 'fingerprint'>[]; discrepancies: Pick<MtlDiscrepancy, 'fingerprint' | 'status' | 'decision'>[]; inquiries: Inquiry[]; lines: InquiryLine[]; register: Pick<RegisterRow, 'type' | 'byEmployer' | 'qty' | 'material'>[] }): InquiryRow[] {
  const need = new Map(a.detected.filter((d) => (d.kind === 'qty_diff' || d.kind === 'not_in_contract') && (d.diffQty ?? 0) > 0).map((d) => [d.materialId, d]))
  const stored = new Map(a.discrepancies.map((d) => [d.fingerprint, d]))
  const sent = a.inquiries.filter((i) => i.status === 'sent' || i.status === 'answered').sort((x, y) => (y.issuedAt ?? '').localeCompare(x.issuedAt ?? ''))
  const lines = new Map<string, InquiryLine[]>(); for (const l of a.lines) lines.set(l.materialId, [...(lines.get(l.materialId) ?? []), l])
  const out: InquiryRow[] = []
  for (const m of a.materials) {
    const d = need.get(m.id), all = lines.get(m.id) ?? []
    const inquiry = sent.find((i) => all.some((l) => l.inquiryId === i.id)) ?? null, line = inquiry ? all.find((l) => l.inquiryId === inquiry.id)! : null
    if (!d && !line) continue
    const left = d?.diffQty ?? 0
    const byEmployer = all.filter((l) => l.employerItemId && sent.some((i) => i.id === l.inquiryId)).reduce((s, l) => s + l.accepted, 0)
    const bought = a.register.filter((r) => r.material.id === m.id && r.type !== 'deduct' && !r.byEmployer).reduce((s, r) => s + r.qty, 0)
    const s = d && stored.get(d.fingerprint), decision = s && s.status !== 'open' && s.status !== 'cleared' && s.decision && s.decision !== 'review' ? s.decision : null
    const handed = decision === 'extra' || decision === 'quote'
    let stage: InquiryStage
    if (inquiry?.status === 'sent') stage = 'wait'
    else if (left > 0) stage = handed ? 'contractor' : decision ? 'other' : line && line.qty - line.accepted >= left - 1e-6 ? 'rest' : 'ask'
    else stage = byEmployer > 0 ? 'employer' : bought > 0 ? 'contractor' : 'other'
    // a difference that was settled some other way without ever being asked is not a matter of this list
    if (stage === 'other' && !line) continue
    out.push({ material: m, need: left, inquiry, line, asked: line?.qty ?? 0, byEmployer, byContractor: stage === 'rest' ? left : stage === 'contractor' ? bought || left : bought, stage, note: decision && !handed ? DECISION_LABEL_FA[decision] : '' })
  }
  return out
}

/** The proposed subject, opening and requests of the letter to the employer's goods department; the writer completes them. */
export function suggestInquiry(x: { project: string; replyBy: string }): { subject: string; body: string; terms: string } {
  return {
    subject: 'استعلام موجودی انبارهای کارفرما برای اقلام مازاد بر پیمان',
    body: `با سلام و احترام\nپس از مقایسهٔ فهرست مقادیر (MTO) طراحی تفصیلی${x.project ? ` پروژهٔ «${x.project}»` : ''} با فهرست مقادیر پیمان و کالای در تعهد کارفرما، اقلام جدول زیر مازاد بر پیمان و مورد نیاز پروژه است. خواهشمند است پیش از ابلاغ خرید به پیمانکار، موجودی این اقلام در انبارهای کارفرما بررسی و نتیجه${x.replyBy ? ` حداکثر تا تاریخ ${x.replyBy}` : ''} اعلام شود.`,
    terms: [
      'مقدار قابل واگذاری به پروژه، انبار نگهداری و وضعیت هر قلم (نو، نیازمند تست، اورهال یا تعمیر) در ستون‌های خالی جدول نوشته شود.',
      'مشخصات کالای موجود (سایز، کلاس فشار، جنس و استاندارد) با جدول یکسان باشد. کالای مشابه با مشخصات کامل در ستون توضیح اعلام شود تا مشاور دربارهٔ کاربرد آن نظر دهد.',
      'گواهی مواد و سوابق خرید و نگهداری کالای موجود، در صورت وجود، پیوست شود.',
      'اقلامی که موجود نیست یا مناسب نباشد جهت خرید به پیمانکار ابلاغ می‌شود.',
    ].join('\n'),
  }
}

/** one line of the answer as it is being filled in */
export interface AnswerLine { id: string; available: number | null; suitable: boolean | null; accepted: number; place: string; testNeed: 'unknown' | 'none' | 'required'; note: string }
/** what is wrong with a line, or nothing. `max`: asked, and still needed */
export function answerError(l: AnswerLine, max: number): string {
  if (l.available == null) return 'موجودی نوشته نشده'
  if (l.available > 0 && l.suitable == null) return 'مناسب بودن مشخص نشده'
  if (l.available > 0 && l.suitable === false && !l.note.trim()) return 'علت نامناسب بودن لازم است'
  if (l.accepted > l.available + 1e-9) return 'بیشتر از موجودی است'
  if (l.accepted > max + 1e-9) return 'بیشتر از نیاز پروژه است'
  return ''
}
/** a change of what is there, or of whether it fits, proposes again how much of it is taken */
export function fillAnswer(l: AnswerLine, p: Partial<AnswerLine>, max: number): AnswerLine {
  const n = { ...l, ...p }
  if ('available' in p && !p.available) n.suitable = null
  if ('available' in p || 'suitable' in p) n.accepted = n.suitable ? Math.min(n.available ?? 0, max) : 0
  return n
}

export const REPLY_COLS = { uid: 'کد یکتا', qty: 'مقدار درخواستی', available: 'موجودی قابل واگذاری', suitable: 'مناسب است؟', place: 'انبار', test: 'تست، اورهال یا تعمیر', note: 'توضیح' } as const
const yes = (x: unknown): boolean | null => { const t = String(x ?? '').trim().toLowerCase(); return !t ? null : /^(خیر|نه|نیست|no|n|0)$|نامناسب|مناسب نیست/.test(t) ? false : /^(بله|بلی|آری|هست|مناسب.*|yes|y|1|ok)$/.test(t) ? true : null }
/** The form the store filled in, matched by the unique code. A blank stock cell stays unanswered; a stock without a word about fitness waits for one. */
export function readReply(rows: Record<string, unknown>[], lines: AnswerLine[], uidOf: (id: string) => string, maxOf: (id: string) => number): { lines: AnswerLine[]; found: number; unknown: number } {
  const by = new Map(rows.map((r) => [String(r[REPLY_COLS.uid] ?? '').trim(), r]))
  const known = new Set(lines.map((l) => uidOf(l.id)))
  let found = 0
  const next = lines.map((l) => {
    const r = by.get(uidOf(l.id)), raw = String(r?.[REPLY_COLS.available] ?? '').trim()
    if (!r || !raw || !/[0-9۰-۹٠-٩]/.test(raw)) return l
    found++
    const available = Math.max(0, parseNum(raw)), need = String(r[REPLY_COLS.test] ?? '').trim()
    return fillAnswer({ ...l, place: String(r[REPLY_COLS.place] ?? '').trim() || l.place, note: String(r[REPLY_COLS.note] ?? '').trim() || l.note, testNeed: need ? readTestNeed(need) : l.testNeed }, { available, suitable: available > 0 ? yes(r[REPLY_COLS.suitable]) : null }, maxOf(l.id))
  })
  return { lines: next, found, unknown: [...by.keys()].filter((k) => k && !known.has(k)).length }
}
