import { OPEN_FOR_ENTRY, carriedHeader, dayReport } from '../lib/lineWork'
import { applyFormDefs } from '../lib/formCatalog'
import { keepReads } from '../../../lib/keepReads'
import { currentWriteScope } from './useScopeStore'
import { create } from 'zustand'
import { supabase } from '../../../lib/supabaseClient'
import { useSystemStore } from '../../../store/useSystemStore'
import { useAuthStore } from '../../../store/useAuthStore'
import { explainExecutionError } from '../lib/errors'
import { weightsByValue, type ParsedBook } from '../lib/priceBookImport'
import { levelAllows, roleAllows } from '../lib/perms'
import { addCoverage, covers, EMPTY_COVERAGE, mergeRows, onScopeChange, resolveScope, viaParent, type Coverage, type ScopeRequest } from '../../../lib/projectScope'
import {
  DEFAULT_EX_SETTINGS, type Activity, type Baseline, type BaselineLine, type DetectedGap, type ExProjectRole, type ExRole, type ExSettings, type FormMap, type Gap, type GapStatus, type PriceBook, type PriceItem,
  type Report, type ReportHistory, type ReportLine, type ReportResource, type ReportStatus, type Stoppage,
} from '../types'

type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
function report(action: string, error: { message: string } | null): boolean {
  if (!error) return false
  useSystemStore.getState().setStorageError(`خطا در ${action}: ${explainExecutionError(error)}`)
  return true
}
const n = (x: unknown) => Number(x ?? 0)
const nn = (x: unknown): number | null => (x == null || x === '' ? null : Number(x))

export type ItemInput = Pick<PriceItem, 'itemNo' | 'description' | 'unit' | 'unitPrice'> & Partial<Omit<PriceItem, 'id' | 'bookId'>>
export interface ReportDraft { projectId: string; formKey: string; reportDate: string; front?: string; station?: string; shift?: string; contractorOrgId?: string | null; data?: Record<string, unknown>; notes?: string; status?: 'draft' | 'incomplete'; completionOf?: string | null; missing?: string[]; dueDate?: string | null; scope?: 'pipeline' | 'station' | null }
export interface LineInput { id?: string; activityId?: string | null; qty?: number; kmFrom?: number | null; kmTo?: number | null; location?: string; note?: string; detail?: Record<string, unknown>; sourceReportId?: string | null }
export interface ResourceInput { kind: 'man' | 'equip'; section?: string; name: string; totalQty?: number; activeQty: number; idleQty: number; leaveQty?: number; stoppedQty?: number; nativeQty?: number; nonnativeQty?: number; repairQty?: number; hours: number; note?: string }
export interface StoppageInput { category: Stoppage['category']; hours: number; description: string; materialId?: string | null; responsibility?: Stoppage['responsibility']; critical?: boolean; noticeDate?: string | null; noticeRef?: string; assessNote?: string }
export interface ReviewDecision { lineId: string; decision: 'approved' | 'rejected' | 'returned'; qty?: number; note?: string }

interface State {
  loaded: boolean; loading: boolean
  /** the last read of the rows progress is worked out from failed twice: what is on hand is kept, and no figure is made from half the rows */ readFailed: boolean
  /** the data the schedule needs (activities, baselines, reports, lines, resources, stoppages, maps) is in; the price list, report history, gaps and people names may still be missing */
  coreLoaded: boolean
  roles: ExProjectRole[]; settingsByProject: Map<string, ExSettings>
  /** what the table of positions opens for me per project (usermgmt/021: x = execution, d = the list of detail documents); null while the module follows its roles */
  levels: Record<string, { x: string; d: string }> | null
  books: PriceBook[]; priceItems: PriceItem[]; activities: Activity[]; baselines: Baseline[]; blines: BaselineLine[]
  reports: Report[]; lines: ReportLine[]; resources: ReportResource[]; stoppages: Stoppage[]; history: ReportHistory[]; maps: FormMap[]; gaps: Gap[]
  people: Map<string, string>
  /** a report another page wants opened (e.g. the completion form generated from a gap) */
  focusReportId: string | null
  /** which page should show the focused report (set when something outside the module — the inbox — opens it) */
  focusTab: 'review' | 'daily' | 'gaps' | 'delays' | null
  setFocus: (id: string | null, tab?: 'review' | 'daily' | 'gaps' | 'delays') => void
  /** lite: only what other modules (the schedule) read — skips the price list, report history, gap items and people names; `loaded` stays false so the execution module itself still loads everything */
  fetchAll: (opts?: { lite?: boolean; scope?: ScopeRequest }) => Promise<void>
  /** which projects are in memory: `core` = the lite set, `full` = everything the module itself shows */
  coverage: { core: Coverage; full: Coverage }
  /** re-reads only the given reports (row, lines, resources, stoppages, history) — the daily save / send / review path, instead of reloading every project */
  reloadReports: (ids: string[]) => Promise<void>
  /** reads one report's frozen letterhead (left out of the list read) when its paper is shown */
  loadLetterhead: (id: string) => Promise<void>
  myRoles: (projectId: string) => ExRole[]
  can: (projectId: string, action: string) => boolean
  settings: (projectId: string) => ExSettings
  /** `patch` may be a function of the settings as they are on the server (e.g. add one item to a list) */
  saveSettings: (projectId: string, patch: Partial<ExSettings> | ((cur: ExSettings) => Partial<ExSettings>)) => Promise<boolean>
  addRole: (projectId: string, userId: string, role: ExRole, organizationId?: string | null) => Promise<boolean>
  setRoleActive: (id: string, active: boolean) => Promise<boolean>
  saveBook: (b: Partial<PriceBook> & { projectId: string; title: string }) => Promise<string | null>
  saveItems: (bookId: string, rows: ItemInput[]) => Promise<boolean>
  importContract: (projectId: string, book: ParsedBook, o: { title: string; weightGroup: string; createActivities: boolean }) => Promise<{ items: number; activities: number } | null>
  removeItem: (id: string) => Promise<boolean>
  saveActivity: (a: Partial<Activity> & { projectId: string; title: string }) => Promise<string | null>
  removeActivity: (id: string) => Promise<boolean>
  importActivities: (projectId: string, rows: (Pick<Activity, 'itemNo' | 'title' | 'unit' | 'baseQty' | 'unitPrice' | 'weight' | 'weightGroup'> & Partial<Activity>)[]) => Promise<number>
  newBookVersion: (bookId: string, note: string) => Promise<string | null>
  decideActivity: (id: string, approve: boolean, note?: string) => Promise<boolean>
  createBaseline: (projectId: string, reason: string, effective: string) => Promise<string | null>
  saveBaselineLine: (id: string, patch: { baseQty?: number; weight?: number; weightGroup?: string; active?: boolean }) => Promise<boolean>
  approveBaseline: (id: string) => Promise<boolean>
  cancelBaseline: (id: string) => Promise<boolean>
  createReport: (d: ReportDraft) => Promise<string | null>
  updateReport: (id: string, patch: Partial<Pick<Report, 'reportDate' | 'front' | 'station' | 'shift' | 'contractorOrgId' | 'data' | 'notes'>>) => Promise<boolean>
  deleteReport: (id: string) => Promise<boolean>
  saveBody: (reportId: string, body: { lines?: LineInput[]; resources?: ResourceInput[]; stoppages?: StoppageInput[] }) => Promise<boolean>
  /** the line workbench: add rows to that day's site minute of a form (front), creating it when the day has none yet;
   *  refused when the day's minute is already sent or decided */
  appendToDay: (a: { projectId: string; formKey: string; date: string; front: string; contractorOrgId: string | null; rows: Record<string, unknown>[]; /** header fields to set on the day's minute (e.g. the RT request number) */ data?: Record<string, unknown>; /** manpower and machinery of the act: set on the minute by name (the minute's other rows stay) */ resources?: ResourceInput[] }) => Promise<{ reportId: string; reportNo: string; created: boolean } | { error: string }>
  submitReport: (id: string) => Promise<boolean>
  /** sends the report; returns the explained error (null when sent) so the editor can show it next to the button */
  submitReportMsg: (id: string) => Promise<string | null>
  reviewReport: (id: string, decisions: ReviewDecision[], note: string) => Promise<boolean>
  decideWhole: (id: string, decision: 'approved' | 'rejected' | 'returned', note: string) => Promise<boolean>
  reopenReport: (id: string, reason: string) => Promise<boolean>
  /** supervision changes the approved quantity of ONE approved line (047) — the rest of the report stays approved */
  amendLine: (reportId: string, lineId: string, qty: number, reason: string) => Promise<boolean>
  syncGaps: (projectId: string, items: DetectedGap[]) => Promise<boolean>
  /** sets the responsible person of many follow-ups at once (one request per person) */
  assignGaps: (groups: { responsible: string; ids: string[] }[]) => Promise<boolean>
  updateGap: (id: string, patch: { status?: GapStatus; responsible?: string | null; dueDate?: string | null; note?: string; generatedReportId?: string | null }) => Promise<boolean>
  assessStoppage: (id: string, resp: Exclude<Stoppage['responsibility'], ''>, critical: boolean, note: string) => Promise<boolean>
  noticeStoppage: (id: string, date: string, ref: string) => Promise<boolean>
  raise: (a: { projectId: string; reportId: string; stoppageId?: string | null; target: 'issue' | 'risk'; title: string; description: string; severity: string; station?: string }) => Promise<{ id: string; existing: boolean } | null>
  saveMap: (projectId: string, m: NewMap) => Promise<boolean>
  /** several links in one statement: all of them or none */ saveMaps: (projectId: string, ms: NewMap[]) => Promise<boolean>
  removeMap: (id: string) => Promise<boolean>
}

type NewMap = { formKey: string; metricKey: string; groupValue: string; activityId: string; factor: number }

/** the forms whose rows are welds (the server's ex_weld_sync list) */
const WELD_FORMS = ['fitup', 'welding', 'tie_in', 'rt_request', 'rt_request_rp', 'rt_report', 'weld_repair', 'bond_test', 'fj_coating']
/** keeps the central weld registry in step with a minute written outside its editor; never blocks the save */
async function syncWeldIndex(reportId: string, central: boolean) {
  try { const { useEpcStore } = await import('./useEpcStore'); await useEpcStore.getState().syncWelds(reportId); if (central) await useEpcStore.getState().weldAbsorb(reportId) } catch { /* the editor's next save catches up */ }
}
/** files an approved technical form in the archive; failures are silent (the archive page can catch up) */
async function archiveIfDone(r: { id: string; formKey: string; status: string } | undefined) {
  if (!r || r.formKey === 'work' || !(r.status === 'approved' || r.status === 'partially_approved')) return
  const { useEpcStore } = await import('./useEpcStore')
  await useEpcStore.getState().archiveReport(r.id, true)
}
const initial = { loaded: false, coreLoaded: false, loading: false, readFailed: false, coverage: { core: EMPTY_COVERAGE, full: EMPTY_COVERAGE }, roles: [], levels: null as Record<string, { x: string; d: string }> | null, settingsByProject: new Map<string, ExSettings>(), books: [], priceItems: [], activities: [], baselines: [], blines: [], reports: [], lines: [], resources: [], stoppages: [], history: [], maps: [], gaps: [], people: new Map<string, string>(), focusReportId: null as string | null, focusTab: null as 'review' | 'daily' | 'gaps' | 'delays' | null }

const actRow = (r: Row): Activity => ({ id: r.id, projectId: r.project_id, priceItemId: r.price_item_id, itemNo: r.item_no ?? '', title: r.title, unit: r.unit ?? '', chapter: r.chapter ?? '', kind: r.kind, baseQty: n(r.base_qty), unitPrice: n(r.unit_price), weight: n(r.weight), weightGroup: r.weight_group ?? '', metric: r.metric ?? '', area: r.area ?? '', front: r.front ?? '', station: r.station ?? '', kmFrom: nn(r.km_from), kmTo: nn(r.km_to), plannedStart: r.planned_start, plannedEnd: r.planned_end, active: !!r.active, approval: r.approval, approvalNote: r.approval_note ?? '', sort: r.sort ?? 0, note: r.note ?? '', rowNo: r.row_no ?? '', spec: r.spec ?? '', remark: r.remark ?? '', chapterNo: r.chapter_no ?? '', parentActivityId: r.parent_activity_id, surchargePct: nn(r.surcharge_pct), bookId: r.book_id, scope: r.scope ?? null, unitCount: nn(r.unit_count) })
/** the report columns a list needs; `letterhead` is read only when a report's paper is shown */
const REPORT_LIST_COLS = 'id,project_id,form_key,report_no,report_date,contractor_org_id,front,station,shift,status,data,notes,missing,completion_of,due_date,created_by,created_at,submitted_by,submitted_at,reviewed_by,reviewed_at,review_note,updated_at,template_id,scope'
export const repRow = (r: Row): Report => ({ id: r.id, projectId: r.project_id, formKey: r.form_key, reportNo: r.report_no, reportDate: r.report_date, contractorOrgId: r.contractor_org_id, front: r.front ?? '', station: r.station ?? '', shift: r.shift ?? 'day', status: r.status, data: r.data ?? {}, notes: r.notes ?? '', missing: Array.isArray(r.missing) ? r.missing : [], completionOf: r.completion_of, dueDate: r.due_date, createdBy: r.created_by, createdAt: r.created_at, submittedBy: r.submitted_by, submittedAt: r.submitted_at, reviewedBy: r.reviewed_by, reviewedAt: r.reviewed_at, reviewNote: r.review_note ?? '', scope: r.scope ?? null, letterhead: 'letterhead' in r ? r.letterhead ?? null : undefined })
export const lineRow = (r: Row): ReportLine => ({ id: r.id, reportId: r.report_id, lineNo: r.line_no ?? 0, activityId: r.activity_id, qty: n(r.qty), kmFrom: nn(r.km_from), kmTo: nn(r.km_to), location: r.location ?? '', note: r.note ?? '', detail: r.detail ?? {}, status: r.status, approvedQty: nn(r.approved_qty), reviewNote: r.review_note ?? '', sourceReportId: r.source_report_id, employerStatus: r.employer_status ?? null, employerQty: nn(r.employer_qty), employerNote: r.employer_note ?? '' })

const resRow = (r: Row): ReportResource => ({ id: r.id, reportId: r.report_id, kind: r.kind, section: r.section ?? '', name: r.name, totalQty: n(r.total_qty), activeQty: n(r.active_qty), idleQty: n(r.idle_qty), leaveQty: n(r.leave_qty), stoppedQty: n(r.stopped_qty), nativeQty: n(r.native_qty), nonnativeQty: n(r.nonnative_qty), repairQty: n(r.repair_qty), hours: n(r.hours), note: r.note ?? '' })
const stopRow = (r: Row): Stoppage => ({ id: r.id, reportId: r.report_id, category: r.category, hours: n(r.hours), description: r.description ?? '', materialId: r.material_id, issueRef: r.issue_ref, responsibility: r.responsibility ?? '', critical: !!r.critical, noticeDate: r.notice_date ?? null, noticeRef: r.notice_ref ?? '', assessNote: r.assess_note ?? '' })
const mapRow = (r: Row): FormMap => ({ id: r.id, projectId: r.project_id, formKey: r.form_key, metricKey: r.metric_key, groupValue: r.group_value ?? '', activityId: r.activity_id, factor: n(r.factor) || 1 })
const histRow = (r: Row): ReportHistory => ({ id: r.id, reportId: r.report_id, at: r.at, actor: r.actor, action: r.action, note: r.note ?? '' })

/** a table or column an older database does not have yet: read as empty; any other error means the rows are there and were not read */
const NOT_THERE = new Set(['42P01', '42703', 'PGRST200', 'PGRST204', 'PGRST205'])
const unread = (r: { error: unknown }) => !!r.error && !NOT_THERE.has((r.error as { code?: string }).code ?? '')
/** read once more when the first read failed (a busy database) */
const twice = async <R extends { error: unknown }>(q: () => PromiseLike<R>): Promise<R> => { const a = await q(); return unread(a) ? q() : a }

export const useExecutionStore = create<State>((set, get) => ({
  ...initial,

  setFocus: (id, tab) => set({ focusReportId: id, focusTab: id ? tab ?? null : null }),
  fetchAll: async (opts) => {
    const db = keepReads('exec') // kept in the browser for an instant repeat visit (lib/keepReads)
    const lite = opts?.lite === true
    // inside a project only that project is read; other projects already in memory stay (see lib/projectScope)
    const sc = resolveScope(opts?.scope)
    set({ loading: true })
    const t = (name: string, col = 'project_id', sel = '*') => { const q = db.from(name).select(sel as '*'); return sc ? q.eq(col, sc) : q }
    const child = (name: string, parent: string, fk: string) => { const q = db.from(name).select(viaParent('*', parent, fk, 'project_id', sc)); return sc ? q.eq('__p.project_id', sc) : q }
    const none = Promise.resolve({ data: [] as Row[], error: null })
    const [roles, sets, books, items, acts, bases, blines, reps, lns, res, stp, his, maps, gaps, profs, lv] = await Promise.all([
      t('ex_project_roles'), twice(() => t('ex_settings')), lite ? none : t('ex_price_books').order('created_at'), lite ? none : child('ex_price_items', 'ex_price_books', 'ex_price_items_book_id_fkey'), twice(() => t('ex_activities').order('sort')), twice(() => t('ex_baselines').order('version')), twice(() => child('ex_baseline_lines', 'ex_baselines', 'ex_baseline_lines_baseline_id_fkey')),
      // every column except the frozen letterhead (≈4 KB of a 4.5 KB row): the printed paper loads it on demand (loadLetterhead)
      twice(() => t('ex_reports', 'project_id', REPORT_LIST_COLS).order('report_date', { ascending: false })), twice(() => child('ex_report_lines', 'ex_reports', 'ex_report_lines_report_id_fkey').order('line_no')), child('ex_report_resources', 'ex_reports', 'ex_report_resources_report_id_fkey'), child('ex_report_stoppages', 'ex_reports', 'ex_report_stoppages_report_id_fkey'), lite ? none : child('ex_report_history', 'ex_reports', 'ex_report_history_report_id_fkey').order('at', { ascending: false }).limit(2000), twice(() => t('ex_form_activity_map')), lite ? none : t('ex_gap_items'),
      lite ? none : db.from('profiles').select('id, full_name'),
      supabase.rpc('ex_my_levels'),
    ])
    // half the rows would show as «0٪ progress»: keep what is on hand and say that the figures were not read
    if ([sets, acts, bases, blines, reps, lns, maps].some(unread)) {
      set({ loading: false, readFailed: true })
      if (!opts?.scope) useSystemStore.getState().setStorageError('داده‌های اجرای پروژه کامل خوانده نشد (پایگاه داده پاسخ نداد). چند لحظه بعد دوباره تلاش کنید.')
      return
    }
    // an un-migrated database leaves these empty rather than breaking the module
    const ok = <T,>(r: { data: T[] | null; error: unknown }): T[] => (r.error ? [] : r.data ?? [])
    const cur = get()
    // children follow their parent's project: drop the old children of this project's parents, add the fresh ones
    const reportsNew = ok<Row>(reps).map(repRow)
    const reports = mergeRows(cur.reports, reportsNew, sc, (r) => r.projectId)
    const oldReportIds = new Set(sc ? cur.reports.filter((r) => r.projectId === sc).map((r) => r.id) : [])
    const kidsOf = <T extends { reportId: string }>(old: T[], fresh: T[]) => (sc ? [...old.filter((x) => !oldReportIds.has(x.reportId)), ...fresh] : fresh)
    const basesNew = ok<Row>(bases).map((r): Baseline => ({ id: r.id, projectId: r.project_id, version: r.version, status: r.status, reason: r.reason ?? '', effectiveDate: r.effective_date, createdAt: r.created_at, approvedAt: r.approved_at }))
    const oldBaseIds = new Set(sc ? cur.baselines.filter((b) => b.projectId === sc).map((b) => b.id) : [])
    const blinesNew = ok<Row>(blines).map((r): BaselineLine => ({ id: r.id, baselineId: r.baseline_id, activityId: r.activity_id, itemNo: r.item_no ?? '', title: r.title ?? '', unit: r.unit ?? '', baseQty: n(r.base_qty), weight: n(r.weight), unitPrice: n(r.unit_price), weightGroup: r.weight_group ?? '', active: !!r.active }))
    const sm = new Map<string, ExSettings>(sc ? [...cur.settingsByProject].filter(([k]) => k !== sc) : [])
    for (const r of ok<Row>(sets)) sm.set(r.project_id, { ...DEFAULT_EX_SETTINGS, ...(r.values_json ?? {}) })
    const coverage = { core: addCoverage(cur.coverage.core, sc), full: lite ? cur.coverage.full : addCoverage(cur.coverage.full, sc) }
    const my = lv.data as { rule?: boolean; projects?: Record<string, { x: string; d: string }> } | null
    set({
      ...(my ? { levels: my.rule ? my.projects ?? {} : null } : {}),
      roles: mergeRows(cur.roles, ok<Row>(roles).map((r): ExProjectRole => ({ id: r.id, projectId: r.project_id, userId: r.user_id, role: r.role, organizationId: r.organization_id, active: !!r.active, source: r.source === 'team' ? 'team' : 'manual' })), sc, (r) => r.projectId),
      settingsByProject: sm,
      activities: mergeRows(cur.activities, ok<Row>(acts).map(actRow), sc, (r) => r.projectId),
      baselines: mergeRows(cur.baselines, basesNew, sc, (r) => r.projectId),
      blines: sc ? [...cur.blines.filter((l) => !oldBaseIds.has(l.baselineId)), ...blinesNew] : blinesNew,
      reports,
      lines: kidsOf(cur.lines, ok<Row>(lns).map(lineRow)),
      resources: kidsOf(cur.resources, ok<Row>(res).map(resRow)),
      stoppages: kidsOf(cur.stoppages, ok<Row>(stp).map(stopRow)),
      maps: mergeRows(cur.maps, ok<Row>(maps).map(mapRow), sc, (r) => r.projectId),
      ...(lite ? {} : (() => {
        const booksNew = ok<Row>(books).map((r): PriceBook => ({ id: r.id, projectId: r.project_id, discipline: r.discipline ?? '', year: r.year, season: r.season ?? '', title: r.title, version: r.version, status: r.status, note: r.note ?? '' }))
        const oldBookIds = new Set(sc ? cur.books.filter((b) => b.projectId === sc).map((b) => b.id) : [])
        const itemsNew = ok<Row>(items).map((r): PriceItem => ({ id: r.id, bookId: r.book_id, chapter: r.chapter ?? '', itemNo: r.item_no, spec: r.spec ?? '', description: r.description, unit: r.unit ?? '', unitPrice: n(r.unit_price), starred: !!r.starred, remark: r.remark ?? '', groupCode: r.group_code ?? '', groupTitle: r.group_title ?? '', parentItemNo: r.parent_item_no ?? '', surchargePct: nn(r.surcharge_pct) }))
        return {
          books: mergeRows(cur.books, booksNew, sc, (r) => r.projectId),
          priceItems: sc ? [...cur.priceItems.filter((i) => !oldBookIds.has(i.bookId)), ...itemsNew] : itemsNew,
          history: kidsOf(cur.history, ok<Row>(his).map(histRow)),
          gaps: mergeRows(cur.gaps, ok<Row>(gaps).map((r): Gap => ({ id: r.id, projectId: r.project_id, fingerprint: r.fingerprint, kind: r.kind, formKey: r.form_key ?? '', periodKey: r.period_key ?? '', front: r.front ?? '', subject: r.subject ?? '', existing: r.existing ?? {}, missing: Array.isArray(r.missing) ? r.missing : [], responsible: r.responsible, dueDate: r.due_date, status: r.status, note: r.note ?? '', generatedReportId: r.generated_report_id })), sc, (r) => r.projectId),
          people: new Map([...cur.people, ...ok<Row>(profs).map((p) => [p.id as string, (p.full_name as string) || 'کاربر'] as [string, string])]),
        }
      })()),
      coverage,
      // the flags describe what the open screen needs (the project the person is inside), not the scope this read asked
      // for: a background read of another project (radar peek, portfolio card) must not put the open module back to loading
      loaded: covers(coverage.full, resolveScope(undefined)), coreLoaded: covers(coverage.core, resolveScope(undefined)), loading: false, readFailed: false,
    })
  },

  loadLetterhead: async (id) => {
    const { data, error } = await supabase.from('ex_reports').select('letterhead').eq('id', id).maybeSingle()
    if (error) return
    const lh = (data?.letterhead ?? null) as Report['letterhead']
    set({ reports: get().reports.map((r) => (r.id === id ? { ...r, letterhead: lh } : r)) })
  },

  reloadReports: async (ids) => {
    if (!ids.length) return
    const [reps, lns, res, stp, his] = await Promise.all([
      supabase.from('ex_reports').select('*').in('id', ids), supabase.from('ex_report_lines').select('*').in('report_id', ids).order('line_no'),
      supabase.from('ex_report_resources').select('*').in('report_id', ids), supabase.from('ex_report_stoppages').select('*').in('report_id', ids),
      supabase.from('ex_report_history').select('*').in('report_id', ids).order('at', { ascending: false }),
    ])
    if (reps.error || lns.error || res.error || stp.error) { await get().fetchAll(); return } // fall back to the full read rather than show half a report
    const keep = new Set(ids), cur = get()
    const got = ((reps.data ?? []) as Row[]).map(repRow)
    set({
      reports: [...cur.reports.filter((r) => !keep.has(r.id)), ...got].sort((a, b) => b.reportDate.localeCompare(a.reportDate)),
      lines: [...cur.lines.filter((l) => !keep.has(l.reportId)), ...((lns.data ?? []) as Row[]).map(lineRow)],
      resources: [...cur.resources.filter((r) => !keep.has(r.reportId)), ...((res.data ?? []) as Row[]).map(resRow)],
      stoppages: [...cur.stoppages.filter((r) => !keep.has(r.reportId)), ...((stp.data ?? []) as Row[]).map(stopRow)],
      history: his.error ? cur.history : [...((his.data ?? []) as Row[]).map(histRow), ...cur.history.filter((h) => !keep.has(h.reportId))],
    })
  },

  myRoles: (projectId) => {
    const uid = useAuthStore.getState().profile?.id
    return get().roles.filter((r) => r.projectId === projectId && r.userId === uid && r.active).map((r) => r.role)
  },
  settings: (projectId) => get().settingsByProject.get(projectId) ?? DEFAULT_EX_SETTINGS,
  can: (projectId, action) => {
    if (useAuthStore.getState().profile?.isAdmin) return true
    const levels = get().levels
    if (levels) return action === 'eng_edit' ? !!levels[projectId]?.d : levelAllows(levels[projectId]?.x ?? '', action)
    return roleAllows(get().myRoles(projectId), action === 'eng_edit' ? 'edit_activities' : action, get().settings(projectId))
  },

  saveSettings: async (projectId, patch) => {
    // merged onto the settings as they are on the server now, not this tab's copy: another user's change is kept
    const cur = await supabase.from('ex_settings').select('values_json').eq('project_id', projectId).maybeSingle()
    if (report('خواندن تنظیمات اجرا', cur.error)) return false
    const fresh = (cur.data?.values_json ?? {}) as Partial<ExSettings>
    const next = { ...get().settings(projectId), ...fresh, ...(typeof patch === 'function' ? patch({ ...get().settings(projectId), ...fresh }) : patch) }
    const { error } = await supabase.from('ex_settings').upsert({ project_id: projectId, values_json: next, updated_at: new Date().toISOString() })
    if (report('ذخیرهٔ تنظیمات اجرا', error)) return false
    // the saved settings are put in place at once (a full reload of the module is not needed for a setting)
    const sm = new Map(get().settingsByProject); sm.set(projectId, { ...DEFAULT_EX_SETTINGS, ...next }); set({ settingsByProject: sm })
    return true
  },
  addRole: async (projectId, userId, role, organizationId) => {
    const { error } = await supabase.from('ex_project_roles').upsert({ project_id: projectId, user_id: userId, role, organization_id: organizationId ?? null, active: true }, { onConflict: 'project_id,user_id,role' })
    if (report('افزودن نقش', error)) return false
    await get().fetchAll(); return true
  },
  setRoleActive: async (id, active) => {
    const { error } = await supabase.from('ex_project_roles').update({ active }).eq('id', id)
    if (report('تغییر نقش', error)) return false
    await get().fetchAll(); return true
  },

  saveBook: async (b) => {
    const row = { project_id: b.projectId, discipline: b.discipline ?? '', year: b.year ?? null, season: b.season ?? '', title: b.title, version: b.version ?? 1, status: b.status ?? 'active', note: b.note ?? '' }
    const res = b.id ? await supabase.from('ex_price_books').update(row).eq('id', b.id).select('id').single() : await supabase.from('ex_price_books').insert(row).select('id').single()
    if (report('ذخیرهٔ فهرست‌بها', res.error)) return null
    await get().fetchAll(); return (res.data as Row).id as string
  },
  saveItems: async (bookId, rows) => {
    const payload = rows.map((r) => ({ book_id: bookId, chapter: r.chapter, item_no: r.itemNo, spec: r.spec ?? '', description: r.description, unit: r.unit, unit_price: r.unitPrice, starred: r.starred, remark: r.remark ?? '', group_code: r.groupCode ?? '', group_title: r.groupTitle ?? '', parent_item_no: r.parentItemNo ?? '', surcharge_pct: r.surchargePct ?? null }))
    for (let i = 0; i < payload.length; i += 500) {
      const { error } = await supabase.from('ex_price_items').upsert(payload.slice(i, i + 500), { onConflict: 'book_id,item_no,spec' })
      if (report('ذخیرهٔ ردیف‌های فهرست‌بها', error)) return false
    }
    await get().fetchAll(); return true
  },
  removeItem: async (id) => {
    const { error } = await supabase.from('ex_price_items').delete().eq('id', id)
    if (report('حذف ردیف فهرست‌بها', error)) return false
    await get().fetchAll(); return true
  },

  saveActivity: async (a) => {
    const row = { project_id: a.projectId, price_item_id: a.priceItemId ?? null, book_id: a.bookId ?? null, row_no: a.rowNo ?? '', spec: a.spec ?? '', remark: a.remark ?? '', chapter_no: a.chapterNo ?? '', parent_activity_id: a.parentActivityId ?? null, surcharge_pct: a.surchargePct ?? null, item_no: a.itemNo ?? '', title: a.title, unit: a.unit ?? '', chapter: a.chapter ?? '', kind: a.kind ?? 'standard', base_qty: a.baseQty ?? 0, unit_price: a.unitPrice ?? 0, weight: a.weight ?? 0, weight_group: a.weightGroup ?? '', metric: a.metric ?? '', area: a.area ?? '', front: a.front ?? '', station: a.station ?? '', km_from: a.kmFrom ?? null, km_to: a.kmTo ?? null, planned_start: a.plannedStart || null, planned_end: a.plannedEnd || null, active: a.active ?? true, sort: a.sort ?? 0, note: a.note ?? '', ...(a.unitCount !== undefined ? { unit_count: a.unitCount } : {}), ...(a.scope !== undefined ? { scope: a.scope } : a.id ? {} : { scope: currentWriteScope(a.projectId) }), ...(a.id ? {} : { approval: (a.kind ?? 'standard') === 'standard' ? 'approved' : 'pending' }) }
    const res = a.id ? await supabase.from('ex_activities').update(row).eq('id', a.id).select('id').single() : await supabase.from('ex_activities').insert(row).select('id').single()
    if (report('ذخیرهٔ فعالیت', res.error)) return null
    await get().fetchAll(); return (res.data as Row).id as string
  },
  removeActivity: async (id) => {
    if (get().lines.some((l) => l.activityId === id)) { useSystemStore.getState().setStorageError('برای این فعالیت کارکرد ثبت شده است و حذف نمی‌شود؛ آن را غیرفعال کنید.'); return false }
    const { error } = await supabase.from('ex_activities').delete().eq('id', id)
    if (report('حذف فعالیت', error)) return false
    await get().fetchAll(); return true
  },
  importActivities: async (projectId, rows) => {
    const payload = rows.map((a, i) => ({ project_id: projectId, item_no: a.itemNo, title: a.title, unit: a.unit, chapter: a.chapter ?? '', kind: a.kind ?? 'standard', base_qty: a.baseQty, unit_price: a.unitPrice, weight: a.weight, weight_group: a.weightGroup, metric: a.metric ?? '', area: a.area ?? '', front: a.front ?? '', station: a.station ?? '', km_from: a.kmFrom ?? null, km_to: a.kmTo ?? null, planned_start: a.plannedStart || null, planned_end: a.plannedEnd || null, active: a.active ?? true, sort: a.sort || i + 1, note: a.note ?? '', unit_count: a.unitCount ?? null, scope: a.scope !== undefined ? a.scope : currentWriteScope(projectId), approval: (a.kind ?? 'standard') === 'standard' ? 'approved' : 'pending' }))
    let done = 0
    for (let i = 0; i < payload.length; i += 300) {
      const { error } = await supabase.from('ex_activities').insert(payload.slice(i, i + 300))
      if (report('ورود فعالیت‌ها', error)) break
      done += Math.min(300, payload.length - i)
    }
    await get().fetchAll(); return done
  },
  importContract: async (projectId, pb, o) => {
    const bookId = await get().saveBook({ projectId, title: o.title, discipline: pb.discipline, year: pb.year, season: '', version: 1, note: `ورود از اکسل — ${pb.rows.length} ردیف` })
    if (!bookId) return null
    const itemsOk = await get().saveItems(bookId, pb.items.map((i) => ({ itemNo: i.itemNo, spec: i.spec, description: i.description, unit: i.unit, unitPrice: i.unitPrice, chapter: i.chapter, starred: i.starred, remark: i.remark, groupCode: i.groupCode, groupTitle: i.groupTitle, parentItemNo: i.parentItemNo, surchargePct: i.surchargePct })))
    if (!itemsOk) return null
    let acts = 0
    if (o.createActivities) {
      const idByKey = new Map(get().priceItems.filter((i) => i.bookId === bookId).map((i) => [`${i.itemNo}|${i.spec}`, i.id]))
      const rows = pb.rows.filter((r) => r.qty > 0)
      const w = weightsByValue(rows.map((r) => r.qty * r.unitPrice))
      const base = get().activities.filter((a) => a.projectId === projectId).length
      const payload = rows.map((r, i) => ({ project_id: projectId, price_item_id: idByKey.get(r.itemKey) ?? null, book_id: bookId, item_no: r.itemNo, row_no: r.rowNo, spec: r.spec, title: r.description, unit: r.unit, chapter: r.chapter, chapter_no: r.chapterNo, kind: r.starred ? 'starred' : 'standard', base_qty: r.qty, unit_price: r.unitPrice, weight: w[i], weight_group: o.weightGroup, remark: r.remark, surcharge_pct: r.surchargePct, sort: base + i + 1, approval: 'approved', active: true, scope: currentWriteScope(projectId) }))
      for (let i = 0; i < payload.length; i += 200) {
        const { error } = await supabase.from('ex_activities').insert(payload.slice(i, i + 200))
        if (report('ورود ردیف‌های پیمان', error)) return null
        acts += Math.min(200, payload.length - i)
      }
      // surcharges point at the row they are added to
      const { data } = await supabase.from('ex_activities').select('id, item_no, chapter, row_no').eq('project_id', projectId).eq('book_id', bookId)
      const list = (data ?? []) as Row[]
      for (const r of rows.filter((x) => x.parentItemNo)) {
        const me = list.find((a) => a.item_no === r.itemNo && a.row_no === r.rowNo && a.chapter === r.chapter)
        const parent = list.find((a) => a.item_no === r.parentItemNo || String(a.item_no).endsWith(r.parentItemNo.replace(/^0+/, '')))
        if (me && parent && me.id !== parent.id) await supabase.from('ex_activities').update({ parent_activity_id: parent.id }).eq('id', me.id)
      }
    }
    await get().fetchAll(); return { items: pb.items.length, activities: acts }
  },
  newBookVersion: async (bookId, note) => {
    const src = get().books.find((b) => b.id === bookId); if (!src) return null
    const { data, error } = await supabase.from('ex_price_books').insert({ project_id: src.projectId, discipline: src.discipline, year: src.year, season: src.season, title: src.title, version: src.version + 1, status: 'active', note }).select('id').single()
    if (report('ایجاد نسخهٔ جدید فهرست‌بها', error)) return null
    const nid = (data as Row).id as string
    const items = get().priceItems.filter((i) => i.bookId === bookId).map((i) => ({ book_id: nid, chapter: i.chapter, item_no: i.itemNo, spec: i.spec, description: i.description, unit: i.unit, unit_price: i.unitPrice, starred: i.starred, remark: i.remark, group_code: i.groupCode, group_title: i.groupTitle, parent_item_no: i.parentItemNo, surcharge_pct: i.surchargePct }))
    for (let k = 0; k < items.length; k += 500) { const r = await supabase.from('ex_price_items').insert(items.slice(k, k + 500)); if (report('کپی ردیف‌های فهرست‌بها', r.error)) return null }
    await supabase.from('ex_price_books').update({ status: 'superseded' }).eq('id', bookId)
    await get().fetchAll(); return nid
  },
  decideActivity: async (id, approve, note) => {
    const { error } = await supabase.rpc('ex_activity_decide', { p_id: id, p_approve: approve, p_note: note ?? '' })
    if (report('تصمیم دربارهٔ فعالیت', error)) return false
    await get().fetchAll(); return true
  },

  createBaseline: async (projectId, reason, effective) => {
    const { data, error } = await supabase.rpc('ex_baseline_create', { p_project: projectId, p_reason: reason, p_effective: effective })
    if (report('ایجاد نسخهٔ مبنا', error)) return null
    await get().fetchAll(); return data as string
  },
  saveBaselineLine: async (id, patch) => {
    const row: Row = {}
    if (patch.baseQty != null) row.base_qty = patch.baseQty
    if (patch.weight != null) row.weight = patch.weight
    if (patch.weightGroup != null) row.weight_group = patch.weightGroup
    if (patch.active != null) row.active = patch.active
    const { error } = await supabase.from('ex_baseline_lines').update(row).eq('id', id)
    if (report('ویرایش ردیف نسخهٔ مبنا', error)) return false
    await get().fetchAll(); return true
  },
  approveBaseline: async (id) => {
    const { error } = await supabase.rpc('ex_baseline_approve', { p_id: id })
    if (report('تصویب نسخهٔ مبنا', error)) return false
    // the approved version also becomes the live row of every activity, so the next draft starts from it
    const b = get().baselines.find((x) => x.id === id)
    for (const l of get().blines.filter((x) => x.baselineId === id)) await supabase.from('ex_activities').update({ base_qty: l.baseQty, weight: l.weight, weight_group: l.weightGroup, active: l.active }).eq('id', l.activityId)
    void b
    await get().fetchAll(); return true
  },
  cancelBaseline: async (id) => {
    const { error } = await supabase.from('ex_baselines').delete().eq('id', id)
    if (report('لغو نسخهٔ مبنا', error)) return false
    await get().fetchAll(); return true
  },

  createReport: async (d) => {
    const row = { project_id: d.projectId, form_key: d.formKey, report_date: d.reportDate, front: d.front ?? '', station: d.station ?? '', shift: d.shift ?? 'day', contractor_org_id: d.contractorOrgId ?? null, data: d.data ?? {}, notes: d.notes ?? '', status: d.status ?? 'draft', completion_of: d.completionOf ?? null, missing: d.missing ?? [], due_date: d.dueDate ?? null, scope: d.scope !== undefined ? d.scope : currentWriteScope(d.projectId) }
    const { data, error } = await supabase.from('ex_reports').insert(row).select('id').single()
    if (report('ایجاد گزارش', error)) return null
    await get().reloadReports([(data as Row).id as string]); return (data as Row).id as string
  },
  updateReport: async (id, p) => {
    const row: Row = {}
    if (p.reportDate != null) row.report_date = p.reportDate
    if (p.front != null) row.front = p.front
    if (p.station != null) row.station = p.station
    if (p.shift != null) row.shift = p.shift
    if (p.contractorOrgId !== undefined) row.contractor_org_id = p.contractorOrgId
    if (p.data != null) row.data = p.data
    if (p.notes != null) row.notes = p.notes
    const { error } = await supabase.from('ex_reports').update(row).eq('id', id)
    if (report('ذخیرهٔ گزارش', error)) return false
    return true
  },
  deleteReport: async (id) => {
    const { error } = await supabase.from('ex_reports').delete().eq('id', id)
    if (report('حذف گزارش', error)) return false
    await get().fetchAll(); return true
  },
  saveBody: async (reportId, body) => {
    if (body.lines) {
      const existing = get().lines.filter((l) => l.reportId === reportId)
      const keep = new Set(body.lines.map((l) => l.id).filter(Boolean) as string[])
      const gone = existing.filter((l) => !keep.has(l.id)).map((l) => l.id)
      if (gone.length) { const { error } = await supabase.from('ex_report_lines').delete().in('id', gone); if (report('حذف ردیف گزارش', error)) return false }
      // the rows are written together (each carries its own line_no), not one round trip after another
      const res = await Promise.all(body.lines.map((l, i) => {
        const row = { report_id: reportId, line_no: i + 1, activity_id: l.activityId ?? null, qty: l.qty ?? 0, km_from: l.kmFrom ?? null, km_to: l.kmTo ?? null, location: l.location ?? '', note: l.note ?? '', detail: l.detail ?? {}, source_report_id: l.sourceReportId ?? null }
        return l.id ? supabase.from('ex_report_lines').update(row).eq('id', l.id) : supabase.from('ex_report_lines').insert(row)
      }))
      if (report('ذخیرهٔ ردیف گزارش', res.find((x) => x.error)?.error ?? null)) return false
    }
    if (body.resources) {
      const del = await supabase.from('ex_report_resources').delete().eq('report_id', reportId)
      if (report('ذخیرهٔ منابع', del.error)) return false
      const rows = body.resources.filter((r) => r.totalQty || r.activeQty || r.idleQty || r.leaveQty || r.stoppedQty || r.repairQty || r.nativeQty || r.nonnativeQty || r.hours).map((r) => ({ report_id: reportId, kind: r.kind, section: r.section ?? '', name: r.name, total_qty: r.totalQty ?? 0, active_qty: r.activeQty, idle_qty: r.idleQty, leave_qty: r.leaveQty ?? 0, stopped_qty: r.stoppedQty ?? 0, native_qty: r.nativeQty ?? 0, nonnative_qty: r.nonnativeQty ?? 0, repair_qty: r.repairQty ?? 0, hours: r.hours, note: r.note ?? '' }))
      if (rows.length) { const { error } = await supabase.from('ex_report_resources').insert(rows); if (report('ذخیرهٔ منابع', error)) return false }
    }
    if (body.stoppages) {
      const del = await supabase.from('ex_report_stoppages').delete().eq('report_id', reportId)
      if (report('ذخیرهٔ توقف‌ها', del.error)) return false
      const rows = body.stoppages.filter((s) => s.hours > 0 || s.description.trim()).map((s) => ({ report_id: reportId, category: s.category, hours: s.hours, description: s.description, material_id: s.materialId ?? null, responsibility: s.responsibility ?? '', critical: !!s.critical, notice_date: s.noticeDate ?? null, notice_ref: s.noticeRef ?? '', assess_note: s.assessNote ?? '' }))
      if (rows.length) { const { error } = await supabase.from('ex_report_stoppages').insert(rows); if (report('ذخیرهٔ توقف‌ها', error)) return false }
    }
    await get().reloadReports([reportId]); return true
  },
  appendToDay: async (a) => {
    const all = get().reports.filter((r) => r.projectId === a.projectId)
    let rep = dayReport(all, a.formKey, a.date, a.front)
    if (rep && !OPEN_FOR_ENTRY.includes(rep.status)) return { error: `صورتجلسهٔ ${rep.reportNo} این روز ارسال یا بررسی شده و ردیف تازه نمی‌گیرد؛ تاریخ را عوض کنید یا آن را از نظارت برگشت بگیرید.` }
    let created = false
    if (!rep) {
      const id = await get().createReport({ projectId: a.projectId, formKey: a.formKey, reportDate: a.date, front: a.front, contractorOrgId: a.contractorOrgId, data: carriedHeader(all, a.formKey, a.front) })
      if (!id) return { error: 'ساخت صورتجلسهٔ این روز ممکن نشد.' }
      rep = get().reports.find((r) => r.id === id); created = true
      if (!rep) return { error: 'صورتجلسهٔ ساخته‌شده پیدا نشد؛ صفحه را تازه کنید.' }
    }
    // header fields the act brings (e.g. the radiography request's REQ NO): written on the minute when they change
    if (a.data && Object.entries(a.data).some(([k, v]) => v !== '' && v != null && rep!.data?.[k] !== v)) {
      const patch = Object.fromEntries(Object.entries(a.data).filter(([, v]) => v !== '' && v != null))
      if (!(await get().updateReport(rep.id, { data: { ...(rep.data ?? {}), ...patch } }))) return { error: 'ثبت سربرگ صورتجلسه ممکن نشد.' }
    }
    const keep: LineInput[] = get().lines.filter((l) => l.reportId === rep!.id).sort((x, y) => x.lineNo - y.lineNo)
      .map((l) => ({ id: l.id, activityId: l.activityId, qty: l.qty, kmFrom: l.kmFrom, kmTo: l.kmTo, location: l.location, note: l.note, detail: l.detail, sourceReportId: l.sourceReportId }))
    let resources: ResourceInput[] | undefined
    if (a.resources) {
      const k = (x: { kind: string; section?: string; name: string }) => `${x.kind}|${x.section ?? ''}|${x.name}`
      const given = new Map(a.resources.map((x) => [k(x), x]))
      const had = get().resources.filter((x) => x.reportId === rep!.id && !given.has(k(x)))
        .map((x): ResourceInput => ({ kind: x.kind, section: x.section, name: x.name, totalQty: x.totalQty, activeQty: x.activeQty, idleQty: x.idleQty, leaveQty: x.leaveQty, stoppedQty: x.stoppedQty, nativeQty: x.nativeQty, nonnativeQty: x.nonnativeQty, repairQty: x.repairQty, hours: x.hours, note: x.note }))
      resources = [...had, ...a.resources]
    }
    const ok = await get().saveBody(rep.id, { lines: [...keep, ...a.rows.map((detail) => ({ detail }))], resources })
    if (!ok) return { error: 'ثبت ردیف‌ها در صورتجلسه ممکن نشد.' }
    // the weld forms are indexed in the central weld registry (and archive, when on) — as the minute's editor does on save
    if (WELD_FORMS.includes(a.formKey)) void syncWeldIndex(rep.id, !!(get().settingsByProject.get(a.projectId) as unknown as { flags?: { centralWeld?: boolean } } | undefined)?.flags?.centralWeld)
    return { reportId: rep.id, reportNo: rep.reportNo, created }
  },
  submitReportMsg: async (id) => {
    const { error } = await supabase.rpc('ex_report_submit', { p_id: id })
    if (error) return explainExecutionError(error)
    await get().reloadReports([id]); return null
  },
  submitReport: async (id) => {
    const { error } = await supabase.rpc('ex_report_submit', { p_id: id })
    if (report('ارسال گزارش', error)) return false
    await get().reloadReports([id]); return true
  },
  reviewReport: async (id, decisions, note) => {
    const { error } = await supabase.rpc('ex_report_review', { p_id: id, p_decisions: decisions.map((d) => ({ line_id: d.lineId, decision: d.decision, qty: d.qty ?? null, note: d.note ?? '' })), p_note: note })
    if (report('ثبت نتیجهٔ بررسی', error)) return false
    await get().reloadReports([id])
    void archiveIfDone(get().reports.find((r) => r.id === id)) // approved technical forms are filed in the archive automatically
    return true
  },
  decideWhole: async (id, decision, note) => {
    const { error } = await supabase.rpc('ex_report_decide_whole', { p_id: id, p_decision: decision, p_note: note })
    if (report('ثبت نتیجهٔ بررسی', error)) return false
    await get().reloadReports([id])
    void archiveIfDone(get().reports.find((r) => r.id === id)) // approved technical forms are filed in the archive automatically
    return true
  },
  amendLine: async (reportId, lineId, qty, reason) => {
    const { error } = await supabase.rpc('ex_line_amend', { p_line: lineId, p_qty: qty, p_reason: reason })
    if (error && /below_measured/.test(error.message)) { window.alert('این مقدار از مقدار اندازه‌گیری‌شدهٔ همین ردیف پیمان کمتر می‌شود؛ ابتدا دفتر اندازه‌گیری را اصلاح کنید.'); return false }
    if (error && /bad_qty/.test(error.message)) { window.alert('مقدار باید بین صفر و مقدار گزارش‌شده باشد.'); return false }
    if (report('اصلاح ردیف', error)) return false
    await get().reloadReports([reportId]); return true
  },
  reopenReport: async (id, reason) => {
    const { error } = await supabase.rpc('ex_report_reopen', { p_id: id, p_reason: reason })
    if (report('بازگشایی گزارش', error)) return false
    await get().reloadReports([id]); return true
  },

  syncGaps: async (projectId, items) => {
    const payload = items.filter((i) => i.kind !== 'form_missing').map((i) => ({ fingerprint: i.fingerprint, kind: i.kind, form_key: i.formKey, period_key: i.periodKey, front: i.front, subject: i.subject, existing: i.existing, missing: i.missing, due_date: i.dueDate }))
    const { error } = await supabase.rpc('ex_gap_sync', { p_project: projectId, p_items: payload })
    if (report('همگام‌سازی کسری‌ها', error)) return false
    await get().fetchAll(); return true
  },
  assignGaps: async (groups) => {
    const res = await Promise.all(groups.map((g) => supabase.from('ex_gap_items').update({ responsible: g.responsible, updated_at: new Date().toISOString() }).in('id', g.ids)))
    if (report('تعیین مسئول کسری‌ها', res.find((x) => x.error)?.error ?? null)) return false
    const at = new Map(groups.flatMap((g) => g.ids.map((id) => [id, g.responsible] as const)))
    set({ gaps: get().gaps.map((x) => (at.has(x.id) ? { ...x, responsible: at.get(x.id)! } : x)) })
    return true
  },
  updateGap: async (id, p) => {
    const row: Row = { updated_at: new Date().toISOString() }
    if (p.status) row.status = p.status
    if (p.responsible !== undefined) row.responsible = p.responsible
    if (p.dueDate !== undefined) row.due_date = p.dueDate
    if (p.note !== undefined) row.note = p.note
    if (p.generatedReportId !== undefined) row.generated_report_id = p.generatedReportId
    const { error } = await supabase.from('ex_gap_items').update(row).eq('id', id)
    if (report('ثبت پیگیری کسری', error)) return false
    await get().fetchAll(); return true
  },
  assessStoppage: async (id, resp, critical, note) => {
    const { error } = await supabase.rpc('ex_stoppage_assess', { p_id: id, p_resp: resp, p_critical: critical, p_note: note })
    if (report('ثبت ارزیابی تأخیر', error)) return false
    const rid = get().stoppages.find((x) => x.id === id)?.reportId
    if (rid) await get().reloadReports([rid]); else await get().fetchAll()
    return true
  },
  noticeStoppage: async (id, date, ref) => {
    const { error } = await supabase.rpc('ex_stoppage_notice', { p_id: id, p_date: date || null, p_ref: ref })
    if (report('ثبت اخطار تأخیر', error)) return false
    const rid = get().stoppages.find((x) => x.id === id)?.reportId
    if (rid) await get().reloadReports([rid]); else await get().fetchAll()
    return true
  },
  raise: async (a) => {
    const { data, error } = await supabase.rpc('ex_raise', { p_project: a.projectId, p_report: a.reportId, p_stoppage: a.stoppageId ?? null, p_target: a.target, p_title: a.title, p_description: a.description, p_severity: a.severity, p_extra: { station: a.station ?? '' } })
    if (report(a.target === 'issue' ? 'ثبت مسئله' : 'ثبت ریسک', error)) return null
    await get().fetchAll(); return data as { id: string; existing: boolean }
  },
  saveMap: (projectId, m) => get().saveMaps(projectId, [m]),
  saveMaps: async (projectId, ms) => {
    if (!ms.length) return true
    const { data, error } = await supabase.from('ex_form_activity_map').upsert(ms.map((m) => ({ project_id: projectId, form_key: m.formKey, metric_key: m.metricKey, group_value: m.groupValue, activity_id: m.activityId, factor: m.factor })), { onConflict: 'project_id,form_key,metric_key,group_value,activity_id' }).select()
    if (report('ذخیرهٔ اتصال صورتجلسه به فهرست‌بها', error)) return false
    const fresh = ((data ?? []) as Row[]).map(mapRow), ids = new Set(fresh.map((m) => m.id))
    set({ maps: [...get().maps.filter((m) => !ids.has(m.id)), ...fresh] }); return true
  },
  removeMap: async (id) => {
    const { error } = await supabase.from('ex_form_activity_map').delete().eq('id', id)
    if (report('حذف اتصال صورتجلسه به فهرست‌بها', error)) return false
    set({ maps: get().maps.filter((x) => x.id !== id) }); return true
  },
}))
export type { ReportStatus }

// entering another project (or leaving for the hub/portfolio): the module reads again unless that scope is already in memory
onScopeChange((sc) => {
  const c = useExecutionStore.getState().coverage
  useExecutionStore.setState({ coreLoaded: covers(c.core, sc), loaded: covers(c.full, sc) })
})

/* the open project's form definitions (settings → technical form library) are put in force wherever forms are read */
import('../../../store/useProjectContextStore').then(({ useProjectContextStore }) => {
  const sync = () => { const pid = useProjectContextStore.getState().projectId; applyFormDefs(pid ? useExecutionStore.getState().settingsByProject.get(pid)?.formDefs : undefined) }
  useExecutionStore.subscribe(sync); useProjectContextStore.subscribe(sync); sync()
}).catch(() => { /* forms stay as shipped */ })
