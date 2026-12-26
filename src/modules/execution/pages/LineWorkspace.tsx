import { NavScroller } from '../../../components/common/NavScroller'
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { ArrowDownToLine, Check, ClipboardList, Grid3x3, Layers2, Link2, FileSearch, PenLine, Truck, ChevronDown, ChevronUp, CornerUpLeft, CornerUpRight, Flame, GitCommitHorizontal, Info, Layers, ListChecks, Ruler, ScanLine, Mountain, Pickaxe, Repeat, Search, Shovel, ShieldCheck, Spline, Warehouse, Wrench, X } from 'lucide-react'
import { JalaliDateInput } from '../../../components/common/JalaliDateInput'
import { useMasterDataStore } from '../../masterdata/store/useMasterDataStore'
import { useExecutionStore, type ResourceInput } from '../store/useExecutionStore'
import { useEpcStore } from '../store/useEpcStore'
import { useModuleStore } from '../../../store/useModuleStore'
import { useProjectContextStore } from '../../../store/useProjectContextStore'
import { useExecutionModel } from '../lib/useExecutionModel'
import { projectParties } from '../lib/projectParties'
import { chainText } from '../lib/chainage'
import { registerKey, welderQualified } from '../lib/registers'
import { stringRows, yardPipes, type YardPipe } from '../lib/pipeYard'
import { DEFAULT_SECTION_PLAN, allSections, lineSections, planImpact, sectionEnd, type Labelled, type JointRec, type SectionPlan, type SectionView, type Slot, type StrungPipe } from '../lib/sections'
import { OPEN_FOR_ENTRY, PASSES, SIDES, bendRow, bendsByPipe, coatRow, rtRepairRequestRow, rtRequestRow, dayReport, jointRecords, jointStage, lineEndKm, loweredSections, loweringRow, repairRow, stampField, strungPipes, weldRow,
  type BendInput, type CoatInput, type JointStage, type LowerInput, type RepairInput, type RtRepairInput, type Stamps } from '../lib/lineWork'
import { fa } from '../components/common'
import { KmInput } from '../components/KmInput'
import { LineStrip, thicknessColors } from '../components/LineStrip'
import { SectionBoard } from '../components/SectionBoard'
import { SectionRail } from '../components/SectionRail'
import { DeliveryStage } from '../components/DeliveryStage'
import { TieCoatStage, TieInStage, type CrewLine } from '../components/TieInStage'
import { EQUIP_CATALOG, MAN_CATALOG } from '../lib/resourceCatalog'
import { CoatSheet, COAT_MATERIALS } from '../components/CoatSheet'
import { SectionLengths } from '../components/SectionLengths'
import { SiteStage } from '../components/SiteStage'
import { EarthStage } from '../components/EarthStage'
import { contractTotals, earthTable, routeSpans } from '../lib/earthworks'
import { RouteStage } from '../components/RouteStage'
import { liveBoundary, tieBoundaries, tieCoatKey, tieCoats, tieInRow, tieTitle } from '../lib/tieIn'
import { GroundStage } from '../components/GroundStage'
import { LAYER_FA, LAYER_FORM, groundDone, groundRow, loweredByKm, loweringSpans, recordedItems, sectionsLeft, type GroundLayer, type RockZone } from '../lib/groundWork'
import { ReportEditor } from '../components/ReportEditor'
import { PipeYard } from '../components/PipeYard'
import { fmtD } from '../../finance/components/fn'
import { SpreadFrame, type Ready, type Shell, type SpreadData } from '../spread/SpreadFrame'
import { crewOf, CREWS, DAY_STEPS, jointFacts, minuteFacts, sectionRows, type Mode } from '../spread/spreadModel'

/** «۱۲ آذر» */
const dayMonth = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric', month: 'long', timeZone: 'UTC' })
type JointMode = 'weld' | 'rtreq' | 'rt' | 'repair' | 'rereq' | 'rtrep' | 'coat'
/** the steps of the line, in the order the work goes; each has its colour, used again on the joints' marks */
const MODES: { id: Mode; form: string; label: string; hint: string; icon: typeof Warehouse; c: string }[] = [
  { id: 'site', form: 'work', label: 'وضعیت کارگاه', hint: 'شروع روز: گزارش وضعیت کارگاه (نیروی انسانی، ماشین‌آلات، توقف‌ها و HSE، شرح عملیات و برنامهٔ روز آتی)', icon: ClipboardList, c: '#0ea5e9' },
  { id: 'plan', form: '', label: 'سکشن‌بندی', hint: 'محل برش سکشن‌ها روی کیلومتراژ: از کجا شروع شود، هر سکشن چند متر و حداکثر چند سرجوش', icon: Ruler, c: '#6366f1' },
  { id: 'route', form: 'route', label: 'مسیرسازی', hint: 'بازه را روی نوار کیلومتراژ انتخاب کنید، نوع زمین (GSI ۱ تا ۸) و حجم محاسبه‌شده از نیم‌رخ‌ها را بزنید؛ مقدار پیمان هر نوع از ردیف‌های خاکبرداری فهرست‌بها', icon: Mountain, c: '#a3a35c' },
  { id: 'trench', form: 'trench', label: 'حفاری کانال', hint: 'طول، عرض و عمق کانال هر روز و درصد زمین سنگی؛ حجم حفاری به تفکیک خاک نرم و سنگی، با مقدار پیمان هر کدام از فهرست‌بها', icon: Pickaxe, c: '#9a6b3f' },
  { id: 'entry', form: 'pipe_entry', label: 'ورود لوله', hint: 'کامیون‌ها و تریلی‌هایی که لوله را از کارخانهٔ پوشش می‌آورند: بار هر کامیون با طول و ضخامت بارنامه در دپو تخلیه می‌شود', icon: Truck, c: '#2563eb' },
  { id: 'string', form: 'string', label: 'ریسه از دپو', hint: 'لوله‌ها را دسته‌ای از دپو بردارید و روی خط بچینید', icon: Warehouse, c: '#14b8a6' },
  { id: 'bend', form: 'bend', label: 'خمکاری', hint: 'لوله را روی خط پیدا کنید، جهت و زاویهٔ خم را بزنید', icon: Spline, c: '#ec4899' },
  { id: 'fitup', form: 'fitup', label: 'فیت‌آپ', hint: 'جای سرجوش‌ها را بین لوله‌ها علامت بزنید', icon: GitCommitHorizontal, c: '#10b981' },
  { id: 'weld', form: 'welding', label: 'جوشکاری', hint: 'سرجوش را بزنید و مهر جوشکاران هر پاس را بگذارید', icon: Flame, c: '#f59e0b' },
  { id: 'rtreq', form: 'rt_request', label: 'درخواست رادیوگرافی', hint: 'سرجوش‌های جوش‌شده را برای رادیوگرافی کامل درخواست کنید (فرم Radiography Request با شمارهٔ درخواست و مهر جوشکاران)', icon: FileSearch, c: '#0ea5e9' },
  { id: 'rt', form: 'rt_report', label: 'نتیجهٔ رادیوگرافی', hint: 'نتیجهٔ فیلم‌ها در ماژول کیفیت تفسیر و با تأیید نهایی بازرس NDT ثبت می‌شود و خودکار در صورتجلسهٔ «گزارش رادیوگرافی» همان روز می‌نشیند؛ این‌جا سرجوش‌های منتظر نتیجه دیده می‌شوند', icon: ScanLine, c: '#38bdf8' },
  { id: 'repair', form: 'weld_repair', label: 'تعمیرات', hint: 'سرجوش‌هایی که فیلمشان تعمیر خواسته: جوشکار تعمیر، محل عیب و بازرسی چشمی؛ بعد دوباره رادیوگرافی می‌شوند', icon: Wrench, c: '#ef4444' },
  { id: 'rereq', form: 'rt_request_rp', label: 'رادیوگرافی تعمیری', hint: 'سرجوش‌های تعمیرشده: فقط سگمنت تعمیرشده دوباره رادیوگرافی می‌شود — فرم «درخواست رادیوگرافی RP / RS / RT» با جوشکار تعمیر و محل سگمنت؛ نتیجهٔ فیلم مثل بقیه از ماژول کیفیت می‌آید', icon: Repeat, c: '#06b6d4' },
  { id: 'rtrep', form: 'rt_report', label: 'نتیجهٔ رادیوگرافی تعمیری', hint: 'فیلم سگمنت تعمیرشده در ماژول کیفیت تفسیر می‌شود؛ با تأیید نهایی بازرس NDT نتیجه (قبول، تعمیر دوباره یا برش) در «گزارش رادیوگرافی» همان روز می‌نشیند', icon: ScanLine, c: '#0891b2' },
  { id: 'coat', form: 'fj_coating', label: 'پوشش سرجوش', hint: 'پوشش سرجوش‌های قبول‌شده در رادیوگرافی با برگ «اعمال پوشش سرجوش»: شرایط محیطی، سندبلاست و زبری، غلاف و پرایمر، و ضخامت چهار نقطه در ساعت ۳، ۶، ۹ و ۱۲', icon: ShieldCheck, c: '#a78bfa' },
  { id: 'lower', form: 'lowering', label: 'لوله‌گذاری', hint: 'سکشن‌هایی که همهٔ عملیات و صورتجلسه‌هایشان تأیید شده، با کنترل کانال، بالشتک و هالیدی در کانال خوابانده می‌شوند', icon: ArrowDownToLine, c: '#84cc16' },
  { id: 'tiein', form: 'tie_in', label: 'کانکشن و تای‌این', hint: 'کانکشن: سر سکشن‌های خوابانده‌شده به هم وصل می‌شوند (لوله یا پاپ برش‌خورده، جوشکاران هر نیمه و کروکی)؛ تای‌این: اتصال خط به بخش گازدار؛ هر دو در فرم «TIE-IN & CONNECTION»', icon: Link2, c: '#f97316' },
  { id: 'tiecoat', form: 'fj_coating', label: 'پوشش سرجوش کانکشن و تای‌این', hint: 'سرجوش‌های کانکشن و تای‌این مثل بقیهٔ سرجوش‌ها با برگ «اعمال پوشش سرجوش» پوشش داده می‌شوند', icon: ShieldCheck, c: '#c084fc' },
  { id: 'rock', form: 'rock_shield', label: 'راکشیلد', hint: 'ابتدا مناطقی که راکشیلد لازم دارند روی کیلومتراژ مشخص می‌شوند؛ سپس بازه‌های راکشیلدشدهٔ همان مناطق با تعداد شیت ثبت می‌شود — روی هر سکشنی که لوله‌اش ریسه شده، حتی پیش از جوشکاری و لوله‌گذاری', icon: Mountain, c: '#8b8f98' },
  { id: 'geotex', form: 'geotextile', label: 'ژئوتکستایل', hint: 'مناطق تحکیم بستر (بسته به نوع زمین: ژئوتکستایل، ژئوگرید یا هر دو) روی کیلومتراژ مشخص می‌شوند؛ ژئوتکستایل با تعداد رول و گرماژ (g/m²) ثبت می‌شود', icon: Layers2, c: '#6f8fc7' },
  { id: 'sand', form: 'sand', label: 'خاک سرندی', hint: 'روی سکشن‌های لوله‌گذاری‌شده: بازهٔ کیلومتری که خاک سرندی دور لوله ریخته شد، با سرجوش ابتدا و انتها و نتیجه', icon: Layers, c: '#e0b04c' },
  { id: 'backfill', form: 'backfill', label: 'بکفیل و گرده‌ماهی', hint: 'پرکردن کانال (بکفیل) و گرده‌ماهی روی آن، بازه به بازه روی هر سکشن؛ هر دو در یک صورتجلسه با دو جدول', icon: Shovel, c: '#b7793a' },
  { id: 'geogrid', form: 'geogrid', label: 'ژئوگرید', hint: 'تحکیم بستر روی بکفیل در مناطقی که ژئوگرید لازم دارند: تعداد رول و استحکام کششی در دو جهت (MD و CD)', icon: Grid3x3, c: '#2f9e8f' },
]
/** which joints each step works on */
const TARGET: Record<JointMode, JointStage[]> = { weld: ['weld'], rtreq: ['req'], rt: ['rt'], repair: ['repair'], rereq: ['rereq'], rtrep: ['rert'], coat: ['coat'] }
const ORDER: JointStage[] = ['weld', 'req', 'rt', 'repair', 'rereq', 'rert', 'coat', 'done']
/** a joint has passed a step when it stands beyond the step's first stage (and does not wait for the step again) */
const passed = (m: JointMode, st: JointStage) => !TARGET[m].includes(st) && ORDER.indexOf(st) > Math.min(...TARGET[m].map((x) => ORDER.indexOf(x)))
const modeOf = (id: Mode) => MODES.find((x) => x.id === id)!

/**
 * «میز کار خط» — the site's work entered on a picture of the line instead of in tables: sections cut on the chainage,
 * strings from the depot, bends on a pipe, joints between pipes, welders on a joint, radiography, repairs, field-joint
 * coating and, for a section whose work and minutes are all approved, the lowering into the trench. Every act becomes
 * rows of that day's site minute of its form (one per day and front), which is then completed, signed and sent like any
 * minute; its rows can still be corrected in the minute's table.
 */
export function LineWorkspace({ projectId, shell }: { projectId: string; sub?: string; onGo?: unknown; /** on a computer: the page of the spread around the steps */ shell?: Shell }) {
  const m = useExecutionModel(projectId)
  const ex = useExecutionStore()
  const project = useMasterDataStore((s) => s.projects.find((p) => p.id === projectId)), orgs = useMasterDataStore((s) => s.organizations)
  const regPipes = useEpcStore((x) => x.pipes), regWelders = useEpcStore((x) => x.welders), regQuals = useEpcStore((x) => x.quals)
  useEffect(() => { void useEpcStore.getState().refreshRegisters(projectId) }, [projectId])
  const pipeList = useMemo(() => regPipes.filter((p) => p.projectId === projectId), [regPipes, projectId])
  // the first visit starts with the sections: where the line is cut decides every section number after it
  const [mode, setMode] = useState<Mode>(() => (m.settings.sectionPlan ? 'site' : 'plan'))
  // on a computer the page opens on the whole line; a crew, a cell or a ready work opens its step (and its section)
  const [open, setOpen] = useState(false), [openSec, setOpenSec] = useState<number | undefined>()
  const [date, setDate] = useState(m.today)
  const fronts = useMemo(() => [...new Set([...m.settings.expectedFronts, ...m.reports.map((r) => r.front).filter(Boolean)])], [m.settings.expectedFronts, m.reports])
  const [front, setFront] = useState(() => m.reports.filter((r) => ['string', 'fitup', 'welding', 'bend'].includes(r.formKey)).sort((a, b) => b.reportDate.localeCompare(a.reportDate))[0]?.front ?? fronts[0] ?? '')
  const [toast, setToast] = useState<{ ok: boolean; text: string; reportId?: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const canRecord = ex.can(projectId, 'record')

  const plan: SectionPlan = useMemo(() => ({ ...DEFAULT_SECTION_PLAN, ...(m.settings.sectionPlan ?? {}) }), [m.settings.sectionPlan])
  const strung = useMemo(() => strungPipes(m.lines, m.reports, pipeList), [m.lines, m.reports, pipeList])
  const joints = useMemo(() => jointRecords(m.lines, m.reports), [m.lines, m.reports])
  const sections = useMemo(() => lineSections(strung, joints.filter((j) => j.before && j.after), plan), [strung, joints, plan])
  // every section from section 1 (empty ones too) for the rails, so the whole line can be reached
  const lineAll = useMemo(() => allSections(sections, plan), [sections, plan])
  // lowered sections: by the section a lowering minute names, or by the chainage its rows cover
  const lowered = useMemo(() => {
    const out = loweredSections(m.lines, m.reports), spans = loweringSpans(m.lines, m.reports)
    for (const v of sections) { if (out.has(String(v.sec))) continue; const hit = loweredByKm(v, spans); if (hit) out.set(String(v.sec), hit) }
    return out
  }, [m.lines, m.reports, sections])
  const ties = useMemo(() => tieBoundaries(sections, m.lines, m.reports), [sections, m.lines, m.reports])
  // the tie-in crew: today's tie-in minute, else the last one with a crew; the connection section of the catalog first
  const tieCrew = useMemo(() => {
    const today = dayReport(m.reports, 'tie_in', date, front)
    const has = (id: string) => m.resources.some((x) => x.reportId === id)
    const from = today && has(today.id) ? today : m.reports.filter((r) => r.formKey === 'tie_in' && has(r.id) && r.reportDate <= date).sort((a, b) => b.reportDate.localeCompare(a.reportDate))[0]
    const saved = from ? m.resources.filter((x) => x.reportId === from.id) : []
    const sec = (cat: typeof MAN_CATALOG) => cat.find((x) => x.section.includes('اتصال نهایی')) ?? { section: '', items: [] }
    const lines: CrewLine[] = []
    for (const [kind, cat] of [['man', MAN_CATALOG], ['equip', EQUIP_CATALOG]] as const) {
      const sc = sec(cat)
      for (const name of sc.items) lines.push({ kind, section: sc.section, name, on: 0, off: 0 })
    }
    for (const x of saved) {
      const off = x.kind === 'man' ? x.leaveQty + x.stoppedQty : x.idleQty
      const at = lines.findIndex((l) => l.kind === x.kind && l.name === x.name && (l.section === x.section || !x.section))
      if (at >= 0) lines[at] = { ...lines[at], section: x.section || lines[at].section, on: x.activeQty, off }
      else lines.push({ kind: x.kind, section: x.section, name: x.name, on: x.activeQty, off })
    }
    return { lines, today: !!from && from === today, from: from ? (from === today ? `صورتجلسهٔ امروز (${from.reportNo})` : `صورتجلسهٔ ${from.reportNo} (${fmtD(from.reportDate)})`) : '' }
  }, [m.reports, m.resources, date, front])
  // the sleeve and primer of the last field-joint coating sheet: the same batch is used for days
  const coatCarried = useMemo(() => {
    const ids = new Map(m.reports.filter((r) => r.formKey === 'fj_coating').map((r) => [r.id, r.reportDate]))
    const last = m.lines.filter((l) => ids.has(l.reportId) && l.status !== 'rejected' && COAT_MATERIALS.some((k) => String(l.detail[k] ?? '').trim()))
      .sort((a, b) => (ids.get(b.reportId)! + String(b.lineNo).padStart(5, '0')).localeCompare(ids.get(a.reportId)! + String(a.lineNo).padStart(5, '0')))[0]
    return last ? Object.fromEntries(COAT_MATERIALS.map((k) => [k, String(last.detail[k] ?? '')]).filter(([, v]) => v)) : {}
  }, [m.lines, m.reports])
  const coatsOfTies = useMemo(() => tieCoats(m.lines, m.reports), [m.lines, m.reports])
  const ground = useMemo(() => groundDone(m.lines, m.reports), [m.lines, m.reports])
  // everything recorded with a section number on it: a change of the sections must leave each in its section
  const recorded = useMemo(() => recordedItems(joints, strung, m.lines, m.reports), [joints, strung, m.lines, m.reports])
  const zones = useMemo(() => m.settings.rockZones ?? [], [m.settings.rockZones])
  const bedZones = useMemo(() => m.settings.bedZones ?? [], [m.settings.bedZones])
  const lowSet = useMemo(() => new Set(lowered.keys()), [lowered])
  const colors = useMemo(() => thicknessColors([...pipeList.map((p) => p.wtIn)]), [pipeList])
  const cur = modeOf(mode)
  const minute = cur.form ? dayReport(m.reports, cur.form, date, front) : undefined
  const minuteRows = minute ? (m.linesByReport.get(minute.id) ?? []).length : 0
  // what waits for each step, across the whole line
  const waiting = useMemo(() => {
    // only joints that have their place between two pipes can be picked on the line; a row without one is not «ready»
    const placed = [...new Set(sections.flatMap((v) => v.slots.map((s) => s.joint).filter((j): j is JointRec => !!j)))]
    const st = placed.map(jointStage), n = (xs: JointStage[]) => st.filter((x) => xs.includes(x)).length
    return { weld: n(TARGET.weld), rtreq: n(TARGET.rtreq), rt: n(TARGET.rt), repair: n(TARGET.repair), rereq: n(TARGET.rereq), rtrep: n(TARGET.rtrep), coat: n(TARGET.coat), lower: sections.filter((s) => s.stats.cleared && !lowered.has(String(s.sec))).length,
      tiein: ties.filter((b) => !b.done && lowered.has(String(b.from)) && lowered.has(String(b.to))).length,
      tiecoat: ties.filter((b) => b.done && (coatsOfTies.get(tieCoatKey(b))?.result ?? 'rej') === 'rej').length,
      sand: sectionsLeft(['sand'], sections, lowSet, ground, zones), rock: sectionsLeft(['rock'], sections, new Set(sections.map((v) => String(v.sec))), ground, zones), backfill: sectionsLeft(['backfill', 'bund'], sections, lowSet, ground, zones),
      geotex: sectionsLeft(['geotex'], sections, new Set(sections.map((v) => String(v.sec))), ground, bedZones), geogrid: sectionsLeft(['geogrid'], sections, lowSet, ground, bedZones) } as Partial<Record<Mode, number>>
  }, [joints, sections, lowered, ties, coatsOfTies, ground, zones, bedZones, lowSet])

  /** write rows into the day's minute of the form and say where they went */
  const commit = async (form: string, rows: Record<string, unknown>[], what: string, data?: Record<string, unknown>, resources?: ResourceInput[]) => {
    if (!rows.length) return false
    setBusy(true)
    const myOrg = ex.roles.find((x) => x.projectId === projectId && x.active && x.organizationId)?.organizationId ?? null
    const res = await ex.appendToDay({ projectId, formKey: form, date, front, contractorOrgId: projectParties(project, orgs).contractor?.id ?? myOrg, rows, data, resources })
    setBusy(false)
    if ('error' in res) { setToast({ ok: false, text: res.error }); return false }
    setToast({ ok: true, text: `${what} در صورتجلسهٔ ${res.reportNo}${res.created ? ' (تازه ساخته شد)' : ''} ثبت شد.`, reportId: res.reportId })
    return true
  }
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 6000); return () => clearTimeout(t) }, [toast])
  const openMinute = (id: string) => useExecutionStore.getState().setFocus(id, 'daily')
  // the minute's paper with its signatures, over the workbench: sign (and send) without leaving the line
  const [paper, setPaper] = useState<string | null>(null)
  // a minute opened in the full editor (site status report, other minutes)
  const [edit, setEdit] = useState<string | null>(null)
  const createAndEdit = async (formKey: string) => {
    const myOrg = ex.roles.find((x) => x.projectId === projectId && x.active && x.organizationId)?.organizationId ?? null
    const id = await ex.createReport({ projectId, formKey, reportDate: date, front, contractorOrgId: projectParties(project, orgs).contractor?.id ?? myOrg })
    if (id) setEdit(id); else setToast({ ok: false, text: 'ساخت صورتجلسهٔ این روز ممکن نشد.' })
  }
  // the gate: what is known of the deliveries (pipe numbers, origins, depots, walls, size)
  const gate = useMemo(() => {
    const entryIds = new Set(m.reports.filter((r) => r.formKey === 'pipe_entry').map((r) => r.id))
    const rows = m.lines.filter((l) => entryIds.has(l.reportId) && l.status !== 'rejected')
    const uniq = (xs: unknown[]) => [...new Set(xs.map((x) => String(x ?? '').trim()).filter(Boolean))]
    const heads = m.reports.filter((r) => r.formKey === 'pipe_entry')
    const sizes = pipeList.map((p) => p.odIn).filter((x): x is number => x != null)
    const commonSize = sizes.length ? [...sizes.reduce((mm, x) => mm.set(x, (mm.get(x) ?? 0) + 1), new Map<number, number>())].sort((a, b) => b[1] - a[1])[0][0] : null
    const walls = [...new Set(pipeList.map((p) => p.wtIn).filter((x): x is number => x != null))].sort((a, b) => a - b)
    return {
      known: [...pipeList.map((p) => p.raw), ...rows.map((l) => String(l.detail.pipeNo ?? ''))],
      origins: uniq([...rows.map((l) => l.detail.origin), ...heads.map((r) => r.data?.origin)]),
      depots: uniq([...rows.map((l) => l.detail.depot), ...heads.map((r) => r.data?.depot)]),
      walls: walls.length ? walls : [0.406, 0.438, 0.562, 0.688, 0.75], size: commonSize,
    }
  }, [m.reports, m.lines, pipeList])
  const welders = regWelders.filter((w) => w.projectId === projectId && w.kind !== 'coater' && w.status === 'active')

  const go = (x: Mode, sec?: number) => { setOpenSec(sec); setMode(x); setOpen(true) }
  const countOf = (x: (typeof MODES)[number]) => { const r = x.form ? dayReport(m.reports, x.form, date, front) : undefined; return { rows: r ? (m.linesByReport.get(r.id) ?? []).length : 0, reportNo: r?.reportNo ?? '', wait: waiting[x.id] ?? 0 } }
  const lowering = useMemo(() => loweringSpans(m.lines, m.reports), [m.lines, m.reports])
  const facts = useMemo(() => (shell ? { joints: jointFacts(sections, joints, lowering), table: sectionRows(sections, lowering, ground), minutes: minuteFacts(m.reports, (id) => m.linesByReport.get(id) ?? [], (r) => m.resources.some((x) => x.reportId === r.id) || Object.keys(r.data ?? {}).length > 0, new Set(MODES.map((x) => x.form).filter(Boolean))) } : null), [shell, sections, joints, lowering, ground, m.reports, m.linesByReport, m.resources])

  if (edit) return shell ? <div className="spr-editor"><ReportEditor reportId={edit} model={m} onClose={() => setEdit(null)} /></div> : <ReportEditor reportId={edit} model={m} onClose={() => setEdit(null)} />
  // the minute's paper and the message of the last act stand over the page, whatever it shows
  const overlays = (
    <>
      {paper && <ReportEditor reportId={paper} model={m} onClose={() => setPaper(null)} paperOnly />}
      {toast && (
        <div className={`lw-toast ${toast.ok ? 'ok' : 'bad'}`} role="status">
          <span className="lw-toast-ico" aria-hidden>{toast.ok ? <Check size={16} strokeWidth={3} /> : <X size={16} strokeWidth={3} />}</span>
          <span>{toast.text}</span>
          {toast.reportId && <button type="button" className="im-btn im-btn-sm" onClick={() => { setPaper(toast.reportId!); setToast(null) }}>صورتجلسه و امضا</button>}
          <button type="button" className="lw-toast-x" onClick={() => setToast(null)} aria-label="بستن"><X size={14} /></button>
        </div>
      )}
    </>
  )
  const work = (
    <div className="lw" dir="rtl">
      {!shell && <header className="lw-head im-card">
        <div className="lw-title"><span className="lw-ico" aria-hidden><Layers size={20} /></span><div><b>میز کار خط</b><small>کار امروز را روی تصویر خط ثبت کنید؛ صورتجلسه‌ها خودکار ساخته می‌شوند و گردش امضا را طی می‌کنند.</small></div></div>
        <div className="lw-ctx">
          <label><span>تاریخ کار</span><JalaliDateInput value={date} onChange={(v) => setDate(v || m.today)} /></label>
          <label><span>جبهه</span><select value={front} onChange={(e) => setFront(e.target.value)}>{!fronts.includes(front) && <option value={front}>{front || '—'}</option>}{fronts.map((f) => <option key={f} value={f}>{f}</option>)}</select></label>
        </div>
      </header>}

      {!shell && <StageBar mode={mode} onMode={setMode} count={countOf} />}

      {mode !== 'plan' && (
        <div className="lw-minute" style={{ ['--mc' as string]: cur.c }}>
          <ListChecks size={15} aria-hidden />
          {minute
            ? <span>صورتجلسهٔ امروز: <b dir="ltr">{minute.reportNo}</b> · {fa(minuteRows)} ردیف · {OPEN_FOR_ENTRY.includes(minute.status) ? 'در حال تکمیل' : 'ارسال‌شده — ردیف تازه نمی‌گیرد'}</span>
            : <span>صورتجلسهٔ «{cur.label}» برای {fmtD(date)} هنوز ساخته نشده؛ با اولین ثبت ساخته می‌شود.</span>}
          {minute && <button type="button" className="im-btn im-btn-primary im-btn-sm" onClick={() => setPaper(minute.id)}><PenLine size={13} /> صورتجلسه و امضا</button>}
          {minute && <button type="button" className="im-btn im-btn-sm" onClick={() => openMinute(minute.id)}>ویرایش ردیف‌ها</button>}
          <small className="lw-hint">{cur.hint}</small>
        </div>
      )}
      {!shell && mode !== 'plan' && !NO_LEGEND.includes(mode) && <Legend colors={colors} mode={mode} />}

      {!canRecord && <p className="im-card lw-ro">نقش شما در این پروژه ثبت گزارش ندارد؛ می‌توانید خط را ببینید.</p>}

      <div className="lw-stage" key={mode}>
        {(mode === 'route' || mode === 'trench') && (() => {
          const rows = minute ? (m.linesByReport.get(minute.id) ?? []).filter((l) => l.status !== 'rejected').map((l) => l.detail) : []
          const mine = m.reports.filter((r) => r.projectId === projectId && r.formKey === mode && r.status !== 'rejected').map((r) => r.id)
          const ends = mine.flatMap((id) => (m.linesByReport.get(id) ?? []).map((l) => Number(l.detail.kmTo))).filter((x) => Number.isFinite(x))
          const table = earthTable(mode, m.lines, m.reports.filter((r) => r.projectId === projectId), date, contractTotals(m.activities, (a) => m.baseOf(a, date)))
          if (mode === 'route') return <RouteStage key={`${date}|${front}`} table={table} spans={routeSpans(m.lines, m.reports.filter((r) => r.projectId === projectId), date)} plan={plan} nextKm={ends.length ? Math.max(...ends) : null}
            today={minute ? { reportNo: minute.reportNo, reportId: minute.id } : null} disabled={!canRecord || busy} onOpen={setPaper}
            onSave={(row) => commit('route', [row], `مسیرسازی ${fa(Number(row.lengthM))} متر (${fa(Number(row.volM3))} مترمکعب)`)} />
          return <EarthStage key={`${mode}|${date}|${front}`} table={table}
            today={minute ? { rows, reportNo: minute.reportNo, reportId: minute.id } : null} nextKm={ends.length ? Math.max(...ends) : null} disabled={!canRecord || busy} onOpen={setPaper}
            onSave={(row) => commit('trench', [row], `حفاری ${fa(Number(row.lengthM))} متر کانال (${fa(Number(row.volM3))} مترمکعب)`)} />
        })()}
        {mode === 'site' && <SiteStage m={m} projectId={projectId} reports={m.reports.filter((r) => r.projectId === projectId)} date={date} front={front} canRecord={canRecord} onOpen={setEdit} onCreate={(k) => void createAndEdit(k)} />}
        {mode === 'plan' && <PlanStage plan={plan} saved={!!m.settings.sectionPlan} strung={strung} recorded={recorded} canPlan={ex.can(projectId, 'configure')}
          onSave={async (p) => { const ok = await ex.saveSettings(projectId, { sectionPlan: p }); setToast(ok ? { ok: true, text: 'سکشن‌بندی پروژه ذخیره شد.' } : { ok: false, text: 'سکشن‌بندی ذخیره نشد.' }); return ok }} onNext={() => setMode('string')} />}
        {mode === 'entry' && <DeliveryStage key={date} date={date} known={gate.known} origins={gate.origins} depots={gate.depots} thicknesses={gate.walls} defaultSize={gate.size}
          today={minute ? (m.linesByReport.get(minute.id) ?? []) : []} colors={colors} disabled={!canRecord || busy}
          onSave={(rows, t) => commit('pipe_entry', rows, `ورود ${fa(rows.length)} شاخه با ${t.truckNo ? `کامیون ${t.truckNo}` : `بارنامهٔ ${t.billNo}`}`)} />}
        {mode === 'string' && (() => {
          // the section the stringing has reached, and the one before it: once its stringing is done, its real end is set
          const live = [...sections].filter((v) => v.pipes.length).sort((a, b) => b.sec - a.sec)
          const due = live.filter((v) => plan.bounds?.[String(v.sec)] == null).slice(0, 2).sort((a, b) => a.sec - b.sec)
          return due.length > 0 && ex.can(projectId, 'configure') ? (
            <div className="lw-endnote" role="note"><Ruler size={15} aria-hidden />
              <span>پس از تمام‌شدن ریسهٔ {due.map((v) => `سکشن ${fa(v.sec)} (${fa(v.pipes.length)} شاخه، ${fa(Math.round(v.pipes.reduce((t, p) => t + p.lengthM, 0)))} متر)`).join(' و ')}، طول واقعی آن را روی آخرین لوله‌اش تنظیم کنید تا سرجوش‌ها در سکشن درست ثبت شوند.</span>
              <button type="button" className="im-btn im-btn-sm" onClick={() => setMode('plan')}>تنظیم طول سکشن</button></div>
          ) : null
        })()}
        {mode === 'string' && <StringStage projectId={projectId} pipeList={pipeList} strung={strung} lines={m.lines} reports={m.reports} colors={colors} disabled={!canRecord || busy}
          onString={(rows, n) => commit('string', rows, `ریسهٔ ${fa(n)} شاخه`)} />}
        {mode === 'fitup' && (sections.length ? <SectionBoard inline openSec={openSec} sections={lineAll} plan={plan} joints={joints} canPlan={false} onPlan={async () => false}
          onBounds={ex.can(projectId, 'configure') ? async (p) => { const bad = planImpact(recorded, plan, p); if (bad.length) { setToast({ ok: false, text: `طول سکشن عوض نشد: ${fa(bad.length)} مورد ثبت‌شده (${bad.slice(0, 4).map((x) => x.no).join('، ')}) سکشن خود را از دست می‌دهد.` }); return false } const ok = await ex.saveSettings(projectId, { sectionPlan: p }); setToast(ok ? { ok: true, text: 'طول سکشن تغییر کرد؛ سکشن‌بندی پروژه به‌روز شد.' } : { ok: false, text: 'تغییر طول سکشن ذخیره نشد.' }); return ok } : undefined}
          onAdd={(rows) => { if (canRecord) void commit('fitup', rows, `${fa(rows.length)} سرجوش فیت‌آپ`) }} /> : <Empty />)}
        {(mode === 'bend' || mode === 'weld' || mode === 'rtreq' || mode === 'rt' || mode === 'repair' || mode === 'rereq' || mode === 'rtrep' || mode === 'coat') && (sections.length
          ? <LineStage openSec={openSec} mode={mode} sections={lineAll} colors={colors} bends={bendsByPipe(m.lines, m.reports)} welders={welders} quals={regQuals.filter((q) => q.projectId === projectId)}
              lastStamps={lastStamps(m.lines, m.reports)} date={date} disabled={!canRecord || busy} projectId={projectId}
              onBend={(p, b) => commit('bend', [bendRow(p, b)], `خم لولهٔ ${p.raw}`)}
              onWeld={(js, stamps, vt) => { const bends = bendsByPipe(m.lines, m.reports); return commit('welding', js.map(({ j, after }) => weldRow(j, after, stamps, vt, after ? bends.get(after.key) : undefined)), `جوش ${fa(js.length)} سرجوش`) }}
              onRtReq={async (xs, reqNo) => {
                const made = xs.map(({ s, remark }) => rtRequestRow(s.joint!, s.after, remark))
                let ok = true
                for (const form of ['rt_request', 'rt_request_rp'] as const) {
                  const rows = made.filter((x) => x.form === form).map((x) => x.row)
                  if (rows.length) ok = (await commit(form, rows, `${form === 'rt_request' ? 'درخواست رادیوگرافی' : 'درخواست رادیوگرافی دوباره (RP/RS/RT)'} ${fa(rows.length)} سرجوش`, form === 'rt_request' && reqNo.trim() ? { reqNo: reqNo.trim() } : undefined)) && ok
                }
                return ok
              }}
              onRepair={(xs) => commit('weld_repair', xs.map(({ s, x }) => repairRow(s.joint!, x)), `تعمیر ${fa(xs.length)} سرجوش`)}
              onRtReqRp={(xs, reqNo) => commit('rt_request_rp', xs.map(({ s, x }) => rtRepairRequestRow(s.joint!, s.after, x)), `درخواست رادیوگرافی تعمیری ${fa(xs.length)} سرجوش`, reqNo.trim() ? { reqNo: reqNo.trim() } : undefined)}
              coatCarried={coatCarried}
              onCoat={(xs) => commit('fj_coating', xs.map(({ s, x }) => coatRow(s.joint!, x)), `پوشش ${fa(xs.length)} سرجوش`)} />
          : <Empty />)}
        {mode === 'tiein' && (ties.length
          ? <TieInStage key={`${date}|${front}`} boundaries={ties} lowered={lowered} welders={welders} crew={tieCrew.lines} crewFrom={tieCrew.from} crewToday={tieCrew.today} disabled={!canRecord || busy} onOpen={setPaper}
              secs={sections.filter((v) => v.pipes.length).map((v) => v.sec)} liveFor={(sec, side) => liveBoundary(sections, sec, side, ties.find((t) => t.live === side && (side === 'start' ? t.to : t.from) === sec)?.done)}
              onSave={(b, x, res) => { const t = tieInRow(b, x); return commit('tie_in', [t.row], tieTitle(b, fa), t.data, res) }} />
          : <Empty />)}
        {mode === 'tiecoat' && (ties.some((b) => b.done)
          ? <TieCoatStage key={`${date}|${front}`} boundaries={ties} coats={coatsOfTies} carried={coatCarried} disabled={!canRecord || busy} onOpen={setPaper}
              onCoat={(xs) => commit('fj_coating', xs.map(({ b, x }) => coatRow({ sec: `${b.from}-${b.to}`, no: b.done!.weldNo }, x)), `پوشش ${fa(xs.length)} سرجوش تای‌این`)} />
          : <p className="gw-empty im-card">هنوز سرجوش کانکشن یا تای‌اینی ثبت نشده؛ پس از ثبت در گام «کانکشن و تای‌این» این‌جا برای پوشش می‌آید.</p>)}
        {(mode === 'sand' || mode === 'rock' || mode === 'geotex' || mode === 'backfill' || mode === 'geogrid') && (
          <GroundStage key={mode} layers={(mode === 'backfill' ? ['backfill', 'bund'] : [mode]) as GroundLayer[]} sections={sections} lowered={mode === 'rock' || mode === 'geotex' ? new Set(sections.map((v) => String(v.sec))) : lowSet} done={ground} zones={mode === 'geotex' || mode === 'geogrid' ? bedZones : zones}
            canZones={ex.can(projectId, 'configure')} disabled={!canRecord || busy} onOpen={setPaper}
            onZones={async (op) => {
              const key = mode === 'geotex' || mode === 'geogrid' ? 'bedZones' : 'rockZones'
              const ok = await ex.saveSettings(projectId, (cur) => { const list = (cur[key] ?? []) as RockZone[]; return { [key]: 'add' in op ? [...list.filter((z) => z.id !== op.add.id), op.add] : list.filter((z) => z.id !== op.remove) } })
              setToast(ok ? { ok: true, text: key === 'bedZones' ? 'مناطق تحکیم بستر ذخیره شد.' : 'مناطق نیازمند راکشیلد ذخیره شد.' } : { ok: false, text: 'مناطق ذخیره نشد.' }); return ok }}
            onSave={(layer, v, x) => commit(LAYER_FORM[layer], [groundRow(layer, v, x)], `${LAYER_FA[layer]} سکشن ${fa(v.sec)} (${fa(Math.round(Math.abs(x.toKm - x.fromKm) * 1000))} متر)`)} />
        )}
        {mode === 'lower' && (sections.length
          ? <LowerStage sections={sections} lowered={lowered} disabled={!canRecord || busy} onOpen={setPaper}
              onLower={(v, x) => commit('lowering', [loweringRow(v, x)], `لوله‌گذاری سکشن ${fa(v.sec)}`)} />
          : <Empty />)}
      </div>

      {!shell && overlays}
    </div>
  )
  if (!shell || !facts) return work
  const dates = (ids: Mode[]) => { const forms = new Set(ids.map((x) => modeOf(x).form)); return m.reports.filter((r) => forms.has(r.formKey) && r.status !== 'rejected' && (m.linesByReport.get(r.id) ?? []).length > 0).map((r) => r.reportDate).sort().at(-1) }
  const data: SpreadData = {
    wait: waiting, rowsOf: (x) => { const c = modeOf(x); return c.form && !(x === 'rtrep' || x === 'tiecoat') ? countOf(c).rows : 0 }, lastOf: (c) => { const d = dates(CREWS.find((x) => x.id === c)!.steps); return d ? dayMonth.format(new Date(`${d}T12:00:00Z`)) : null },
    table: facts.table, joints: facts.joints, minutes: facts.minutes, ready: readyWork(), hasLine: strung.length > 0,
  }
  /** what can be recorded now, in the order it holds the line back */
  function readyWork(): Ready[] {
    const j = facts!.joints, out: Ready[] = [], w = j.weldIn[0], add = (key: string, title: string, note: string, step: Mode, label: string, sec?: number) => out.push({ key, title, note, go: { step, sec, label } })
    if (w) add('weld', `جوش ${fa(w.n)} سرجوش سکشن ${fa(w.sec)}`, `${w.n > 1 ? `\u2068${w.from}\u2069 تا \u2068${w.to}\u2069` : `\u2068${w.from}\u2069`}${j.weldIn.length > 1 ? `؛ ${fa(j.toWeld - w.n)} سرجوش در سکشن‌های دیگر` : ''}`, 'weld', 'ثبت جوش', w.sec)
    if (waiting.repair) add('repair', `تعمیر ${fa(waiting.repair)} سرجوش`, j.buried ? `${fa(j.buried)} سرجوشِ چرخهٔ تعمیر در لولهٔ خوابانده‌شده است` : 'فیلم این سرجوش‌ها تعمیر خواسته است', 'repair', 'ثبت تعمیر')
    if (waiting.rtreq) add('rtreq', `درخواست رادیوگرافی ${fa(waiting.rtreq)} سرجوش`, 'جوش شده و هنوز درخواست ندارد', 'rtreq', 'ثبت درخواست')
    if (waiting.rereq) add('rereq', `درخواست رادیوگرافی دوبارهٔ ${fa(waiting.rereq)} سرجوش`, 'تعمیر شده و فیلم دوباره می‌خواهد', 'rereq', 'ثبت درخواست')
    if (waiting.coat) add('coat', `پوشش ${fa(waiting.coat)} سرجوش`, 'در رادیوگرافی قبول شده است', 'coat', 'ثبت پوشش')
    if (waiting.lower) add('lower', `لوله‌گذاری ${fa(waiting.lower)} سکشن`, 'همهٔ عملیات و صورتجلسه‌هایش تأیید شده است', 'lower', 'ثبت لوله‌گذاری')
    if (waiting.tiein) add('tiein', `${fa(waiting.tiein)} کانکشن بین سکشن‌ها`, 'هر دو سکشن خوابانده شده‌اند', 'tiein', 'ثبت اتصال')
    if (waiting.tiecoat) add('tiecoat', `پوشش ${fa(waiting.tiecoat)} سرجوش کانکشن`, 'پس از اتصال، پوشش آن مانده است', 'tiecoat', 'ثبت پوشش')
    for (const x of ['sand', 'backfill', 'rock', 'geotex', 'geogrid'] as const) if (waiting[x]) add(x, `${modeOf(x).label}: ${fa(waiting[x]!)} سکشن`, 'بازه‌ای از این سکشن‌ها هنوز ثبت نشده', x, 'ثبت بازه')
    const next = sections.find((v) => v.slots.some((s) => s.kind === 'free'))
    if (next) add('fitup', `فیت‌آپ سکشن ${fa(next.sec)}`, `${fa(next.slots.filter((s) => s.kind === 'free').length)} جای سرجوش بین لوله‌های ریسه‌شده آزاد است`, 'fitup', 'ثبت فیت‌آپ')
    if (!strung.length) add('string', 'ریسهٔ اولین لوله‌ها', 'لوله‌های واردشده را از دپو روی خط بچینید', 'string', 'ثبت ریسه')
    if (j.lost.length) out.push({ key: 'lost', title: `سرجوش بی‌جا: \u2068${j.lost.slice(0, 3).join('، ')}\u2069`, note: 'لولهٔ قبل و بعدش روی خط پیدا نشد؛ ردیف آن را در صورتجلسهٔ فیت‌آپ درست کنید' })
    return out
  }
  const crew = crewOf(mode), list = crew ? CREWS.find((c) => c.id === crew)!.steps : DAY_STEPS
  return (<>
    <SpreadFrame shell={shell} data={data} mode={mode} open={open} onOpen={go} onHome={() => setOpen(false)} onPaper={setPaper}
      controls={<div className="spr-ctx"><label><span>تاریخ کار</span><JalaliDateInput value={date} onChange={(v) => setDate(v || m.today)} /></label><label><span>جبهه</span><select value={front} onChange={(e) => setFront(e.target.value)}>{!fronts.includes(front) && <option value={front}>{front || '—'}</option>}{fronts.map((f) => <option key={f} value={f}>{f}</option>)}</select></label></div>}
      steps={<div className="spr-steps">{(list.length > 1 || !crew) && <StageBar mode={mode} onMode={(x) => { setOpenSec(undefined); setMode(x) }} count={countOf} only={list} />}{mode !== 'plan' && !NO_LEGEND.includes(mode) && <Legend colors={colors} mode={mode} />}</div>}>
      {work}
    </SpreadFrame>
    {overlays}
  </>)
}

/**
 * The steps of the line in one row: each with its colour and icon, the rows of today's minute and what waits for it.
 * The active step's background slides from step to step (it says where you are going, not decoration).
 */
function StageBar({ mode, onMode, count, only }: { /** the steps of one crew; without it, all of them */ only?: Mode[]; mode: Mode; onMode: (m: Mode) => void; count: (x: (typeof MODES)[number]) => { rows: number; reportNo: string; wait: number } }) {
  const nav = useRef<HTMLElement>(null)
  const [pill, setPill] = useState<CSSProperties>({ opacity: 0 })
  useLayoutEffect(() => {
    const place = () => {
      const el = nav.current?.querySelector<HTMLElement>('button[aria-selected="true"]')
      if (!el) return
      setPill({ width: el.offsetWidth, height: el.offsetHeight, transform: `translate(${el.offsetLeft}px, ${el.offsetTop}px)`, ['--sc' as string]: modeOf(mode).c, opacity: 1 })
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
    place()
    const ro = new ResizeObserver(place); if (nav.current) ro.observe(nav.current)
    return () => ro.disconnect()
  }, [mode])
  return (
    // wider than the screen on most laptops: arrows on the side that still hides stages, like the module tab bars
    <NavScroller label="مراحل کار خط">
    <nav className="lw-stages" ref={nav} role="tablist" aria-label="مراحل کار خط">
      <span className="lw-pill" style={pill} aria-hidden />
      {MODES.map((x, i) => { if (only && !only.includes(x.id)) return null; const c = count(x); const on = mode === x.id; return (
        <Fragment key={x.id}>
          {i > 0 && x.id !== only?.[0] && <span className="lw-join" aria-hidden />}
          <button type="button" role="tab" aria-selected={on} className={on ? 'on' : ''} style={{ ['--sc' as string]: x.c }} onClick={() => onMode(x.id)}
            title={`${x.hint}${c.rows ? ` — ${fa(c.rows)} ردیف در صورتجلسهٔ ${c.reportNo}` : ''}`}>
            <span className="lw-sico"><x.icon size={19} strokeWidth={1.9} aria-hidden /></span>
            <span className="lw-slab"><b>{x.label}</b>{c.wait > 0 ? <small>{fa(c.wait)} {x.id === 'lower' ? 'سکشن آماده' : 'منتظر'}</small> : <small className="lw-snum">{`گام ${fa(i + 1)}`}</small>}</span>
            {c.rows > 0 && <em aria-label={`${fa(c.rows)} ردیف امروز`}>{fa(c.rows)}</em>}
          </button>
        </Fragment>
      ) })}
    </nav>
    </NavScroller>
  )
}

/** what the colours and marks on the line mean */
function Legend({ colors, mode }: { colors: Map<number, string>; mode: Mode }) {
  const thk = [...colors].sort((a, b) => a[0] - b[0])
  return (
    <details className="lw-legend">
      <summary><Info size={14} aria-hidden /> راهنمای رنگ‌ها و نشانه‌ها</summary>
      <div className="lw-legend-body">
        <section>
          <h4>رنگ لوله‌ها = ضخامت دیواره</h4>
          <p>هر ضخامت یک رنگ دارد؛ در دپو، روی خط و در همهٔ خلاصه‌ها همان رنگ است.</p>
          <ul>{thk.length ? thk.map(([t, c]) => <li key={t}><i className="lg-pipe" style={{ ['--c' as string]: c }} /> <span dir="ltr">{fa(t, 3)}″</span></li>) : <li>هنوز لوله‌ای در شناسنامه نیست.</li>}
            <li><i className="lg-pipe" style={{ ['--c' as string]: '#64748b' }} /> ضخامت نامعلوم</li>
            <li><span className="lw-bendmark lg-static"><CornerUpRight size={11} /></span> لولهٔ خم‌شده (جهت خم روی نشانه)</li></ul>
        </section>
        <section>
          <h4>سه نشانهٔ بالای هر سرجوش</h4>
          <p>از چپ به راست (هم‌جهت با کیلومتر)، سه گام بعد از فیت‌آپ؛ خاکستری یعنی هنوز انجام نشده.</p>
          <ul>
            <li><span className="sb-steps lg-static" dir="ltr"><i className="on" /><i /><i /></span> ۱ — جوش‌شده (نارنجی)</li>
            <li><span className="sb-steps lg-static" dir="ltr"><i /><i className="req" /><i /></span> ۲ — درخواست رادیوگرافی داده شده، منتظر نتیجه (قاب آبی)</li>
            <li><span className="sb-steps lg-static" dir="ltr"><i /><i className="on" /><i /></span> ۲ — رادیوگرافی قبول (آبی)</li>
            <li><span className="sb-steps lg-static" dir="ltr"><i /><i className="bad" /><i /></span> ۲ — فیلم تعمیر خواسته (قرمز)</li>
            <li><span className="sb-steps lg-static" dir="ltr"><i /><i className="fix" /><i /></span> ۲ — تعمیر شده، منتظر رادیوگرافی دوباره</li>
            <li><span className="sb-steps lg-static" dir="ltr"><i /><i /><i className="on" /></span> ۳ — عایق سرجوش انجام شده (بنفش)</li>
          </ul>
        </section>
        <section>
          <h4>دایرهٔ سرجوش</h4>
          <ul>
            {mode === 'fitup' ? <>
              <li><span className="lg-dot free">+</span> جای آزاد سرجوش؛ بزنید تا انتخاب شود</li>
              <li><span className="lg-dot sug">+</span> پیشنهاد سامانه (ادامهٔ جبههٔ فیت‌آپ)</li>
              <li><span className="lg-dot sel"><Check size={10} strokeWidth={3} /></span> انتخاب شما</li>
              <li><span className="lg-dot done"><Check size={10} strokeWidth={3} /></span> سرجوش ثبت‌شده</li>
            </> : <>
              <li><span className="lg-dot wait" style={{ ['--mc' as string]: modeOf(mode).c }} /> منتظر همین گام؛ بزنید تا انتخاب شود</li>
              <li><span className="lg-dot done"><Check size={10} strokeWidth={3} /></span> این گام را گذرانده</li>
              <li><span className="lg-dot ahead" /> هنوز به این گام نرسیده</li>
            </>}
          </ul>
        </section>
        <section>
          <h4>روی خط</h4>
          <ul>
            <li><span className="lg-end" /> انتهای سکشن: برای ورود کرالر رادیوگرافی باز می‌ماند و بعداً تای‌این می‌شود</li>
            <li><b className="lg-gap">≈</b> فاصله یا هم‌پوشانی در کیلومتر ریسه (لولهٔ میانی ریسه نشده)</li>
          </ul>
        </section>
      </div>
    </details>
  )
}

/** the steps whose marks need no key */
const NO_LEGEND: Mode[] = ['site', 'lower', 'tiein', 'tiecoat', 'sand', 'rock', 'geotex', 'backfill', 'geogrid']

const Empty = () => <p className="im-card lw-empty">هنوز لوله‌ای با محل ریسه روی خط نیست؛ از مرحلهٔ «ریسه از دپو» شروع کنید.</p>

/** the stamps of the last joint welded (by date): «like the last joint» for the next one */
function lastStamps(lines: { reportId: string; status: string; detail: Record<string, unknown> }[], reports: { id: string; formKey: string; reportDate: string }[]): Stamps {
  const date = new Map(reports.filter((r) => r.formKey === 'welding').map((r) => [r.id, r.reportDate]))
  const pick = lines.filter((l) => date.has(l.reportId) && l.status !== 'rejected').sort((a, b) => (date.get(b.reportId) ?? '').localeCompare(date.get(a.reportId) ?? ''))[0]
  const out: Stamps = {}
  if (pick) for (const p of PASSES) for (const s of SIDES) { const f = stampField(p.k, s.k); if (pick.detail[f]) out[f] = String(pick.detail[f]) }
  return out
}

/* ── stringing: the depot as racks of pipe ends, picked by the stack ───────────────────────── */
function StringStage({ pipeList, strung, lines, reports, colors, disabled, onString }: {
  projectId: string; pipeList: Parameters<typeof yardPipes>[0]; strung: StrungPipe[]; lines: Parameters<typeof yardPipes>[1]; reports: Parameters<typeof yardPipes>[2]
  colors: Map<number, string>; disabled: boolean; onString: (rows: Record<string, unknown>[], n: number) => Promise<boolean>
}) {
  const yard = useMemo(() => yardPipes(pipeList, lines, reports, '', []), [pipeList, lines, reports])
  const depots = useMemo(() => {
    const m = new Map<string, Map<number, YardPipe[]>>()
    for (const p of yard) { const d = m.get(p.depot) ?? new Map<number, YardPipe[]>(); const k = p.wtIn ?? -1; d.set(k, [...(d.get(k) ?? []), p]); m.set(p.depot, d) }
    return [...m].map(([name, piles]) => ({ name, piles: [...piles].sort((a, b) => a[0] - b[0]).map(([thk, ps]) => ({ thk, ps })) }))
  }, [yard])
  const end = lineEndKm(strung)
  const [pick, setPick] = useState<{ depot: string; thk: number } | null>(null)
  const [count, setCount] = useState(10)
  const [km, setKm] = useState<number | null>(end)
  useEffect(() => { setKm(end) }, [end])
  const [flying, setFlying] = useState(false)
  const [list, setList] = useState(false)
  const pile = pick ? depots.find((d) => d.name === pick.depot)?.piles.find((p) => p.thk === pick.thk)?.ps ?? [] : []
  const take = pile.slice(0, Math.min(count, pile.length)) // the oldest delivery first
  const go = async () => {
    if (!take.length) return
    setFlying(true)
    await new Promise((r) => setTimeout(r, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 650))
    const ok = await onString(stringRows(take, km), take.length)
    setFlying(false)
    if (ok && take.length >= pile.length) setPick(null) // the stack is used up
  }
  return (
    <div className="lw-string">
      <div className="lw-yardbar">
        <span><Warehouse size={15} aria-hidden /> {fa(yard.length)} شاخهٔ ریسه‌نشده در {fa(depots.length)} دپو</span>
        <span>انتهای ریسه روی خط: <b dir="ltr">{end != null ? chainText(end) : '—'}</b></span>
        <button type="button" className="im-btn im-btn-sm" disabled={disabled || !yard.length} onClick={() => setList(true)}>انتخاب تک‌به‌تک از فهرست</button>
      </div>
      {depots.length === 0 ? <p className="im-card lw-empty">لولهٔ ریسه‌نشده‌ای در دپو نیست؛ ابتدا صورتجلسهٔ ورود لوله ثبت شود.</p> : (
        <div className="lw-depots">
          {depots.map((d) => (
            <section key={d.name} className="lw-depot im-card" aria-label={d.name}>
              <header><b>{d.name}</b><small>{fa(d.piles.reduce((s, p) => s + p.ps.length, 0))} شاخه · {fa(d.piles.reduce((s, p) => s + p.ps.reduce((t, x) => t + (x.lengthM ?? 0), 0), 0), 0)} متر</small></header>
              <div className="lw-piles">
                {d.piles.map((p) => { const on = pick?.depot === d.name && pick.thk === p.thk; const c = colors.get(p.thk) ?? '#64748b'; const shown = Math.min(p.ps.length, 21); const lifted = on ? Math.min(count, p.ps.length) : 0; return (
                  <button key={p.thk} type="button" className={`lw-pile${on ? ' on' : ''}${on && flying ? ' fly' : ''}`} style={{ ['--c' as string]: c }} aria-pressed={on} disabled={disabled}
                    onClick={() => setPick(on ? null : { depot: d.name, thk: p.thk })}>
                    <span className="lw-stack" aria-hidden>{pyramid(shown).map((row, ri) => <span key={ri} className="lw-row">{row.map((idx) => <i key={idx} className={idx < lifted ? 'lift' : ''} style={{ ['--i' as string]: idx }} />)}</span>)}</span>
                    <b>{p.thk >= 0 ? `${fa(p.thk, 3)}″` : 'بدون ضخامت'}</b>
                    <small>{fa(p.ps.length)} شاخه · {fa(p.ps.reduce((s, x) => s + (x.lengthM ?? 0), 0), 0)} م</small>
                  </button>
                ) })}
              </div>
            </section>
          ))}
        </div>
      )}
      <div className={`lw-dock im-card${pick ? ' open' : ''}`} aria-hidden={!pick}>
        {pick && <>
          <span className="lw-dock-what"><i style={{ background: colors.get(pick.thk) }} /> {pick.depot} · {pick.thk >= 0 ? `${fa(pick.thk, 3)}″` : '—'}</span>
          <span className="lw-count" role="group" aria-label="تعداد شاخه">
            {[5, 10, 15, 20].map((n) => <button key={n} type="button" aria-pressed={count === n} onClick={() => setCount(n)}>{fa(n)}</button>)}
            <input type="number" min={1} max={pile.length} value={count} onChange={(e) => setCount(Math.max(1, Math.min(pile.length || 1, Number(e.target.value) || 1)))} aria-label="تعداد دلخواه" />
          </span>
          <label className="lw-km"><span>از کیلومتر</span><KmInput value={km} onValue={setKm} label="کیلومتر شروع ریسه" placeholder="اختیاری" /></label>
          <span className="lw-dock-sum">{fa(take.length)} شاخه · {fa(take.reduce((s, x) => s + (x.lengthM ?? 0), 0), 1)} متر{km != null && take.length ? <> · تا <b dir="ltr">{chainText(km + take.reduce((s, x) => s + (x.lengthM ?? 0), 0) / 1000)}</b></> : null}</span>
          <button type="button" className="im-btn im-btn-primary" disabled={disabled || !take.length} onClick={() => void go()}><Check size={15} /> ریسهٔ {fa(take.length)} شاخه</button>
        </>}
      </div>
      {list && <PipeYard pipes={yard} startKm={km} onClose={() => setList(false)} onAdd={(rows) => { setList(false); void onString(rows, rows.length) }} />}
    </div>
  )
}
/** pipe ends stacked like a rack: rows of 6, 5, 4 … from the bottom */
function pyramid(n: number): number[][] {
  const rows: number[][] = []; let i = 0
  for (let w = 6; w > 0 && i < n; w--) { const row: number[] = []; for (let k = 0; k < w && i < n; k++) row.push(i++); rows.push(row) }
  return rows.reverse()
}

/* ── bending, welding, radiography, repair, coating: on the line ───────────────────────── */
const parseNum = (v: string) => { const n = Number(v.replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٫,]/g, '.')); return v.trim() === '' || !Number.isFinite(n) ? null : n }
const STAGE_FA: Record<JointStage, string> = { weld: 'منتظر جوش', req: 'منتظر درخواست رادیوگرافی', rt: 'درخواست شده — منتظر نتیجهٔ فیلم', repair: 'نیازمند تعمیر', rereq: 'تعمیرشده — منتظر درخواست رادیوگرافی دوباره', rert: 'درخواست دوباره شده — منتظر نتیجهٔ فیلم', coat: 'منتظر عایق', done: 'همهٔ گام‌ها انجام شده' }
const WAIT_FA: Record<JointMode, string> = { weld: 'منتظر جوش', rtreq: 'منتظر درخواست رادیوگرافی', rt: 'منتظر نتیجهٔ فیلم', repair: 'منتظر تعمیر', rereq: 'منتظر رادیوگرافی تعمیری', rtrep: 'منتظر نتیجهٔ فیلم تعمیر', coat: 'منتظر پوشش' }
/** the three marks over a joint: welded · radiography · coating */
const JointDots = ({ j }: { j: JointRec }) => <span className="sb-steps" aria-hidden><i className={j.welded ? 'on' : ''} /><i className={j.rtOk ? 'on' : j.rtRep ? (j.repaired ? 'fix' : 'bad') : j.requested ? 'req' : ''} /><i className={j.coated ? 'on' : ''} /></span>

function LineStage({ mode, sections, colors, bends, welders, quals, lastStamps: last, date, disabled, onBend, onWeld, onRtReq, onRtReqRp, onRepair, onCoat, coatCarried, projectId, openSec }: {
  /** the section asked for from the table of sections */ openSec?: number
  mode: 'bend' | JointMode; sections: SectionView[]; colors: Map<number, string>; bends: Map<string, { lr: string; so: string; result: string }>
  welders: { key: string; raw: string; fullName: string; id: string }[]; quals: { welderId: string }[]; lastStamps: Stamps; date: string; disabled: boolean
  onBend: (p: StrungPipe, b: BendInput) => Promise<boolean>; onWeld: (js: { j: JointRec; after?: StrungPipe }[], stamps: Stamps, vt: 'acc' | 'rej' | '') => Promise<boolean>
  onRtReq: (xs: { s: Slot; remark: string }[], reqNo: string) => Promise<boolean>; projectId: string; onRepair: (xs: { s: Slot; x: RepairInput }[]) => Promise<boolean>; onCoat: (xs: { s: Slot; x: CoatInput }[]) => Promise<boolean>
  onRtReqRp: (xs: { s: Slot; x: RtRepairInput }[], reqNo: string) => Promise<boolean>; coatCarried: Record<string, string>
}) {
  const jm = mode === 'bend' ? null : mode
  const waits = (s: Slot) => !!jm && !!s.joint && TARGET[jm].includes(jointStage(s.joint))
  // open on the section where the work stands: bending → the newest strung section; the joint steps → the first with joints waiting
  const startSec = jm ? (sections.find((s) => s.slots.some(waits))?.sec ?? [...sections].reverse().find((s) => s.pipes.length)?.sec ?? sections[0].sec) : ([...sections].reverse().find((s) => s.pipes.length)?.sec ?? sections[0].sec)
  const [cur, setCur] = useState(openSec != null && sections.some((s) => s.sec === openSec) ? openSec : startSec)
  const [q, setQ] = useState('')
  const [flash, setFlash] = useState('')
  const [pipe, setPipe] = useState<StrungPipe | null>(null)
  const [sel, setSel] = useState<Slot[]>([])
  const [sheet, setSheet] = useState(false)
  const v = sections.find((s) => s.sec === cur) ?? sections[0]
  const strip = useRef<HTMLDivElement>(null)
  const mc = modeOf(mode).c
  useEffect(() => {
    const el = flash ? strip.current?.querySelector(`[data-pipe="${CSS.escape(flash)}"]`) : strip.current?.querySelector(jm ? '.sb-slot.wait' : '.sb-cell:last-child')
    el?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [cur, flash, jm])
  const find = () => {
    const k = registerKey(q); if (!k) return
    for (const s of sections) {
      const p = s.pipes.find((x) => x.key === k) ?? s.slots.find((x) => x.joint && registerKey(x.joint.no) === k)?.after
      if (p) { setCur(s.sec); setFlash(p.key); if (mode === 'bend') setPipe(p); return }
    }
    setFlash('?')
  }
  const isSel = (s: Slot) => sel.some((x) => x.before.key === s.before.key)
  const waiting = v.slots.filter(waits)
  const save = async (ok: Promise<boolean>) => { if (await ok) setSel([]) }
  return (
    <div className="lw-line" style={{ ['--mc' as string]: mc }}>
      <SectionRail sections={sections} cur={v.sec} onPick={(n) => { setCur(n); setSel([]); setPipe(null) }} card={(s) => { const w = s.slots.filter(waits).length; const done = jm ? s.slots.filter((x) => x.joint && passed(jm, jointStage(x.joint))).length : 0; return (
          <button key={s.sec} type="button" className={`sb-sec${s.sec === cur ? ' on' : ''}${s.stats.cleared ? ' ready' : ''}`} aria-pressed={s.sec === cur} onClick={() => { setCur(s.sec); setSel([]); setPipe(null) }}>
            <b>سکشن {fa(s.sec)}</b><small dir="ltr">{chainText(s.fromKm)} – {chainText(s.toKm)}</small>
            <span className="sb-bar" aria-hidden><i style={{ width: `${s.stats.slots ? Math.round((jm ? done : s.pipes.filter((p) => bends.has(p.key)).length) / (jm ? s.stats.slots : Math.max(1, s.pipes.length)) * 100) : 0}%` }} /></span>
            <small>{jm ? (w ? `${fa(w)} سرجوش ${WAIT_FA[jm]}` : `${fa(done)} سرجوش گذشته از این گام`) : `${fa(s.pipes.length)} لوله · ${fa(s.pipes.filter((p) => bends.has(p.key)).length)} خم`}</small>
          </button>
        ) }} />
      <div className="lw-find">
        <label className="lw-search"><Search size={14} aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') find() }} placeholder={mode === 'bend' ? 'شمارهٔ لوله (مثلاً P123)' : 'شمارهٔ لوله یا سرجوش (P123 / W45)'} dir="ltr" aria-label="جستجو روی خط" /></label>
        <button type="button" className="im-btn im-btn-sm" onClick={find}>پیدا کن</button>
        {flash === '?' && <span className="lw-miss">روی خط پیدا نشد (ریسه نشده یا شماره اشتباه است)</span>}
        {jm && <span className="lw-help">{waiting.length ? <>سرجوش‌های رنگی {WAIT_FA[jm]}‌اند؛ یکی یا چند تا را بزنید. {waiting.length > 1 && <button type="button" className="im-link" onClick={() => setSel(waiting)}>انتخاب همهٔ {fa(waiting.length)} سرجوش این سکشن</button>}</> : `در این سکشن سرجوشی ${WAIT_FA[jm]} نیست.`}</span>}
        {mode === 'bend' && <span className="lw-help">روی لوله بزنید تا جهت و زاویهٔ خم را ثبت کنید؛ لوله‌های خم‌شده نشانه دارند.</span>}
      </div>
      {v.pipes.length === 0 ? <p className="lw-secempty">در سکشن {fa(v.sec)} (کیلومتر <span dir="ltr">{chainText(v.fromKm)} – {chainText(v.toKm)}</span>) هنوز لوله‌ای ریسه نشده است.</p> : null}
      {v.pipes.length > 0 && <LineStrip ref={strip} view={v} colors={colors} label={`سکشن ${v.sec}`}
        look={(p) => { const b = bends.get(p.key); return {
          cls: `${flash === p.key ? 'flash ' : ''}${b ? 'bent ' : ''}${pipe?.key === p.key ? 'picked' : ''}`,
          mark: b ? <span className="lw-bendmark" title={[b.lr, b.so].filter(Boolean).join(' · ')}>{b.so.startsWith('OB') ? <ChevronUp size={11} /> : b.so.startsWith('SB') ? <ChevronDown size={11} /> : b.lr.startsWith('IPL') ? <CornerUpLeft size={11} /> : <CornerUpRight size={11} />}</span> : undefined,
          onClick: mode === 'bend' && !disabled ? () => setPipe(p) : undefined, pressed: pipe?.key === p.key,
        } }}
        slot={(s) => {
          if (!s.joint) return <span className="sb-slot mute"><span className="sb-dot" /></span>
          const j = s.joint, st = jointStage(j)
          if (!jm) return <span className="sb-slot done" title={`سرجوش ${j.no} · ${STAGE_FA[st]}`}><span className="sb-dot"><Check size={11} strokeWidth={3} /></span><small>{j.no}</small><JointDots j={j} /></span>
          if (!waits(s)) {
            const past = passed(jm, st)
            return <span className={`sb-slot ${past ? 'done' : 'ahead'}`} title={`سرجوش ${j.no} · ${STAGE_FA[st]}`}><span className="sb-dot">{past ? <Check size={11} strokeWidth={3} /> : ''}</span><small>{j.no}</small><JointDots j={j} /></span>
          }
          const Icon = modeOf(mode).icon
          return <button type="button" className={`sb-slot free wait${isSel(s) ? ' sel' : ''}`} disabled={disabled} aria-pressed={isSel(s)} onClick={() => setSel((a) => (isSel(s) ? a.filter((x) => x.before.key !== s.before.key) : [...a, s]))} title={`سرجوش ${j.no} — ${STAGE_FA[st]}`}>
            <span className="sb-dot">{isSel(s) ? <Check size={12} strokeWidth={3} /> : <Icon size={12} />}</span><small>{j.no}</small><JointDots j={j} /></button>
        }} />}
      {mode === 'bend' && pipe && <BendPanel key={pipe.key} pipe={pipe} existing={bends.get(pipe.key)} disabled={disabled} onClose={() => setPipe(null)} onSave={async (b) => { if (await onBend(pipe, b)) setPipe(null) }} />}
      {mode === 'weld' && sel.length > 0 && <WeldPanel joints={sel} welders={welders} quals={quals} last={last} date={date} disabled={disabled} onClose={() => setSel([])}
        onSave={async (stamps, vt) => { if (await onWeld(sel.map((s) => ({ j: s.joint!, after: s.after })), stamps, vt)) setSel([]) }} />}
      {mode === 'rtreq' && sel.length > 0 && <RtReqPanel key={sel.length} joints={sel} disabled={disabled} onClose={() => setSel([])} onSave={(xs, no) => save(onRtReq(xs, no))} />}
      {(mode === 'rt' || mode === 'rtrep') && sel.length > 0 && <RtGoQc joints={sel} projectId={projectId} repair={mode === 'rtrep'} onClose={() => setSel([])} />}
      {mode === 'repair' && sel.length > 0 && <RepairPanel key={sel.length} joints={sel} welders={welders} disabled={disabled} onClose={() => setSel([])} onSave={(xs) => save(onRepair(xs))} />}
      {mode === 'rereq' && sel.length > 0 && <RtReqRpPanel key={sel.length} joints={sel} welders={welders} disabled={disabled} onClose={() => setSel([])} onSave={(xs, no) => save(onRtReqRp(xs, no))} />}
      {mode === 'coat' && sel.length > 0 && !sheet && (
        <aside className="lw-panel lw-jp im-card" aria-label="پوشش سرجوش">
          <PanelHead joints={sel} title="پوشش سرجوش" onClose={() => setSel([])} />
          <p className="lw-note">سرجوش‌هایی را که با هم پوشش داده شده‌اند انتخاب کنید؛ شرایط محیطی، سندبلاست، غلاف و پرایمر یک بار برای همه وارد می‌شود و ضخامت هر سرجوش جدا. هر سرجوش یک برگ فرم می‌شود.</p>
          <button type="button" className="im-btn im-btn-primary lw-save" disabled={disabled} onClick={() => setSheet(true)}><ShieldCheck size={15} /> تکمیل برگ پوشش {fa(sel.length)} سرجوش</button>
        </aside>
      )}
      {mode === 'coat' && sel.length > 0 && sheet && <CoatSheet joints={sel.map((x) => ({ key: x.before.key, no: x.joint!.no }))} carried={coatCarried} disabled={disabled} onClose={() => setSheet(false)} onSave={async (xs) => { if (await onCoat(xs.map(({ key, x }) => ({ s: sel.find((y) => y.before.key === key)!, x })))) { setSel([]); setSheet(false) } }} />}
    </div>
  )
}

const ACC = (on: 'acc' | 'rej' | 'rep' | '', set: (v: 'acc' | 'rej') => void, labels: [string, string] = ['قبول', 'رد']) => (
  <span className="lw-res" role="radiogroup">{(['acc', 'rej'] as const).map((r) => <button key={r} type="button" role="radio" aria-checked={on === r} className={on === r ? `on ${r}` : ''} onClick={() => set(r)}>{r === 'acc' ? labels[0] : labels[1]}</button>)}</span>
)
const PanelHead = ({ joints, title, onClose }: { joints: Slot[]; title: string; onClose: () => void }) => (
  <header><div><b>{title} — {joints.length === 1 ? `سرجوش ${joints[0].joint!.no}` : `${fa(joints.length)} سرجوش`}</b><small dir="ltr">{joints.slice(0, 6).map((s) => s.joint!.no).join(' · ')}{joints.length > 6 ? ' …' : ''}</small></div>
    <button type="button" className="im-modal-close" onClick={onClose} aria-label="بستن"><X size={15} /></button></header>
)

/* ── radiography request: the joints sent to the radiography contractor ───────────────── */
function RtReqPanel({ joints, disabled, onClose, onSave }: { joints: Slot[]; disabled: boolean; onClose: () => void; onSave: (xs: { s: Slot; remark: string }[], reqNo: string) => Promise<void> }) {
  const [no, setNo] = useState('')
  const [rm, setRm] = useState<Record<string, string>>({})
  const stampsOf = (j: JointRec, side: '' | 'C') => PASSES.map((p) => j.stamps?.[stampField(p.k, side)] || '—')
  return (
    <aside className="lw-panel lw-jp im-card" aria-label="درخواست رادیوگرافی">
      <PanelHead joints={joints} title="درخواست رادیوگرافی" onClose={onClose} />
      <label className="lw-field"><span>شمارهٔ درخواست (REQ NO)</span><input dir="ltr" value={no} onChange={(e) => setNo(e.target.value)} placeholder="روی سربرگ فرم درخواست می‌نشیند" /></label>
      <p className="lw-note">مهر جوشکاران هر پاس از صورتجلسهٔ جوشکاری می‌آید (<bdi dir="ltr">L</bdi> سمت چپ لوله و <bdi dir="ltr">R</bdi> سمت راست لوله).</p>
      <div className="lw-jrows">
        {joints.map((s) => { const j = s.joint!, re = j.repaired || j.rtRep; return (
          <div key={s.before.key} className="lw-jrow lw-jrow-col">
            <div className="lw-jtop"><b dir="ltr">{j.no}</b>{re && <small className="lw-tag">تعمیرشده · {[j.rtRepKind, j.rtDefect].filter(Boolean).join(' ') || 'RP'}</small>}
              <small dir="ltr">{s.after.thkIn != null ? `${s.after.thkIn.toFixed(3)}″` : '—'} · {s.after.odIn != null ? `${s.after.odIn}″` : '—'}</small></div>
            {!re && <span className="lw-stamps" dir="ltr"><span><b>L</b>{stampsOf(j, 'C').map((x, i) => <i key={i}>{x}</i>)}</span><span><b>R</b>{stampsOf(j, '').map((x, i) => <i key={i}>{x}</i>)}</span></span>}
            <input value={rm[s.before.key] ?? ''} onChange={(e) => setRm({ ...rm, [s.before.key]: e.target.value })} placeholder="ملاحظات (اختیاری)" aria-label={`ملاحظات ${j.no}`} />
          </div>
        ) })}
      </div>
      <button type="button" className="im-btn im-btn-primary lw-save" disabled={disabled} onClick={() => void onSave(joints.map((s) => ({ s, remark: rm[s.before.key] ?? '' })), no)}><Check size={15} /> ثبت درخواست رادیوگرافی {fa(joints.length)} سرجوش</button>
    </aside>
  )
}

/* ── radiography result: interpreted in the quality module, written to the day's radiography report from there ── */
function RtGoQc({ joints, projectId, repair, onClose }: { joints: Slot[]; projectId: string; repair?: boolean; onClose: () => void }) {
  const go = () => { useProjectContextStore.getState().setProject(projectId); useModuleStore.getState().enterModule('weldqc', undefined, 'joints') }
  return (
    <aside className="lw-panel lw-jp im-card" aria-label={repair ? 'نتیجهٔ رادیوگرافی تعمیری' : 'نتیجهٔ رادیوگرافی'}>
      <PanelHead joints={joints} title={repair ? 'نتیجهٔ رادیوگرافی تعمیری' : 'نتیجهٔ رادیوگرافی'} onClose={onClose} />
      <p className="lw-note">فیلم این سرجوش‌ها در ماژول <b>کنترل کیفیت ← شناسنامهٔ سرجوش</b> بارگذاری و تفسیر می‌شود. با «تأیید نهایی بازرس NDT» نتیجه (قبول، تعمیر یا برش با نوع و محل عیب) خودکار در صورتجلسهٔ «گزارش رادیوگرافی» همان روز ثبت می‌شود و مثل بقیهٔ گزارش‌ها در بایگانی روزانه امضا می‌شود.</p>
      <div className="lw-jrows">
        {joints.map((s) => <div key={s.before.key} className="lw-jrow"><b dir="ltr">{s.joint!.no}</b><small>درخواست <bdi dir="ltr">{s.joint!.reqNo || '—'}</bdi>{jointStage(s.joint!) === 'rert' ? ' · فیلم تعمیر' : ''}</small></div>)}
      </div>
      <button type="button" className="im-btn im-btn-primary lw-save" onClick={go}><ScanLine size={15} /> تفسیر فیلم در ماژول کیفیت</button>
    </aside>
  )
}

/* ── repair radiography request: only the repaired segment is shot again (RP / RS / RT) ── */
function RtReqRpPanel({ joints, welders, disabled, onClose, onSave }: { joints: Slot[]; welders: { raw: string; fullName: string; id: string }[]; disabled: boolean; onClose: () => void; onSave: (xs: { s: Slot; x: RtRepairInput }[], reqNo: string) => Promise<void> }) {
  const [no, setNo] = useState('')
  const [xs, setXs] = useState<Record<string, RtRepairInput>>(() => Object.fromEntries(joints.map((s) => { const r = rtRequestRow(s.joint!, s.after, '').row; return [s.before.key, { repKind: String(r.repKind ?? 'RP') as RtRepairInput['repKind'], stNo: String(r.stNo ?? ''), segment: String(r.segment ?? ''), remark: '' }] })))
  const put = (k: string, p: Partial<RtRepairInput>) => setXs((o) => ({ ...o, [k]: { ...o[k], ...p } }))
  return (
    <aside className="lw-panel lw-jp im-card" aria-label="درخواست رادیوگرافی تعمیری">
      <PanelHead joints={joints} title="رادیوگرافی تعمیری" onClose={onClose} />
      <label className="lw-field"><span>شمارهٔ درخواست (REQ NO)</span><input dir="ltr" value={no} onChange={(e) => setNo(e.target.value)} placeholder="روی سربرگ فرم درخواست می‌نشیند" /></label>
      <p className="lw-note">فقط سگمنت تعمیرشده دوباره رادیوگرافی می‌شود. نوع درخواست، جوشکار تعمیر و محل سگمنت از ثبت گام «تعمیرات» پر شده؛ در صورت نیاز اصلاح کنید.</p>
      <div className="lw-jrows">
        {joints.map((s) => { const j = s.joint!, x = xs[s.before.key]; return (
          <div key={s.before.key} className="lw-jrow lw-jrow-col">
            <div className="lw-jtop"><b dir="ltr">{j.no}</b><small>فیلم: <span dir="ltr">{[j.rtRepKind, j.rtDefect].filter(Boolean).join(' · ') || '—'}</span></small>
              <span className="lw-res" role="radiogroup" aria-label={`نوع درخواست ${j.no}`}>{(['RP', 'RS', 'RT'] as const).map((k) => <button key={k} type="button" role="radio" aria-checked={x.repKind === k} className={x.repKind === k ? 'on' : ''} onClick={() => put(s.before.key, { repKind: k })}>{k}</button>)}</span></div>
            <span className="lw-jmore">
              <select value={x.stNo} onChange={(e) => put(s.before.key, { stNo: e.target.value })} aria-label="جوشکار تعمیر"><option value="">جوشکار تعمیر…</option>{x.stNo && !welders.some((w) => w.raw === x.stNo) && <option value={x.stNo}>{x.stNo}</option>}{welders.map((w) => <option key={w.id} value={w.raw}>{w.raw} — {w.fullName || '—'}</option>)}</select>
              <input dir="ltr" value={x.segment} onChange={(e) => put(s.before.key, { segment: e.target.value })} placeholder="سگمنت (cm 119-125)" aria-label={`سگمنت تعمیرشده ${j.no}`} />
            </span>
            <input value={x.remark} onChange={(e) => put(s.before.key, { remark: e.target.value })} placeholder="ملاحظات (اختیاری)" aria-label={`ملاحظات ${j.no}`} />
          </div>
        ) })}
      </div>
      <button type="button" className="im-btn im-btn-primary lw-save" disabled={disabled} onClick={() => void onSave(joints.map((s) => ({ s, x: xs[s.before.key] })), no)}><Check size={15} /> ثبت درخواست رادیوگرافی تعمیری {fa(joints.length)} سرجوش</button>
    </aside>
  )
}

/* ── repair: who repaired, where, and the visual check ─────────────────────────────────── */
function RepairPanel({ joints, welders, disabled, onClose, onSave }: { joints: Slot[]; welders: { raw: string; fullName: string; id: string }[]; disabled: boolean; onClose: () => void; onSave: (xs: { s: Slot; x: RepairInput }[]) => Promise<void> }) {
  const [xs, setXs] = useState<Record<string, RepairInput>>(() => Object.fromEntries(joints.map((s) => [s.before.key, { stamp: '', defectType: '', defectLoc: '', vtCheck: 'acc' }])))
  const put = (k: string, p: Partial<RepairInput>) => setXs((o) => ({ ...o, [k]: { ...o[k], ...p } }))
  return (
    <aside className="lw-panel lw-jp im-card" aria-label="تعمیر جوش">
      <PanelHead joints={joints} title="تعمیر" onClose={onClose} />
      <p className="lw-note">یافتهٔ فیلم هر سرجوش زیر شماره‌اش آمده. جوشکار تعمیر و محل عیب را بزنید؛ پس از ثبت، سرجوش دوباره به گام «رادیوگرافی» برمی‌گردد.</p>
      <div className="lw-jrows">
        {joints.map((s) => { const j = s.joint!, x = xs[s.before.key]; return (
          <div key={s.before.key} className="lw-jrow lw-jrow-col">
            <div className="lw-jtop"><b dir="ltr">{j.no}</b><small>فیلم: <span dir="ltr">{[j.rtRepKind, j.rtDefect].filter(Boolean).join(' · ') || '—'}</span>{j.rtReport && <> · گزارش <span dir="ltr">{j.rtReport}</span></>}</small></div>
            <span className="lw-jmore">
              <select value={x.stamp} onChange={(e) => put(s.before.key, { stamp: e.target.value })} aria-label="جوشکار تعمیر"><option value="">جوشکار تعمیر…</option>{welders.map((w) => <option key={w.id} value={w.raw}>{w.raw} — {w.fullName || '—'}</option>)}</select>
              <input dir="ltr" value={x.defectLoc} onChange={(e) => put(s.before.key, { defectLoc: e.target.value })} placeholder="محل عیب (cm 119-125)" aria-label="محل عیب" />
              {ACC(x.vtCheck, (v) => put(s.before.key, { vtCheck: v }), ['VT قبول', 'VT رد'])}
            </span>
          </div>
        ) })}
      </div>
      <button type="button" className="im-btn im-btn-primary lw-save" disabled={disabled} onClick={() => void onSave(joints.map((s) => ({ s, x: xs[s.before.key] })))}><Check size={15} /> ثبت تعمیر {fa(joints.length)} سرجوش</button>
    </aside>
  )
}

/* ── the bend of one pipe: direction icons, angle, ovality ─────────────────────────────── */
function BendPanel({ pipe, existing, disabled, onClose, onSave }: { pipe: StrungPipe; existing?: { lr: string; so: string; result: string }; disabled: boolean; onClose: () => void; onSave: (b: BendInput) => Promise<void> }) {
  const [b, setB] = useState<BendInput>({ plan: '', planDeg: null, profile: '', profileDeg: null, ovalPct: null, ovalMm: null, result: 'acc' })
  const num = parseNum
  const planA = b.plan ? (b.planDeg ?? 0) * (b.plan === 'IPL' ? -1 : 1) : 0, profA = b.profile ? (b.profileDeg ?? 0) * (b.profile === 'OB' ? -1 : 1) : 0
  const ok = (b.plan && (b.planDeg ?? 0) > 0) || (b.profile && (b.profileDeg ?? 0) > 0)
  const Dir = ({ v, label, icon: I, group }: { v: string; label: string; icon: typeof CornerUpLeft; group: 'plan' | 'profile' }) => {
    const on = b[group] === v
    return <button type="button" className={`lw-dir${on ? ' on' : ''}`} aria-pressed={on} onClick={() => setB({ ...b, [group]: on ? '' : v })}><I size={22} aria-hidden /><b>{v}</b><small>{label}</small></button>
  }
  return (
    <aside className="lw-panel im-card" aria-label={`خم لولهٔ ${pipe.raw}`}>
      <header><div><b dir="ltr">{pipe.raw}</b><small>km {chainText(pipe.km)} · {fa(pipe.lengthM, 2)} متر · {pipe.thkIn != null ? `${fa(pipe.thkIn, 3)}″` : '—'}</small></div><button type="button" className="im-modal-close" onClick={onClose} aria-label="بستن"><X size={15} /></button></header>
      {existing && <p className="lw-note">این لوله قبلاً خم ثبت شده دارد ({[existing.lr, existing.so].filter(Boolean).join(' · ') || '—'}). ثبت تازه یک ردیف دیگر می‌سازد.</p>}
      <div className="lw-bendviz" aria-hidden>
        <svg viewBox="0 0 200 70"><g transform="translate(20 35)"><rect x="0" y="-6" width="70" height="12" rx="6" className="seg" /></g>
          <g className="arm" style={{ transform: `translate(90px, 35px) rotate(${Math.max(-30, Math.min(30, planA || profA))}deg)` }}><rect x="0" y="-6" width="80" height="12" rx="6" className="seg on" /></g>
          <circle cx="90" cy="35" r="4" className="pivot" /></svg>
        <small>{b.plan && b.planDeg ? `افقی ${b.plan === 'IPL' ? 'به چپ' : 'به راست'} ${fa(b.planDeg, 1)}°` : ''}{b.plan && b.profile && b.planDeg && b.profileDeg ? ' · ' : ''}{b.profile && b.profileDeg ? `عمودی ${b.profile === 'SB' ? 'رو به پایین (Sag)' : 'رو به بالا (Over)'} ${fa(b.profileDeg, 1)}°` : ''}</small>
      </div>
      <div className="lw-dirs">
        <fieldset><legend>خم افقی (در پلان)</legend><div><Dir v="IPL" label="به چپ" icon={CornerUpLeft} group="plan" /><Dir v="IPR" label="به راست" icon={CornerUpRight} group="plan" /></div>
          <label className="lw-deg"><input inputMode="decimal" dir="ltr" disabled={!b.plan} value={b.planDeg ?? ''} onChange={(e) => setB({ ...b, planDeg: num(e.target.value) })} aria-label="زاویهٔ خم افقی" placeholder="زاویه" /><span>°</span></label></fieldset>
        <fieldset><legend>خم عمودی (در پروفیل)</legend><div><Dir v="SB" label="رو به پایین" icon={ChevronDown} group="profile" /><Dir v="OB" label="رو به بالا" icon={ChevronUp} group="profile" /></div>
          <label className="lw-deg"><input inputMode="decimal" dir="ltr" disabled={!b.profile} value={b.profileDeg ?? ''} onChange={(e) => setB({ ...b, profileDeg: num(e.target.value) })} aria-label="زاویهٔ خم عمودی" placeholder="زاویه" /><span>°</span></label></fieldset>
      </div>
      <div className="lw-oval">
        <label><span>بیضی‌شدگی %</span><input inputMode="decimal" dir="ltr" value={b.ovalPct ?? ''} onChange={(e) => setB({ ...b, ovalPct: num(e.target.value) })} /></label>
        <label><span>بیضی‌شدگی mm</span><input inputMode="decimal" dir="ltr" value={b.ovalMm ?? ''} onChange={(e) => setB({ ...b, ovalMm: num(e.target.value) })} /></label>
        <span className="lw-res" role="radiogroup" aria-label="نتیجه">{(['acc', 'rej'] as const).map((r) => <button key={r} type="button" role="radio" aria-checked={b.result === r} className={b.result === r ? `on ${r}` : ''} onClick={() => setB({ ...b, result: r })}>{r === 'acc' ? 'قبول' : 'رد'}</button>)}</span>
      </div>
      <button type="button" className="im-btn im-btn-primary lw-save" disabled={disabled || !ok} onClick={() => void onSave(b)}><Check size={15} /> ثبت خم لولهٔ {pipe.raw}</button>
    </aside>
  )
}

/* ── the welders of one or more joints: four passes on the R and the C side ────────────── */
function WeldPanel({ joints, welders, quals, last, date, disabled, onClose, onSave }: {
  joints: Slot[]; welders: { key: string; raw: string; fullName: string; id: string }[]; quals: { welderId: string }[]; last: Stamps; date: string; disabled: boolean
  onClose: () => void; onSave: (stamps: Stamps, vt: 'acc' | 'rej' | '') => Promise<void>
}) {
  const cells = PASSES.flatMap((p) => SIDES.map((s) => ({ f: stampField(p.k, s.k), pass: p.fa, side: s.fa })))
  const [stamps, setStamps] = useState<Stamps>({})
  const [at, setAt] = useState(cells[0].f)
  const [vt, setVt] = useState<'acc' | 'rej' | ''>('acc')
  // a welder must hold a valid qualification for the wall and size of every joint picked
  const check = (w: { id: string }) => { const qs = quals.filter((q) => q.welderId === w.id) as Parameters<typeof welderQualified>[0]
    const bad = joints.map((s) => welderQualified(qs, { date, thk: s.after.thkIn, dia: s.after.odIn })).find((r) => !r.ok); return bad ? bad.reasons.join('، ') : '' }
  // on large sizes two welders work each side at once (four on the joint, one per quarter): each cell then holds two stamps, «B4, A1»
  const [pair, setPair] = useState(false)
  const inCell = (f: string) => String(stamps[f] ?? '').split(/[,،/]+/).map((x) => x.trim()).filter(Boolean)
  const next = () => { const i = cells.findIndex((c) => c.f === at); if (i < cells.length - 1) setAt(cells[i + 1].f) }
  const put = (raw: string) => {
    if (!pair) { setStamps((x) => ({ ...x, [at]: x[at] === raw ? '' : raw })); next(); return }
    const cur = inCell(at), has = cur.includes(raw)
    const list = has ? cur.filter((x) => x !== raw) : cur.length >= 2 ? [cur[1], raw] : [...cur, raw]
    setStamps((x) => ({ ...x, [at]: list.join(', ') }))
    if (!has && list.length === 2) next()
  }
  const filled = Object.values(stamps).filter(Boolean).length
  return (
    <aside className="lw-panel lw-weld im-card" aria-label="مهر جوشکاران">
      <header><div><b>{joints.length === 1 ? `سرجوش ${joints[0].joint!.no}` : `${fa(joints.length)} سرجوش`}</b><small dir="ltr">{joints.slice(0, 6).map((s) => s.joint!.no).join(' · ')}{joints.length > 6 ? ' …' : ''}</small></div><button type="button" className="im-modal-close" onClick={onClose} aria-label="بستن"><X size={15} /></button></header>
      <label className="lw-pair"><input type="checkbox" checked={pair} onChange={(e) => setPair(e.target.checked)} /> <span>دو جوشکار در هر سمت (چهار جوشکار هم‌زمان روی ربع‌ها) — در هر خانه دو مهر، مثل <bdi dir="ltr">B4, A1</bdi></span></label>
      <p className="lw-note">خانهٔ هر پاس را بزنید و جوشکار{pair ? 'ان (دو نفر)' : ''} را از پایین انتخاب کنید؛ مکان‌نما {pair ? 'پس از مهر دوم' : 'خودش'} به خانهٔ بعد می‌رود. {Object.keys(last).length > 0 && <button type="button" className="im-link" onClick={() => setStamps(last)}>مثل آخرین سرجوش جوش‌شده</button>}</p>
      <div className="lw-grid" role="grid" aria-label="پاس‌ها">
        <span /> {SIDES.map((s) => <b key={s.k}>{s.fa}</b>)}
        {PASSES.map((p) => <Fragment key={p.k}>
          <b>{p.fa}<small> {p.k}</small></b>
          {SIDES.map((s) => { const f = stampField(p.k, s.k); return <button key={f} type="button" role="gridcell" className={`lw-cell${at === f ? ' at' : ''}${stamps[f] ? ' has' : ''}`} onClick={() => setAt(f)} aria-label={`${p.fa} ${s.fa}`}>{stamps[f] || '—'}</button> })}
        </Fragment>)}
      </div>
      <div className="lw-welders" role="listbox" aria-label="جوشکاران">
        {welders.length === 0 ? <span className="im-helper">جوشکاری در شناسنامهٔ جوشکاران پروژه ثبت نشده است.</span> : welders.map((w) => { const why = check(w); return (
          <button key={w.id} type="button" role="option" aria-selected={inCell(at).includes(w.raw)} className={`lw-welder${why ? ' warn' : ''}`} title={why ? `صلاحیت: ${why}` : w.fullName} onClick={() => put(w.raw)}>
            <b dir="ltr">{w.raw}</b><small>{w.fullName || '—'}</small>{why && <em>!</em>}
          </button>
        ) })}
      </div>
      <div className="lw-oval">
        <span className="im-helper" style={{ margin: 0 }}>بازرسی چشمی (VT)</span>
        <span className="lw-res" role="radiogroup" aria-label="VT">{(['acc', 'rej', ''] as const).map((r) => <button key={r || 'none'} type="button" role="radio" aria-checked={vt === r} className={vt === r ? `on ${r}` : ''} onClick={() => setVt(r)}>{r === 'acc' ? 'قبول' : r === 'rej' ? 'رد' : 'بعداً'}</button>)}</span>
      </div>
      <button type="button" className="im-btn im-btn-primary lw-save" disabled={disabled || !filled} onClick={() => void onSave(stamps, vt)}><Check size={15} /> ثبت جوش {joints.length === 1 ? `سرجوش ${joints[0].joint!.no}` : `${fa(joints.length)} سرجوش`}</button>
    </aside>
  )
}

/* ── step 0: where the line is cut into sections ───────────────────────────────────────── */
function PlanStage({ plan, saved, strung, recorded, canPlan, onSave, onNext }: { plan: SectionPlan; saved: boolean; strung: StrungPipe[]; recorded: Labelled[]; canPlan: boolean; onSave: (p: SectionPlan) => Promise<boolean>; onNext: () => void }) {
  const [d, setD] = useState<SectionPlan>(plan)
  const [busy, setBusy] = useState(false)
  // the section whose length is being edited (picked on the ruler); the others stay closed
  const [openSec, setOpenSec] = useState<number | null>(null)
  const changed = d.startKm !== plan.startKm || d.lengthM !== plan.lengthM || d.maxJoints !== plan.maxJoints || JSON.stringify(d.bounds ?? {}) !== JSON.stringify(plan.bounds ?? {})
  const preview = useMemo(() => lineSections(strung, [], d), [strung, d])
  // what the draft would break among the records (each written with its section), and ends out of order
  const broken = useMemo(() => (saved ? planImpact(recorded, plan, d) : []), [recorded, plan, d, saved])
  const disorder = useMemo(() => { const top = Math.max(0, ...Object.keys(d.bounds ?? {}).map(Number)) + 1; for (let k = 1; k <= top; k++) if (sectionEnd(k, d) <= sectionEnd(k - 1, d) + 1e-9) return k; return 0 }, [d])
  // the sections over the strung line, or the first five from the start when nothing is strung yet
  const shown = allSections(preview, d, 5).map((v) => ({ sec: v.sec, fromKm: v.fromKm, toKm: v.toKm, pipes: v.pipes.length }))
  return (
    <div className="lw-plan im-card">
      <div className="lw-plan-intro">
        <span className="lw-plan-ico" aria-hidden><Ruler size={22} /></span>
        <div>
          <b>{saved ? 'سکشن‌بندی پروژه' : 'گام اول: سکشن‌بندی خط'}</b>
          <p>خط سکشن به سکشن در کانال خوابانده می‌شود (حدود ۱۰۰۰ متر و کمتر از ۱۰۰ سرجوش). هر سکشن جدا فیت‌آپ، جوش، رادیوگرافی و عایق می‌شود و وقتی همهٔ عملیات و صورتجلسه‌هایش تأیید شد، آمادهٔ لوله‌گذاری است. دو سر هر سکشن برای ورود کرالر رادیوگرافی باز می‌ماند و بعداً تای‌این می‌شود.</p>
        </div>
      </div>
      <div className="lw-plan-form">
        <label><span>کیلومتر شروع سکشن ۱</span><KmInput value={d.startKm} onValue={(n) => setD({ ...d, startKm: n ?? 0 })} label="کیلومتر شروع سکشن ۱" /></label>
        <label><span>طول هر سکشن (متر)</span><input type="number" min={100} step={50} value={d.lengthM} disabled={!canPlan} onChange={(e) => setD({ ...d, lengthM: Math.max(100, Number(e.target.value) || 1000) })} /></label>
        <label><span>حداکثر سرجوش هر سکشن</span><input type="number" min={10} value={d.maxJoints} disabled={!canPlan} onChange={(e) => setD({ ...d, maxJoints: Math.max(10, Number(e.target.value) || 100) })} /></label>
        {canPlan
          ? <button type="button" className="im-btn im-btn-primary" disabled={busy || (saved && !changed) || broken.length > 0 || disorder > 0} onClick={async () => { setBusy(true); await onSave(d); setBusy(false) }}><Check size={15} /> {saved ? 'ذخیرهٔ تغییر سکشن‌بندی' : 'ذخیرهٔ سکشن‌بندی'}</button>
          : <small className="im-helper">تعریف سکشن‌ها با نقش «پیکربندی» پروژه است.</small>}
        {saved && <button type="button" className="im-btn" onClick={onNext}>رفتن به ریسه از دپو</button>}
      </div>
      <div className="lw-ruler" dir="ltr" aria-label="پیش‌نمایش سکشن‌ها روی کیلومتراژ">
        {shown.map((x) => { const on = openSec === x.sec, moved = d.bounds?.[String(x.sec)] != null; return (
          <button type="button" key={x.sec} className={`lw-rseg${on ? ' on' : ''}${moved ? ' moved' : ''}`} aria-pressed={on} disabled={!x.pipes} onClick={() => setOpenSec(on ? null : x.sec)}
            title={x.pipes ? 'اصلاح طول این سکشن' : 'هنوز لوله‌ای ریسه نشده'}>
            <b dir="rtl">سکشن {fa(x.sec)}{moved && <em> · تنظیم‌شده</em>}</b>
            <span className="lw-rbar" aria-hidden><i style={{ width: `${Math.min(100, (x.pipes * 12) / d.lengthM * 100)}%` }} /></span>
            <small>{chainText(x.fromKm)} – {chainText(x.toKm)}</small><small>{Math.round((x.toKm - x.fromKm) * 1000).toLocaleString('en-US')} m</small>
            <small dir="rtl">{x.pipes ? `${fa(x.pipes)} لولهٔ ریسه‌شده` : 'بدون لوله'}</small>
          </button>
        ) })}
      </div>
      {disorder > 0 && <p className="lw-note bad">انتهای سکشن {fa(disorder)} پیش از شروع آن افتاده است؛ ترتیب سکشن‌ها را درست کنید.</p>}
      {broken.length > 0 && (
        <div className="sl-broken" role="alert"><b>این تغییر ثبت نمی‌شود: {fa(broken.length)} مورد ثبت‌شده سکشن خود را از دست می‌دهد</b>
          <ul>{broken.slice(0, 8).map((x, i) => <li key={i}>{x.kind === 'joint' ? 'سرجوش' : x.kind === 'tie' ? 'تای‌این' : 'بازهٔ'} <bdi dir="ltr">{x.no}</bdi> — ثبت‌شده در سکشن {fa(Number(x.label) || 0)}{x.kind !== 'joint' ? <> (کیلومتر <bdi dir="ltr">{chainText(x.fromKm)}{x.toKm !== x.fromKm ? ` – ${chainText(x.toKm)}` : ''}</bdi>)</> : null}</li>)}{broken.length > 8 && <li>و {fa(broken.length - 8)} مورد دیگر</li>}</ul>
          <small>شمارهٔ سکشن روی صورتجلسه‌های ثبت‌شده و امضاشده نوشته شده و در شناسنامهٔ سرجوش‌ها هم آمده؛ برای این‌که اطلاعات به هم نریزد، انتهای سکشن فقط در بازهٔ آزادِ هر سکشن جابه‌جا می‌شود.</small></div>
      )}
      <SectionLengths plan={d} saved={plan} strung={strung} recorded={recorded} canPlan={canPlan} onChange={setD} open={openSec} onClose={() => setOpenSec(null)} />
      {saved && changed && !broken.length && !disorder && <p className="lw-note">چیزی از ثبت‌شده‌ها سکشنش عوض نمی‌شود؛ با «ذخیرهٔ تغییر سکشن‌بندی» طول تازه برای همه اعمال می‌شود.</p>}
    </div>
  )
}

/* ── lowering: sections in work, ready for lowering, lowered ───────────────────────────── */
function LowerStage({ sections, lowered, disabled, onOpen, onLower }: {
  sections: SectionView[]; lowered: Map<string, { reportNo: string; reportId: string; approved: boolean; date: string }>; disabled: boolean
  onOpen: (reportId: string) => void; onLower: (v: SectionView, x: LowerInput) => Promise<boolean>
}) {
  const [open, setOpen] = useState<SectionView | null>(null)
  const work = sections.filter((s) => !lowered.has(String(s.sec)) && !s.stats.cleared)
  const ready = sections.filter((s) => !lowered.has(String(s.sec)) && s.stats.cleared)
  const done = sections.filter((s) => lowered.has(String(s.sec)))
  const pct = (n: number, of: number) => `${of ? Math.round((n / of) * 100) : 0}%`
  const Col = ({ k, title, hint, n, children }: { k: string; title: string; hint: string; n: number; children: React.ReactNode }) => (
    <section className={`lw-col lw-col-${k}`} aria-label={title}>
      <header><b>{title}</b><em>{fa(n)}</em></header><small className="lw-col-hint">{hint}</small>
      <div className="lw-cards">{n ? children : <p className="lw-col-empty">—</p>}</div>
    </section>
  )
  return (
    <div className="lw-lower">
      <Col k="work" title="در حال کار" hint="عملیات یا صورتجلسه‌ای هنوز مانده" n={work.length}>
        {work.map((s) => { const st = s.stats; return (
          <article key={s.sec} className="lw-scard">
            <header><b>سکشن {fa(s.sec)}</b><small dir="ltr">{chainText(s.fromKm)} – {chainText(s.toKm)}</small></header>
            <ul className="lw-steps4">
              {[['فیت‌آپ', st.fitted, '#10b981'], ['جوش', st.welded, '#f59e0b'], ['رادیوگرافی', st.rtOk, '#38bdf8'], ['عایق', st.coated, '#a78bfa']].map(([l, n, c]) => (
                <li key={String(l)}><span>{l}</span><span className="lw-mbar" aria-hidden><i style={{ width: pct(Number(n), st.slots), background: String(c) }} /></span><small>{fa(Number(n))}/{fa(st.slots)}</small></li>
              ))}
            </ul>
            {st.repairs > 0 && <p className="lw-flag bad">{fa(st.repairs)} سرجوش در انتظار تعمیر یا رادیوگرافی دوباره</p>}
            {st.ready && st.unsigned.length > 0 && <p className="lw-flag">عملیات کامل؛ منتظر تأیید صورتجلسه‌های <span dir="ltr">{st.unsigned.slice(0, 4).join('، ')}{st.unsigned.length > 4 ? ' …' : ''}</span></p>}
            {!st.slots && <p className="lw-flag">هنوز سرجوشی در این سکشن فیت‌آپ نشده</p>}
          </article>
        ) })}
      </Col>
      <Col k="ready" title="آمادهٔ لوله‌گذاری" hint="همهٔ سرجوش‌ها جوش، رادیوگرافی و عایق شده و صورتجلسه‌ها تأیید شده‌اند" n={ready.length}>
        {ready.map((s) => (
          <button key={s.sec} type="button" className="lw-scard lw-scard-go" disabled={disabled} onClick={() => setOpen(s)}>
            <header><b>سکشن {fa(s.sec)}</b><small dir="ltr">{chainText(s.fromKm)} – {chainText(s.toKm)}</small></header>
            <span className="lw-scard-sum">{fa(s.pipes.length)} لوله · {fa(s.stats.slots)} سرجوش · {fa(s.pipes.reduce((t, p) => t + p.lengthM, 0), 0)} متر</span>
            <span className="lw-scard-cta"><ArrowDownToLine size={14} aria-hidden /> کنترل و لوله‌گذاری</span>
          </button>
        ))}
      </Col>
      <Col k="done" title="لوله‌گذاری‌شده" hint="در کانال خوابانده شده" n={done.length}>
        {done.map((s) => { const l = lowered.get(String(s.sec))!; return (
          <button key={s.sec} type="button" className="lw-scard" onClick={() => onOpen(l.reportId)}>
            <header><b>سکشن {fa(s.sec)}</b><small dir="ltr">{chainText(s.fromKm)} – {chainText(s.toKm)}</small></header>
            <span className="lw-scard-sum">صورتجلسهٔ <span dir="ltr">{l.reportNo}</span> · {fmtD(l.date)}</span>
            <span className={`lw-badge ${l.approved ? 'ok' : ''}`}>{l.approved ? 'تأییدشده' : 'منتظر امضای ناظران'}</span>
          </button>
        ) })}
      </Col>
      {open && <LowerPanel v={open} disabled={disabled} onClose={() => setOpen(null)} onSave={async (x) => { if (await onLower(open, x)) setOpen(null) }} />}
    </div>
  )
}

/** the checks before a section goes into the trench: trench and padding (civil inspector), holiday test (coating inspector) */
function LowerPanel({ v, disabled, onClose, onSave }: { v: SectionView; disabled: boolean; onClose: () => void; onSave: (x: LowerInput) => Promise<void> }) {
  const [x, setX] = useState<{ trenchDepthM: string; trenchWidthM: string; trenchOk: '' | 'acc' | 'rej'; padHeightCm: string; padSpacingM: string; padOk: '' | 'acc' | 'rej'; holVoltKv: string; holidayOk: '' | 'acc' | 'rej'; remark: string }>(
    { trenchDepthM: '', trenchWidthM: '', trenchOk: '', padHeightCm: '', padSpacingM: '', padOk: '', holVoltKv: '', holidayOk: '', remark: '' })
  const all = x.trenchOk === 'acc' && x.padOk === 'acc' && x.holidayOk === 'acc'
  const anyRej = [x.trenchOk, x.padOk, x.holidayOk].includes('rej')
  const js = v.slots.filter((s) => s.joint).map((s) => s.joint!.no)
  const N = (k: keyof typeof x, label: string, unit: string) => <label className="lw-field"><span>{label}</span><span className="lw-unit"><input inputMode="decimal" dir="ltr" value={x[k]} onChange={(e) => setX({ ...x, [k]: e.target.value })} /><em>{unit}</em></span></label>
  const Check3 = ({ k, yes, no }: { k: 'trenchOk' | 'padOk' | 'holidayOk'; yes: string; no: string }) => (
    <span className="lw-res lw-res-wide" role="radiogroup">{(['acc', 'rej'] as const).map((r) => <button key={r} type="button" role="radio" aria-checked={x[k] === r} className={x[k] === r ? `on ${r}` : ''} onClick={() => setX({ ...x, [k]: r })}>{r === 'acc' ? yes : no}</button>)}</span>
  )
  return (
    <div className="im-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="im-modal lw-lowmodal" role="dialog" aria-modal="true" aria-label={`لوله‌گذاری سکشن ${v.sec}`}>
        <header className="lw-low-head">
          <span className="lw-low-ico" aria-hidden><ArrowDownToLine size={20} /></span>
          <div><div className="im-modal-title">لوله‌گذاری سکشن {fa(v.sec)}</div>
            <small><span dir="ltr">{chainText(v.pipes[0]?.km ?? v.fromKm)} – {chainText((v.pipes[v.pipes.length - 1]?.km ?? v.toKm) + (v.pipes[v.pipes.length - 1]?.lengthM ?? 0) / 1000)}</span> · {fa(v.pipes.length)} لوله · {fa(js.length)} سرجوش (<span dir="ltr">{js[0]} … {js[js.length - 1]}</span>) · {fa(v.pipes.reduce((t, p) => t + p.lengthM, 0), 1)} متر</small></div>
          <button type="button" className="im-modal-close" onClick={onClose} aria-label="بستن"><X size={16} /></button>
        </header>
        <div className="lw-low-body">
          <fieldset className="lw-check"><legend><span className="lw-who civil">ناظر سیویل</span> ابعاد کانال</legend>
            <div className="lw-check-row">{N('trenchDepthM', 'عمق کانال', 'm')}{N('trenchWidthM', 'عرض کف کانال', 'm')}</div>
            <Check3 k="trenchOk" yes="ابعاد کانال مطابق نقشه است" no="مطابق نیست" /></fieldset>
          <fieldset className="lw-check"><legend><span className="lw-who civil">ناظر سیویل</span> بالشتک‌ها (Pillow / Sandbag)</legend>
            <div className="lw-check-row">{N('padHeightCm', 'ارتفاع بالشتک', 'cm')}{N('padSpacingM', 'فاصلهٔ بالشتک‌ها', 'm')}</div>
            <Check3 k="padOk" yes="تعداد و ابعاد بالشتک‌ها مناسب است" no="مناسب نیست" /></fieldset>
          <fieldset className="lw-check"><legend><span className="lw-who coat">ناظر عایق</span> تست هالیدی</legend>
            <div className="lw-check-row">{N('holVoltKv', 'ولتاژ دستگاه', 'kV')}</div>
            <Check3 k="holidayOk" yes="هیچ منفذی در پوشش دیده نشد" no="منفذ دیده شد" /></fieldset>
          <label className="lw-field"><span>توضیحات</span><input value={x.remark} onChange={(e) => setX({ ...x, remark: e.target.value })} /></label>
          <p className={`lw-note${anyRej ? ' bad' : ''}`}>{anyRej ? 'تا همهٔ کنترل‌ها قبول نشوند سکشن را نمی‌توان خواباند؛ ایراد را برطرف و دوباره کنترل کنید (منفذهای هالیدی پیش از خواباندن تعمیر می‌شوند).'
            : 'با ثبت، یک ردیف در صورتجلسهٔ «Lowering and Holiday» امروز ساخته می‌شود؛ آن صورتجلسه به امضای ناظر عایق (هالیدی) و ناظر سیویل (کانال و بالشتک) می‌رسد.'}</p>
        </div>
        <footer className="py-foot">
          <button type="button" className="im-btn" onClick={onClose}>انصراف</button>
          <button type="button" className="im-btn im-btn-primary" disabled={disabled || !all} onClick={() => void onSave({
            trenchDepthM: parseNum(x.trenchDepthM), trenchWidthM: parseNum(x.trenchWidthM), trenchOk: true, padHeightCm: parseNum(x.padHeightCm), padSpacingM: parseNum(x.padSpacingM), padOk: true,
            holVoltKv: parseNum(x.holVoltKv), holidayOk: true, remark: x.remark })}><ArrowDownToLine size={15} /> ثبت لوله‌گذاری سکشن {fa(v.sec)}</button>
        </footer>
      </div>
    </div>
  )
}
