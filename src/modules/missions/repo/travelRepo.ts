import { supabase, friendlyErrorMessage } from '../platform'
import { usesPaths } from '../../../lib/urlState'
import type { Amounts, CityRate, RateYear } from '../lib/claim'
import { penaltiesOf, type ChangeKind, type ChangeReason, type RequestKind } from '../lib/requests'
import { readRules, type AllowanceRules, type Counts, type Leg, type LodgingType, type Participant, type Ticket, type Transport, type Direction } from '../lib/travel'

/**
 * Travellers, trips, tickets and allowances of a mission (supabase/missions/002_travel_allowances.sql).
 * Identity of people with a Farin account is read live from the user centre (ms_participant_identity), never stored here.
 */

type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

const KNOWN: Record<string, string> = {
  legs_incomplete: 'مسیر رفت و برگشت کامل نیست: مبدأ، مقصد، تاریخ و ساعت پیشنهادی و وسیلهٔ نقلیهٔ هر دو مسیر لازم است.',
  tickets_incomplete: 'برای همهٔ مسافران در مسیرهای هوایی، ریلی و اتوبوس بلیت (با تاریخ و ساعت قطعی) ثبت نشده است.',
  allowances_not_approved: 'اقلام مشمول هزینهٔ مأموریت هنوز تأیید نشده است.',
  allowances_incomplete: 'اقلام هزینه برای همهٔ مسافران (کارکنان طرح) محاسبه و ذخیره نشده است.',
  claim_not_confirmed: 'کلیم هنوز به تأیید متقاضی و مجری طرح نرسیده است.',
  participant_name_required: 'نام همراه لازم است.',
  ms_participants_user: 'این شخص قبلاً به‌عنوان همراه اضافه شده است.',
  user_hr_info_personnel_code: 'این کد پرسنلی برای کاربر دیگری ثبت شده است.',
  cannot_approve_own: 'تأیید یا امضای مأموریتِ خودتان (درخواست، گزارش یا اقلام هزینه) مجاز نیست.',
  signature_required: 'ابتدا امضای نمونهٔ خود را در پروفیل کاربری ثبت کنید؛ همان امضا روی فرم درج می‌شود.',
  not_signable: 'فرم مأموریت لغوشده یا ردشده امضا نمی‌شود.',
  comment_required: 'دلیل را بنویسید.',
  signatures_missing: 'هر سه امضای فرم درخواست تهیهٔ بلیت لازم است: متقاضی، مجری طرح و امور اداری.',
  change_note_required: 'توضیح کوتاهی دربارهٔ دلیل بنویسید.',
  request_open: 'برای همین مسیر یک درخواست باز هست؛ ابتدا همان تعیین تکلیف یا پس گرفته شود.',
  extend_end: 'پایان تازه باید بعد از پایان فعلی مأموریت باشد.',
  no_ticket_to_cancel: 'برای این مسیر بلیتی ثبت نشده است که لغو شود.',
  penalty_required: 'برای هر بلیت مبلغ جریمه را بنویسید (اگر جریمه‌ای نبود، صفر).',
  refund_amount: 'مبلغ جریمه و برگشتی نمی‌تواند منفی باشد.',
  request_already_sent: 'این فرم درخواست قبلاً برای پشتیبانی ارسال شده و دیگر امضا یا ارسال نمی‌شود.',
  request_not_sent: 'این درخواست هنوز از طرف امور اداری برای پشتیبانی ارسال نشده است.',
  request_not_found: 'درخواست تهیهٔ بلیت پیدا نشد.',
  vehicle_incomplete: 'برای مسیرهای خودرویی، شرکت تأمین‌کنندهٔ خودرو را ثبت کنید.',
  return_pending: 'بلیت برگشت هنوز تعیین نشده یا یک درخواست (بلیت برگشت، لغو، تغییر یا تمدید) باز است؛ پیش از ارسال گزارش آن را تمام کنید.',
  return_not_deferred: 'برگشت این مأموریت باز نیست؛ زمان برگشت در خود درخواست ثبت شده است.',
  invalid_transition: 'در وضعیت فعلی مأموریت این کار ممکن نیست؛ صفحه را تازه کنید.',
  objectives_required: 'حداقل یک هدف برای مأموریت لازم است.',
  visit_plan_required: 'برنامهٔ بازدید خالی است: در مرحلهٔ «برنامهٔ بازدید» دست‌کم یک ایستگاه بگذارید.',
  conflict_of_interest: 'به دلیل تعارض منافع، این کار برای شما مجاز نیست.',
  'row-level security': 'برای این کار دسترسی ندارید.',
  not_allowed: 'برای این کار دسترسی ندارید.',
}
export function travelError(e: { message: string } | null | undefined): Error {
  const m = e?.message ?? ''
  for (const [k, v] of Object.entries(KNOWN)) if (m.includes(k)) return new Error(v)
  return new Error(e ? friendlyErrorMessage(e) : 'عملیات انجام نشد')
}
const fail = (e: { message: string } | null) => { if (e) throw travelError(e) }

export interface Allowance {
  id: string; missionId: string; participantId: string
  computed: Counts; final: Counts; lodgingType: LodgingType | null; reason: string
  /** directive years: a hotel invoice attached, the traveller's home town (when not the terminal's city) and its distance */
  lodgingInvoice: boolean; invoicePath: string | null; homeTown: string; homeKm: number
  explanation: { start?: unknown; end?: unknown; hours?: number; lines?: string[]; rules?: AllowanceRules }
  status: 'draft' | 'approved'; approvedBy: string | null; approvedAt: string | null; updatedAt: string
  /** the money of the claim as saved (rial); null for rows saved before the rates existed */
  amounts: Amounts | null; total: number | null
}
export interface ChangeRow { id: number; table: string; rowId: string | null; op: string; before: Row | null; after: Row | null; actorId: string | null; at: string }
export interface HrInfo { personnelCode: string; nationalId: string; birthDate: string | null; orgUnit: string }
export type FormDoc = 'request' | 'ticket' | 'claim'
export type SignSlot = 'requester' | 'manager' | 'support' | 'admin_affairs'
/** a signature on one of the two official forms (copied from the signer's sample signature when signing) */
export interface FormSignature { id: string; doc: FormDoc; slot: SignSlot; userId: string; name: string; position: string; image: string; signedAt: string; requestId: string | null }
export type RequestStatus = 'awaiting_signatures' | 'sent' | 'issued' | 'cancelled'
/** one «فرم درخواست تهیهٔ بلیت»: the first covers the trip after approval; a later one the open return */
export interface TicketRequest {
  id: string; missionId: string; seq: number; directions: Direction[]; status: RequestStatus; note: string
  createdAt: string; sentAt: string | null; sentBy: string | null; issuedAt: string | null; issuedBy: string | null; issueNote: string
  /** what the form is: tickets to book, or a change of a booked trip (025) */
  kind: RequestKind
  /** a return ticket asked for after the trip was approved */
  later: boolean
  /** false: an extension with no ticket to change, complete with the executive's signature */
  service: boolean
  reason: ChangeReason | null
  oldLegs: Partial<Record<Direction, LegTime>>; newLegs: Partial<Record<Direction, LegTime>>
  oldEnd: string | null; newEnd: string | null
  /** the tickets given back, with the money support wrote on them */
  tickets: OldTicket[]
  closedAt: string | null; closedBy: string | null; closeNote: string
}
export interface LegTime { date: string | null; time: string | null; transport: Transport | null }
export interface OldTicket { id: string; name: string; direction: Direction; carrier: string; ticketNo: string; flightNo: string; date: string | null; time: string | null; price: number | null; file: string | null; penalty: number | null; refund: number | null }
/** one night's short report during the trip */
export interface DailyLog { id: string; missionId: string; day: string; done: string; meetings: string; issues: string; decisions: string; tomorrow: string; voice: boolean; updatedAt: string }
export type DailyLogDraft = Pick<DailyLog, 'day' | 'done' | 'meetings' | 'issues' | 'decisions' | 'tomorrow' | 'voice'>
export interface TravelData {
  participants: Participant[]; legs: Leg[]; tickets: Ticket[]; allowances: Allowance[]; rules: AllowanceRules; log: ChangeRow[]
  signatures: FormSignature[]; requests: TicketRequest[]; dailyLogs: DailyLog[]
  /** the yearly cost rates (تنظیمات) */
  rates: RateYear[]
}

const toLeg = (r: Row): Leg => ({
  id: r.id, missionId: r.mission_id, direction: r.direction, origin: r.origin ?? '', destination: r.destination ?? '', transport: r.transport ?? null,
  proposedDate: r.proposed_date ?? null, proposedTime: r.proposed_time ?? null, note: r.note ?? '',
  vehicle: { supplier: r.vehicle?.supplier ?? '', vehicleType: r.vehicle?.vehicleType ?? '', plate: r.vehicle?.plate ?? '', driver: r.vehicle?.driver ?? '' },
  deferred: !!r.deferred,
})
const toRequest = (r: Row): TicketRequest => ({
  id: r.id, missionId: r.mission_id, seq: r.seq, directions: r.directions ?? [], status: r.status, note: r.note ?? '', createdAt: r.created_at,
  sentAt: r.sent_at ?? null, sentBy: r.sent_by ?? null, issuedAt: r.issued_at ?? null, issuedBy: r.issued_by ?? null, issueNote: r.issue_note ?? '',
  kind: r.kind ?? 'book', later: !!r.detail?.later, service: r.detail?.service !== false, reason: r.detail?.reason ?? null,
  oldLegs: r.detail?.old ?? {}, newLegs: r.detail?.new ?? {}, oldEnd: r.detail?.old_end ?? null, newEnd: r.detail?.new_end ?? null,
  tickets: ((r.detail?.tickets ?? []) as Row[]).map((k) => ({
    id: k.id, name: k.name ?? '', direction: k.direction, carrier: k.carrier ?? '', ticketNo: k.ticket_no ?? '', flightNo: k.flight_no ?? '', date: k.date ?? null, time: k.time ?? null,
    price: k.price == null ? null : Number(k.price), file: k.file ?? null, penalty: k.penalty == null ? null : Number(k.penalty), refund: k.refund == null ? null : Number(k.refund),
  })),
  closedAt: r.closed_at ?? null, closedBy: r.closed_by ?? null, closeNote: r.close_note ?? '',
})
const toDaily = (r: Row): DailyLog => ({
  id: r.id, missionId: r.mission_id, day: r.day, done: r.done ?? '', meetings: r.meetings ?? '', issues: r.issues ?? '', decisions: r.decisions ?? '',
  tomorrow: r.tomorrow ?? '', voice: !!r.voice, updatedAt: r.updated_at,
})
const toTicket = (r: Row): Ticket => ({
  id: r.id, missionId: r.mission_id, legId: r.leg_id, participantId: r.participant_id, carrier: r.carrier ?? '', ticketNo: r.ticket_no ?? '', flightNo: r.flight_no ?? '', seat: r.seat ?? '',
  departDate: r.depart_date ?? null, departTime: r.depart_time ?? null, arriveDate: r.arrive_date ?? null, arriveTime: r.arrive_time ?? null,
  price: r.price == null ? null : Number(r.price), filePath: r.file_path ?? null, note: r.note ?? '',
})
const toAllowance = (r: Row): Allowance => ({
  id: r.id, missionId: r.mission_id, participantId: r.participant_id, computed: r.computed, final: r.final, lodgingType: r.lodging_type ?? null,
  reason: r.reason ?? '', lodgingInvoice: !!r.lodging_invoice, invoicePath: r.invoice_path ?? null, homeTown: r.home_town ?? '', homeKm: Number(r.home_km ?? 0),
  explanation: r.explanation ?? {}, status: r.status, approvedBy: r.approved_by ?? null, approvedAt: r.approved_at ?? null, updatedAt: r.updated_at,
  amounts: r.amounts && Object.keys(r.amounts).length ? (r.amounts as Amounts) : null, total: r.total == null ? null : Number(r.total),
})

export async function loadRules(): Promise<AllowanceRules> {
  const { data } = await supabase.from('ms_allowance_rules').select('rules').eq('id', 1).maybeSingle()
  return readRules((data as Row | null)?.rules)
}
export async function saveRules(rules: AllowanceRules): Promise<void> {
  const { error } = await supabase.from('ms_allowance_rules').update({ rules }).eq('id', 1)
  fail(error)
}

export async function loadTravel(missionId: string): Promise<TravelData> {
  const [ids, legs, tickets, allowances, log, rules, sigs, reqs, days, rates] = await Promise.all([
    supabase.rpc('ms_participant_identity', { p_mission: missionId }),
    supabase.from('ms_legs').select('*').eq('mission_id', missionId),
    supabase.from('ms_tickets').select('*').eq('mission_id', missionId),
    supabase.from('ms_allowances').select('*').eq('mission_id', missionId),
    supabase.from('ms_change_log').select('*').eq('mission_id', missionId).neq('table_name', 'ms_missions').order('at', { ascending: false }).limit(300),
    loadRules(),
    supabase.from('ms_form_signatures').select('id, doc, slot, user_id, name, position, image, signed_at, request_id').eq('mission_id', missionId).is('revoked_at', null),
    supabase.from('ms_ticket_requests').select('*').eq('mission_id', missionId).order('seq'),
    supabase.from('ms_daily_logs').select('*').eq('mission_id', missionId).order('day'),
    loadRateYears(),
  ])
  fail(ids.error); fail(legs.error)
  return {
    participants: ((ids.data ?? []) as Row[]).map((r) => ({
      id: r.participant_id, missionId, role: r.role, userId: r.user_id ?? null, fullName: r.full_name ?? '', personnelCode: r.personnel_code ?? '',
      nationalId: r.national_id ?? '', birthDate: r.birth_date ?? null, phone: r.phone ?? '', position: r.job_title ?? '', orgUnit: r.org_unit ?? '', sort: r.sort ?? 0,
    })),
    legs: ((legs.data ?? []) as Row[]).map(toLeg).sort((a, b) => (a.direction === 'out' ? -1 : 1) - (b.direction === 'out' ? -1 : 1)),
    tickets: ((tickets.data ?? []) as Row[]).map(toTicket),
    allowances: ((allowances.data ?? []) as Row[]).map(toAllowance),
    rules,
    log: ((log.data ?? []) as Row[]).map((r) => ({ id: r.id, table: r.table_name, rowId: r.row_id, op: r.op, before: r.before, after: r.after, actorId: r.actor_id, at: r.at })),
    signatures: ((sigs.data ?? []) as Row[]).map((r) => ({ id: r.id, doc: r.doc, slot: r.slot, userId: r.user_id, name: r.name ?? '', position: r.position ?? '', image: r.image, signedAt: r.signed_at, requestId: r.request_id ?? null })),
    // before migration 004 the two tables do not exist: the page still works, without the staged ticket requests
    requests: reqs.error ? [] : ((reqs.data ?? []) as Row[]).map(toRequest),
    dailyLogs: days.error ? [] : ((days.data ?? []) as Row[]).map(toDaily),
    rates,
  }
}

/** sign a form; a ticket form is signed per request (the first trip, a later return) */
export async function signForm(missionId: string, doc: FormDoc, slot: SignSlot, requestId?: string | null): Promise<void> {
  const args: Record<string, unknown> = { p_mission: missionId, p_doc: doc, p_slot: slot }
  if (requestId) args.p_request = requestId
  const { error } = await supabase.rpc('ms_sign_form', args)
  fail(error)
}
/**
 * Sign the paper of a step and move the workflow in one go (ms_sign_step): the applicant sends the request, the
 * executive approves it, Administrative Affairs send the ticket form to support or approve the claim.
 */
export type SignStep = 'submit' | 'approve' | 'send_tickets' | 'claim_requester' | 'claim_manager' | 'claim_return' | 'approve_claim'
export async function signStep(missionId: string, step: SignStep, comment = '', requestId?: string | null): Promise<void> {
  const args: Record<string, unknown> = { p_mission: missionId, p_step: step, p_comment: comment }
  if (requestId) args.p_request = requestId
  const { error } = await supabase.rpc('ms_sign_step', args)
  fail(error)
}
/** Administrative Affairs send a fully signed ticket request to support */
export async function sendTicketRequest(requestId: string, note = ''): Promise<void> {
  const { error } = await supabase.rpc('ms_send_ticket_request', { p_request: requestId, p_note: note })
  fail(error)
}
/** support has booked the tickets / car of a request; the applicant is told in the kartabl */
export async function issueTicketRequest(requestId: string, note = ''): Promise<void> {
  const { error } = await supabase.rpc('ms_issue_ticket_request', { p_request: requestId, p_note: note })
  fail(error)
}
/** the applicant fixes the open return and, when it needs a ticket or a car, asks for it */
export async function requestReturn(missionId: string, p: { date: string; time: string; transport: Transport; note: string }): Promise<string | null> {
  const { data, error } = await supabase.rpc('ms_request_return', { p_mission: missionId, p_date: p.date, p_time: p.time, p_transport: p.transport, p_note: p.note })
  fail(error)
  return (data as string | null) ?? null
}
/** a booked trip changes: a ticket is given back, a leg moves, or the mission ends later; the applicant's request is their signature */
export async function requestChange(missionId: string, p: { kind: ChangeKind; directions: Direction[]; reason: ChangeReason; note: string; legs: Partial<Record<Direction, LegTime>>; end: string | null }): Promise<string> {
  const { data, error } = await supabase.rpc('ms_request_change', { p_mission: missionId, p_kind: p.kind, p_directions: p.directions, p_reason: p.reason, p_note: p.note, p_new: p.legs, p_end: p.end })
  fail(error)
  return data as string
}
/** the applicant withdraws a later form, or the executive / Administrative Affairs do not accept it */
export async function closeTicketRequest(requestId: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc('ms_close_ticket_request', { p_request: requestId, p_reason: reason })
  fail(error)
}
/** support: penalty and refund of the tickets given back; a cancellation is complete with it */
export async function refundTickets(requestId: string, items: { id: string; penalty: number | null; refund: number | null }[]): Promise<void> {
  const { error } = await supabase.rpc('ms_ticket_refund', { p_request: requestId, p_items: items })
  fail(error)
}

export async function saveDailyLog(missionId: string, d: DailyLogDraft): Promise<void> {
  const { error } = await supabase.from('ms_daily_logs').upsert({
    mission_id: missionId, day: d.day, done: d.done.trim(), meetings: d.meetings.trim(), issues: d.issues.trim(), decisions: d.decisions.trim(), tomorrow: d.tomorrow.trim(), voice: d.voice,
  }, { onConflict: 'mission_id,day' })
  fail(error)
}
export async function deleteDailyLog(id: string): Promise<void> {
  const { error } = await supabase.from('ms_daily_logs').delete().eq('id', id)
  fail(error)
}
export async function unsignForm(id: string): Promise<void> {
  const { error } = await supabase.rpc('ms_unsign_form', { p_id: id })
  fail(error)
}

export async function saveLeg(missionId: string, l: { direction: Direction; origin: string; destination: string; transport: Transport | null; proposedDate: string | null; proposedTime: string | null; note: string; vehicle: Leg['vehicle']; deferred?: boolean }): Promise<void> {
  const open = l.direction === 'back' && !!l.deferred
  const { error } = await supabase.from('ms_legs').upsert({
    mission_id: missionId, direction: l.direction, origin: l.origin.trim(), destination: l.destination.trim(),
    // an open return keeps only its route and estimated date; time and transport come with the return request
    transport: open ? null : l.transport, proposed_date: l.proposedDate, proposed_time: open ? null : l.proposedTime, note: l.note, vehicle: l.vehicle, deferred: open,
  }, { onConflict: 'mission_id,direction' })
  fail(error)
}
/** the support officer completes the car details after approval */
export async function saveVehicle(legId: string, vehicle: Leg['vehicle']): Promise<void> {
  const { error } = await supabase.from('ms_legs').update({ vehicle }).eq('id', legId)
  fail(error)
}

export async function addCompanion(missionId: string, p: { userId: string | null; fullName?: string; personnelCode?: string; nationalId?: string; birthDate?: string | null; phone?: string; position?: string; orgUnit?: string; sort: number }): Promise<void> {
  const { error } = await supabase.from('ms_participants').insert({
    mission_id: missionId, role: 'companion', user_id: p.userId, full_name: p.fullName ?? '', personnel_code: p.personnelCode ?? '', national_id: p.nationalId ?? '',
    birth_date: p.birthDate ?? null, phone: p.phone ?? '', job_title: p.position ?? '', org_unit: p.orgUnit ?? '', sort: p.sort,
  })
  fail(error)
}
export async function updateCompanion(id: string, p: { fullName: string; personnelCode: string; nationalId: string; birthDate: string | null; phone: string; position: string; orgUnit: string }): Promise<void> {
  const { error } = await supabase.from('ms_participants').update({
    full_name: p.fullName, personnel_code: p.personnelCode, national_id: p.nationalId, birth_date: p.birthDate, phone: p.phone, job_title: p.position, org_unit: p.orgUnit,
  }).eq('id', id)
  fail(error)
}
export async function removeCompanion(id: string): Promise<void> {
  const { error } = await supabase.from('ms_participants').delete().eq('id', id)
  fail(error)
}

export async function saveTicket(t: Omit<Ticket, 'id'> & { id?: string }): Promise<void> {
  const row = {
    mission_id: t.missionId, leg_id: t.legId, participant_id: t.participantId, carrier: t.carrier, ticket_no: t.ticketNo, flight_no: t.flightNo, seat: t.seat,
    depart_date: t.departDate, depart_time: t.departTime, arrive_date: t.arriveDate, arrive_time: t.arriveTime, price: t.price, file_path: t.filePath, note: t.note,
  }
  const { error } = await supabase.from('ms_tickets').upsert(row, { onConflict: 'leg_id,participant_id' })
  fail(error)
}
export async function uploadTicketFile(missionId: string, file: File): Promise<string> {
  if (file.size > 10 * 1024 * 1024) throw new Error('حجم فایل بلیت باید کمتر از ۱۰ مگابایت باشد.')
  const ext = (file.name.split('.').pop() ?? 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin'
  const path = `${missionId}/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from('ms-tickets').upload(path, file, { upsert: false, contentType: file.type || undefined })
  fail(error)
  return path
}
/** only the file of a recorded ticket, also after the travel cards were issued */
export async function attachTicketFile(t: Pick<Ticket, 'id' | 'missionId'>, file: File): Promise<void> {
  const path = await uploadTicketFile(t.missionId, file)
  const { data, error } = await supabase.from('ms_tickets').update({ file_path: path }).eq('id', t.id).select('id')
  fail(error)
  if (!data?.length) throw new Error('در این مرحلهٔ مأموریت اجازهٔ پیوست فایل بلیت را ندارید.')
}
export async function ticketFileUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from('ms-tickets').createSignedUrl(path, 300)
  fail(error)
  return data!.signedUrl
}

export async function saveAllowance(a: {
  missionId: string; participantId: string; computed: Counts; final: Counts; lodgingType: LodgingType | null; reason: string; explanation: Allowance['explanation']; amounts?: Amounts | null
  lodgingInvoice?: boolean; invoicePath?: string | null; homeTown?: string; homeKm?: number
}): Promise<void> {
  const { error } = await supabase.from('ms_allowances').upsert({
    mission_id: a.missionId, participant_id: a.participantId, computed: a.computed, final: a.final, lodging_type: a.lodgingType, reason: a.reason.trim(), explanation: a.explanation,
    ...(a.lodgingInvoice !== undefined ? { lodging_invoice: a.lodgingInvoice } : {}),
    ...(a.invoicePath !== undefined ? { invoice_path: a.invoicePath } : {}),
    ...(a.homeTown !== undefined ? { home_town: a.homeTown.trim() } : {}),
    ...(a.homeKm !== undefined ? { home_km: Math.max(0, Math.min(9999, a.homeKm)) } : {}),
    ...(a.amounts ? { amounts: a.amounts, total: Math.round(a.amounts.total) } : {}),
  }, { onConflict: 'participant_id' })
  fail(error)
}
export async function approveAllowances(missionId: string): Promise<void> {
  const { error } = await supabase.rpc('ms_approve_allowances', { p_mission: missionId })
  fail(error)
}

export async function loadMyHr(userId: string): Promise<HrInfo | null> {
  const { data } = await supabase.from('user_hr_info').select('*').eq('user_id', userId).maybeSingle()
  if (!data) return null
  const r = data as Row
  return { personnelCode: r.personnel_code ?? '', nationalId: r.national_id ?? '', birthDate: r.birth_date ?? null, orgUnit: r.org_unit ?? '' }
}

// ── the Bale (بله) bot: supabase/functions/bale-bot (the token lives on the server only)
export interface BaleStatus { configured: boolean; bot: string; linked: boolean; baleName: string }
const BALE_ERR: Record<string, string> = {
  bot_not_configured: 'ربات بله هنوز روی سرور فعال نشده است (کلید ربات ثبت نشده).',
  not_linked: 'حساب بله شما هنوز وصل نشده است.',
  recipient_not_linked: 'متقاضی هنوز حساب بله خود را به سامانه وصل نکرده است؛ از او بخواهید در صفحهٔ مأموریت «اتصال به بله» را بزند.',
  not_allowed: 'برای این کار دسترسی ندارید.',
  bad_image: 'تصویر کارت ساخته نشد؛ دوباره تلاش کنید.',
}
async function bale<T>(body: Record<string, unknown>, retried = false): Promise<T> {
  const { data, error } = await supabase.functions.invoke('bale-bot', { body })
  // an expired sign-in (a page left open for hours, a phone asleep): refresh it once and try again
  if (error && !retried && (error as { context?: Response }).context?.status === 401) {
    const { error: re } = await supabase.auth.refreshSession()
    if (!re) return bale<T>(body, true)
  }
  // a function error carries its JSON body in error.context
  let msg = (data as { error?: string } | null)?.error ?? ''
  if (error) {
    try { msg = ((await (error as { context?: Response }).context?.json()) as { error?: string })?.error ?? error.message } catch { msg = error.message }
  }
  if (msg) {
    if (msg.startsWith('unauthorized')) throw new Error(`ورود شما به سامانه برای ربات بله شناخته نشد؛ صفحه را تازه کنید (یا یک بار خارج و دوباره وارد شوید) و دوباره بفرستید. (${msg})`)
    const known = Object.entries(BALE_ERR).find(([k]) => msg.includes(k))
    throw new Error(known ? known[1] : msg.includes('bale_') ? `پاسخ بله: ${msg.replace(/^bale_\w+_failed:\s*/, '')}` : `ارتباط با ربات بله برقرار نشد (${msg}).`)
  }
  return data as T
}
/** the address that opens a mission's visit plan, which the bot puts under its reminders */
function planLinkBase(): string {
  return usesPaths() ? `${location.origin}${import.meta.env.BASE_URL}missions/mission/plan?r=` : `${location.origin}${location.pathname}#/missions/mission/plan?r=`
}
export const baleStatus = () => bale<BaleStatus>({ action: 'status', linkBase: planLinkBase() })
export const baleLink = () => bale<{ linked: boolean; baleName: string }>({ action: 'link' })
export const baleTest = () => bale<{ sent: boolean }>({ action: 'test' })
/** «تبریک‌ها» (system admin): an occasion's text to oneself in Bale, or today's occasion to everyone now */
export const baleGreetTest = (key: string, textId?: string, channel?: 'sms') => bale<{ sent: boolean; text?: string; error?: string }>({ action: 'greet_test', key, textId, channel })
export const baleGreetNow = (key: string) => bale<{ sent: number; failed: number; due: string[]; more?: boolean; sms?: { sent: number; failed: number; more?: boolean; error?: string } }>({ action: 'greet_now', key })
/** send one card image to people of the mission (default: the applicant); returns who got it and who has not linked Bale */
/** one travel card to Bale; ticketId adds the scanned original of that ticket when there is one, greet sends the greeting first */
export const baleSendPhoto = (missionId: string, image: string, caption: string, to?: string[], opts: { ticketId?: string; greet?: boolean | string[] } = {}) =>
  bale<{ sent: string[]; notLinked: string[] }>({ action: 'send_photo', missionId, image, caption, to, ticketId: opts.ticketId, greet: opts.greet ?? false })
export interface BaleRecipient { userId: string; name: string; linked: boolean }
export async function baleRecipients(missionId: string): Promise<BaleRecipient[]> {
  const { data, error } = await supabase.rpc('ms_bale_recipients', { p_mission: missionId })
  if (error) return []
  return ((data ?? []) as Row[]).map((r) => ({ userId: r.user_id, name: r.full_name ?? '', linked: !!r.linked }))
}
/** the visit plan in Bale: a trial of the 07:30 / 20:00 reminder, to the caller now */
export const baleBriefNow = (missionId: string, kind: 'morning' | 'night') => bale<{ sent: boolean; day?: string; reason?: string }>({ action: 'brief_now', missionId, kind })
export const baleNotifyIssue = (requestId: string) => bale<{ sent: boolean }>({ action: 'notify_issue', requestId })
export async function baleNewCode(): Promise<string> {
  const { data, error } = await supabase.rpc('ms_bale_new_code')
  fail(error)
  return data as string
}
export async function baleUnlink(userId: string): Promise<void> {
  const { error } = await supabase.from('ms_bale_links').delete().eq('user_id', userId)
  fail(error)
}

// ── carrier logos for the travel cards (public bucket «ms-carrier-logos», set by the system admin)
let logoCache: Promise<Map<string, string>> | null = null
/**
 * A logo's address on today's server. The address was saved with the server's domain at upload time; after the
 * domain changed, the old address no longer loads (and a broken image breaks the card picture sent to Bale). The file
 * itself is where it was, so the address is rebuilt from its path in the bucket.
 */
export function currentLogoUrl(saved: string): string {
  const m = saved.match(/\/storage\/v1\/object\/public\/ms-carrier-logos\/([^?#]+)(\?[^#]*)?/)
  if (!m) return saved
  return `${supabase.storage.from('ms-carrier-logos').getPublicUrl(decodeURIComponent(m[1])).data.publicUrl}${m[2] ?? ''}`
}
export function loadCarrierLogos(fresh = false): Promise<Map<string, string>> {
  if (!logoCache || fresh) {
    logoCache = (async () => {
      const { data, error } = await supabase.from('ms_carrier_logos').select('code, url')
      return error ? new Map() : new Map(((data ?? []) as Row[]).map((r) => [r.code as string, currentLogoUrl(r.url as string)]))
    })()
  }
  return logoCache
}
export async function uploadCarrierLogo(code: string, file: File): Promise<void> {
  const ext = file.type === 'image/svg+xml' ? 'svg' : file.type === 'image/webp' ? 'webp' : file.type === 'image/jpeg' ? 'jpg' : 'png'
  const path = `${code}.${ext}`
  const up = await supabase.storage.from('ms-carrier-logos').upload(path, file, { upsert: true, contentType: file.type })
  fail(up.error)
  const url = `${supabase.storage.from('ms-carrier-logos').getPublicUrl(path).data.publicUrl}?v=${Date.now()}`
  const { error } = await supabase.from('ms_carrier_logos').upsert({ code, url, updated_at: new Date().toISOString() })
  fail(error)
  await loadCarrierLogos(true)
}
export async function removeCarrierLogo(code: string): Promise<void> {
  const { error } = await supabase.from('ms_carrier_logos').delete().eq('code', code)
  fail(error)
  await loadCarrierLogos(true)
}

// ── yearly cost rates (تنظیمات → هزینه‌ها): meals per year, lodging and intra-city transfer per city
export async function loadRateYears(): Promise<RateYear[]> {
  const [y, c] = await Promise.all([supabase.from('ms_rate_years').select('*').order('year'), supabase.from('ms_city_rates').select('*')])
  if (y.error) return []
  const num = (v: unknown) => (v == null ? 0 : Number(v))
  return ((y.data ?? []) as Row[]).map((r) => ({
    year: r.year, breakfast: num(r.breakfast), lunch: num(r.lunch), dinner: num(r.dinner), note: r.note ?? '',
    scheme: (r.scheme === 2 ? 2 : 1) as 1 | 2,
    lodging_g1_plain: num(r.lodging_g1_plain), lodging_g1_invoice: num(r.lodging_g1_invoice), lodging_g2_plain: num(r.lodging_g2_plain), lodging_g2_invoice: num(r.lodging_g2_invoice),
    diff_guesthouse: num(r.diff_guesthouse), diff_caravan: num(r.diff_caravan), diff_tent: num(r.diff_tent),
    other_center: num(r.other_center), other_air: num(r.other_air), other_ground: num(r.other_ground), per_km: num(r.per_km),
    island_meal_pct: r.island_meal_pct == null ? 50 : num(r.island_meal_pct), island_lodging_pct: r.island_lodging_pct == null ? 100 : num(r.island_lodging_pct),
    docs: (r.docs ?? []) as string[],
    cities: ((c.data ?? []) as Row[]).filter((x) => x.year === r.year).map((x): CityRate => ({
      city: x.city, hotel: num(x.hotel), guesthouse: num(x.guesthouse), caravan: num(x.caravan), dormitory: num(x.dormitory), company_facility: num(x.company_facility), transfer: num(x.transfer), transfer_site: x.transfer_site == null ? num(x.transfer) : num(x.transfer_site),
      via: x.via ?? '', group1: !!x.group1, island: !!x.island, air: num(x.air), air2: num(x.air2), rail: num(x.rail), rail2: num(x.rail2), bus: num(x.bus), note: x.note ?? '',
    })).sort((a, b) => a.city.localeCompare(b.city, 'fa')),
  }))
}
/** save one year: its year-wide rates and exactly these city rows (rows not in the list are removed) */
export async function saveRateYear(y: RateYear): Promise<void> {
  const { cities: _c, ...head } = y
  const up = await supabase.from('ms_rate_years').upsert({ ...head, updated_at: new Date().toISOString() })
  fail(up.error)
  const cities = y.cities.filter((c) => c.city.trim()).map((c) => ({ ...c, city: c.city.trim(), via: c.via.trim(), note: c.note.trim() }))
  const keep = new Set(cities.map((c) => c.city))
  const { data: old } = await supabase.from('ms_city_rates').select('city').eq('year', y.year)
  const gone = ((old ?? []) as Row[]).map((r) => r.city as string).filter((c) => !keep.has(c))
  if (gone.length) fail((await supabase.from('ms_city_rates').delete().eq('year', y.year).in('city', gone)).error)
  if (cities.length) fail((await supabase.from('ms_city_rates').upsert(cities.map((c) => ({ year: y.year, ...c })), { onConflict: 'year,city' })).error)
}
/** the directive's scanned pages of a year */
export async function uploadRateDoc(year: number, file: File): Promise<string> {
  const ext = (file.name.split('.').pop() ?? 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin'
  const path = `${year}/${crypto.randomUUID()}.${ext}`
  fail((await supabase.storage.from('ms-rate-docs').upload(path, file, { upsert: false, contentType: file.type || undefined })).error)
  return path
}
export async function rateDocUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from('ms-rate-docs').createSignedUrl(path, 300)
  fail(error)
  return data!.signedUrl
}
/** a traveller's hotel invoice */
export async function uploadClaimDoc(missionId: string, file: File): Promise<string> {
  const ext = (file.name.split('.').pop() ?? 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin'
  const path = `${missionId}/${crypto.randomUUID()}.${ext}`
  fail((await supabase.storage.from('ms-claim-docs').upload(path, file, { upsert: false, contentType: file.type || undefined })).error)
  return path
}
export async function claimDocUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from('ms-claim-docs').createSignedUrl(path, 300)
  fail(error)
  return data!.signedUrl
}
export async function deleteRateYear(year: number): Promise<void> {
  fail((await supabase.from('ms_rate_years').delete().eq('year', year)).error)
}

// ── the cost report: every claim row with its mission and traveller (what the reader may see under RLS)
export interface CostRow {
  missionId: string; code: string; startDate: string; endDate: string; status: string
  participantId: string; userId: string | null; name: string; days: number; amounts: Amounts | null; total: number | null; approved: boolean
  destination: string; visitType: string
  /** what the carriers kept of tickets given back (a row of its own: not part of the claim, and also for a mission that was cancelled) */
  penalty: number
}
export async function loadCostReport(nameOf: (userId: string) => string | undefined): Promise<CostRow[]> {
  const [al, ms, ps, rq] = await Promise.all([
    supabase.from('ms_allowances').select('mission_id, participant_id, final, amounts, total, status'),
    supabase.from('ms_missions').select('id, code, start_date, end_date, status, destination, destination_city, visit_type').in('status', ['ready_for_claim', 'claimed']),
    supabase.from('ms_participants').select('id, mission_id, user_id, full_name'),
    supabase.from('ms_ticket_requests').select('mission_id, detail, ms_missions(code, start_date, end_date, status, destination, destination_city, visit_type)').neq('kind', 'book').eq('status', 'issued'),
  ])
  fail(al.error); fail(ms.error); fail(rq.error)
  const missions = new Map(((ms.data ?? []) as Row[]).map((m) => [m.id as string, m]))
  const parts = new Map(((ps.data ?? []) as Row[]).map((p) => [p.id as string, p]))
  // company staff only: people entered by hand (no account) have no claim
  const claims: CostRow[] = ((al.data ?? []) as Row[]).filter((a) => missions.has(a.mission_id) && parts.get(a.participant_id)?.user_id).map((a) => {
    const m = missions.get(a.mission_id)!, p = parts.get(a.participant_id)
    const userId = (p?.user_id as string | null) ?? null
    return {
      missionId: a.mission_id, code: m.code, startDate: m.start_date, endDate: m.end_date, status: m.status,
      participantId: a.participant_id, userId, name: (userId && nameOf(userId)) || p?.full_name || '—',
      days: Number(a.final?.days ?? 0), amounts: a.amounts && Object.keys(a.amounts).length ? (a.amounts as Amounts) : null,
      total: a.total == null ? null : Number(a.total), approved: a.status === 'approved' && m.status === 'claimed',
      destination: String(m.destination_city || m.destination || '—'), visitType: String(m.visit_type ?? ''), penalty: 0,
    }
  })
  const penalties: CostRow[] = ((rq.data ?? []) as Row[]).filter((r) => r.ms_missions).flatMap((r) => penaltiesOf(r.detail?.tickets).map((k) => {
    const m = r.ms_missions as Row, p = parts.get(k.participantId), userId = (p?.user_id as string | null) ?? null
    return {
      missionId: r.mission_id, code: m.code, startDate: m.start_date, endDate: m.end_date, status: m.status, participantId: k.participantId, userId,
      name: (userId && nameOf(userId)) || p?.full_name || k.name || '—', days: 0, amounts: null, total: null, approved: true,
      destination: String(m.destination_city || m.destination || '—'), visitType: String(m.visit_type ?? ''), penalty: k.penalty,
    }
  }))
  return [...claims, ...penalties]
}
