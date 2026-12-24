/** «تثبیت طراحی»: the operator's comments, the design review, the certificate and the changes after it. The rules are the database's (execution/084); here is what the pages read from them. */
import { WT } from '../words'
import { staleOf, type Copy, type Release } from './releaseCore.ts'
export type Answer = 'none' | 'no_objection' | 'comment' | 'reservation' | 'lapsed'
export type Silence = 'meeting' | 'accept' | 'remind'
export interface LogLine { at: string; name: string; act: string; note: string }
export interface PackItem { id: string; doc_id: string; cycle_id: string; rev: string; answer: Answer; answer_on: string | null; answer_name: string; source: 'account' | 'letter' | null; ref_no: string; ref_date: string | null; file_path: string | null; file_name: string | null; note: string; recorded_by: string }
export interface Rule { days: number; silence: Silence; basis: string; remind: number }
export interface Pack { id: string; no: number; code: string; subject: string; body: string; recipient: string; letter_no: string; letter_date: string; file_path: string | null; file_name: string | null; days: number; due_on: string; rule: Rule; reminded_on: string | null; remind_no: string; due2: string | null; status: 'sent' | 'void'; sent_name: string; sent_at: string; log: LogLine[]; items: PackItem[] }
export type Outcome = 'clarified' | 'rejected' | 'apply' | 'reserved'
export interface Point { id: string; no: number; doc_id: string | null; cycle_id: string | null; rev: string; item_id: string | null; origin: 'operator' | 'meeting' | 'stakeholder'; kind: 'comment' | 'reservation'; body: string; by_name: string; owner_id: string | null; owner_name: string; due_on: string | null; status: 'open' | 'answered' | 'settled'; answer: string; answer_name: string; answered_at: string | null; outcome: Outcome | null; decision: string; decided_name: string; decided_at: string | null; review_id: string | null; created_at: string; log: LogLine[] }
export interface Review { id: string; title: string; meeting_id: string | null; starts_at: string | null; location: string | null; meeting_status: string | null; minutes_id: string | null; code: string | null; held_on: string | null; status: string | null; can_see: boolean; resolutions: { title: string; owner: string | null; due: string | null; status: string }[] | null }
export type FreezeStatus = 'preparing' | 'signing' | 'frozen' | 'superseded' | 'rejected'
export interface FreezeDoc { doc_id: string; cycle_id: string; pos: number; doc_no: string; title: string; discipline: string; rev: string; approved_on: string | null; file_sha256: string | null; afd_rev: string | null; afd_sha256: string | null; change: 'new' | 'same' | 'revised'; prev_rev: string | null; change_note: string; cr: string | null; has_file: boolean; has_afd: boolean; /** sample files of the demo project */ file: string | null; afd: string | null }
export interface FreezePerson { user_id: string; title: string; name: string; state: 'pending' | 'signed' | 'rejected' | 'skipped'; at: string | null; auth: string | null; note: string | null; level: number }
export interface External { name: string; org: string; letter_no: string; letter_date: string }
export interface Freeze { id: string; no: number; code: string; note: string; waived: Record<string, string>; external: External[]; status: FreezeStatus; prev_id: string | null; reason: string; frozen_on: string | null; created_name: string; created_at: string; sent_at: string | null; checked_at: string | null; checked_bad: { no: string; kind: string; why: string }[] | null; log: LogLine[]; my_turn: boolean; proxy: boolean; esg: string | null; version_id: string | null; sha256: string | null; version: number | null; check: string | null; people: FreezePerson[]; docs: FreezeDoc[] }
export interface ImpactRow { id: string; no: string; title: string; depth: number; via: string; rev: string | null; approved_on: string | null; rounds: number; critical: boolean; afd: boolean; frozen: boolean; earned: number }
export interface Change { cr_id: string; freeze_id: string; docs: string[]; scope: string[]; impact: ImpactRow[]; by_name: string; at: string; released_at: string | null; released_name: string; closed_by: string | null; number: string; title: string; status: string; reason: string; proposed_cost: number; proposed_days: number; approved_cost: number | null; approved_days: number | null; approved_at: string | null }
export interface Candidate { user_id: string; name: string; key: string; title: string; level: number }
export interface FreezeData { rule: Rule; head: boolean; operator: boolean; operator_only: boolean; write: boolean; approve: boolean; packs: Pack[]; points: Point[]; reviews: Review[]; freezes: Freeze[]; changes: Change[]; signers: Candidate[] | null; /** execution/090 */ releases?: Release[]; copies?: Copy[] }
export type GateKey = 'approved' | 'cases' | 'stopped' | 'points' | 'applied' | 'operator' | 'meeting' | 'basis' | 'file' | 'afd'
export interface Gate { key: GateKey; hard: boolean; n: number; bad: { no: string; note: string }[] }

export const ANSWER_FA: Record<Answer, string> = { none: 'بی‌پاسخ', no_objection: 'بدون نظر', comment: 'با نظر', reservation: 'با تحفظ', lapsed: 'تعیین تکلیف بدون پاسخ' }
export const ANSWER_COLOR: Record<Answer, string> = { none: '#94a3b8', no_objection: '#16a34a', comment: '#0284c7', reservation: '#d97706', lapsed: '#7c3aed' }
export const SILENCE_FA: Record<Silence, string> = { meeting: 'تصمیم در جلسهٔ بازبینی طراحی', accept: 'سکوت به منزلهٔ عدم اعتراض', remind: 'یادآوری رسمی، سپس عدم اعتراض' }
export const SILENCE_NOTE: Record<Silence, string> = WT({
  meeting: 'سکوت به‌خودی‌خود اثری ندارد. تکلیف مدارک بی‌پاسخ در جلسهٔ بازبینی طراحی تعیین و به صورت‌جلسهٔ نهایی مستند می‌شود.',
  accept: 'پس از پایان مهلت، رئیس مهندسی با استناد به بند قرارداد یا دستورالعمل، مدرک را بدون اعتراض ثبت می‌کند.',
  remind: 'پس از پایان مهلت، نامهٔ یادآوری با مهلت دوم ارسال می‌شود. اگر باز هم پاسخی نرسد، مدرک با استناد به بند قرارداد بدون اعتراض ثبت می‌شود.',
})
export const ORIGIN_FA: Record<Point['origin'], string> = { operator: 'بهره‌بردار', meeting: 'جلسهٔ بازبینی', stakeholder: 'ذی‌نفع دیگر' }
export const OUTCOME_FA: Record<Outcome, string> = { clarified: 'با توضیح برطرف شد', rejected: 'پذیرفته نشد', apply: 'در ویرایش تازه اعمال شود', reserved: 'به‌عنوان تحفظ در گواهی بماند' }
export const FREEZE_FA: Record<FreezeStatus, string> = { preparing: 'در حال آماده‌سازی', signing: 'در گردش امضا', frozen: 'معتبر و جاری', superseded: 'جایگزین‌شده', rejected: 'برگشت‌خورده' }
export const FREEZE_COLOR: Record<FreezeStatus, string> = { preparing: '#64748b', signing: '#d97706', frozen: '#0d9488', superseded: '#94a3b8', rejected: '#dc2626' }
/** each gate as a thing that holds, and what to do while it does not */
export const GATE_FA: Record<GateKey, { ok: string; todo: string; tab?: 'transmittals' | 'validity' | 'register' | 1 | 2 }> = WT({
  approved: { ok: 'همهٔ مدارک تأیید نهایی دارند', todo: 'مدرکی که تأیید نهایی ندارد تثبیت نمی‌شود', tab: 'transmittals' },
  cases: { ok: 'هیچ ارزیابی اعتبار فنی باز نیست', todo: 'اثر تغییر مراجع باید تعیین و تأیید شود', tab: 'validity' },
  stopped: { ok: 'کاربرد هیچ مدرکی متوقف نیست', todo: 'توقف کاربرد باید برداشته شود', tab: 'validity' },
  points: { ok: 'همهٔ نظرها تعیین تکلیف شده‌اند', todo: 'نظر باز باید تعیین تکلیف شود', tab: 2 },
  applied: { ok: 'نظرهای پذیرفته‌شده در ویرایش تازه آمده‌اند', todo: 'ویرایش تازهٔ مدرک باید تأیید شود', tab: 'transmittals' },
  operator: { ok: 'بهره‌بردار دربارهٔ همهٔ مدارک پاسخ داده است', todo: 'برای این مدارک پاسخی ثبت نشده است', tab: 1 },
  meeting: { ok: 'جلسهٔ بازبینی طراحی با صورت‌جلسهٔ نهایی برگزار شده است', todo: 'جلسه‌ای با صورت‌جلسهٔ نهایی پیوند نشده است', tab: 2 },
  basis: { ok: 'مراجع همهٔ مدارک ثبت شده است', todo: 'بدون ثبت مراجع، اثر تغییرات بعدی دیده نمی‌شود', tab: 'validity' },
  file: { ok: 'فایل ویرایش تأییدشده موجود است', todo: 'بدون فایل، اثر انگشتی در گواهی نمی‌آید', tab: 'transmittals' },
  afd: { ok: 'نسخهٔ AFD همهٔ مدارک بارگذاری شده است', todo: 'نسخهٔ AFD بارگذاری نشده است', tab: 'register' },
})
export const CR_FA: Record<string, string> = { draft: 'پیش‌نویس', submitted: 'ثبت‌شده', evaluating: 'در حال ارزیابی', awaiting_approval: 'در انتظار تصویب', approved: 'مصوب', rejected: 'ردشده', returned: 'عودت‌شده', implementing: 'در حال اجرا', implemented: 'اجراشده', closed: 'بسته‌شده', cancelled: 'لغوشده' }

/** the term that runs now: the second one after a reminder */
export const dueOf = (p: Pick<Pack, 'due_on' | 'due2'>) => p.due2 ?? p.due_on
export type PackState = 'void' | 'answered' | 'waiting' | 'overdue'
export const packState = (p: Pack, today: string): PackState => (p.status === 'void' ? 'void' : p.items.every((i) => i.answer !== 'none') ? 'answered' : today > dueOf(p) ? 'overdue' : 'waiting')
/** what may be done about the silent documents of a package today, by the rule it was sent under */
export function silenceStep(p: Pack, today: string): 'wait' | 'remind' | 'lapse' | null {
  const s = packState(p, today); if (s === 'answered' || s === 'void') return null
  if (s === 'waiting') return 'wait'
  return p.rule.silence === 'remind' && !p.due2 ? 'remind' : 'lapse'
}
export const countAnswers = (items: Pick<PackItem, 'answer'>[]): Record<Answer, number> => { const c = { none: 0, no_objection: 0, comment: 0, reservation: 0, lapsed: 0 }; for (const i of items) c[i.answer]++; return c }
/** the latest thing said about each document by the operator */
export function answerOf(docId: string, packs: Pack[]): { pack: Pack; item: PackItem } | null {
  for (const pack of [...packs].sort((a, b) => b.no - a.no)) if (pack.status === 'sent') { const item = pack.items.find((i) => i.doc_id === docId); if (item) return { pack, item } }
  return null
}
export const currentFreeze = (f: Freeze[]) => f.find((x) => x.status === 'frozen') ?? null
export const liveFreeze = (f: Freeze[]) => f.find((x) => x.status === 'preparing' || x.status === 'signing') ?? null
/** a change request on its way: written → decided in the change module → documents opened → closed by a new certificate */
export type ChangeStage = 'dead' | 'deciding' | 'approved' | 'revising' | 'done'
export const changeStage = (c: Change): ChangeStage => (c.closed_by ? 'done' : c.released_at ? 'revising' : c.status === 'rejected' || c.status === 'cancelled' ? 'dead' : c.approved_at && ['approved', 'implementing', 'implemented', 'closed'].includes(c.status) ? 'approved' : 'deciding')
export const CHANGE_FA: Record<ChangeStage, string> = { dead: 'بدون اثر', deciding: 'در مدیریت تغییر', approved: 'مصوب؛ منتظر بازگشایی', revising: 'در حال بازنگری', done: 'در گواهی تازه ثبت شد' }

export type StageNo = 1 | 2 | 3 | 4 | 5
export interface Stage { no: StageNo; title: string; line: string; tone: 'idle' | 'now' | 'done' | 'bad'; count: number }
const fa = (n: number) => n.toLocaleString('fa-IR')
/** the five stations with where each stands; `count` = what waits for this very person */
export function stages(d: FreezeData, today: string, uid: string | null): Stage[] {
  const sent = d.packs.filter((p) => p.status === 'sent'), all = sent.flatMap((p) => p.items), silent = all.filter((i) => i.answer === 'none').length, late = sent.filter((p) => packState(p, today) === 'overdue')
  const open = d.points.filter((p) => p.status !== 'settled'), final = d.reviews.filter((r) => r.status === 'final').length, now = currentFreeze(d.freezes), live = liveFreeze(d.freezes), ch = d.changes.map(changeStage), busy = ch.filter((s) => s === 'deciding' || s === 'approved' || s === 'revising').length, out = (d.releases ?? []).filter((r) => r.status === 'issued'), owed = out.filter((r) => staleOf(r).length).length
  return [
    { no: 1, title: 'نظر بهره‌بردار', tone: late.length ? 'bad' : silent ? 'now' : all.length ? 'done' : 'idle', line: !all.length ? 'هنوز ارسال نشده' : late.length ? `${fa(late.reduce((s, p) => s + countAnswers(p.items).none, 0))} مدرک، مهلت گذشته` : silent ? `${fa(silent)} مدرک منتظر پاسخ` : `${fa(all.length)} مدرک پاسخ گرفته`, count: d.operator ? silent : d.head ? late.length : 0 },
    { no: 2, title: 'بازبینی طراحی', tone: open.length ? 'now' : final || d.points.length ? 'done' : 'idle', line: open.length ? `${fa(open.length)} نظر باز` : final ? `${fa(final)} جلسه با صورت‌جلسهٔ نهایی` : d.points.length ? 'نظر بازی نیست' : 'جلسه‌ای ثبت نشده', count: d.head ? open.filter((p) => p.status === 'answered').length : open.filter((p) => p.status === 'open' && p.owner_id === uid).length },
    { no: 3, title: 'تثبیت', tone: live ? 'now' : now ? 'done' : 'idle', line: live ? `${live.code}: ${FREEZE_FA[live.status]}` : now ? `گواهی \u2068Rev ${fa(now.no)}\u2069، ${fa(now.docs.length)} مدرک` : 'گواهی صادر نشده', count: live?.my_turn ? 1 : 0 },
    { no: 4, title: 'تغییرات پس از تثبیت', tone: busy ? 'now' : ch.includes('done') ? 'done' : 'idle', line: busy ? `${fa(busy)} درخواست باز` : now ? 'تغییر بازی نیست' : 'پس از صدور گواهی', count: d.head ? ch.filter((s) => s === 'approved').length : 0 },
    { no: 5, title: 'تحویل مدارک مهرشده', tone: owed ? 'bad' : out.length ? 'done' : 'idle', line: owed ? `${fa(owed)} گیرنده نسخهٔ قدیمی دارد` : out.length ? `${fa(out.length)} بستهٔ تحویل‌شده` : now ? `${fa(d.copies?.length ?? 0)} مدرک مهرشدهٔ آماده` : 'پس از صدور گواهی', count: d.head ? owed : 0 },
  ]
}
/** the station to open first: where this person is awaited, else where the work stands */
export const firstStage = (s: Stage[]): StageNo => (s.find((x) => x.count > 0) ?? [...s].reverse().find((x) => x.tone === 'now' || x.tone === 'bad') ?? (s[2].tone === 'done' ? s[2] : s.find((x) => x.tone === 'idle') ?? s[0])).no
