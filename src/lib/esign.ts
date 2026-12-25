import { supabase } from './supabaseClient'

/**
 * «مرکز اعتبار اسناد و امضای الکترونیکی» (supabase/esign/001): the app's side. A signature is given in three steps —
 * consent to the exact version (its SHA-256), the second step (the sign gate, StepUpHost), the module's own sign
 * function — and the server refuses it unless all three happened. Public verification works without signing in.
 */
export interface OpenVersion { version_id: string; code: string; version: number; content_sha256: string; my_state: 'pending' | 'signed' | 'rejected' | 'skipped' | null; my_seq: number | null }
export type DocStatus = 'signing' | 'signed' | 'rejected' | 'superseded' | 'revoked' | 'legacy'

export const DOC_STATUS: Record<DocStatus, { fa: string; tone: 'ok' | 'wait' | 'bad' | 'muted' }> = {
  signing: { fa: 'در انتظار امضا', tone: 'wait' },
  signed: { fa: 'امضاشده و قفل', tone: 'ok' },
  rejected: { fa: 'ردشده', tone: 'bad' },
  superseded: { fa: 'اصلاح‌شده (نسخهٔ تازه دارد)', tone: 'muted' },
  revoked: { fa: 'ابطال‌شده', tone: 'bad' },
  legacy: { fa: 'ثبت‌شده پیش از مرکز اعتبار', tone: 'muted' },
}
export const DOC_TYPE: Record<string, string> = { minutes: 'صورت‌جلسه', payment_statement: 'صورت‌وضعیت مالی', work_quantity: 'تأیید مقادیر کار', change_request: 'درخواست تغییر', design_freeze: 'گواهی تثبیت طراحی', authenticity_sheet: 'شناسنامهٔ اصالت', ex_reports: 'گزارش کارگاهی', mtl_requisitions: 'سند انبار', mtl_warehouse_receipts: 'رسید کالا (MRS)', mtl_counts: 'صورت‌جلسهٔ انبارگردانی',
  ms_request: 'درخواست مأموریت', ms_claim: 'هزینهٔ مأموریت', ms_ticket: 'درخواست بلیت', sv_month: 'کارکرد ماهانهٔ نظارت', wq_joints: 'شناسنامهٔ سرجوش', wq_capa: 'اقدام اصلاحی جوش' }
export const DOC_CLASS: Record<string, string> = { technical: 'فنی', financial: 'مالی', managerial: 'مدیریتی', organizational: 'سازمانی' }
export const AUTH_FA: Record<string, string> = { totp: 'Google Authenticator', sms: 'پیامک', bale: 'بله', session: 'نشست ورود (بدون مرحلهٔ دوم)', passkey: 'گوشی شخصی (اثر انگشت یا چهره)', legacy: 'پیش از مرکز اعتبار' }
export const EVENT_FA: Record<string, string> = {
  document_created: 'ثبت سند', version_opened: 'باز شدن نسخه برای امضا', version_superseded: 'جایگزینی نسخهٔ باز', consent: 'رضایت به محتوای نسخه',
  signed: 'امضا (تأیید)', rejected: 'امضا (مخالفت)', sign_refused: 'امضای ردشده توسط سامانه', locked: 'قفل نسخهٔ امضاشده', version_rejected: 'برگشت نسخه',
  revoked: 'ابطال', superseded: 'نسخهٔ تازه پس از امضا', exception: 'ابلاغ با وجود امضاهای ناتمام', amended_after_signing: 'اصلاح اجرایی پس از امضا',
  file_registered: 'ثبت فایل نهایی و هش آن', file_checked: 'بررسی یک فایل', verified: 'راستی‌آزمایی', viewed: 'مشاهده', sealed: 'ساخت و مهر فایل نهایی', anchor_people: 'تعیین گیرندگان لنگر روزانه', legacy_imported: 'انتقال از سوابق پیشین',
  enrolled: 'فعال‌سازی امضای الکترونیکی', enrollment_active: 'فعال‌سازی دوباره', enrollment_suspended: 'تعلیق امضا', enrollment_revoked: 'ابطال امضا',
  copy_issued: 'صدور رونوشت شماره‌دار', alert_people: 'تعیین گیرندگان هشدار جعل', proxy_set: 'ثبت اختیار امضا به نیابت',
  authority_granted: 'اعطای اختیار امضا', authority_revoked: 'سلب اختیار امضا',
}

export const shortHash = (h?: string | null) => (h ? `${h.slice(0, 8)}…${h.slice(-8)}` : '—')

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(explainEsign(error.message))
  return data as T
}
export function explainEsign(m: string): string {
  if (/esg_consent_required/.test(m)) return 'رضایت شما به محتوای این نسخه ثبت نشد؛ کادر تأیید را بزنید و دوباره امضا کنید.'
  if (/step_up_required/.test(m)) return 'برای امضا، مرحلهٔ دوم (کد یک‌بارمصرف) لازم است؛ دوباره امضا کنید و کد را وارد کنید.'
  if (/fin_code_used/.test(m)) return 'این کد یک بار استفاده شده است؛ صبر کنید تا کد بعدی نشان داده شود و همان را وارد کنید.'
  if (/fin_code_required/.test(m)) return 'کد پذیرفته نشد؛ کد تازهٔ برنامه را وارد کنید.'
  if (/fin_commitment_required/.test(m)) return 'پیش از امضا باید تعهدنامه را بپذیرید.'
  if (/fin_confirm_required/.test(m)) return 'تأیید این سند کامل نشد یا محتوای آن عوض شده است؛ دوباره امضا را بزنید.'
  if (/too_many_checks/.test(m)) return 'تعداد بررسی‌ها از این نشانی زیاد است؛ یک ساعت دیگر دوباره امتحان کنید.'
  if (/seal_key_missing/.test(m)) return 'کلید مهر سامانه روی سرور ساخته نشده است؛ پس از به‌روزرسانی بعدی سرور دوباره بزنید.'
  if (/content_changed/.test(m)) return 'محتوای ثبت‌شدهٔ این سند با هش خود یکی نیست؛ فایل رسمی ساخته نشد. به مدیر سامانه خبر دهید.'
  if (/too_many_copies/.test(m)) return 'برای این سند هزار رونوشت صادر شده است.'
  if (/store_failed/.test(m)) return 'فایل روی سرور ذخیره نشد؛ دوباره بزنید.'
  if (/not_signed/.test(m)) return 'فایل رسمی پس از امضای نهایی ساخته می‌شود.'
  if (/step_up_cancelled/.test(m)) return 'امضا انجام نشد (مرحلهٔ دوم لغو شد).'
  if (/not_allowed|permission denied|42501/.test(m)) return 'برای این کار دسترسی ندارید.'
  return m
}

export const openVersionOf = (table: string, id: string) => rpc<OpenVersion | null>('esg_open_version_of', { p_source_table: table, p_source_id: id })
export const codeOf = (table: string, id: string) => rpc<string | null>('esg_code_of', { p_source_table: table, p_source_id: id })
export const consent = (versionId: string) => rpc<{ code: string; version: number; content_sha256: string }>('esg_consent', { p_version: versionId })
/** a financial signature: what is signed and the commitment, then the proof of a fresh code (supabase/esign/006) */
export interface FinAsk { id: string; title: string; facts: { k: string; v: string | number | null }[]; commitment: string; totp: boolean; sms: boolean }
export const finOpen = (fn: string, id: string) => rpc<FinAsk>('esg_fin_open', { p_fn: fn, p_id: id })
export const finConfirm = (id: string, method: 'totp' | 'sms') => rpc<void>('esg_fin_confirm', { p_id: id, p_method: method, p_agree: true })

/** a document's mark for its page: code, version and the check code printed on its paper (null: none, or not allowed) */
export interface MarkOf { document_id?: string; code: string; version: number; check: string; status: DocStatus; sealed?: boolean; light?: boolean }
export const markOf = (table: string, id: string) => rpc<MarkOf | null>('esg_mark_of', { p_source_table: table, p_source_id: id })
/** the light mark of an approved everyday paper (daily report, site form, warehouse paper) */
export const lightMark = (table: string, id: string) => rpc<MarkOf | null>('esg_light_mark', { p_table: table, p_id: id })

/** the site's own address, for the QR codes; the server build has a relative base («./»), so it is resolved against the root */
export function siteUrl(): string { const b = new URL(import.meta.env.BASE_URL || '/', `${location.origin}/`); return `${b.origin}${b.pathname}` }
/** the address of the public verification of a document; with its version and check code it opens what the paper's holder may see */
export const verifyUrl = (code: string, m?: { version: number; check: string } | null) => `${siteUrl()}?verify=${encodeURIComponent(code)}${m ? `&v=${m.version}&k=${m.check}` : ''}`

/** the final PDF of a strict document, written and sealed by the server the first time it is asked for */
export async function sealedPdf(documentId: string): Promise<string> {
  const path = String((await call({ action: 'sealed_pdf', documentId, site: siteUrl() })).path)
  const { data, error } = await supabase.storage.from('esg-pdf').createSignedUrl(path, 3600)
  if (error || !data) throw new Error('فایل رسمی خوانده نشد؛ دوباره بزنید.')
  return data.signedUrl
}
async function call(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { data, error } = await supabase.functions.invoke('esign', { body })
  let m = (data as { error?: string } | null)?.error ?? (error ? error.message : '')
  if (error) try { m = ((await (error as { context?: Response }).context?.json()) as { error?: string })?.error ?? m } catch { /* keep */ }
  if (m) throw new Error(explainEsign(m))
  return data as Record<string, unknown>
}
async function file(body: Record<string, unknown>): Promise<Blob> {
  const { data, error } = await supabase.functions.invoke('esign', { body })
  if (!error && data instanceof Blob) return data
  let m = (data as { error?: string } | null)?.error ?? error?.message ?? ''
  if (error) try { m = ((await (error as { context?: Response }).context?.json()) as { error?: string })?.error ?? m } catch { /* keep */ }
  throw new Error(explainEsign(m || 'فایل ساخته نشد؛ دوباره بزنید.'))
}
/** signatures given just now get their own seal; nothing waits for it */
export const sealNow = () => { void supabase.functions.invoke('esign', { body: { action: 'tick' } }).catch(() => undefined) }
/** a numbered copy of a sealed paper for one person; returns the address of its file */
export async function issueCopy(documentId: string, to: { name: string; org: string; contact: string; purpose: string; userId: string | null }): Promise<{ url: string; no: number }> { const r = await call({ action: 'copy', documentId, site: siteUrl(), ...to }); return { url: await pdfUrl(String(r.path)), no: Number(r.no) } }
export async function pdfUrl(path: string): Promise<string> { const { data, error } = await supabase.storage.from('esg-pdf').createSignedUrl(path, 3600); if (error || !data) throw new Error('فایل خوانده نشد؛ دوباره بزنید.'); return data.signedUrl }
export interface Holders { holders: { name: string; version: number; first_at: string; times: number }[]; copies: { id: string; no: number; name: string; org: string; contact: string; purpose: string; at: string; version: number; path: string | null; news: 'revoked' | 'replaced' | null; news_at: string | null; told_at: string | null }[] }
export const docHolders = (id: string) => rpc<Holders>('esg_doc_holders', { p_doc: id })
export const copyTold = (id: string) => rpc<void>('esg_copy_told', { p_copy: id })
/** «پروندهٔ اختلاف»: a ZIP an outside expert can check without Farin */
export const dossier = (documentId: string) => file({ action: 'dossier', documentId })
/** «گواهی ابلاغ» of a letter: the record of its delivery as a sealed PDF */
export const letterCertificate = (letterId: string) => file({ action: 'cor_receipt', letterId })
/** the signed agreement of electronic delivery as a sealed PDF */
export const accordPdf = (accordId: string) => file({ action: 'cor_accord', accordId })
export interface LabAnswer { found: boolean; title?: string; status?: DocStatus; current_version?: number; copy?: { no: number; name: string; org: string; at: string; purpose: string } | null; bits: number[]; grains: string; record_ok: boolean | null }
export const lab = (code: string, version: number, copy: number, record: string | null) => call({ action: 'lab', code, version, copy, record }) as unknown as Promise<LabAnswer>
export const noteForged = (code: string) => rpc<void>('esg_note_forged', { p_code: code })
export const alertSet = (users: string[]) => rpc<void>('esg_alert_set', { p_users: users })
export interface SheetFile { name: string; size: number; sha256: string; pages?: number; format?: string }
export const sheetCreate = (x: { title: string; no: string; rev: string; source: string; note: string; project: string | null; files: SheetFile[] }) => rpc<{ id: string; document_id: string; code: string }>('esg_sheet_create', { p_title: x.title, p_no: x.no, p_rev: x.rev, p_source: x.source, p_note: x.note, p_project: x.project, p_files: x.files })
export interface SheetRow { id: string; title: string; doc_no: string; revision: string; at: string; files: number; project: string | null; by: string; code: string; document_id: string; status: DocStatus }
export const sheetList = () => rpc<SheetRow[]>('esg_sheet_list')
/** who may sign in the place of others: one person, never passed on */
export const proxyState = () => rpc<{ me: boolean; can_claim: boolean; name: string | null }>('esg_proxy_state')
export const proxyClaim = () => rpc<void>('esg_proxy_claim')
/** the official report of a check, as a sealed PDF */
export async function verifyReport(code: string, check: string | null, file: { name: string; sha256: string } | null, qr: string | null): Promise<Blob> {
  const { data, error } = await supabase.functions.invoke('esign', { body: { action: 'report', code, check, file, qr } })
  if (error || !(data instanceof Blob)) throw new Error('گزارش ساخته نشد؛ کمی بعد دوباره بزنید.')
  return data
}

export async function sha256Hex(data: ArrayBuffer | Uint8Array | string): Promise<string> {
  const buf = typeof data === 'string' ? new TextEncoder().encode(data) : data instanceof Uint8Array ? data : new Uint8Array(data)
  const d = await crypto.subtle.digest('SHA-256', buf as BufferSource)
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** level 1: the code alone · 2: the holder of the paper or of the file · 3: who may see the document */
export interface VerifyResult {
  found: boolean; code?: string; type?: string; class?: string; status?: DocStatus; level?: 1 | 2 | 3; light?: boolean; strict?: boolean; held_version?: number | null; wrong_check?: boolean
  title?: string | null; source_code?: string | null; can_see?: boolean; document_id?: string | null; created_at?: string | null; revoked_at?: string | null; revoke_reason?: string | null; current_version?: number
  seal_public_key?: string | null
  /** figures of the signed content, to compare with the paper */
  facts?: { k: string; v: string }[] | null
  /** the signatures of a light paper */
  signed?: { role: string; name?: string; at: string }[] | null
  versions?: { version: number; status: DocStatus; closed_at: string | null; intact: boolean; opened_at?: string; content_sha256?: string; pdf_sha256?: string | null; has_file?: boolean; pages?: number | null; signed_pdf?: boolean; tsa?: boolean
    page_seals?: string[] | null; page_facts?: { page: number; from?: string; to?: string; rows: number; sum?: number }[] | null
    signers?: { seq: number; role: string; state: string; name: string | null }[]
    signatures?: { name: string | null; role: string; position: string; decision: 'approve' | 'reject'; signed_at: string; auth: string; legacy: boolean; hash_ok: boolean; seal: string; /** the signature's own Ed25519 seal, and for level 3 the words it covers */ keyed?: string | null; text?: string | null }[] }[]
}
/** the summary's figures of a signed paper, for its holder; empty when there are none */
export const figures = (code: string, check: string | null) => call({ action: 'figures', code, check }) as unknown as Promise<{ version?: number; figures: { label: string; value: string; key: boolean }[]; words?: string | null }>
export const verify = (code: string, check?: string | null) => rpc<VerifyResult>('esg_verify', { p_code: code, p_check: check ?? null })
/** a stamp on a drawing, by its own code or by the fingerprint of the stamped file (execution/088) */
export interface StampLook { found: boolean; code?: string; kind?: 'afd' | 'op'; mark?: string; style?: string | null; seed?: number[] | null; on?: string; who?: string; ref?: string; no?: string; title?: string; rev?: string; state?: 'ok' | 'review' | 'old' | 'void'; newer?: string | null; file?: boolean | null; can_see?: boolean; project?: string | null; path?: string | null }
/** a package of stamped documents, by the code of its list (execution/090) */
export interface ReleaseLook { found: boolean; code?: string; mark?: string; recipient?: string; on?: string; status?: 'issued' | 'void'; freeze?: string; next?: string | null; docs?: { no: string; title: string; rev: string; stamp: string | null; sha: string; state: 'ok' | 'review' | 'old' | 'void' }[] }
export const releaseLook = (code: string) => rpc<ReleaseLook>('ex_release_look', { p_code: code })
export const stampLook = (code: string, sha?: string | null) => rpc<StampLook>('ex_stamp_look', { p_code: code, p_sha256: sha ?? null })
export interface FileCheck { found: boolean; match?: boolean; version?: number; status?: DocStatus; what?: 'pdf' | 'copy' | 'original'; name?: string | null; copy?: number | null; code?: string }
/** without a code the file itself says which document it is */
export const checkFile = (code: string, sha: string) => rpc<FileCheck>('esg_check_file', { p_code: code, p_sha256: sha })

export interface ListRow { id: string; code: string; doc_type: string; doc_class: string; title: string; source_code: string | null; status: DocStatus; current_version: number; created_at: string; signed: number; required: number; pending_mine: boolean; last_at: string | null }
export const list = (status?: DocStatus | null) => rpc<ListRow[]>('esg_list', { p_status: status ?? null, p_limit: 500 })
export interface DocDetail {
  document: { id: string; code: string; doc_type: string; doc_class: string; title: string; source_code: string | null; status: DocStatus; current_version: number; created_at: string; revoked_at: string | null; revoke_reason: string | null }
  versions: { id: string; version: number; source_version: number | null; content: unknown; content_sha256: string; pdf_path: string | null; pdf_sha256: string | null; status: DocStatus; opened_at: string; closed_at: string | null; close_note: string | null; intact: boolean }[]
  signers: { version_id: string; user_id: string; seq: number; role_title: string; required: boolean; state: string; name: string | null }[]
  signatures: { id: string; version_id: string; user_id: string; on_behalf_of?: string | null; signer_name: string; signer_role: string; signer_position: string; decision: 'approve' | 'reject'; note: string | null; content_sha256: string; consent_at: string | null; auth_method: string; auth_at: string | null; signed_at: string; ip: string | null; user_agent: string | null; session_id: string | null; legacy: boolean; seal: string }[]
  events: { id: number; at: string; version_id: string | null; user_id: string | null; actor_name: string | null; actor_role: string | null; kind: string; detail: Record<string, unknown>; ip: string | null; user_agent: string | null; prev_hash: string; hash: string }[]
}
export const document = (id: string) => rpc<DocDetail>('esg_document', { p_doc: id })
export const revoke = (id: string, reason: string) => rpc<void>('esg_revoke', { p_document: id, p_reason: reason })
export const chainCheck = () => rpc<{ ok: boolean; checked: number; head?: string; broken_at?: number; why?: string }>('esg_chain_check', { p_from: 0 })
export const anchor = () => rpc<{ at: string; last_event_id: number; head: string; events: number; new: boolean } | null>('esg_anchor', { p_sent_to: 'app' })
export const anchorSet = (users: string[]) => rpc<void>('esg_anchor_set', { p_users: users })
export const anchorCheck = (hash: string) => rpc<{ found: boolean; event?: number; at?: string }>('esg_anchor_check', { p_hash: hash })
export const doubts = () => rpc<{ code: string; n: number; people: number; last: string; title: string | null }[]>('esg_doubts')
export const enroll = () => rpc<{ status: string }>('esg_enroll')
export const setEnrollment = (user: string, status: 'active' | 'suspended' | 'revoked', reason: string) => rpc<void>('esg_set_enrollment', { p_user: user, p_status: status, p_reason: reason })
export const setAuthority = (user: string, cls: string, grant: boolean, note: string) => rpc<void>('esg_set_authority', { p_user: user, p_class: cls, p_grant: grant, p_note: note })

/** the evidence package of a document, made by the server (sealed with the system's key when it is set) */
export async function evidence(documentId: string): Promise<{ manifest: Record<string, unknown>; seal: { alg: string; public_key: string; signature: string } | null }> {
  return await call({ action: 'evidence', documentId }) as unknown as { manifest: Record<string, unknown>; seal: { alg: string; public_key: string; signature: string } | null }
}
/** after the final PDF of minutes is stored: the server hashes the stored bytes and binds them to the signed version */
export async function registerMinutesPdf(minutesId: string): Promise<void> {
  await supabase.functions.invoke('esign', { body: { action: 'register_minutes_pdf', minutesId } }).catch(() => undefined)
}
