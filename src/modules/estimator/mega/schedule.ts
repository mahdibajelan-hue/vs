/**
 * A plan's schedule, risks and long-lead procurement: the lifecycle phases (as in the pipeline estimate), the risk
 * register that also feeds the Monte Carlo contingency, and the equipment whose ordering drives the schedule — each
 * with the special procurement action it needs. Until the user edits them, all three are proposed from the plan's units.
 */
import type { EstLifecycleInputs, EstLongLeadItem, EstRisk } from '../types'
import type { Component, Kind } from './engine'

export interface PlanLongLead extends EstLongLeadItem {
  /** special procurement action (early order, vendor list, FAT, sanctions route, …) */
  action: string
}
export interface PlanSchedule { lifecycle: EstLifecycleInputs; risks: EstRisk[]; longLead: PlanLongLead[] }

export const RISK_CATEGORY_FA: Record<EstRisk['category'], string> = {
  fx: 'ارزی', procurement: 'تأمین کالا', geotechnical: 'ژئوتکنیک', schedule: 'زمان‌بندی', hse: 'ایمنی و محیط زیست',
  contractor: 'پیمانکار', permit: 'مجوز و اراضی', weather: 'شرایط جوی و دریا', other: 'سایر',
}
export const PHASES: [keyof EstLifecycleInputs, string, string][] = [
  ['consultantSelectionMonths', 'انتخاب مشاور', '#8a99b8'],
  ['basicDesignMonths', 'طراحی پایه', '#3987e5'],
  ['epcContractorSelectionMonths', 'انتخاب پیمانکار EPC', '#9085e9'],
  ['executionMonths', 'اجرا (EPC)', '#F5BC42'],
]

const LL: Partial<Record<Kind, Omit<PlanLongLead, 'id'>>> = {
  compressorStation: { title: 'کمپرسور سانتریفیوژ با توربین گازی یا الکتروموتور', leadTimeMonths: 18, notes: 'معمولاً طولانی‌ترین قلم تدارکاتی طرح.', action: 'سفارش هم‌زمان با طراحی پایه؛ فهرست سازندگان واجد شرایط و تأییدیهٔ سازندهٔ اصلی (OEM)؛ آزمون عملکرد در کارخانه (FAT) و قطعات یدکی دو سال.' },
  pumpStation: { title: 'الکتروپمپ‌های چندمرحله‌ای و موتورهای ولتاژ متوسط', leadTimeMonths: 12, notes: '', action: 'استعلام از سازندگان داخلی و خارجی هم‌زمان؛ آزمون عملکرد و ارتعاش در کارخانه.' },
  platform: { title: 'فولاد سازهٔ سکو، یارد ساخت و شناور نصب سنگین', leadTimeMonths: 12, notes: 'ساخت جکت و سازهٔ فوقانی در یارد، سپس حمل و نصب.', action: 'رزرو یارد و شناور Heavy Lift پیش از قرارداد EPC؛ سفارش ورق ضخیم با گواهی آزمون.' },
  well: { title: 'دکل حفاری و کالای درون‌چاهی (لوله جداری، تاج چاه)', leadTimeMonths: 9, notes: '', action: 'قرارداد دکل پیش از شروع حفاری؛ تأمین لوله جداری و تاج چاه با کلاس فشار و سرویس ترش مناسب.' },
  cpf: { title: 'تفکیک‌گرها، نمک‌زداها، کوره‌ها و فلر', leadTimeMonths: 12, notes: '', action: 'خرید با بستهٔ مهندسی سازنده (vendor data) در طراحی پایه؛ پوشش داخلی در صورت سرویس ترش.' },
  processing: { title: 'تفکیک‌گرها، فلر و پمپ‌های صادراتی واحد فرآورش', leadTimeMonths: 11, notes: '', action: 'سفارش مخازن تحت فشار با کد ASME و بازرسی شخص ثالث.' },
  desalting: { title: 'نمک‌زداها (با ترانسفورماتور الکترواستاتیک) و کوره‌ها', leadTimeMonths: 12, notes: '', action: 'استعلام از سازندگان دارای سابقهٔ تأمین برای شرکت ملی نفت.' },
  gasProcessing: { title: 'تجهیزات اصلی واحد فرآورش گاز', leadTimeMonths: 18, notes: '', action: 'تأمین لیسانس فرآیند و تجهیزات خاص پیش از قرارداد EPC.' },
  pipelineOnshore: { title: 'لوله فولادی و پوشش ضدخوردگی', leadTimeMonths: 7, notes: '', action: 'سفارش نورد ورق و لوله‌سازی داخلی در حجم بالا؛ بازرسی کارخانه.' },
  pipelineOffshore: { title: 'لوله دریایی با پوشش بتنی و شناور خط‌گذار', leadTimeMonths: 11, notes: '', action: 'رزرو شناور خط‌گذار (Lay Barge) ماه‌ها پیش از اجرا.' },
  flowline: { title: 'لوله خطوط جریانی', leadTimeMonths: 6, notes: '', action: '' },
  tanks: { title: 'ورق فولادی مخازن (A537/A516)', leadTimeMonths: 8, notes: '', action: 'تأمین ورق با گواهی آزمون و ضربه؛ در ظرفیت‌های بالا تحلیل الاستیک ضخامت.' },
  telecom: { title: 'تجهیزات مخابرات و اسکادا', leadTimeMonths: 6, notes: 'فیبر نوری، RTU و مرکز کنترل.', action: '' },
}

/** the long-lead items a plan's units call for (the detailed pipeline adds its own) */
export function defaultLongLead(components: Component[], pipelineItems: EstLongLeadItem[] = []): PlanLongLead[] {
  const seen = new Set<Kind>()
  const list: PlanLongLead[] = pipelineItems.map((x) => ({ ...x, id: `p-${x.id}`, action: x.notes }))
  for (const c of components) {
    const d = LL[c.kind]
    if (!d || seen.has(c.kind)) continue
    seen.add(c.kind)
    list.push({ ...d, id: `ll-${c.kind}` })
  }
  return list
}

/** the risks a plan's units usually carry */
export function defaultRisks(components: Component[], hasPipeline: boolean): EstRisk[] {
  const has = (...k: Kind[]) => components.some((c) => k.includes(c.kind))
  const offshore = has('platform', 'pipelineOffshore') || components.some((c) => c.kind === 'well' && String(c.p.wellKind ?? '').startsWith('offshore')) || components.some((c) => c.kind === 'flowline' && c.p.place === 'offshore')
  const r: EstRisk[] = [{ id: 'r-fx', title: 'نوسان نرخ ارز و محدودیت انتقال ارز برای کالای خارجی', category: 'fx', likelihood: 4, impact: 4, mitigation: 'قرارداد ریالی-ارزی با سقف تعدیل؛ ترجیح سازندگان داخلی برای اقلام قابل ساخت.' }]
  if (has('compressorStation', 'pumpStation', 'cpf', 'processing', 'desalting', 'gasProcessing')) r.push({ id: 'r-proc', title: 'تأخیر در تأمین تجهیزات دوار و تحت فشار', category: 'procurement', likelihood: 3, impact: 4, mitigation: 'سفارش زودهنگام اقلام بلندمدت؛ چند منبع تأمین؛ پیش‌پرداخت در برابر ضمانت.' })
  if (offshore) r.push({ id: 'r-sea', title: 'شرایط جوی دریا و در دسترس نبودن شناورها', category: 'weather', likelihood: 3, impact: 3, mitigation: 'برنامه‌ریزی کار دریایی در فصل آرام؛ رزرو شناور با حق تقدم.' })
  if (hasPipeline || has('pipelineOnshore', 'road', 'tunnel', 'bridge')) r.push({ id: 'r-geo', title: 'شرایط زمین و عوارض مسیر بیش از برآورد', category: 'geotechnical', likelihood: 3, impact: 3, mitigation: 'مطالعات ژئوتکنیک و نقشه‌برداری پیش از طراحی پایه.' })
  if (has('land') || hasPipeline) r.push({ id: 'r-land', title: 'تأخیر در تحصیل اراضی و اخذ مجوزها', category: 'permit', likelihood: 3, impact: 3, mitigation: 'آغاز تملک هم‌زمان با طراحی؛ هماهنگی زودهنگام با دستگاه‌های صادرکنندهٔ مجوز.' })
  if (has('well')) r.push({ id: 'r-drill', title: 'مشکلات حفاری (هرزروی، گیر لوله) و افزایش روزهای دکل', category: 'schedule', likelihood: 3, impact: 4, mitigation: 'برنامهٔ حفاری بر پایهٔ چاه‌های مجاور؛ ذخیرهٔ روز دکل.' })
  if (has('cpf', 'processing', 'compressorStation', 'gasProcessing')) r.push({ id: 'r-hse', title: 'سرویس ترش و الزامات ایمنی و زیست‌محیطی', category: 'hse', likelihood: 2, impact: 4, mitigation: 'انتخاب مواد NACE؛ مطالعات HAZOP و ارزیابی اثرات محیط زیستی در طراحی پایه.' })
  r.push({ id: 'r-epc', title: 'توان مالی و اجرایی پیمانکار EPC', category: 'contractor', likelihood: 2, impact: 4, mitigation: 'ارزیابی کیفی سخت‌گیرانه؛ ضمانت‌نامهٔ حسن انجام کار.' })
  return r
}

export function defaultLifecycle(buildYears: number): EstLifecycleInputs {
  return { consultantSelectionMonths: 4, basicDesignMonths: 10, epcContractorSelectionMonths: 6, executionMonths: Math.max(12, Math.round(buildYears * 12)) }
}

/** latest month (from the project start) to order an item so it arrives when execution starts */
export function orderBy(l: EstLifecycleInputs, lead: number) {
  const execStart = l.consultantSelectionMonths + l.basicDesignMonths + l.epcContractorSelectionMonths
  return execStart - lead
}

export interface CashYear {
  /** execution year (1 = the first year of EPC) and its Persian calendar year */
  n: number; year: number
  share: number
  /** guide items + owner's costs + contingency at base-year prices */
  base: number
  /** escalation from the base year to the middle of the spend year */
  esc: number
  factor: number
  /** the detailed pipeline's final amount spread on the same profile */
  fixed: number
  total: number; cum: number
}

/**
 * The plan's yearly cash flow over the execution years: the same bell-shaped profile and mid-year escalation that
 * `calculate` uses, so the escalation column adds up to its `buildEscalation` and the total to its `total`.
 */
export function planCashFlow(
  r: { direct: number; fixedTotal: number; owner: number; contingency: number; spend: number[] },
  inp: { baseYear: number; usdEscPct: number; escalateBuild: boolean },
  l: EstLifecycleInputs,
): CashYear[] {
  const execStart = l.consultantSelectionMonths + l.basicDesignMonths + l.epcContractorSelectionMonths
  const base = r.direct - r.fixedTotal + r.owner + r.contingency
  const g = inp.usdEscPct / 100
  let cum = 0
  return r.spend.map((share, i) => {
    const factor = inp.escalateBuild ? Math.pow(1 + g, i + 0.5) : 1
    const b = base * share, esc = b * (factor - 1), fixed = r.fixedTotal * share
    const total = b + esc + fixed
    cum += total
    return { n: i + 1, year: inp.baseYear + Math.floor((execStart + 12 * i) / 12), share, base: b, esc, factor, fixed, total, cum }
  })
}
