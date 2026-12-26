export type ExRole = 'contractor' | 'supervision' | 'consultant' | 'employer' | 'manager' | 'site_head' | 'planner' | 'claims' | 'payment' | 'viewer' | 'approver' | 'designer'
export const EX_ROLE_LABEL_FA: Record<ExRole, string> = { contractor: 'پیمانکار', supervision: 'دستگاه نظارت', consultant: 'مشاور', employer: 'کارفرما', manager: 'مدیر اجرا', site_head: 'سرپرست کارگاه', planner: 'مدیر برنامه‌ریزی', claims: 'تحلیلگر تأخیرات و کلیم', payment: 'کارشناس صورت‌وضعیت', viewer: 'مشاهده‌گر', approver: 'تصویب‌کننده', designer: 'مشاور طراح (طراحی پایه)' }
export interface ExProjectRole { id: string; projectId: string; userId: string; role: ExRole; organizationId: string | null; active: boolean; source?: 'team' | 'manual' }

export type ActivityKind = 'standard' | 'starred' | 'special'
export const ACTIVITY_KIND_LABEL_FA: Record<ActivityKind, string> = { standard: 'ردیف فهرست‌بها', starred: 'ردیف ستاره‌دار', special: 'ردیف خاص (بدون ردیف متناظر)' }
export type ActivityApproval = 'draft' | 'pending' | 'approved' | 'rejected'
export const ACTIVITY_APPROVAL_LABEL_FA: Record<ActivityApproval, string> = { draft: 'پیش‌نویس', pending: 'در انتظار تأیید', approved: 'تأییدشده', rejected: 'ردشده' }

export interface PriceBook { id: string; projectId: string; discipline: string; year: number | null; season: string; title: string; version: number; status: 'active' | 'superseded'; note: string }
export interface PriceItem { id: string; bookId: string; chapter: string; itemNo: string; /** size / weight range of the row (electrical books: one item code, many ranges) */ spec: string; description: string; unit: string; unitPrice: number; starred: boolean; remark: string; groupCode: string; groupTitle: string; /** code of the row a surcharge (اضافه‌بها) is added to */ parentItemNo: string; surchargePct: number | null }

export interface Activity {
  id: string; projectId: string; priceItemId: string | null; itemNo: string; title: string; unit: string; chapter: string; kind: ActivityKind
  baseQty: number; unitPrice: number; weight: number; weightGroup: string; metric: string
  area: string; front: string; station: string; kmFrom: number | null; kmTo: number | null; plannedStart: string | null; plannedEnd: string | null
  active: boolean; approval: ActivityApproval; approvalNote: string; sort: number; note: string
  /** the row's own number in the estimate (ردیف), the size range, the estimate's remark, the chapter number, the price book it came from and — for a surcharge — the row it is added to */
  rowNo: string; spec: string; remark: string; chapterNo: string; bookId: string | null; parentActivityId: string | null; surchargePct: number | null
  /** pipeline | station in a hybrid project; null = the project's main scope */
  scope?: 'pipeline' | 'station' | null
  /** how many units the row covers (e.g. 3 foundations) — the DR count columns; units done are entered as line detail.count */
  unitCount?: number | null
}
export interface Baseline { id: string; projectId: string; version: number; status: 'draft' | 'approved'; reason: string; effectiveDate: string; createdAt: string; approvedAt: string | null }
export interface BaselineLine { id: string; baselineId: string; activityId: string; itemNo: string; title: string; unit: string; baseQty: number; weight: number; unitPrice: number; weightGroup: string; active: boolean }

export type ReportStatus = 'draft' | 'incomplete' | 'submitted' | 'partially_approved' | 'approved' | 'returned' | 'rejected'
export const REPORT_STATUS_LABEL_FA: Record<ReportStatus, string> = { draft: 'پیش‌نویس', incomplete: 'نیازمند تکمیل', submitted: 'ارسال‌شده — در انتظار بررسی', partially_approved: 'تأیید جزئی', approved: 'تأییدشده', returned: 'بازگشت برای اصلاح', rejected: 'ردشده' }
export interface Report {
  id: string; projectId: string; formKey: string; reportNo: string; reportDate: string; contractorOrgId: string | null; front: string; station: string; shift: string
  status: ReportStatus; data: Record<string, unknown>; notes: string; missing: string[]; completionOf: string | null; dueDate: string | null
  createdBy: string | null; createdAt: string; submittedBy: string | null; submittedAt: string | null; reviewedBy: string | null; reviewedAt: string | null; reviewNote: string
  /** pipeline | station in a hybrid project; null = the project's main scope */
  scope?: 'pipeline' | 'station' | null
  /** names and logos of the parties frozen at first submission (historical letterhead) */
  letterhead?: Record<string, { name: string; logo: string }> | null
}
export type LineStatus = 'pending' | 'approved' | 'rejected' | 'returned'
export const LINE_STATUS_LABEL_FA: Record<LineStatus, string> = { pending: 'در انتظار', approved: 'تأییدشده', rejected: 'ردشده', returned: 'برگشت‌خورده' }
export interface ReportLine {
  id: string; reportId: string; lineNo: number; activityId: string | null; qty: number; kmFrom: number | null; kmTo: number | null; location: string; note: string
  detail: Record<string, unknown>; status: LineStatus; approvedQty: number | null; reviewNote: string; sourceReportId: string | null
  /** optional employer step (EPC control): decision on top of the supervision's approval; never above approvedQty */
  employerStatus?: 'approved' | 'rejected' | 'returned' | null; employerQty?: number | null; employerNote?: string
}
/** One manpower / machinery row of the daily report. Manpower: total, active, leave, stopped, native, non-native; machinery: total, active, inactive (idleQty), stopped, repair. */
export interface ReportResource { id: string; reportId: string; kind: 'man' | 'equip'; section: string; name: string; totalQty: number; activeQty: number; idleQty: number; leaveQty: number; stoppedQty: number; nativeQty: number; nonnativeQty: number; repairQty: number; hours: number; note: string }
export type StoppageCategory = 'material' | 'drawing' | 'land' | 'permit' | 'weather' | 'equipment' | 'manpower' | 'hse' | 'other'
export interface Stoppage {
  id: string; reportId: string; category: StoppageCategory; hours: number; description: string; materialId: string | null; issueRef: string | null
  /** delay & claim register: who caused it, critical path, contractual notice, assessment note */
  responsibility: '' | 'contractor' | 'employer' | 'force_majeure' | 'third_party' | 'shared'; critical: boolean; noticeDate: string | null; noticeRef: string; assessNote: string
}
export interface ReportHistory { id: number; reportId: string; at: string; actor: string | null; action: string; note: string }
export interface FormMap { id: string; projectId: string; formKey: string; metricKey: string; groupValue: string; activityId: string; /** quantity of the row per unit of the counter (metres of trench → m³ …); 1 when not set */ factor?: number }

export type GapKind = 'missing_report' | 'incomplete' | 'inconsistent' | 'unreviewed' | 'period_open' | 'form_missing'
export const GAP_KIND_LABEL_FA: Record<GapKind, string> = { missing_report: 'گزارش دریافت‌نشده', incomplete: 'گزارش ناقص', inconsistent: 'اطلاعات ناسازگار', unreviewed: 'بررسی‌نشده', period_open: 'دورهٔ باز', form_missing: 'فیلد فرم کاغذی پیاده‌نشده' }
export type GapStatus = 'open' | 'in_progress' | 'closed' | 'waived'
export const GAP_STATUS_LABEL_FA: Record<GapStatus, string> = { open: 'باز', in_progress: 'در حال پیگیری', closed: 'بسته', waived: 'بی‌اثر شد' }
export interface Gap { id: string; projectId: string; fingerprint: string; kind: GapKind; formKey: string; periodKey: string; front: string; subject: string; existing: Record<string, unknown>; missing: string[]; responsible: string | null; dueDate: string | null; status: GapStatus; note: string; generatedReportId: string | null }
export interface DetectedGap { fingerprint: string; kind: GapKind; formKey: string; periodKey: string; front: string; subject: string; existing: Record<string, unknown>; missing: string[]; dueDate: string | null; reportId?: string }

export interface ExSettings {
  /** 0 = Saturday … 6 = Friday (Iranian week) */
  weekStart: number
  workDays: number[]
  overBasePct: number
  blockOverBase: boolean
  reviewDays: number
  gapDueDays: number
  /** days after a stoppage within which the contractor must send the written delay notice (contract clause) */
  delayNoticeDays: number
  /** working hours of a site day: a time-extension estimate turns excusable stoppage hours into days with it */
  workdayHours?: number
  /** fronts expected to send a daily work report every working day (labels from the shared front list) */
  expectedFronts: string[]
  projectStart: string
  enabledForms: string[]
  /** the daily sheet (DR): the total quantity of each operation the site minutes count, by «form|counter|thickness» ('' = the form's total) */
  drTotals?: Record<string, number>
  /** relative weight of each weighting basis in the overall progress (default: equal) */
  groupWeights?: Record<string, number>
  /** total engineering contract amount (rial): a document's cost is its weight share of it */
  engAmount?: number
  /** engineering reports: days a document may stay with the consultant / wait for the contractor's resubmission before it is listed as overdue (default 15) */
  engConsultantDays?: number
  engCommentDays?: number
  /** basic design: how the employer reviews — statuses only, or files with comments and answers */
  bdMode?: 'status' | 'comments'
  /** basic design: days a transmittal may wait for the employer / a returned document for the designer (default 15) */
  bdReviewDays?: number
  bdReplyDays?: number
  /** basic design: count the waiting in working days (default) or calendar days; the working weekdays (0 = Saturday), and the holidays beside the fixed solar ones */
  bdDayMode?: 'work' | 'calendar'
  bdWeek?: number[]
  bdHolidays?: string[]
  /** basic design: working days an expert of the employer has for one document (default 10) */
  bdExpertDays?: number
  /** base design freeze: working days the operator has to answer (default 15), what silence means, the contract clause it rests on, and the second term after a reminder */
  bdOpDays?: number
  bdOpSilence?: 'meeting' | 'accept' | 'remind'
  bdOpBasis?: string
  bdOpRemind?: number
  /** the same settings for the circulation of detailed design, contractor to supervision consultant (basicdesign/words.ts maps them) */
  ddMode?: 'status' | 'comments'; ddReviewDays?: number; ddReplyDays?: number; ddExpertDays?: number; ddDayMode?: 'work' | 'calendar'; ddWeek?: number[]; ddHolidays?: string[]
  ddOpDays?: number; ddOpSilence?: 'meeting' | 'accept' | 'remind'; ddOpBasis?: string; ddOpRemind?: number
  /** progress credit (percent) of an engineering document by the step reached: first submission (Rev A), a later one (Rev B, …), Approved as Noted, Approved */
  engCredits?: { first: number; later: number; noted: number; approved: number; /** detailed design: approved, the AFC copy not in yet */ noAfd?: number }
  /** the project's short Latin name in the numbers of its transmittals and letters; made from the project's name when empty */
  trPrefix?: string
  rolePerms?: Partial<Record<ExRole, string[]>>
  /** output forecast: climate of the site (a key of CLIMATE in lib/engine/outlook.ts) */
  climate?: string
  /** output forecast: units of each resource (by its name in the report's resource table) in ONE complete crew of a work section */
  crewComposition?: Record<string, Record<string, number>>
  /** output forecast: the work section (crew type) that does each activity; '' = none (decided by the user) */
  activityCrew?: Record<string, string>
  /** output forecast: work sections whose machines are analysed per machine-hour (route making, trenching …); empty = detected from the names */
  civilSections?: string[]
  /** pipeline sections (سکشن): the chainage grid fit-up, welding, radiography, coating and lowering are organised by (lib/sections.ts) */
  sectionPlan?: { startKm: number; lengthM: number; maxJoints: number }
  /** the project's form definitions: edits of the built-in technical forms and its own forms (settings → form library) */
  formDefs?: import('./lib/formCatalog').FormDefs
  /** the chainage zones that need a rock shield round the pipe (marked on the line workbench) */
  rockZones?: { id: string; fromKm: number; toKm: number; note: string }[]
  /** the bed reinforcement zones: weak ground needing geotextile, geogrid or both (marked on the line workbench) */
  bedZones?: { id: string; fromKm: number; toKm: number; note: string; method?: 'geotex' | 'geogrid' | 'both'; soil?: string }[]
}
export const DEFAULT_EX_SETTINGS: ExSettings = { weekStart: 0, workDays: [0, 1, 2, 3, 4, 5], overBasePct: 0, blockOverBase: true, reviewDays: 2, gapDueDays: 2, delayNoticeDays: 14, expectedFronts: [], projectStart: '', enabledForms: [] }
export const WEEKDAY_FA = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه']
