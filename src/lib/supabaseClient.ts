import { disguiseAuth, viewAs } from './viewAs'
import { createClient } from '@supabase/supabase-js'
import { createRestFetch } from './restFetchCore'
import { browserAnswers } from './answerStore'
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './runtimeConfig'

const url = SUPABASE_URL
const anonKey = SUPABASE_ANON_KEY

/** True once real Supabase credentials are configured — lets the app fall back to local-only mode until then. */
export const isSupabaseConfigured = Boolean(url && anonKey)

if (!isSupabaseConfigured) {
  console.warn(
    '[supabase] VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY تنظیم نشده‌اند — برنامه در حالت محلی (بدون اشتراک‌گذاری) اجرا می‌شود.',
  )
}

// complete reads past the 1000-row page, one request per identical read, and a 30-second memory that any write clears
// tables without an `id` column (from the database catalogue): their primary key keeps a paged read in a stable order;
// an empty list (a view without a key) leaves the read in the order asked
const KEYS: Record<string, string[]> = {
  sec_identity: ['user_id'], neda_occasions: ['key'], neda_occasion_dates: ['occasion_key', 'jyear'], neda_greet_people: ['user_id'], ofc_minutes_versions: ['minutes_id', 'version'], comp_inservice_raters: ['cycle_id', 'user_id'], comp_inservice_ratings: ['cycle_id', 'rater_id', 'competency_id'],
  comp_job_role_config: ['job_role'], comp_module_admins: ['user_id'], comp_question_designer_scopes: ['user_id', 'section'],
  comp_role_maturity_guidance: ['job_role', 'band'], comp_self_service_retired_tokens: ['token'], ex_line_welds: ['line_id'],
  ex_settings: ['project_id'], ex_photo_picks: ['project_id', 'period', 'period_key'], wq_settings: ['project_id'], wq_joints: ['weld_id'], ex_weld_dismissals: ['project_id', 'n2'], ex_weld_file: [], ex_weld_suspects: [],
  fin_insight_reviews: ['insight_key'], ht_settings: ['master_project_id'], im_categories: ['key'], im_issue_people: ['issue_id', 'user_id', 'role'],
  im_notif_prefs: ['user_id'], im_notif_rules: ['key'], im_notif_state: ['key'], im_project_members: ['project_id', 'user_id'],
  im_sla_policies: ['severity'], im_task_deps: ['task_id', 'depends_on_task_id'], im_templates: ['key'], im_workflow_stages: ['workflow_key', 'key'],
  im_workflow_transitions: ['workflow_key', 'from_stage', 'to_stage'], la_roles: ['master_project_id', 'user_id'], la_routes: ['master_project_id'],
  la_stages: ['parcel_id', 'stage_key'], ms_roles: ['user_id', 'role'], mtl_mrs_signatures: ['receipt_id', 'role'], mtl_pattern_weights: ['pattern_id', 'stage_key'], mtl_stage_defs: ['key'],
  mtl_units: ['code'], pdt_joints: ['master_project_id', 'joint_no'], pdt_settings: ['master_project_id'], personality_module_admins: ['user_id'],
  pf_project_scores: ['master_project_id'], plc_project_lifecycle: ['project_id'], plc_project_strategy: ['project_id'],
  project_members: ['project_id', 'user_id'], pst_contract_cfg: ['contract_id'], radar_epc_snapshots: ['master_project_id'],
  radar_project_visits: ['user_id', 'project_id'], rasta_modules: ['key'], rasta_role_permissions: ['role_id', 'permission_id'],
  rasta_user_module_access: ['user_id', 'module_key'], rasta_user_permission_overrides: ['user_id', 'permission_id'],
  rasta_user_roles: ['user_id', 'role_id'], rm_categories: ['key'], rm_project_members: ['project_id', 'user_id'], rm_risk_state: [],
  sch_contract: ['project_id'], sch_cost_params: ['project_id'], sch_raised: ['project_id', 'alert_key'],
  sg_lifecycle_phase_durations: ['phase_code'], sg_lifecycle_phases: ['code'], sg_projects: ['name'], sp_settings: ['master_project_id'],
  sv_month_signoffs: ['master_project_id', 'month'], sv_punch_tokens: ['token'], sv_settings: ['master_project_id'], tm_projects: ['name'],
  tm_users: ['user_id'], tmp_doc_map: [], user_signatures: ['user_id'], user_hr_info: ['user_id'], rpl_settings: ['project_id'],
  ms_rate_years: ['year'], ms_city_rates: ['year', 'city'], ms_carrier_logos: ['code'], ms_bale_links: ['user_id'],
  ms_plan_templates: ['key'], ms_bot_settings: ['key'], ms_bale_codes: ['code'], ms_bale_event_sent: ['event_id'], ms_bale_sent: ['mission_id', 'user_id', 'kind', 'day'],
  um_positions: ['key'], um_sides: ['key'], um_side_roles: ['side'], um_position_module_roles: ['position_key', 'module'], um_position_access: ['position_key', 'module_key'], um_config: ['key'],
  esg_enrollment: ['user_id'], esg_level_override: ['user_id'], esg_signers: ['version_id', 'user_id'], sec_verified: ['user_id', 'session_id', 'purpose'],
  ofc_bale_chats: ['chat_id'], ofc_bale_codes: ['code'], ofc_bale_links_legacy: ['user_id'], ofc_bale_sent: ['user_id', 'note_id'], ofc_kv: ['key'],
  ofc_minutes_projects: ['minutes_id', 'project_id'], ofc_mn_counters: ['year'], ofc_oauth_states: ['state'],
  ex_row_works: ['activity_id'], ex_surcharge_use: ['activity_id'],
  ex_bd_contracts: ['project_id'], ex_bd_statement_lines: ['statement_id', 'doc_id'], est_guide_tables: ['key'], ex_bd_comment_places: ['comment_id', 'cycle_id'], ex_bd_check_marks: ['cycle_id', 'doc_type', 'item'],
  ex_dd_comment_places: ['comment_id', 'cycle_id'], ex_dd_check_marks: ['cycle_id', 'doc_type', 'item'],
  cs_qc_settings: ['project_id'], sv_demo_unlinked: ['team_id'], im_bale_codes: ['code'], im_bale_links_legacy: ['user_id'],
}
// read-only (STABLE) functions the app calls on every page, and the radar's visit log: they change nothing a page reads
const READ_ONLY_RPC = new Set(['ms_previsit', 'asst_me', 'asst_open', 'asst_members_look', 'asst_nights_look', 'asst_use_look', 'asst_take', 'asst_search', 'asst_library_look', 'um_access_truth', 'um_access_truth_many', 'um_module_rule_impact', 'rm_my_levels', 'im_my_levels', 'ex_my_levels', 'cm_my_levels', 'mtl_my_levels', 'pst_my', 'um_my_levels', 'wq_weld_lines', 'ph_extra_counts', 'ph_sees_all', 'pssr_evidence', 'pssr_hydro', 'sch_works', 'sch_register', 'sh_concern_work', 'sp_station_tests', 'ex_lib_editor', 'la_linked_status', 'la_my_role', 'la_my_caps', 'la_role_suggestions', 'cor_out_look', 'cor_out_may', 'cor_addressees', 'cor_alike', 'ai_access_look', 'cor_accords_look', 'cor_letter_accords', 'cor_letter_shut', 'cor_accord_text_look', 'rasta_my_accessible_modules', 'wq_my_caps', 'inbox_my_items', 'inbox_my_delays', 'inbox_my_finance', 'inbox_my_project_work', 'inbox_my_stakeholder_work',
  'my_notifications', 'my_finance_notifications', 'my_land_notifications', 'cm_my_notifications', 'my_material_notifications', 'my_engineering_notifications',
  'my_execution_notifications', 'my_supervision_notifications', 'my_mission_notifications', 'my_office_notifications', 'ofc_role', 'ofc_missions', 'ofc_people', 'ofc_projects', 'ofc_busy', 'ofc_mn_access', 'ofc_mn_is_office', 'ofc_mn_is_boss', 'ofc_mn_can_create', 'ofc_mn_actions', 'ofc_mn_projects', 'ofc_mn_directory', 'ofc_mn_project_names', 'ofc_mn_source_of_task', 'ofc_mn_signatures', 'notification_projects', 'fin_land_summary', 'my_notifications_all', 'inbox_my_all', 'ex_bd_preview', 'ex_bd_rules', 'ex_bd_can_write', 'ex_bd_can_approve', 'ex_bd_can_waive', 'ex_bd_people', 'ex_bd_sign_flow', 'ex_bd_statement_signs', 'ex_bd_freeze_data', 'ex_bd_freeze_check', 'ex_bd_change_impact', 'ex_bd_review_choices', 'ex_bd_frozen_docs', 'ex_bd_operator_only', 'esg_mark_of',
  'ex_dd_can_write', 'ex_dd_can_approve', 'ex_dd_can_waive', 'ex_dd_people', 'ex_dd_freeze_data', 'ex_dd_freeze_check', 'ex_dd_change_impact', 'ex_dd_review_choices', 'ex_dd_frozen_docs', 'ex_dd_operator_only', 'ex_dd_opinion_list', 'ex_bd_next_code', 'ex_dd_next_code', 'ex_bd_op_ok', 'ex_dd_op_ok', 'ex_bd_stamp_plan', 'ex_dd_stamp_plan', 'mtl_mrs_signers', 'mtl_itp_templates_list', 'mtl_itp_template_get', 'mtl_dossier_list', 'mtl_dossier_setup', 'mtl_tpi_rule', 'mtl_dossier_get', 'mtl_dossier_tasks', 'mtl_insp_desk', 'mtl_inspector_only', 'mtl_inspectors_list', 'mtl_inspector_people', 'cor_letter_signs', 'ex_tr_look'])
const harmless = (method: string, path: string) => (method === 'POST' && path.startsWith('rpc/') && READ_ONLY_RPC.has(path.slice(4))) || path === 'radar_project_visits' || path === 'asst_talks'
const writeListeners = new Set<() => void>()
/** called on every database write (before it is sent and once it has answered) */
export function onDatabaseWrite(fn: () => void) { writeListeners.add(fn); return () => { writeListeners.delete(fn) } }
// a module store's own load is also kept in the browser: a repeat visit draws at once, then catches up (lib/liveRefresh)
// signing a document can ask for the second step first (Google Authenticator / SMS code, when the admin turned it on):
// the app registers the gate (StepUpHost); a call to one of these functions waits for it, and a cancelled check answers
// like a refused call instead of signing
export const SIGN_RPCS = new Set(['cor_ack', 'cor_accord_send', 'cor_accord_answer', 'ex_report_sign', 'ex_doc_sign', 'ex_person_sign', 'ms_sign_form', 'ms_sign_step', 'ofc_mn_sign', 'ofc_mn_chair_decide', 'mtl_req_create', 'mtl_req_sign', 'mtl_mrs_sign', 'mtl_count_sign', 'mtl_itp_approve', 'mtl_waiver_sign', 'mtl_release_issue', 'mtl_release_decide', 'mtl_book_close', 'pssr_sign', 'sv_sign', 'wq_sign', 'wq_passport_sign', 'wq_capa_sign', 'ofc_mn_sign_for', 'esg_sheet_create', 'ex_bd_freeze_sign', 'ex_dd_freeze_sign', 'ex_bd_transmittal_issue', 'ex_dd_transmittal_issue'])
const SEALED_RPCS = new Set(['ofc_mn_sign', 'ofc_mn_sign_for', 'ofc_mn_chair_decide', 'ex_doc_sign', 'esg_sheet_create', 'ex_bd_freeze_sign', 'ex_dd_freeze_sign'])
/** signatures that ask for a one-time code even where the general setting does not */
export const ALWAYS_CODE = new Set(['ofc_mn_sign', 'ofc_mn_sign_for', 'ofc_mn_chair_decide', 'cor_ack', 'cor_accord_send', 'cor_accord_answer', 'ex_bd_freeze_sign', 'ex_dd_freeze_sign', 'ex_bd_transmittal_issue', 'ex_dd_transmittal_issue', 'mtl_req_create', 'mtl_req_sign', 'mtl_mrs_sign', 'mtl_count_sign', 'mtl_itp_approve', 'mtl_waiver_sign', 'mtl_release_issue', 'mtl_release_decide', 'mtl_book_close'])
/** financial signatures: the id of the document whose commitment and one-time code are asked, every time; '' for others */
export function financialSignId(fn: string, body: unknown): string {
  if ((fn !== 'ex_bd_statement_sign' && fn !== 'pst_set_status') || typeof body !== 'string') return ''
  try { const b = JSON.parse(body) as { p_id?: string; p_stmt?: string; p_status?: string }; return (fn === 'pst_set_status' ? b.p_status === 'approved' && b.p_stmt : b.p_id) || '' } catch { return '' }
}
type SignGate = (fn: string, financialId: string, /** the server has asked for the code */ force?: boolean) => Promise<boolean>
let signGate: SignGate | null = null
export function setSignGate(g: SignGate | null) { signGate = g }
/** the sign-in of this window has to pass the second step now (it was made obligatory meanwhile): components/Auth/twostep/SecondStepGate listens */
export const SECOND_STEP = 'farin:second-step'
const cancelled = () => new Response(JSON.stringify({ code: 'P0001', message: 'step_up_cancelled', details: null, hint: null }), { status: 400, headers: { 'Content-Type': 'application/json' } })
const gatedFetch: typeof fetch = async (input, init) => {
  const u = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const m = u.match(/\/rest\/v1\/rpc\/([a-z0-9_]+)/)
  const fin = m ? financialSignId(m[1], init?.body) : ''
  // issuing the gas-in permit is a signature; stopping the gas in an emergency must never wait for a code
  const permit = m?.[1] === 'pssr_permit_set' && typeof init?.body === 'string' && /"p_status":"approved"/.test(init.body)
  if (m && (SIGN_RPCS.has(m[1]) || fin || permit) && signGate && !(await signGate(m[1], fin))) return cancelled()
  let r = await fetch(input, init)
  if (!r.ok && (r.status === 400 || r.status === 401 || r.status === 403)) {
    const why = await r.clone().text().catch(() => '')
    // whether a paper needs a code can depend on the paper (a site minute does, a daily report does not): the server knows, and is asked again after it
    if (m && SIGN_RPCS.has(m[1]) && signGate && why.includes('step_up_required')) { if (!(await signGate(m[1], fin, true))) return cancelled(); r = await fetch(input, init) }
    else if (why.includes('second_step_required') && typeof window !== 'undefined') window.dispatchEvent(new Event(SECOND_STEP))
  }
  // a signature was given: the server puts its own seal on it (functions/esign, action «tick»)
  if (r.ok && m && (fin || SEALED_RPCS.has(m[1]))) void supabase.functions.invoke('esign', { body: { action: 'tick' } }).catch(() => undefined)
  return r
}
const restFetch = createRestFetch((input, init) => gatedFetch(input, init), {
  keys: KEYS, harmless, persist: viewAs ? undefined : browserAnswers, onWrite: () => writeListeners.forEach((f) => f()),
  onRevalidated: (table, store) => { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('rasta:revalidated', { detail: { table, store } })) },
})

/** to be called after an edge function that writes to tables: the browser does not see such a write by itself */
export const databaseChanged = () => restFetch.changed()

export const supabase = createClient(url ?? 'https://placeholder.supabase.co', anonKey ?? 'placeholder-anon-key', { global: { fetch: restFetch } })
disguiseAuth(supabase.auth)
if (viewAs) supabase.realtime.connect = () => undefined // live rows would come with the admin's rights

// A server function that answers with an error reaches the pages as «Edge Function returned a non-2xx status code»,
// which says neither which function nor why. Every call now carries the function's own reason (its JSON «error» or
// «message», else the start of its text), the function's name and the status. The reply itself stays unread, so the
// pages that read the reason themselves (error.context.json()) still can.
const FN_STATUS: Record<number, string> = {
  401: 'نشست شما معتبر نیست؛ یک بار خارج و دوباره وارد شوید',
  403: 'اجازهٔ این کار را ندارید',
  404: 'این سرویس روی سرور نصب نیست',
  500: 'خطای داخلی سرویس',
  502: 'سرویس پاسخ درستی نداد',
  503: 'سرویس موقتاً در دسترس نیست؛ چند لحظه بعد دوباره تلاش کنید',
  504: 'پاسخ سرویس طول کشید؛ دوباره تلاش کنید',
  546: 'سرور وقت یا حافظهٔ کافی برای این کار نداشت؛ یک بار دیگر بزنید و اگر تکرار شد به مدیر سامانه خبر دهید',
}
export function describeFunctionError(fn: string, status: number, reason: string): string {
  const why = (status === 546 ? FN_STATUS[546] : reason.trim()) || FN_STATUS[status] || 'خطای ناشناخته'
  return `${why} (سرویس ${fn}، کد ${status})`
}
/** the functions client with the reason added to its errors (supabase-js makes a new client on every `supabase.functions`) */
function withReasons<T extends { invoke: (fn: string, options?: never) => Promise<{ data: unknown; error: unknown }> }>(client: T): T {
  const rawInvoke = client.invoke.bind(client)
  client.invoke = (async (fn: string, options?: never) => {
    const res = await rawInvoke(fn, options)
    const err = res.error as (Error & { context?: Response; name?: string }) | null
    if (!err) return res
    const reply = err.context
    if (reply && typeof reply.clone === 'function' && typeof reply.status === 'number') {
      let reason = ''
      try {
        const text = await reply.clone().text()
        try { const j = JSON.parse(text) as { error?: unknown; message?: unknown; msg?: unknown }; reason = String(j.error ?? j.message ?? j.msg ?? '') } catch { reason = /<html/i.test(text) ? '' : text.slice(0, 200) }
      } catch { /* the reply could not be read again */ }
      err.message = describeFunctionError(fn, reply.status, reason)
    } else if (err.name === 'FunctionsFetchError' || err.name === 'FunctionsRelayError') {
      err.message = `ارتباط با سرویس ${fn} برقرار نشد (سرویس روی سرور در دسترس نیست یا اینترنت قطع است)؛ دوباره تلاش کنید.`
    }
    return res
  }) as T['invoke']
  return client
}
{
  let proto: object | null = Object.getPrototypeOf(supabase)
  let desc: PropertyDescriptor | undefined
  while (proto && !(desc = Object.getOwnPropertyDescriptor(proto, 'functions'))) proto = Object.getPrototypeOf(proto)
  if (desc?.get) {
    const get = desc.get
    Object.defineProperty(supabase, 'functions', { configurable: true, get() { return withReasons(get.call(this)) } })
  } else if (desc) {
    withReasons((supabase as unknown as { functions: Parameters<typeof withReasons>[0] }).functions)
  }
}
