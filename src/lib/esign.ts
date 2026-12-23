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
export const DOC_TYPE: Record<string, string> = { minutes: 'صورت‌جلسه', payment_statement: 'صورت‌وضعیت مالی', work_quantity: 'تأیید مقادیر کار' }
export const DOC_CLASS: Record<string, string> = { technical: 'فنی', financial: 'مالی', managerial: 'مدیریتی', organizational: 'سازمانی' }
export const AUTH_FA: Record<string, string> = { totp: 'Google Authenticator', sms: 'پیامک', bale: 'بله', session: 'نشست ورود (بدون مرحلهٔ دوم)', passkey: 'گوشی شخصی (اثر انگشت یا چهره)', legacy: 'پیش از مرکز اعتبار' }
export const EVENT_FA: Record<string, string> = {
  document_created: 'ثبت سند', version_opened: 'باز شدن نسخه برای امضا', version_superseded: 'جایگزینی نسخهٔ باز', consent: 'رضایت به محتوای نسخه',
  signed: 'امضا (تأیید)', rejected: 'امضا (مخالفت)', sign_refused: 'امضای ردشده توسط سامانه', locked: 'قفل نسخهٔ امضاشده', version_rejected: 'برگشت نسخه',
  revoked: 'ابطال', superseded: 'نسخهٔ تازه پس از امضا', exception: 'ابلاغ با وجود امضاهای ناتمام', amended_after_signing: 'اصلاح اجرایی پس از امضا',
  file_registered: 'ثبت فایل نهایی و هش آن', file_checked: 'بررسی یک فایل', verified: 'راستی‌آزمایی', viewed: 'مشاهده', legacy_imported: 'انتقال از سوابق پیشین',
  enrolled: 'فعال‌سازی امضای الکترونیکی', enrollment_active: 'فعال‌سازی دوباره', enrollment_suspended: 'تعلیق امضا', enrollment_revoked: 'ابطال امضا',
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
  if (/passkey_required/.test(m)) return 'امضای اسناد مالی فقط با گوشی یا تبلت ثبت‌شدهٔ خودتان تأیید می‌شود؛ رمز رایانه، کد پیامکی یا Google Authenticator برای آن پذیرفته نیست.'
  if (/step_up_cancelled/.test(m)) return 'امضا انجام نشد (مرحلهٔ دوم لغو شد).'
  if (/not_allowed|permission denied|42501/.test(m)) return 'برای این کار دسترسی ندارید.'
  return m
}

export const openVersionOf = (table: string, id: string) => rpc<OpenVersion | null>('esg_open_version_of', { p_source_table: table, p_source_id: id })
export const codeOf = (table: string, id: string) => rpc<string | null>('esg_code_of', { p_source_table: table, p_source_id: id })
export const consent = (versionId: string) => rpc<{ code: string; version: number; content_sha256: string }>('esg_consent', { p_version: versionId })

/** the address of the public verification of a document (QR codes point here) */
export function verifyUrl(code: string): string {
  // the server build has a relative base («./»): resolve it against the site root, never glue it to the host name
  const base = new URL(import.meta.env.BASE_URL || '/', `${location.origin}/`)
  return `${base.origin}${base.pathname}?verify=${encodeURIComponent(code)}`
}

export async function sha256Hex(data: ArrayBuffer | Uint8Array | string): Promise<string> {
  const buf = typeof data === 'string' ? new TextEncoder().encode(data) : data instanceof Uint8Array ? data : new Uint8Array(data)
  const d = await crypto.subtle.digest('SHA-256', buf as BufferSource)
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

export interface VerifyResult {
  found: boolean; code?: string; type?: string; class?: string; status?: DocStatus; title?: string | null; source_code?: string | null
  can_see?: boolean; document_id?: string | null; created_at?: string; revoked_at?: string | null; revoke_reason?: string | null; current_version?: number
  seal_public_key?: string | null
  /** figures of the signed content, to compare with the paper */
  facts?: { k: string; v: string }[] | null
  versions?: { version: number; status: DocStatus; content_sha256: string; pdf_sha256: string | null; opened_at: string; closed_at: string | null; intact: boolean
    signers: { seq: number; role: string; state: string; name: string }[]
    signatures: { name: string; role: string; position: string; decision: 'approve' | 'reject'; signed_at: string; auth: string; legacy: boolean; hash_ok: boolean; seal: string }[] }[]
}
export const verify = (code: string) => rpc<VerifyResult>('esg_verify', { p_code: code })
export const checkFile = (code: string, sha: string) => rpc<{ found: boolean; match?: boolean; version?: number; status?: DocStatus; what?: 'pdf' | 'content' }>('esg_check_file', { p_code: code, p_sha256: sha })

export interface ListRow { id: string; code: string; doc_type: string; doc_class: string; title: string; source_code: string | null; status: DocStatus; current_version: number; created_at: string; signed: number; required: number; pending_mine: boolean; last_at: string | null }
export const list = (status?: DocStatus | null) => rpc<ListRow[]>('esg_list', { p_status: status ?? null, p_limit: 500 })
export interface DocDetail {
  document: { id: string; code: string; doc_type: string; doc_class: string; title: string; source_code: string | null; status: DocStatus; current_version: number; created_at: string; revoked_at: string | null; revoke_reason: string | null }
  versions: { id: string; version: number; source_version: number | null; content: unknown; content_sha256: string; pdf_path: string | null; pdf_sha256: string | null; status: DocStatus; opened_at: string; closed_at: string | null; close_note: string | null; intact: boolean }[]
  signers: { version_id: string; user_id: string; seq: number; role_title: string; required: boolean; state: string; name: string | null }[]
  signatures: { id: string; version_id: string; user_id: string; signer_name: string; signer_role: string; signer_position: string; decision: 'approve' | 'reject'; note: string | null; content_sha256: string; consent_at: string | null; auth_method: string; auth_at: string | null; signed_at: string; ip: string | null; user_agent: string | null; session_id: string | null; legacy: boolean; seal: string }[]
  events: { id: number; at: string; version_id: string | null; user_id: string | null; actor_name: string | null; actor_role: string | null; kind: string; detail: Record<string, unknown>; ip: string | null; user_agent: string | null; prev_hash: string; hash: string }[]
}
export const document = (id: string) => rpc<DocDetail>('esg_document', { p_doc: id })
export const revoke = (id: string, reason: string) => rpc<void>('esg_revoke', { p_document: id, p_reason: reason })
export const chainCheck = () => rpc<{ ok: boolean; checked: number; head?: string; broken_at?: number; why?: string }>('esg_chain_check', { p_from: 0 })
export const anchor = () => rpc<{ at: string; last_event_id: number; head: string; events: number; new: boolean } | null>('esg_anchor', { p_sent_to: 'app' })
export const enroll = () => rpc<{ status: string }>('esg_enroll')
export const setEnrollment = (user: string, status: 'active' | 'suspended' | 'revoked', reason: string) => rpc<void>('esg_set_enrollment', { p_user: user, p_status: status, p_reason: reason })
export const setAuthority = (user: string, cls: string, grant: boolean, note: string) => rpc<void>('esg_set_authority', { p_user: user, p_class: cls, p_grant: grant, p_note: note })

/** the evidence package of a document, made by the server (sealed with the system's key when it is set) */
export async function evidence(documentId: string): Promise<{ manifest: Record<string, unknown>; seal: { alg: string; public_key: string; signature: string } | null }> {
  const { data, error } = await supabase.functions.invoke('esign', { body: { action: 'evidence', documentId } })
  const err = (data as { error?: string } | null)?.error
  if (error || err) {
    let m = err ?? error?.message ?? 'evidence_failed'
    try { m = ((await (error as { context?: Response })?.context?.json()) as { error?: string })?.error ?? m } catch { /* keep */ }
    throw new Error(explainEsign(m))
  }
  return data as { manifest: Record<string, unknown>; seal: { alg: string; public_key: string; signature: string } | null }
}
/** after the final PDF of minutes is stored: the server hashes the stored bytes and binds them to the signed version */
export async function registerMinutesPdf(minutesId: string): Promise<void> {
  await supabase.functions.invoke('esign', { body: { action: 'register_minutes_pdf', minutesId } }).catch(() => undefined)
}
