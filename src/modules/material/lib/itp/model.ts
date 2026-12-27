import type { ItpPoint } from './parse.ts'

/** What the server returns for the file of the goods (supabase/material/026). The rules live there; this file only names and arranges. */
export type Tone = 'bad' | 'warn' | 'good' | 'neutral'
export interface FileRef { path: string; name: string; paper?: string; point?: string; template?: boolean; rev?: string; at?: string; by?: string }
export type Rule = '' | 'H' | 'W' | 'A' | 'R'
export type PointStatus = 'open' | 'passed' | 'rejected' | 'waived'
export interface Point extends ItpPoint { id: string; rule: Rule; status: PointStatus; done_at: string | null; done_name: string; /** item numbers that hold it back */ blockers: string[] }
export type ItpStatus = 'draft' | 'submitted' | 'reviewed' | 'returned' | 'approved' | 'superseded'
export interface Itp { id: string; rev: number; kind: 'ITP' | 'QCP'; doc_no: string; title: string; standard: string; status: ItpStatus; files: FileRef[]; change_note: string; notice_days: number; review_note: string; authority: string; approval_ref: string; approved_at: string | null; submitted_at: string | null; prepared_name: string; reviewed_name: string; approved_name: string; points: Point[] }
export type VisitStatus = 'requested' | 'returned' | 'assigned' | 'reported' | 'analysed' | 'closed' | 'cancelled'
export type PointResult = 'accepted' | 'comments' | 'rejected' | 'reinspect' | 'not_done'
export interface ResultRow { point: string; result: PointResult; note: string; action?: string }
export type Verdict = 'release' | 'conditional' | 'hold' | 'reinspect'
export interface Visit {
  id: string; req_no: string; status: VisitStatus; mode: 'visit' | 'docs'; point: string; point_ids: string[]; place: string; contact: string; wanted_on: string | null; wanted_time: string; ready_note: string; attachments: FileRef[]; requested_at: string; requested_name: string
  arranger: 'contractor' | 'consultant'; attend: boolean | null; attend_note: string; attend_at: string | null; attend_name: string
  payer?: 'contractor' | 'consultant' | 'employer'; agency: string; inspector: string; inspector_id: string | null; agreed_on: string | null; call_note: string; report_no: string; visited_on: string | null; report_on: string | null; report_note: string; advice: string; report_files: FileRef[]; results: ResultRow[]; result: 'accepted' | 'conditional' | 'rejected' | 'not_done' | null; reported_name: string
  analysis: { summary?: string; findings?: string; risks?: string; advice?: string; verdict?: Verdict }; analysis_no: string; analysis_on: string | null; analysed_by: string | null; analysed_name: string; cover_files: FileRef[]; referred: boolean; decision: Verdict | null; decision_note: string; decided_at: string | null; decided_name: string
  log: { at: string; by: string | null; step: string; note: string }[]
}
export interface Waiver { id: string; point_id: string; item_no: string; point_title: string; reason: string; files: FileRef[]; status: 'requested' | 'supported' | 'approved' | 'refused' | 'cancelled'; handling: string; requested_by: string; requested_at: string; requested_name: string; consultant_at: string | null; consultant_ok: boolean | null; consultant_note: string; consultant_name: string; manager_at: string | null; manager_ok: boolean | null; manager_note: string; manager_name: string }
export interface Remark { id: string; point_id: string | null; item_no: string | null; kind: 'comment' | 'ncr'; code: string | null; disposition: string | null; body: string; action: string; files: FileRef[]; status: 'open' | 'answered' | 'closed'; made_at: string; made_name: string; due_on: string | null; answer: string; answer_files: FileRef[]; answered_at: string | null; answered_name: string; close_note: string; closed_at: string | null; closed_name: string }
export interface Release { id: string; note_no: string; qty: number; note: string; files: FileRef[]; status: 'issued' | 'confirmed' | 'returned'; issued_at: string; issued_name: string; decided_at: string | null; decided_name: string; decide_note: string }
/** an approved document of the engineering module: the file stays there, this version of it is named here */
export interface EngLink { kind: 'eng'; id: string; no: string; title: string; rev: string; path: string; name: string }
export interface BookDoc { id: string; chapter: number; title: string; need: 'required' | 'optional' | 'na'; na_reason: string; before_ship: boolean; files: FileRef[]; link: EngLink | null; status: 'missing' | 'submitted' | 'approved' | 'returned'; expires_on: string | null; note: string; submitted_name: string; decided_name: string }
export interface BookLine { chapter: number; sort: number; key: string; title: string; need: 'required' | 'optional' | 'na'; done: boolean; state: string }
export type Side = 'contractor' | 'consultant' | 'employer' | 'manager' | /** may open the file and prepare its plan */ 'maker'
export interface Gap { kind: string; label: string }
export interface Dossier {
  /** who calls the inspector of these goods, and the exception of these goods alone */ tpi: 'contractor' | 'consultant'; arranger: 'contractor' | 'consultant' | null
  id: string; master_project_id: string; code: string; po_id: string; po_number: string; material_id: string; title: string; qty: number; unit: string; serial: string; heat_no: string; manufacturer: string; place: string; status: 'open' | 'cancelled'; controlled: boolean; project: string | null
  book_rev: number; book_locked: boolean; book_closed_at: string | null; book_closed_name: string; book_note: string; released: number; sides: Side[]; itps: Itp[]; visits: Visit[]; waivers: Waiver[]; remarks: Remark[]; releases: Release[]; gaps: Gap[]; docs: BookDoc[]; book: BookLine[]; percent: number
  shipments: { no: string; on: string; qty: number; doc: string; status: string }[]; log: { at: string; name: string; step: string; note: string; item_no: string | null; data: Record<string, unknown> }[]
}
export interface DossierRow {
  id: string; code: string; title: string; qty: number; unit: string; serial: string; heat_no: string; manufacturer: string; po_id: string; material_id: string; po_number: string; status: 'open' | 'cancelled'; controlled: boolean; itp: { rev: number; status: ItpStatus } | null; itp_wait: ItpStatus | null
  stations: number; passed: number; current: string | null; visit: { no: string; status: VisitStatus; on: string | null } | null; waiver: string | null; ncr: number; comments: number; released: number; release_wait: boolean; book: number; book_rev: number; book_locked: boolean
}
export interface Template { id: string; code: string; title: string; discipline: string; /** the factory whose own plan it is */ maker: string; standard: string; rev: string; status: 'draft' | 'approved' | 'retired'; approval_ref: string; approved_on: string | null; source_name: string; source_path: string; note: string; created_at: string; count: number; holds: number; created_by: string | null; by_name: string; approver: string; points?: ItpPoint[] }
export interface Inspector { id: string; user_id: string; name: string; agency: string; active: boolean; valid_until: string | null; open: number; total: number }

export const RULE_FA: Record<Rule, { name: string; what: string }> = {
  H: { name: 'توقف (Hold)', what: 'فقط با بازدید بازرس و تأیید مشاور، یا Waiver با دو تأیید می‌گذرد' }, W: { name: 'نظارت حضوری (Witness)', what: 'با بازدید می‌گذرد؛ اگر دعوت به‌موقع بوده و بازرس نیامده، مشاور با گزارش سازنده می‌بندد' },
  A: { name: 'تأیید مدارک (Approval)', what: 'مدارک باید تأیید شود؛ بازدید لازم نیست' }, R: { name: 'مرور مدارک (Review)', what: 'مدارک باید بررسی شود؛ بازدید لازم نیست' }, '': { name: 'پایش (Monitor)', what: 'جلوی کار را نمی‌گیرد' },
}
export const RESULT_FA: Record<PointResult, { label: string; tone: Tone }> = { accepted: { label: 'قبول', tone: 'good' }, comments: { label: 'قبول با کامنت', tone: 'warn' }, rejected: { label: 'مردود', tone: 'bad' }, reinspect: { label: 'بازرسی مجدد لازم است', tone: 'warn' }, not_done: { label: 'انجام نشد', tone: 'neutral' } }
export const VISIT_FA: Record<VisitStatus, { label: string; tone: Tone; who: string }> = {
  requested: { label: 'منتظر بررسی مشاور', tone: 'warn', who: 'مشاور' }, returned: { label: 'برگشت به پیمانکار', tone: 'bad', who: 'پیمانکار' }, assigned: { label: 'نزد بازرس', tone: 'warn', who: 'بازرس' }, reported: { label: 'منتظر تحلیل مشاور', tone: 'warn', who: 'مشاور' },
  analysed: { label: 'منتظر تصمیم کارفرما', tone: 'warn', who: 'کارفرما' }, closed: { label: 'بسته شد', tone: 'good', who: '' }, cancelled: { label: 'لغو شد', tone: 'neutral', who: '' },
}
export const ITP_FA: Record<ItpStatus, { label: string; tone: Tone }> = { draft: { label: 'پیش‌نویس', tone: 'neutral' }, submitted: { label: 'منتظر بررسی مشاور', tone: 'warn' }, reviewed: { label: 'منتظر تصویب کارفرما', tone: 'warn' }, returned: { label: 'برگشت برای اصلاح', tone: 'bad' }, approved: { label: 'مصوب', tone: 'good' }, superseded: { label: 'منسوخ', tone: 'neutral' } }
export const VERDICT_FA: Record<Verdict, { label: string; tone: Tone }> = { release: { label: 'پذیرش', tone: 'good' }, conditional: { label: 'پذیرش مشروط', tone: 'warn' }, hold: { label: 'توقف تا رفع ایراد', tone: 'bad' }, reinspect: { label: 'بازرسی مجدد', tone: 'bad' } }
export const WAIVER_FA: Record<Waiver['status'], { label: string; tone: Tone }> = { requested: { label: 'منتظر نظر مشاور', tone: 'warn' }, supported: { label: 'مشاور موافق؛ منتظر مدیر پروژهٔ کارفرما', tone: 'warn' }, approved: { label: 'تأیید شد', tone: 'good' }, refused: { label: 'رد شد', tone: 'bad' }, cancelled: { label: 'پس گرفته شد', tone: 'neutral' } }
export const REMARK_FA: Record<Remark['status'], { label: string; tone: Tone }> = { open: { label: 'منتظر پاسخ پیمانکار', tone: 'bad' }, answered: { label: 'پاسخ داده شد', tone: 'warn' }, closed: { label: 'بسته شد', tone: 'good' } }
export const DOC_FA: Record<BookDoc['status'], { label: string; tone: Tone }> = { missing: { label: 'نرسیده', tone: 'bad' }, submitted: { label: 'منتظر تأیید مشاور', tone: 'warn' }, approved: { label: 'تأیید شد', tone: 'good' }, returned: { label: 'برگشت', tone: 'bad' } }
export const RELEASE_FA: Record<Release['status'], { label: string; tone: Tone }> = { issued: { label: 'منتظر تأیید مشاور', tone: 'warn' }, confirmed: { label: 'معتبر', tone: 'good' }, returned: { label: 'برگشت', tone: 'bad' } }
export const CHAPTERS: Record<number, string> = { 1: 'شناسنامه', 2: 'مدارک مهندسی مصوب', 3: 'ITP و QCP', 4: 'مدارک ساخت و گواهی‌ها', 5: 'درخواست‌ها و گزارش‌های بازرسی', 6: 'تحلیل مشاور و تصمیم کارفرما', 7: 'کامنت، NCR و Waiver', 8: 'Release Note', 9: 'بسته‌بندی و حمل', 10: 'نصب، بهره‌برداری و نگهداری', 11: 'انبارش و محافظت', 12: 'سایر مدارک' }
/** chapters a paper can be added to; the others fill themselves */
export const PAPER_CHAPTERS = [2, 4, 9, 10, 11, 12]
export const STEP_FA: Record<string, string> = {
  open: 'تشکیل پرونده', edit: 'اصلاح شناسنامه', cancel: 'لغو پرونده', itp_draft: 'پیش‌نویس ITP', itp_submit: 'ارسال ITP برای بررسی', itp_review: 'تأیید فنی ITP توسط مشاور', itp_return: 'برگشت ITP', itp_approve: 'تصویب ITP', itp_delete: 'حذف پیش‌نویس ITP',
  request: 'درخواست بازرسی', resubmit: 'ارسال دوبارهٔ درخواست', visit_assign: 'تخصیص بازرس', visit_attend: 'پاسخ مشاور به رونوشت', arranger: 'مسئول گرفتن بازرس', visit_return: 'برگشت درخواست', visit_cancel: 'لغو درخواست', visit_review: 'بررسی مدارک توسط مشاور', visit_report: 'گزارش بازرس', visit_back: 'برگشت گزارش به بازرس', visit_analyse: 'تحلیل مشاور', visit_decide: 'تصمیم کارفرما', passed: 'عبور از ایستگاه',
  ncr: 'صدور NCR', comment: 'ثبت کامنت', ncr_answer: 'پاسخ به NCR', ncr_close: 'بستن NCR', ncr_reopen: 'بازگشایی NCR', comment_answer: 'پاسخ به کامنت', comment_close: 'بستن کامنت', comment_reopen: 'بازگشایی کامنت',
  waiver_request: 'درخواست Waiver', waiver_cancel: 'پس‌گرفتن Waiver', waiver_support: 'موافقت مشاور با Waiver', waiver_approve: 'تأیید نهایی Waiver', waiver_refuse: 'رد Waiver', release_issue: 'صدور Release Note', release_confirm: 'تأیید Release Note', release_return: 'برگشت Release Note',
  doc_add: 'سطر تازهٔ Final Book', doc_attach: 'بارگذاری مدرک', doc_approve: 'تأیید مدرک', doc_return: 'برگشت مدرک', doc_need: 'تغییر الزام مدرک', doc_delete: 'حذف سطر خالی', book_close: 'تحویل Final Book', book_reopen: 'بازگشایی Final Book',
}

/** where a station stands for the eye: done, waived, rejected, waiting somewhere, ready to ask for, locked, or not asked at all */
export type Look = 'passed' | 'waived' | 'rejected' | 'busy' | 'ready' | 'locked' | 'free' | 'release'
export const LOOK_FA: Record<Look, string> = { passed: 'گذشته', waived: 'با Waiver گذشته', rejected: 'مردود', busy: 'در جریان', ready: 'آمادهٔ درخواست', locked: 'قفل', free: 'بدون کنترل', release: 'با Release Note بسته می‌شود' }
export function lookOf(p: Pick<Point, 'id' | 'rule' | 'status' | 'release' | 'blockers'>, busy: Set<string>): Look {
  if (p.status === 'passed' || p.status === 'waived') return p.status
  if (p.release) return 'release'
  if (!p.rule) return 'free'
  if (busy.has(p.id)) return 'busy'
  if (p.status === 'rejected') return 'rejected'
  return p.blockers.length ? 'locked' : 'ready'
}
export const OPEN_VISIT: VisitStatus[] = ['requested', 'returned', 'assigned', 'reported', 'analysed']
/** stations that wait in a visit or a waiver */
export const busyPoints = (d: Pick<Dossier, 'visits' | 'waivers'>): Set<string> => new Set([...d.visits.filter((v) => OPEN_VISIT.includes(v.status)).flatMap((v) => v.point_ids), ...d.waivers.filter((w) => w.status === 'requested' || w.status === 'supported').map((w) => w.point_id)])

/** the points in their stages, in the order of the plan */
export function stagesOf<T extends ItpPoint>(points: T[]): { stage: string; title: string; points: T[] }[] {
  const out = new Map<string, { stage: string; title: string; points: T[] }>()
  for (const p of points) { const s = out.get(p.stage) ?? { stage: p.stage, title: p.stageTitle || p.title, points: [] }; s.points.push(p); out.set(p.stage, s) }
  return [...out.values()]
}
/** the stage as one mark of the line: the worst of what it still holds */
export function stageLook(points: Pick<Point, 'id' | 'rule' | 'status' | 'release' | 'blockers'>[], busy: Set<string>): Look {
  const looks: Look[] = points.map((p) => lookOf(p, busy)).filter((l) => l !== 'free')
  for (const l of ['rejected', 'busy', 'ready', 'locked', 'release'] as Look[]) if (looks.includes(l)) return l
  return looks.includes('waived') ? 'waived' : looks.length ? 'passed' : 'free'
}
/** which stations can go into one request with those already ticked: everything still in the way must be in it too */
export function canAskWith(p: Point, picked: Point[], all: Point[], busy: Set<string>): boolean {
  const l = lookOf(p, busy)
  if (l !== 'ready' && l !== 'rejected' && l !== 'locked') return false
  const nos = new Set(picked.map((x) => x.no))
  return p.blockers.every((no) => nos.has(no) && !busy.has(all.find((x) => x.no === no)?.id ?? ''))
}

/** the state of a visit in words; one the contractor calls does not wait for the consultant before the report */
export const visitLook = (v: Pick<Visit, 'status' | 'mode' | 'arranger'>): { label: string; tone: Tone; who: string } => (v.status === 'requested' && v.arranger === 'contractor' && v.mode === 'visit' ? { label: 'بازرس دعوت نشده است', tone: 'bad', who: 'پیمانکار' } : VISIT_FA[v.status])
export type VisitMove = 'attend' | 'fix' | 'assign' | 'review' | 'return' | 'analyse' | 'back' | 'decide' | 'cancel'
export const VISIT_MOVE_FA: Record<VisitMove, string> = { attend: 'پاسخ به رونوشت (حضور در بازرسی)', fix: 'اصلاح و ارسال دوباره', assign: 'تخصیص بازرس', review: 'بستن با بررسی مدارک', return: 'برگشت به پیمانکار', analyse: 'تحلیل گزارش بازرس', back: 'برگشت به بازرس', decide: 'تصمیم کارفرما', cancel: 'لغو درخواست' }
/** what these sides may do with the visit; the first is the next step. Same rules as mtl_visit_step */
export function visitMoves(v: Pick<Visit, 'status' | 'mode' | 'point' | 'analysed_by' | 'wanted_on' | 'arranger' | 'attend'>, sides: Side[], uid: string | null, today: string): VisitMove[] {
  const s = (x: Side) => sides.includes(x), out: VisitMove[] = [], own = v.arranger === 'contractor'
  if (own && s('contractor') && (v.status === 'requested' || v.status === 'assigned')) out.push('assign')
  if (s('consultant')) {
    const papers = v.mode === 'docs', noShow = v.point === 'witness' && !!v.wanted_on && v.wanted_on < today
    if (v.status === 'requested') out.push(...(own ? (papers || noShow ? ['review'] : []) : papers ? ['review', 'assign'] : noShow ? ['assign', 'review'] : ['assign']) as VisitMove[], ...(own && !papers ? [] : ['return'] as VisitMove[]))
    if (v.status === 'assigned') out.push(...(own && v.attend == null && !papers ? ['attend'] : []) as VisitMove[], ...(papers || noShow ? ['review'] : []) as VisitMove[], ...(own ? (v.attend != null ? ['attend'] : []) : ['assign']) as VisitMove[])
    if (v.status === 'reported') out.push('analyse', 'back')
  }
  if (s('contractor') && (v.status === 'returned' || v.status === 'requested')) out.push('fix')
  if (v.status === 'analysed' && s('employer') && v.analysed_by !== uid) out.push('decide')
  if ((v.status === 'requested' || v.status === 'returned') && (s('consultant') || s('contractor')) || (v.status === 'assigned' && s(own ? 'contractor' : 'consultant'))) out.push('cancel')
  return out
}

/** what differs between two revisions of the plan, station by station */
export interface PlanChange { no: string; title: string; what: 'new' | 'gone' | 'changed'; fields: string[] }
export function planDiff(from: ItpPoint[], to: ItpPoint[]): PlanChange[] {
  const F: [keyof ItpPoint, string][] = [['title', 'عنوان'], ['c', 'کد مشاور'], ['t', 'کد بازرس'], ['criteria', 'معیار پذیرش'], ['reference', 'مرجع'], ['stage', 'مرحله'], ['frequency', 'میزان بازرسی'], ['procedure', 'دستورالعمل']]
  const old = new Map(from.map((p) => [p.no, p])), now = new Map(to.map((p) => [p.no, p]))
  const papers = (p: ItpPoint) => [...p.papers].sort().join('|')
  return [
    ...to.flatMap((p): PlanChange[] => { const o = old.get(p.no); if (!o) return [{ no: p.no, title: p.title, what: 'new', fields: [] }]; const f = F.filter(([k]) => String(o[k] ?? '') !== String(p[k] ?? '')).map(([, l]) => l); if (papers(o) !== papers(p)) f.push('مدارک لازم'); return f.length ? [{ no: p.no, title: p.title, what: 'changed', fields: f }] : [] }),
    ...from.filter((p) => !now.has(p.no)).map((p) => ({ no: p.no, title: p.title, what: 'gone' as const, fields: [] })),
  ]
}
/** what is wrong with a plan before it is saved: [number of the row, words]; the server refuses the same */
export function planErrors(points: ItpPoint[]): [row: number, text: string][] {
  const seen = new Set<string>(), out: [number, string][] = []
  points.forEach((p, i) => {
    if (!p.no.trim()) out.push([i, 'شماره ندارد']); else if (seen.has(p.no.trim())) out.push([i, `شمارهٔ ${p.no} تکراری است`])
    seen.add(p.no.trim())
    if (!p.title.trim()) out.push([i, 'عنوان ندارد'])
    if (!p.stage.trim()) out.push([i, 'مرحله ندارد'])
  })
  return out
}

/** what comes next for these goods and whose turn it is: the sentence at the top of the file */
export interface NextStep { text: string; who: string; tab: 'plan' | 'stations' | 'visits' | 'remarks' | 'waivers' | 'release' | 'book'; tone: Tone }
export function nextStep(d: Pick<Dossier, 'status' | 'itps' | 'visits' | 'waivers' | 'remarks' | 'releases' | 'gaps' | 'released' | 'qty' | 'percent' | 'book_locked'>): NextStep {
  if (d.status === 'cancelled') return { text: 'این پرونده لغو شده است', who: '', tab: 'stations', tone: 'neutral' }
  const plan = d.itps.find((i) => i.status === 'approved'), draft = d.itps.find((i) => i.status !== 'approved' && i.status !== 'superseded')
  const planStep = (i: Itp | undefined): NextStep => (!i ? { text: 'ITP این کالا را از کتابخانه انتخاب یا بارگذاری کنید', who: 'پیمانکار', tab: 'plan', tone: 'warn' }
    : i.status === 'submitted' ? { text: `ITP ویرایش ${i.rev.toLocaleString('fa-IR')} باید بررسی شود`, who: 'مشاور', tab: 'plan', tone: 'warn' } : i.status === 'reviewed' ? { text: `ITP ویرایش ${i.rev.toLocaleString('fa-IR')} باید تصویب شود`, who: 'کارفرما', tab: 'plan', tone: 'warn' }
      : { text: i.status === 'returned' ? `ITP ویرایش ${i.rev.toLocaleString('fa-IR')} برگشت خورده است؛ اصلاح و دوباره ارسال شود` : `پیش‌نویس ITP ویرایش ${i.rev.toLocaleString('fa-IR')} تکمیل و ارسال شود`, who: 'پیمانکار', tab: 'plan', tone: i.status === 'returned' ? 'bad' : 'warn' })
  if (!plan) return planStep(draft)
  if (d.book_locked) return { text: 'Final Book تحویل بهره‌بردار شده است', who: '', tab: 'book', tone: 'good' }
  const v = [...d.visits].reverse().find((x) => OPEN_VISIT.includes(x.status))
  if (v) return { text: `${v.req_no}: ${visitLook(v).label}`, who: visitLook(v).who, tab: 'visits', tone: v.status === 'returned' ? 'bad' : 'warn' }
  const w = d.waivers.find((x) => x.status === 'requested' || x.status === 'supported')
  if (w) return { text: `Waiver ایستگاه ${w.item_no}: ${WAIVER_FA[w.status].label}`, who: w.status === 'requested' ? 'مشاور' : 'مدیر پروژهٔ کارفرما', tab: 'waivers', tone: 'warn' }
  const open = d.remarks.find((r) => r.status === 'open')
  if (open) return { text: `${open.kind === 'ncr' ? open.code ?? 'NCR' : 'کامنت'}${open.item_no ? ` در ایستگاه ${open.item_no}` : ''} پاسخ می‌خواهد`, who: 'پیمانکار', tab: 'remarks', tone: 'bad' }
  const point = plan.points.find((p) => p.rule && !p.release && (p.status === 'open' || p.status === 'rejected') && !p.blockers.length)
  if (point) return { text: point.status === 'rejected' ? `بازرسی مجدد ایستگاه ${point.no} درخواست شود` : `ایستگاه ${point.no} «${point.title}» آمادهٔ درخواست بازرسی است`, who: 'پیمانکار', tab: 'stations', tone: 'warn' }
  if (d.remarks.some((r) => r.status === 'answered')) return { text: 'پاسخ پیمانکار به کامنت یا NCR بررسی شود', who: 'مشاور', tab: 'remarks', tone: 'warn' }
  if (d.releases.some((r) => r.status === 'issued')) return { text: 'Release Note بازرس تأیید شود', who: 'مشاور', tab: 'release', tone: 'warn' }
  if (d.released < d.qty) { const docs = d.gaps.filter((g) => g.kind === 'doc'); return docs.length ? { text: `${docs.length.toLocaleString('fa-IR')} مدرک پیش از حمل هنوز تأیید نشده است`, who: 'پیمانکار و مشاور', tab: 'book', tone: 'warn' } : { text: 'همهٔ ایستگاه‌ها گذشته است؛ Release Note صادر شود', who: 'بازرس', tab: 'release', tone: 'good' } }
  if (draft) return planStep(draft)
  return d.percent < 100 ? { text: `Final Book ${d.percent.toLocaleString('fa-IR')}٪ کامل است؛ مدارک باقی‌مانده تکمیل شود`, who: 'پیمانکار و مشاور', tab: 'book', tone: 'warn' } : { text: 'Final Book کامل است؛ تحویل و قفل شود', who: 'کارفرما', tab: 'book', tone: 'good' }
}

/** the stations of a second plan put after those of the first (the coating of a pipe after its making): its stages and numbers get a letter of their own */
export function joinPlans(first: ItpPoint[], second: ItpPoint[]): ItpPoint[] {
  if (!first.length) return second
  const used = new Set(first.flatMap((p) => [p.no, p.stage])), mark = ['B', 'C', 'D', 'E', 'F', 'G'].find((m) => ![...used].some((x) => x.startsWith(m))) ?? 'X'
  return [...first, ...second.map((p) => ({ ...p, stage: `${mark}${p.stage}`, no: `${mark}${p.no}` }))]
}
