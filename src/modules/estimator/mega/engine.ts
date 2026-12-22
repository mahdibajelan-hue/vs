/* ---------------------------------------------------------------------------------------------------------------------
 * The mega-project engine. A plan (طرح) is a chain of facilities — wells and platforms, flowlines, processing,
 * pumping or compression, pipelines, storage — plus the infrastructure around them (roads, buildings, telecom & SCADA,
 * land). Each facility is priced by the method of its own chapter of the NIOC guide (guide.ts), brought from that
 * chapter's price year to the plan's base year, and converted to one currency. Indirect costs (owner's costs),
 * a risk-based contingency (Monte Carlo, ../lib/risk) and escalation over the construction years follow; the
 * feasibility part (feasibility.ts) turns the capital cost into cash flows, NPV, IRR and payback.
 * ------------------------------------------------------------------------------------------------------------------- */
import { simulateRisk, type RiskResult } from '../lib/risk'
import type { EstMaturity, EstSectionResult } from '../types'
import { defaultRisks, type PlanSchedule } from './schedule'
import { ch5Detail, offshoreDetail, onshoreDetail, tankDetail, type Detail } from './detail'
import {
  band, CH1, CH1_OFFSHORE, CH1_ONSHORE_CORRECTIONS, CH2, CH3, CH4, CH4_GAS, CH5, CH5_CPF, CH5_DESALT, CH7, CH8, tankUsd, type Ref,
} from './guide'

// ===================================================================================================== the model
export type Kind =
  | 'well' | 'platform' | 'flowline'
  | 'processing' | 'desalting' | 'cpf' | 'gasProcessing'
  | 'pumpStation' | 'compressorStation' | 'pipelineOnshore' | 'pipelineOffshore' | 'tanks'
  | 'road' | 'bridge' | 'tunnel' | 'building' | 'shed' | 'wellPad' | 'telecom' | 'land' | 'custom'
  /** the project's main pipeline, priced by the detailed four-method estimate (not a guide chapter) */
  | 'pipelineDetailed'

export type Group = 'upstream' | 'process' | 'transport' | 'infra' | 'other'
export const GROUP_FA: Record<Group, string> = { upstream: 'بالادستی', process: 'فرآورش', transport: 'انتقال و ذخیره', infra: 'زیرساخت و پشتیبانی', other: 'سایر' }

export type Params = Record<string, number | string | boolean>
export interface Component { id: string; kind: Kind; name: string; count: number; p: Params; note?: string }

export interface MegaInputs {
  /** the plan's price base year (Persian calendar), e.g. 1404 */
  baseYear: number
  fxRialPerUsd: number
  /** yearly price escalation of USD tables (equipment and goods) and of Rial tables (local civil works) */
  usdEscPct: number
  rialEscPct: number
  /** regional coefficient of the Plan and Budget Organization for civil works (chapter 8 is at 1) */
  regionFactor: number
  /** owner's costs: project management, supervision, insurance, start-up (percent of direct cost) */
  ownerPct: number
  maturity: EstMaturity
  confidence: 50 | 80 | 90
  /** construction years and their spend shares (escalation during construction) */
  buildYears: number
  /** include escalation during construction */
  escalateBuild: boolean
  /** lifecycle, risk register and long-lead items as edited by the user (absent: proposed from the units) */
  schedule?: PlanSchedule
}

export const DEFAULT_INPUTS: MegaInputs = {
  baseYear: 1404, fxRialPerUsd: 1_000_000, usdEscPct: 3, rialEscPct: 30, regionFactor: 1, ownerPct: 5,
  maturity: 'concept', confidence: 80, buildYears: 4, escalateBuild: true,
}

// ===================================================================================================== the catalogue
export interface FieldDef {
  key: string; label: string; unit?: string; kind?: 'number' | 'select' | 'bool'
  options?: [string, string][]; min?: number; step?: number; hint?: string
}
export interface KindDef { kind: Kind; label: string; group: Group; icon: string; chapter: string; defaults: Params; fields: FieldDef[]; hidden?: boolean }

const WALLS_ON: [string, string][] = [['STD', 'استاندارد (STD)'], ['XS', 'Extra Strong (XS)'], ['sch80', 'SCH 80'], ['sch100', 'SCH 100'], ['sch120', 'SCH 120'], ['sch140', 'SCH 140']]
const WALLS_OFF: [string, string][] = [['STD', 'استاندارد (STD)'], ['XS', 'Extra Strong (XS)'], ['17.5', '۱۷٫۵ میلی‌متر'], ['20.6', '۲۰٫۶ میلی‌متر'], ['28.8', '۲۸٫۸ میلی‌متر']]
const SIZES: [string, string][] = CH1.sizesIn.map((s) => [String(s), `${s} اینچ`])
const API: [string, string][] = [['0', 'سبک (API ≥ ۳۱٫۵)'], ['1', 'متوسط (۲۵ تا ۳۱٫۵)'], ['2', 'سنگین (۱۵ تا ۲۵)'], ['3', 'فوق سنگین (≤ ۱۵)']]
const PSI: [string, string][] = [['700', '۷۰۰ psi'], ['180', '۱۸۰ psi'], ['75', '۷۵ psi']]
const HEAD: [string, string][] = [['50', '۵۰ بار'], ['100', '۱۰۰ بار']]

export const KINDS: KindDef[] = [
  { kind: 'well', label: 'حفاری چاه', group: 'upstream', icon: 'drill', chapter: 'فصل ۳',
    defaults: { wellKind: 'onshoreDev', days: 160, rate: 0, corrections: '' },
    fields: [
      { key: 'wellKind', label: 'نوع چاه', kind: 'select', options: Object.entries(CH3.kinds).map(([k, v]) => [k, v.label]) },
      { key: 'days', label: 'روزهای حفاری هر چاه', unit: 'روز', min: 1 },
      { key: 'rate', label: 'نرخ روزانهٔ دکل (خالی = نرخ راهنما)', unit: 'دلار', min: 0 },
    ] },
  { kind: 'platform', label: 'سکوی دریایی', group: 'upstream', icon: 'platform', chapter: 'فصل ۷',
    defaults: { company: 'icofc', platformKind: 'wellhead', jacketTon: 1500, topsideTon: 1200, bpd: 20000, mmscfd: 500, beds: 0, equipUsd: 0 },
    fields: [
      { key: 'company', label: 'مبنای نرخ', kind: 'select', options: [['icofc', 'فلات قاره (نفتی)'], ['pogc', 'پارس جنوبی (گازی)']] },
      { key: 'platformKind', label: 'نوع سکو', kind: 'select', options: [['wellhead', 'سرچاهی'], ['production', 'فرآورش / تقویت فشار / تأسیسات'], ['lq', 'مسکونی (LQ)']] },
      { key: 'jacketTon', label: 'وزن پایه (Jacket)', unit: 'تن', min: 0 },
      { key: 'topsideTon', label: 'وزن سازهٔ فوقانی', unit: 'تن', min: 0 },
      { key: 'bpd', label: 'تولید روزانهٔ نفت (سرچاهی فلات قاره)', unit: 'بشکه در روز', min: 0 },
      { key: 'mmscfd', label: 'ظرفیت گاز (پارس جنوبی)', unit: 'MMSCFD', min: 0 },
      { key: 'beds', label: 'ظرفیت اقامت (مسکونی)', unit: 'نفر', min: 0 },
      { key: 'equipUsd', label: 'تجهیزات طبق فهرست (فرآورش و تأسیسات)', unit: 'دلار', min: 0, hint: 'راهنما برای این سکوها عدد میانگین ندارد؛ فهرست تجهیزات اصلی را قیمت کنید.' },
    ] },
  { kind: 'flowline', label: 'خط جریانی (فلولاین)', group: 'upstream', icon: 'flow', chapter: 'فصل ۱',
    defaults: { place: 'onshore', sizeIn: '8', wall: 'XS', lengthKm: 10, nace: false, rocky: false },
    fields: [
      { key: 'place', label: 'محل', kind: 'select', options: [['onshore', 'خشکی'], ['offshore', 'دریا']] },
      { key: 'sizeIn', label: 'قطر', kind: 'select', options: SIZES },
      { key: 'wall', label: 'ضخامت', kind: 'select', options: WALLS_OFF },
      { key: 'lengthKm', label: 'طول هر خط', unit: 'کیلومتر', min: 0 },
      { key: 'nace', label: 'لوله NACE (سرویس ترش)', kind: 'bool' },
      { key: 'rocky', label: 'زمین سنگی', kind: 'bool' },
    ] },
  { kind: 'cpf', label: 'واحد متمرکز فرآورش نفت (CPF)', group: 'process', icon: 'factory', chapter: 'فصل ۵',
    defaults: { bpd: 50000, psi: '180', gor: 4000, head: '50', api: '0', stripper: false },
    fields: [
      { key: 'bpd', label: 'ظرفیت', unit: 'بشکه در روز', min: 0 },
      { key: 'psi', label: 'فشار جداکننده', kind: 'select', options: PSI },
      { key: 'gor', label: 'نسبت گاز به نفت (GOR)', unit: 'scf/bbl', min: 0 },
      { key: 'head', label: 'هد پمپ‌های صادراتی', kind: 'select', options: HEAD },
      { key: 'api', label: 'نوع نفت', kind: 'select', options: API },
      { key: 'stripper', label: 'استریپر دارد', kind: 'bool' },
    ] },
  { kind: 'processing', label: 'واحد فرآورش نفت خام شیرین', group: 'process', icon: 'factory', chapter: 'فصل ۵',
    defaults: { bpd: 50000, psi: '180', gor: 4000, head: '50' },
    fields: [
      { key: 'bpd', label: 'ظرفیت', unit: 'بشکه در روز', min: 0 },
      { key: 'psi', label: 'فشار جداکننده', kind: 'select', options: PSI },
      { key: 'gor', label: 'نسبت گاز به نفت (GOR)', unit: 'scf/bbl', min: 0 },
      { key: 'head', label: 'هد پمپ‌های صادراتی', kind: 'select', options: HEAD },
    ] },
  { kind: 'desalting', label: 'واحد نمک‌زدایی', group: 'process', icon: 'drop', chapter: 'فصل ۵',
    defaults: { bpd: 45000, api: '0' },
    fields: [
      { key: 'bpd', label: 'ظرفیت', unit: 'بشکه در روز', min: 0 },
      { key: 'api', label: 'نوع نفت', kind: 'select', options: API },
    ] },
  { kind: 'gasProcessing', label: 'پالایش و فرآورش گاز', group: 'process', icon: 'factory', chapter: 'هنوز در راهنما نیست',
    defaults: { usd: 0, mmscfd: 0 },
    fields: [
      { key: 'mmscfd', label: 'ظرفیت', unit: 'MMSCFD', min: 0 },
      { key: 'usd', label: 'برآورد کل (دستی)', unit: 'دلار', min: 0, hint: 'فصل پالایش گاز هنوز در دست نیست؛ عدد را خودتان وارد کنید.' },
    ] },
  { kind: 'pumpStation', label: 'تلمبه‌خانهٔ نفت', group: 'transport', icon: 'pump', chapter: 'فصل ۴',
    defaults: { kbpd: 150, headBar: 60, pumps: 3, source: 'foreign', motor: 'tefc' },
    fields: [
      { key: 'kbpd', label: 'ظرفیت کل', unit: 'هزار بشکه در روز', min: 0 },
      { key: 'headBar', label: 'هد', unit: 'بار', min: 1 },
      { key: 'pumps', label: 'تعداد پمپ در کار', kind: 'select', options: CH4.pumpArrangement.map((a) => [String(a.n), `${a.n} پمپ (+${a.standby} یدک)`]) },
      { key: 'source', label: 'منبع تأمین', kind: 'select', options: [['foreign', 'اروپا'], ['eastAsia', 'داخلی یا شرق آسیا (۳۰٪ کمتر)']] },
      { key: 'motor', label: 'نوع الکتروموتور', kind: 'select', options: [['tefc', 'TEFC'], ['teaac', 'TEAAC']] },
    ] },
  { kind: 'compressorStation', label: 'ایستگاه تقویت فشار گاز', group: 'transport', icon: 'gauge', chapter: 'فصل ۴',
    defaults: { mmscmd: 30, p1Bar: 45, p2Bar: 75, units: 3, source: 'foreign', sour: false },
    fields: [
      { key: 'mmscmd', label: 'دبی گاز', unit: 'میلیون مترمکعب در روز', min: 0 },
      { key: 'p1Bar', label: 'فشار ورودی', unit: 'بار', min: 1 },
      { key: 'p2Bar', label: 'فشار خروجی', unit: 'بار', min: 1 },
      { key: 'units', label: 'تعداد کمپرسور در کار (+۱ یدک)', min: 1 },
      { key: 'source', label: 'منبع تأمین', kind: 'select', options: [['foreign', 'اروپا'], ['eastAsia', 'اروپای شرقی یا شرق آسیا (۳۰٪ کمتر)']] },
      { key: 'sour', label: 'گاز ترش', kind: 'bool' },
    ] },
  { kind: 'pipelineOnshore', label: 'خط لولهٔ خشکی', group: 'transport', icon: 'pipe', chapter: 'فصل ۱',
    defaults: { sizeIn: '42', wall: 'STD', lengthKm: 100, nace: false, rocky: false, seamless: false },
    fields: [
      { key: 'sizeIn', label: 'قطر', kind: 'select', options: SIZES },
      { key: 'wall', label: 'کلاس لوله', kind: 'select', options: WALLS_ON },
      { key: 'lengthKm', label: 'طول', unit: 'کیلومتر', min: 0 },
      { key: 'nace', label: 'لوله NACE', kind: 'bool' },
      { key: 'rocky', label: 'زمین سنگی (+۲۵٪ اجرا)', kind: 'bool' },
      { key: 'seamless', label: 'لوله بدون درز (+۱۰٪ لوله)', kind: 'bool' },
    ] },
  { kind: 'pipelineOffshore', label: 'خط لولهٔ دریایی', group: 'transport', icon: 'wave', chapter: 'فصل ۱',
    defaults: { sizeIn: '32', wall: 'XS', lengthKm: 60, nace: false },
    fields: [
      { key: 'sizeIn', label: 'قطر', kind: 'select', options: SIZES },
      { key: 'wall', label: 'ضخامت', kind: 'select', options: WALLS_OFF },
      { key: 'lengthKm', label: 'طول', unit: 'کیلومتر', min: 0 },
      { key: 'nace', label: 'لوله NACE', kind: 'bool' },
    ] },
  { kind: 'tanks', label: 'مخازن ذخیره‌سازی', group: 'transport', icon: 'tank', chapter: 'فصل ۲',
    defaults: { kbbl: 500, roof: 'floating', steel: 'A537', nace: false, rocky: false },
    fields: [
      { key: 'kbbl', label: 'ظرفیت هر مخزن', unit: 'هزار بشکه', min: 0 },
      { key: 'roof', label: 'نوع سقف', kind: 'select', options: [['floating', 'سقف متحرک'], ['fixed', 'سقف ثابت']] },
      { key: 'steel', label: 'ورق جداره', kind: 'select', options: [['A537', 'A537'], ['A516', 'A516 (تا ۵۰۰ هزار بشکه)']] },
      { key: 'nace', label: 'ورق NACE', kind: 'bool' },
      { key: 'rocky', label: 'زمین سنگی', kind: 'bool' },
    ] },
  { kind: 'road', label: 'جاده', group: 'infra', icon: 'road', chapter: 'فصل ۸',
    defaults: { terrain: 'plain', lengthKm: 20, lanes: 2, freeway: false },
    fields: [
      { key: 'terrain', label: 'منطقه', kind: 'select', options: [['plain', 'دشت'], ['foothill', 'کوهپایه'], ['mountain', 'کوهستان']] },
      { key: 'lengthKm', label: 'طول', unit: 'کیلومتر', min: 0 },
      { key: 'lanes', label: 'تعداد خطوط (رفت و برگشت)', min: 1 },
      { key: 'freeway', label: 'آزادراه (×۱٫۷۵)', kind: 'bool' },
    ] },
  { kind: 'bridge', label: 'پل', group: 'infra', icon: 'bridge', chapter: 'فصل ۸',
    defaults: { span: 'lt25One', lengthM: 60, widthM: 12 },
    fields: [
      { key: 'span', label: 'دهانه', kind: 'select', options: [['lt25One', 'کمتر از ۲۵ متر، یک دهانه'], ['lt25Two', 'کمتر از ۲۵ متر، دو دهانه'], ['m25to35One', '۲۵ تا ۳۵ متر، یک دهانه'], ['m35to50Two', '۳۵ تا ۵۰ متر، دو دهانه']] },
      { key: 'lengthM', label: 'طول', unit: 'متر', min: 0 },
      { key: 'widthM', label: 'عرض', unit: 'متر', min: 0 },
    ] },
  { kind: 'tunnel', label: 'تونل', group: 'infra', icon: 'tunnel', chapter: 'فصل ۸',
    defaults: { rmr: 45, lengthM: 500, widthM: 10 },
    fields: [
      { key: 'rmr', label: 'شاخص توده‌سنگ (RMR)', min: 0 },
      { key: 'lengthM', label: 'طول', unit: 'متر', min: 0 },
      { key: 'widthM', label: 'عرض', unit: 'متر', min: 0 },
    ] },
  { kind: 'building', label: 'ابنیه', group: 'infra', icon: 'building', chapter: 'فصل ۸',
    defaults: { use: 'misc', m2: 2000 },
    fields: [
      { key: 'use', label: 'کاربری', kind: 'select', options: [['misc', 'اداری، مهمانسرا، خوابگاه، مسکونی'], ['clinic', 'مرکز درمانی'], ['healthHouse', 'خانهٔ بهداشت'], ['hospital', 'بیمارستان'], ['school', 'مدرسه'], ['university', 'دانشگاه'], ['hall', 'سالن چندمنظوره'], ['pool', 'استخر (کاسه)'], ['turf', 'زمین چمن مصنوعی']] },
      { key: 'm2', label: 'زیربنا', unit: 'مترمربع', min: 0 },
    ] },
  { kind: 'shed', label: 'سوله و انبار صنعتی', group: 'infra', icon: 'warehouse', chapter: 'فصل ۸',
    defaults: { weight: 'light', m2: 3000 },
    fields: [
      { key: 'weight', label: 'نوع', kind: 'select', options: [['light', 'سبک خرپایی'], ['heavy', 'سنگین صنعتی (تیرورقی)']] },
      { key: 'm2', label: 'مساحت', unit: 'مترمربع', min: 0 },
    ] },
  { kind: 'wellPad', label: 'محوطهٔ چاه اکتشافی و راه دسترسی', group: 'infra', icon: 'pad', chapter: 'فصل ۸',
    defaults: { accessM2: 20000 },
    fields: [{ key: 'accessM2', label: 'مساحت راه دسترسی', unit: 'مترمربع', min: 0 }] },
  { kind: 'telecom', label: 'مخابرات و اسکادا', group: 'infra', icon: 'antenna', chapter: 'برآورد قابل تغییر',
    defaults: { lengthKm: 0, perKmUsd: 8000, centerUsd: 900_000 },
    fields: [
      { key: 'lengthKm', label: 'طول مسیر (فیبر نوری و تجهیزات خط)', unit: 'کیلومتر', min: 0 },
      { key: 'perKmUsd', label: 'هزینهٔ هر کیلومتر', unit: 'دلار', min: 0, hint: 'پیش‌فرض همان نرخ ماژول برآورد خط لوله است؛ قابل تغییر.' },
      { key: 'centerUsd', label: 'مرکز کنترل، RTUها و نرم‌افزار', unit: 'دلار', min: 0 },
    ] },
  { kind: 'land', label: 'تحصیل اراضی', group: 'infra', icon: 'land', chapter: 'ورود کاربر',
    defaults: { m2: 0, rialPerM2: 0 },
    fields: [
      { key: 'm2', label: 'مساحت', unit: 'مترمربع', min: 0 },
      { key: 'rialPerM2', label: 'قیمت هر مترمربع', unit: 'ریال', min: 0, hint: 'راهنما هزینهٔ تحصیل اراضی ندارد؛ قیمت محل را وارد کنید.' },
    ] },
  { kind: 'custom', label: 'قلم دلخواه', group: 'other', icon: 'plus', chapter: 'ورود کاربر',
    defaults: { usd: 0, rial: 0 },
    fields: [
      { key: 'usd', label: 'مبلغ ارزی', unit: 'دلار', min: 0 },
      { key: 'rial', label: 'مبلغ ریالی', unit: 'ریال', min: 0 },
    ] },
]
KINDS.push({ kind: 'pipelineDetailed', label: 'خط لولهٔ اصلی (برآورد تفصیلی)', group: 'transport', icon: 'pipe', chapter: 'برآورد تفصیلی چهار روشی', defaults: {}, fields: [], hidden: true })

export const KIND: Record<Kind, KindDef> = Object.fromEntries(KINDS.map((k) => [k.kind, k])) as Record<Kind, KindDef>

// ===================================================================================================== pricing
/** the parts of a facility's cost (shares 0–1, summing to 1) — for the report and the escalation */
export interface Parts { goods: number; works: number; em: number; other: number }
export interface Priced {
  id: string; kind: Kind; name: string; group: Group; count: number
  /** one unit, in the currency and price year of its source */
  unitCost: number; currency: 'USD' | 'IRR'; priceYear: number
  /** all units, escalated to the base year and converted to USD */
  usd: number
  parts: Parts
  method: string
  ref?: Ref
  warnings: string[]
  /** line-by-line build-up of one unit, in its source price year (see ./detail) */
  details?: Detail[]
  /** already a final amount with its own indirect costs and reserves (the detailed pipeline): no owner's %, contingency or escalation on top */
  final?: boolean
}

const num = (p: Params, k: string, d = 0) => { const v = Number(p[k]); return Number.isFinite(v) ? v : d }
const str = (p: Params, k: string, d = '') => (p[k] == null ? d : String(p[k]))
const bool = (p: Params, k: string) => p[k] === true || p[k] === 'true'
const fa = (n: number) => Math.round(n).toLocaleString('fa-IR')
const fa1 = (n: number) => n.toLocaleString('fa-IR', { maximumFractionDigits: 1 })
/** a factor as the guide writes it (up to four decimals) */
const faF = (n: number) => n.toLocaleString('fa-IR', { maximumFractionDigits: 4 })

/** linear interpolation over sorted x (clamped at the ends) */
export function lerp(xs: number[], ys: number[], x: number): number {
  if (x <= xs[0]) return ys[0]
  for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + ((ys[i] - ys[i - 1]) * (x - xs[i - 1])) / (xs[i] - xs[i - 1])
  return ys[ys.length - 1]
}
/** interpolate a 3-D table [bpd][psi][gor]; above the largest capacity it scales with capacity^0.7 */
function grid(tab: number[][][], bpds: number[], psis: number[], gors: number[], bpd: number, psi: number, gor: number): number {
  const pi = Math.max(0, psis.indexOf(psi))
  const atBpd = (i: number) => lerp(gors, tab[i][pi], gor)
  const top = bpds.length - 1
  if (bpd > bpds[top]) return atBpd(top) * Math.pow(bpd / bpds[top], 0.7)
  if (bpd < bpds[0]) return atBpd(0) * Math.pow(Math.max(bpd, 1) / bpds[0], 0.7)
  return lerp(bpds, bpds.map((_, i) => atBpd(i)), bpd)
}
const sizeIdx = (s: number) => { const i = CH1.sizesIn.indexOf(s); return i >= 0 ? i : CH1.sizesIn.findIndex((x) => x >= s) }

/** a unit whose main block is priced and the rest follows the guide's cost-composition shares */
function splitDetails(total: number, main: [string, string, number, Detail['tone'], Ref?][], shares: [string, number][], ref: Ref, mainShare: string, extra = 0): Detail[] {
  const mainSum = main.reduce((a, m) => a + m[2], 0)
  return [
    ...main.map(([label, basis, usd, tone, r]) => ({ label, basis, usd, ref: r ?? ref, tone })),
    { label: `جمع بخش اصلی (${mainShare})`, basis: 'پایهٔ برآورد بقیهٔ بخش‌ها', usd: mainSum, ref, tone: 'sum' },
    ...shares.filter(([, v]) => v > 0).map(([label, pctv]) => ({ label, basis: `${fa1(pctv)}٪ کل`, usd: (total - extra) * pctv / 100, ref, tone: 'share' as const })),
    ...(extra ? [{ label: 'افزایش برای گاز ترش', basis: 'بخش‌های مکانیکی ۳۲٫۵٪ بیشتر', usd: extra, ref, tone: 'part' as const }] : []),
    { label: 'جمع یک واحد', basis: '', usd: total, tone: 'sum' },
  ]
}

function price(c: Component, inp: MegaInputs): Omit<Priced, 'usd' | 'id' | 'kind' | 'name' | 'group' | 'count'> {
  const p = c.p, w: string[] = []
  switch (c.kind) {
    case 'well': {
      const k = CH3.kinds[str(p, 'wellKind', 'onshoreDev') as keyof typeof CH3.kinds] ?? CH3.kinds.onshoreDev
      const rate = num(p, 'rate') > 0 ? num(p, 'rate') : k.rate
      const days = num(p, 'days', k.days)
      if (days < k.daysRange[0] || days > k.daysRange[1]) w.push(`روزهای حفاری خارج از محدودهٔ تجربهٔ راهنما (${fa(k.daysRange[0])} تا ${fa(k.daysRange[1])} روز) است.`)
      const s = k.split
      return {
        unitCost: (rate * days) / k.share, currency: 'USD', priceYear: CH3.edition.gregorian,
        parts: { goods: s.material / 100, works: (s.services + s.rig + s.logistics) / 100, em: s.em / 100, other: 0 },
        method: `${k.label}: نرخ دکل ${fa(rate)} دلار × ${fa(days)} روز ÷ سهم دکل و خدمات وابسته (${fa(k.share * 100)}٪)`, ref: k.ref, warnings: w,
        details: splitDetails((rate * days) / k.share, [
          ['دکل و خدمات وابسته', `${fa(rate)} دلار در روز × ${fa(days)} روز`, rate * days, 'part'],
        ], [['مواد و کالا', s.material], ['خدمات حفاری', s.services], ['پشتیبانی و لجستیک', s.logistics], ['مهندسی و مدیریت', s.em]], k.ref, `${fa(k.share * 100)}٪ هزینهٔ چاه`),
      }
    }
    case 'platform': {
      const co = str(p, 'company', 'icofc') === 'pogc' ? 'pogc' : 'icofc'
      const jt = num(p, 'jacketTon'), tt = num(p, 'topsideTon')
      const jacket = jt * 1000 * band(CH7.jacketUsdPerKg[co], jt)
      const topside = tt * 1000 * band(CH7.topsideSteelUsdPerKg[co], tt)
      const kindP = str(p, 'platformKind', 'wellhead')
      let equip = 0, how = ''
      if (kindP === 'lq') { equip = num(p, 'beds') * CH7.lqUsdPerPerson; how = `تجهیزات مسکونی ${fa(num(p, 'beds'))} نفر × ${fa(CH7.lqUsdPerPerson)} دلار` }
      else if (kindP === 'wellhead' && co === 'icofc') { equip = band(CH7.wellheadEquipMusdByBpd, num(p, 'bpd')) * 1e6; how = `تجهیزات فرآیندی سرچاهی برای ${fa(num(p, 'bpd'))} بشکه (جدول ۷-۵)` }
      else if (co === 'pogc') { equip = lerp([500, 1000], [87, 106], num(p, 'mmscfd', 500)) * 1e6; how = `تجهیزات سکوی تولیدی پارس جنوبی برای ${fa(num(p, 'mmscfd'))} MMSCFD (جدول ۷-۶)` }
      if (num(p, 'equipUsd') > 0) { equip = num(p, 'equipUsd'); how = 'تجهیزات طبق فهرست کاربر' }
      if (!equip) w.push('برای این نوع سکو هزینهٔ تجهیزات باید از روی فهرست تجهیزات وارد شود (راهنما میانگین ندارد).')
      const total = jacket + topside + equip
      return {
        unitCost: total, currency: 'USD', priceYear: CH7.edition.gregorian,
        parts: total ? { goods: equip / total, works: (jacket + topside) / total, em: 0, other: 0 } : { goods: 0, works: 1, em: 0, other: 0 },
        method: `پایه ${fa(jt)} تن × ${band(CH7.jacketUsdPerKg[co], jt)} $/kg + سازهٔ فوقانی ${fa(tt)} تن × ${band(CH7.topsideSteelUsdPerKg[co], tt)} $/kg${how ? ` + ${how}` : ''}`,
        ref: CH7.jacketUsdPerKg.ref, warnings: w,
        details: [
          { label: 'پایهٔ سکو (Jacket)', basis: `${fa(jt)} تن × ${band(CH7.jacketUsdPerKg[co], jt)} دلار بر کیلوگرم (تأمین، ساخت، حمل و نصب)`, usd: jacket, ref: CH7.jacketUsdPerKg.ref, tone: 'part' },
          { label: 'سازهٔ فوقانی (Topside)', basis: `${fa(tt)} تن × ${band(CH7.topsideSteelUsdPerKg[co], tt)} دلار بر کیلوگرم`, usd: topside, ref: CH7.jacketUsdPerKg.ref, tone: 'part' },
          ...(equip ? [{ label: 'تجهیزات', basis: how, usd: equip, ref: CH7.jacketUsdPerKg.ref, tone: 'part' as const }] : []),
          { label: 'جمع یک سکو', basis: 'پایه + سازهٔ فوقانی + تجهیزات', usd: total, tone: 'sum' },
        ],
      }
    }
    case 'flowline': case 'pipelineOnshore': case 'pipelineOffshore': {
      const offshore = c.kind === 'pipelineOffshore' || (c.kind === 'flowline' && str(p, 'place') === 'offshore')
      const size = Number(str(p, 'sizeIn', '12')), i = sizeIdx(size), len = num(p, 'lengthKm')
      const wall = str(p, 'wall', 'STD')
      let perKm = 0, goodsShare = 0.7, ref: Ref
      let baseRow: [number, number, number, number, number] | null = null
      const xsWall = wall !== 'STD'
      if (offshore) {
        const row = CH1_OFFSHORE.totalKusdPerKm[wall] ?? CH1_OFFSHORE.totalKusdPerKm.STD
        perKm = row[i] * 1000; goodsShare = CH1_OFFSHORE.split.material / 100; ref = CH1_OFFSHORE.ref
        if (len > 0 && len < 10) { perKm *= 1 + CH1_OFFSHORE.corrections.shortUnder10Pct / 100; w.push('خط کوتاه‌تر از ۱۰ کیلومتر: ۳۰٪ افزوده شد (جدول ۱-۱۸).') }
        else if (len > 0 && len < 25) { perKm *= 1 + CH1_OFFSHORE.corrections.shortUnder25Pct / 100; w.push('خط ۱۰ تا ۲۵ کیلومتری: ۱۵٪ افزوده شد (جدول ۱-۱۸).') }
      } else {
        const sch = /^sch/.test(wall) ? CH1.schedules[wall] : null
        if (sch) {
          const j = CH1.schedules.sizesIn.indexOf(size)
          const v = j >= 0 ? sch[j] : null
          if (v == null) { w.push(`کلاس ${wall.toUpperCase()} برای قطر ${size} اینچ در جدول ۱-۸ نیست؛ از کلاس XS استفاده شد.`); perKm = CH1.onshoreXsKusdPerKm[i][4] * 1000 }
          else perKm = v * 1000
        } else {
          const tab = wall === 'XS' || wall === '17.5' || wall === '20.6' || wall === '28.8' ? CH1.onshoreXsKusdPerKm : CH1.onshoreStdKusdPerKm
          if (wall !== 'STD' && wall !== 'XS') w.push('ضخامت‌های ویژه برای خشکی در راهنما نیست؛ از کلاس XS استفاده شد.')
          const row = tab[i]; perKm = row[4] * 1000; goodsShare = row[0] / row[4]; baseRow = row as [number, number, number, number, number]
        }
        ref = CH1.onshoreRef
        if (bool(p, 'rocky')) perKm += perKm * (1 - goodsShare) * 0.9 * (CH1_ONSHORE_CORRECTIONS.rockyConstructionPct / 100)
        if (bool(p, 'seamless')) perKm += perKm * goodsShare * 0.5 * (CH1_ONSHORE_CORRECTIONS.seamlessPipePct / 100)
      }
      const beforeNace = perKm
      if (bool(p, 'nace')) perKm += perKm * goodsShare * (size < 22 ? 0.10 : 0.275)
      const offRow = offshore ? (CH1_OFFSHORE.totalKusdPerKm[wall] ?? CH1_OFFSHORE.totalKusdPerKm.STD)[i] * 1000 : 0
      const details: Detail[] = offshore
        ? offshoreDetail(len, offRow / 1000, CH1_OFFSHORE.split as unknown as Record<string, number>, size, xsWall)
        : onshoreDetail(size, xsWall, len, baseRow, perKm / 1000)
      if (offshore && beforeNace > offRow) details.push({ label: 'افزایش خط کوتاه', basis: len < 10 ? 'کمتر از ۱۰ کیلومتر: ۳۰٪' : '۱۰ تا ۲۵ کیلومتر: ۱۵٪', usd: (beforeNace - offRow) * len, ref: { chapter: 1, table: '۱-۱۸', page: 20 }, tone: 'part' })
      if (!offshore && baseRow && beforeNace > baseRow[4] * 1000) details.push({ label: 'ضرایب اصلاح', basis: [bool(p, 'rocky') ? 'زمین سنگی: ۲۵٪ اجرا' : '', bool(p, 'seamless') ? 'لوله بدون درز: ۱۰٪ لوله' : ''].filter(Boolean).join('، '), usd: (beforeNace - baseRow[4] * 1000) * len, ref: { chapter: 1, table: '۱-۹', page: 11 }, tone: 'part' })
      if (perKm > beforeNace) details.push({ label: 'لوله و اتصالات NACE (سرویس ترش)', basis: `${size < 22 ? '۱۰٪' : '۲۵ تا ۳۰٪'} کالا`, usd: (perKm - beforeNace) * len, ref: { chapter: 1, table: offshore ? '۱-۱۸' : '۱-۹', page: offshore ? 20 : 11 }, tone: 'part' })
      details.push({ label: 'جمع خط', basis: `${fa1(perKm / 1000)} هزار دلار بر کیلومتر × ${fa1(len)} کیلومتر`, usd: perKm * len, tone: 'sum' })
      return {
        details,
        unitCost: perKm * len, currency: 'USD', priceYear: CH1.edition.gregorian,
        parts: { goods: goodsShare, works: 1 - goodsShare - 0.03, em: 0.025, other: 0.005 },
        method: `${offshore ? 'دریایی' : 'خشکی'} ${size} اینچ، ${wall}: ${fa(perKm / 1000)} هزار دلار بر کیلومتر × ${fa(len)} کیلومتر`, ref, warnings: w,
      }
    }
    case 'cpf': case 'processing': {
      const cpf = c.kind === 'cpf'
      const bpd = num(p, 'bpd'), psi = Number(str(p, 'psi', '180')), gor = num(p, 'gor', 4000), head = str(p, 'head', '50')
      const src = cpf ? CH5_CPF : CH5.processing
      const tab = head === '100' ? src.head100 : src.head50
      let kusd = grid(tab, src.bpd, src.psi, src.gor, bpd, psi, gor)
      if (cpf) kusd *= CH5_CPF.apiFactor[Number(str(p, 'api', '0'))] ?? 1
      if (cpf && bool(p, 'stripper')) kusd += kusd * ((CH5_CPF.split as { vesselsDesalterHeatersRotary: number }).vesselsDesalterHeatersRotary + CH5_CPF.split.otherMech) / 100 * 0.4
      if (bpd > src.bpd[src.bpd.length - 1]) w.push(`ظرفیت بیش از ${fa(src.bpd[src.bpd.length - 1])} بشکه است؛ با قاعدهٔ توان ۰٫۷ برون‌یابی شد.`)
      if (gor > 8000) w.push('GOR بالاتر از ۸۰۰۰ در جدول نیست؛ مقدار ۸۰۰۰ به کار رفت.')
      const s = cpf ? CH5_CPF.split : CH5.processing.split
      const goods = (cpf ? (s as { vesselsDesalterHeatersRotary: number }).vesselsDesalterHeatersRotary + s.otherMech + s.electrical + s.instrument : (s as typeof CH5.processing.split).vesselsFlaresRotary + s.otherMech + s.electrical + s.instrument) / 100
      return {
        unitCost: kusd * 1000, currency: 'USD', priceYear: CH5.edition.gregorian,
        parts: { goods, works: s.construction / 100, em: s.em / 100, other: 0 },
        method: `${cpf ? 'CPF' : 'واحد فرآورش'} ${fa(bpd)} بشکه، ${psi} psi، GOR ${fa(gor)}، هد ${head} بار${cpf ? '، با ضریب نوع نفت' : ''}`, ref: src.ref, warnings: w,
        details: ch5Detail(cpf ? 'cpf' : 'processing', { bpd, psi, gor, head: Number(head), api: cpf ? Number(str(p, 'api', '0')) : 0 }, kusd * 1000),
      }
    }
    case 'desalting': {
      const bpd = num(p, 'bpd'), a = Number(str(p, 'api', '0'))
      const row = CH5_DESALT.totalKusd[a] ?? CH5_DESALT.totalKusd[0]
      let kusd = lerp(CH5_DESALT.bpd, row, bpd)
      if (bpd > 55_000) { kusd = row[4] * Math.pow(bpd / 55_000, 0.7); w.push('بالاتر از ۵۵ هزار بشکه: قیمت کوره‌ها باید از سازنده استعلام شود؛ با قاعدهٔ توان ۰٫۷ برون‌یابی شد.') }
      if (bpd < 35_000) kusd = row[0] * Math.pow(Math.max(bpd, 1) / 35_000, 0.7)
      const s = CH5_DESALT.split
      return {
        unitCost: kusd * 1000, currency: 'USD', priceYear: CH5.edition.gregorian,
        parts: { goods: (s.desalterHeaters + s.otherMech + s.electrical + s.instrument) / 100, works: s.construction / 100, em: s.em / 100, other: 0 },
        method: `دو نمک‌زدا (هر کدام ۵۰٪)، دو کورهٔ نفت و یک کورهٔ آب برای ${fa(bpd)} بشکه`, ref: CH5_DESALT.ref, warnings: w,
        details: ch5Detail('desalting', { bpd, psi: 0, gor: 0, head: 0, api: a }, kusd * 1000),
      }
    }
    case 'gasProcessing': {
      w.push('فصل پالایش و فرآورش گاز هنوز در راهنما نیست؛ مبلغ دستی است.')
      return { unitCost: num(p, 'usd'), currency: 'USD', priceYear: inp.baseYear + 621, parts: { goods: 0.6, works: 0.32, em: 0.08, other: 0 }, method: 'مبلغ دستی کاربر', warnings: w }
    }
    case 'pumpStation': {
      const kbpd = num(p, 'kbpd'), head = num(p, 'headBar', 60)
      const arr = CH4.pumpArrangement.find((a) => a.n === Number(str(p, 'pumps', '3'))) ?? CH4.pumpArrangement[2]
      const perPumpKbpd = kbpd * arr.share
      const pp = CH4.pumpPrice
      const pumpUsd = lerp(pp.kbpd, pp.kbpd.map((_, i) => lerp(pp.headBar, pp.usd[i], head)), perPumpKbpd) * (perPumpKbpd > 250 ? Math.pow(perPumpKbpd / 250, 0.7) : 1)
      // hydraulic power (kW) = Q (m3/s) × Δp (Pa) / 1000; 1000 bbl/d = 0.00184 m3/s
      const hydKw = (perPumpKbpd * 0.00184) * head * 1e5 / 1000
      const driverKw = (hydKw / (CH4.pumpEff * CH4.driverEff)) * CH4.apiFactor * CH4.tempFactor
      const hp = driverKw / 0.7457
      const mt = CH4.motorUsd, kind = str(p, 'motor', 'tefc') === 'teaac' ? mt.teaac : mt.tefc
      const motorUsd = lerp(mt.hp, kind, hp) * (hp > 4000 ? hp / 4000 : 1) * CH4.hz50Factor
      const disc = str(p, 'source') === 'eastAsia' ? 1 - CH4.eastAsiaDiscount : 1
      const f1 = str(p, 'source') === 'eastAsia' ? CH4.f1Domestic : CH4.f1Foreign
      const units = arr.n + arr.standby
      const rotary = units * CH4.installFactor * f1 * (pumpUsd + motorUsd) * disc
      const s = CH4.pumpStationSplit
      const total = rotary / (s.rotary / 100)
      if (hp > 4000) w.push('توان موتور بیش از ۴۰۰۰ اسب بخار است و از جدول ۴-۶ بیرون می‌زند؛ قیمت به نسبت توان افزایش داده شد.')
      return {
        unitCost: total, currency: 'USD', priceYear: CH4.edition.gregorian,
        parts: { goods: (s.rotary + s.fixed + s.piping + s.electrical + s.instrument + s.fireSafety) / 100, works: s.construction / 100, em: s.em / 100, other: 0 },
        method: `${units} الکتروپمپ (${arr.n} در کار + ${arr.standby} یدک)، هر کدام ${fa(perPumpKbpd)} هزار بشکه و ${fa(head)} بار، موتور حدود ${fa(hp)} اسب؛ تجهیزات دوار ۲۵٫۵٪ کل ایستگاه`,
        ref: CH4.pumpStationRef, warnings: w,
        details: [
          { label: 'توان هیدرولیکی هر پمپ', basis: `Q × Δp = ${fa1(perPumpKbpd)} هزار بشکه در روز (${fa1(perPumpKbpd * 0.00184 * 3600)} مترمکعب در ساعت) × ${fa(head)} بار ≈ ${fa(hydKw)} کیلووات`, ref: { chapter: 4, table: 'رابطهٔ ۱', page: 5 }, tone: 'info' as const },
          { label: 'توان محرک', basis: `${fa(hydKw)} ÷ (راندمان پمپ ${faF(CH4.pumpEff)} × محرک ${faF(CH4.driverEff)}) × ضریب API ${faF(CH4.apiFactor)} × ضریب دما ${faF(CH4.tempFactor)} ≈ ${fa(driverKw)} کیلووات (${fa(hp)} اسب)`, ref: { chapter: 4, table: 'رابطهٔ ۳', page: 5 }, tone: 'info' as const },
          ...splitDetails(total, [
          ['پمپ‌ها', `${fa(units)} دستگاه × ${fa(pumpUsd)} دلار (هر کدام ${fa(perPumpKbpd)} هزار بشکه، ${fa(head)} بار)`, units * pumpUsd, 'part', CH4.pumpPrice.ref],
          ['الکتروموتورها', `${fa(units)} × ${fa(motorUsd)} دلار (${str(p, 'motor', 'tefc').toUpperCase()}، حدود ${fa(hp)} اسب، ۵۰ هرتز با ضریب ${faF(CH4.hz50Factor)})`, units * motorUsd, 'part', CH4.motorUsd.ref],
          ['ضرایب نصب و لجستیک', `× ${faF(CH4.installFactor)} نصب (اسکید، کوپلینگ) × ${faF(f1)} حمل و بازرگانی${disc < 1 ? ' × ۰٫۷ تأمین داخلی/شرق آسیا' : ''}`, rotary - units * (pumpUsd + motorUsd), 'part', { chapter: 4, table: 'رابطهٔ ۷', page: 12 }],
        ], [['تجهیزات ثابت', s.fixed], ['پایپینگ', s.piping], ['برق', s.electrical], ['ابزار دقیق', s.instrument], ['ایمنی و آتش‌نشانی', s.fireSafety], ['اجرا', s.construction], ['مهندسی و مدیریت', s.em]], CH4.pumpStationRef, `${fa1(s.rotary)}٪ ایستگاه`)],
      }
    }
    case 'compressorStation': {
      const g = CH4_GAS
      const q = num(p, 'mmscmd') * 1e6 / 86400 // standard m3/s
      const p1 = num(p, 'p1Bar', 45) * 1e5, p2 = num(p, 'p2Bar', 75) * 1e5
      const q1 = q * (101_325 / p1) // actual inlet flow at suction pressure (isothermal approximation, 25 °C)
      const units = Math.max(1, Math.round(num(p, 'units', 3)))
      const powerW = (g.k / (g.k - 1)) * p1 * q1 * (Math.pow(p2 / p1, (g.k - 1) / g.k) - 1)
      const shaftMw = powerW / g.compressorEff / 1e6
      const perUnitMw = shaftMw / units
      const compUsd = lerp(g.compressorUsdPerKw.map((x) => x[0]), g.compressorUsdPerKw.map((x) => x[1]), perUnitMw) * perUnitMw * 1000
      const driverOutMw = perUnitMw / g.transmissionEff
      let driverUsd: number, driver: string
      if (driverOutMw <= g.motorLimitMw) {
        const hp = (driverOutMw / g.motorEff) * 1000 / 0.7457
        driverUsd = lerp(CH4.motorUsd.hp, CH4.motorUsd.teaac, hp) * CH4.hz50Factor; driver = `الکتروموتور حدود ${fa(hp)} اسب`
      } else {
        const ratedMw = driverOutMw / g.gtRatedFactor
        const pts = [...g.turbineUsdPerKw].sort((a, b) => a[0] - b[0])
        driverUsd = lerp(pts.map((x) => x[0]), pts.map((x) => x[1]), ratedMw) * ratedMw * 1000; driver = `توربین گازی با توان نامی حدود ${fa(ratedMw)} مگاوات`
      }
      const disc = str(p, 'source') === 'eastAsia' ? 1 - 0.3 : 1
      const rotary = (units + 1) * g.logisticsFactor * g.installFactor * (compUsd * disc + driverUsd)
      const s = g.stationSplit
      let total = rotary / (s.rotary / 100)
      if (bool(p, 'sour')) total += total * ((s.rotary + s.fixed + s.piping) / 100) * 0.325
      if (perUnitMw > 25) w.push('توان هر کمپرسور بیش از ۲۵ مگاوات است؛ قیمت هر کیلووات در سقف جدول ۴-۱۱ ثابت ماند.')
      if (p2 <= p1) w.push('فشار خروجی باید از فشار ورودی بیشتر باشد.')
      return {
        unitCost: total, currency: 'USD', priceYear: CH4.edition.gregorian,
        parts: { goods: (s.rotary + s.fixed + s.piping + s.electrical + s.instrument + s.fireSafety) / 100, works: s.construction / 100, em: s.em / 100, other: 0 },
        method: `توان کل کمپرسورها ${fa(shaftMw)} مگاوات (رابطهٔ آیزنتروپیک، k=۱٫۳، راندمان ۷۰٪)؛ ${units} واحد در کار + ۱ یدک، ${driver}؛ تجهیزات دوار ۴۰٪ کل ایستگاه`,
        ref: g.stationRef, warnings: w,
        details: [
          { label: 'شرایط گاز', basis: `${fa1(num(p, 'mmscmd'))} میلیون مترمکعب در روز؛ ورودی ${fa(num(p, 'p1Bar', 45))} بار، خروجی ${fa(num(p, 'p2Bar', 75))} بار؛ نسبت تراکم ${fa1(p2 / p1)}`, tone: 'info' as const },
          { label: 'توان کمپرسورها', basis: `P = k/(k−1)·p₁·Q₁·[(p₂/p₁)^((k−1)/k) − 1] ÷ راندمان ${faF(g.compressorEff)}، با k=${faF(g.k)}: حدود ${fa1(shaftMw)} مگاوات؛ هر واحد ${fa1(perUnitMw)} مگاوات`, ref: { chapter: 4, table: 'روابط ۹ و ۱۰', page: 17 }, tone: 'info' as const },
          ...splitDetails(total, [
          ['کمپرسورها', `${fa(units + 1)} دستگاه × ${fa(compUsd * disc)} دلار (هر کدام حدود ${fa1(perUnitMw)} مگاوات)`, (units + 1) * compUsd * disc, 'part', g.compressorRef],
          ['محرک‌ها', `${fa(units + 1)} × ${fa(driverUsd)} دلار (${driver})`, (units + 1) * driverUsd, 'part', driverOutMw <= g.motorLimitMw ? CH4.motorUsd.ref : g.turbineRef],
          ['ضرایب نصب و لجستیک', `× ${faF(g.installFactor)} نصب × ${faF(g.logisticsFactor)} حمل و بازرگانی`, rotary - (units + 1) * (compUsd * disc + driverUsd), 'part', { chapter: 4, table: 'رابطهٔ ۱۵', page: 21 }],
        ], [['تجهیزات ثابت', s.fixed], ['پایپینگ', s.piping], ['برق', s.electrical], ['ابزار دقیق', s.instrument], ['ایمنی و آتش‌نشانی', s.fireSafety], ['اجرا', s.construction], ['مهندسی و مدیریت', s.em]], g.stationRef, `${fa1(s.rotary)}٪ ایستگاه`, bool(p, 'sour') ? total - rotary / (s.rotary / 100) : 0)],
      }
    }
    case 'tanks': {
      const kbbl = num(p, 'kbbl'), roof = str(p, 'roof', 'floating'), steel = str(p, 'steel', 'A537')
      let key = `${roof}${steel}` as keyof typeof CH2.totalUsd
      if (steel === 'A516' && kbbl > 500) { w.push('ورق A516 برای مخازن بالاتر از ۵۰۰ هزار بشکه در راهنما نیست؛ A537 به کار رفت.'); key = `${roof}A537` as keyof typeof CH2.totalUsd }
      let usd = tankUsd(key, kbbl)
      const base = usd
      const goods = 0.635
      const tDetails = tankDetail(CH2, kbbl, roof === 'fixed' ? 'fixed' : 'floating', key.endsWith('A516') ? 'A516' : 'A537', base)
      if (bool(p, 'nace')) { const add = usd * goods * 0.125; usd += add; tDetails.push({ label: 'ورق NACE', basis: '۱۰ تا ۱۵٪ کالا', usd: add, ref: { chapter: 2, table: '۲-۸', page: 11 }, tone: 'part' }) }
      if (bool(p, 'rocky')) { const add = usd * 0.31 * (CH2.corrections.rockyGroundWorksPct / 100); usd += add; tDetails.push({ label: 'زمین سنگی', basis: `${fa(CH2.corrections.rockyGroundWorksPct)}٪ هزینهٔ اجرا`, usd: add, ref: { chapter: 2, table: '۲-۸', page: 11 }, tone: 'part' }) }
      tDetails.push({ label: 'جمع یک مخزن', basis: `جدول ۲-۷${usd > base ? ' با ضرایب اصلاح' : ''}`, usd, ref: CH2.totalRef, tone: 'sum' })
      if (kbbl < 140 || kbbl > 1365) w.push('ظرفیت خارج از محدودهٔ ۱۴۰ تا ۱۳۶۵ هزار بشکهٔ راهنماست؛ نرخ هر بشکه ثابت فرض شد.')
      return {
        unitCost: usd, currency: 'USD', priceYear: CH2.edition.gregorian,
        parts: { goods, works: 0.31, em: 0.05, other: 0.005 },
        method: `مخزن ${roof === 'floating' ? 'سقف متحرک' : 'سقف ثابت'} ${fa(kbbl)} هزار بشکه، ورق ${steel} (جدول ۲-۷)`, ref: CH2.totalRef, warnings: w, details: tDetails,
      }
    }
    case 'road': {
      const t = str(p, 'terrain', 'plain') as keyof typeof CH8.roadRialPerM2
      const area = num(p, 'lengthKm') * 1000 * num(p, 'lanes', 2) * CH8.laneWidthM
      const rial = area * (CH8.roadRialPerM2[t] ?? CH8.roadRialPerM2.plain) * (bool(p, 'freeway') ? CH8.freewayFactor : 1)
      const rRate = CH8.roadRialPerM2[t] ?? CH8.roadRialPerM2.plain
      return civil(rial, `${fa(area)} مترمربع جادهٔ آسفالته (${num(p, 'lanes', 2)} خط × ۳٫۶۵ متر)`, CH8.roadRef, w, [
        { label: 'سطح جاده', basis: `${fa1(num(p, 'lengthKm'))} کیلومتر × ${fa(num(p, 'lanes', 2))} خط × ${CH8.laneWidthM} متر = ${fa(area)} مترمربع`, tone: 'info' },
        { label: 'احداث جاده', basis: `${fa(area)} مترمربع × ${fa(rRate)} ریال (${t === 'plain' ? 'دشت' : t === 'foothill' ? 'کوهپایه' : 'کوهستان'}؛ زیرسازی، روسازی، آسفالت، ابنیهٔ فنی)`, usd: area * rRate, ref: CH8.roadRef, tone: 'part' },
        ...(bool(p, 'freeway') ? [{ label: 'آزادراه', basis: `× ${CH8.freewayFactor}`, usd: area * rRate * (CH8.freewayFactor - 1), ref: CH8.roadRef, tone: 'part' as const }] : []),
      ])
    }
    case 'bridge': {
      const area = num(p, 'lengthM') * num(p, 'widthM')
      const rate = CH8.bridgeRialPerM2[str(p, 'span', 'lt25One') as keyof typeof CH8.bridgeRialPerM2] ?? CH8.bridgeRialPerM2.lt25One
      return civil(area * rate, `${fa(area)} مترمربع عرشهٔ پل × ${fa(rate)} ریال`, CH8.bridgeRef, w, [
        { label: 'عرشهٔ پل', basis: `${fa(num(p, 'lengthM'))} متر × ${fa(num(p, 'widthM'))} متر = ${fa(area)} مترمربع × ${fa(rate)} ریال`, usd: area * rate, ref: CH8.bridgeRef, tone: 'part' },
      ])
    }
    case 'tunnel': {
      const area = num(p, 'lengthM') * num(p, 'widthM')
      const rate = band(CH8.tunnelRialPerM2, num(p, 'rmr', 45))
      return civil(area * rate, `${fa(area)} مترمربع تونل با RMR ${fa(num(p, 'rmr'))} × ${fa(rate)} ریال`, CH8.tunnelRef, w, [
        { label: 'کیفیت توده‌سنگ', basis: `RMR ${fa(num(p, 'rmr', 45))}: هرچه کمتر، نگهداری سنگین‌تر و نرخ بالاتر`, tone: 'info' },
        { label: 'حفاری و نگهداری تونل', basis: `${fa(num(p, 'lengthM'))} متر × ${fa(num(p, 'widthM'))} متر = ${fa(area)} مترمربع × ${fa(rate)} ریال`, usd: area * rate, ref: CH8.tunnelRef, tone: 'part' },
      ])
    }
    case 'building': {
      const use = str(p, 'use', 'misc'), m2 = num(p, 'm2'), b = CH8.buildings
      const pair = (x: [number, number]) => (x[0] + x[1]) / 2
      const rate = use === 'hall' ? lerp(b.hall.map((h) => h.landM2), b.hall.map((h) => h.rial), m2) : use === 'pool' ? b.pool.rial : use === 'turf' ? b.turf.rial
        : pair((b as unknown as Record<string, [number, number]>)[use] ?? b.misc)
      if (['clinic', 'healthHouse', 'hospital'].includes(use)) w.push('تجهیزات اداری و درمانی جدا محاسبه و افزوده شود.')
      if (['school', 'university'].includes(use)) w.push('محوطه‌سازی و تجهیزات آموزشی و اداری در این مبلغ نیست.')
      return civil(m2 * rate, `${fa(m2)} مترمربع × ${fa(rate)} ریال (میانهٔ بازهٔ راهنما)`, b.ref, w, [
        { label: 'ساختمان', basis: `${fa(m2)} مترمربع زیربنا × ${fa(rate)} ریال${use === 'hall' ? ' (بر پایهٔ مساحت زمین)' : ['misc', 'clinic', 'healthHouse', 'hospital', 'school', 'university'].includes(use) ? ' (میانهٔ کمینه و بیشینهٔ راهنما)' : ''}`, usd: m2 * rate, ref: b.ref, tone: 'part' },
      ])
    }
    case 'shed': {
      const r = CH8.shed[str(p, 'weight', 'light') === 'heavy' ? 'heavy' : 'light']
      const rate = (r[0] + r[1]) / 2
      return civil(num(p, 'm2') * rate, `${fa(num(p, 'm2'))} مترمربع سوله × ${fa(rate)} ریال (تمام‌شده)`, CH8.shed.ref, w, [
        { label: 'سوله', basis: `${fa(num(p, 'm2'))} مترمربع × ${fa(rate)} ریال (میانهٔ ${fa(r[0])} تا ${fa(r[1])} ریال؛ با فونداسیون و تأسیسات)`, usd: num(p, 'm2') * rate, ref: CH8.shed.ref, tone: 'part' },
      ])
    }
    case 'wellPad': {
      const pad = (CH8.wellPadRial[0] + CH8.wellPadRial[1]) / 2
      const road = num(p, 'accessM2') * (CH8.accessRoadRialPerM2[0] + CH8.accessRoadRialPerM2[1]) / 2
      w.push('عملیات خاکی جدا با فهرست بهای ۱۴۰۴ برآورد و افزوده شود.')
      return civil(pad + road, `محوطهٔ چاه ${fa(pad / 1e9)} میلیارد ریال + راه دسترسی ${fa(num(p, 'accessM2'))} مترمربع`, CH8.wellPadRef, w, [
        { label: 'محوطهٔ چاه اکتشافی', basis: `میانهٔ ${fa(CH8.wellPadRial[0] / 1e9)} تا ${fa(CH8.wellPadRial[1] / 1e9)} میلیارد ریال`, usd: pad, ref: CH8.wellPadRef, tone: 'part' },
        { label: 'راه دسترسی', basis: `${fa(num(p, 'accessM2'))} مترمربع × ${fa((CH8.accessRoadRialPerM2[0] + CH8.accessRoadRialPerM2[1]) / 2)} ریال`, usd: road, ref: CH8.wellPadRef, tone: 'part' },
      ])
    }
    case 'telecom': {
      const usd = num(p, 'lengthKm') * num(p, 'perKmUsd') + num(p, 'centerUsd')
      return { unitCost: usd, currency: 'USD', priceYear: inp.baseYear + 621, parts: { goods: 0.6, works: 0.3, em: 0.1, other: 0 }, method: `${fa(num(p, 'lengthKm'))} کیلومتر × ${fa(num(p, 'perKmUsd'))} دلار + مرکز کنترل ${fa(num(p, 'centerUsd'))} دلار (برآورد قابل تغییر)`, warnings: w,
        details: [
          { label: 'فیبر نوری، تجهیزات مسیر و نصب', basis: `${fa1(num(p, 'lengthKm'))} کیلومتر × ${fa(num(p, 'perKmUsd'))} دلار (فرض قابل تغییر، نه از راهنما)`, usd: num(p, 'lengthKm') * num(p, 'perKmUsd'), tone: 'part' },
          { label: 'مرکز کنترل و اسکادا', basis: 'سرور، نرم‌افزار، RTU و اتاق کنترل (فرض قابل تغییر)', usd: num(p, 'centerUsd'), tone: 'part' },
          { label: 'جمع', basis: '', usd, tone: 'sum' },
        ] }
    }
    case 'land': {
      const rial = num(p, 'm2') * num(p, 'rialPerM2')
      if (!rial) w.push('مساحت یا قیمت هر مترمربع خالی است.')
      return { unitCost: rial, currency: 'IRR', priceYear: inp.baseYear, parts: { goods: 0, works: 0, em: 0, other: 1 }, method: `${fa(num(p, 'm2'))} مترمربع × ${fa(num(p, 'rialPerM2'))} ریال (ورود کاربر)`, warnings: w,
        details: rial ? [{ label: 'تحصیل اراضی', basis: `${fa(num(p, 'm2'))} مترمربع × ${fa(num(p, 'rialPerM2'))} ریال؛ ${fa(num(p, 'm2') / 10_000)} هکتار`, usd: rial, tone: 'part' }] : undefined }
    }
    case 'custom': default: {
      const usd = num(p, 'usd') + (inp.fxRialPerUsd > 0 ? num(p, 'rial') / inp.fxRialPerUsd : 0)
      return { unitCost: usd, currency: 'USD', priceYear: inp.baseYear + 621, parts: { goods: 0.5, works: 0.5, em: 0, other: 0 }, method: 'مبلغ دستی کاربر', warnings: w }
    }
  }
  function civil(rial: number, method: string, ref: Ref, warnings: string[], lines: Detail[] = []) {
    const details: Detail[] = [
      ...lines,
      ...(inp.regionFactor !== 1 ? [{ label: 'ضریب منطقه‌ای', basis: `× ${inp.regionFactor} (سازمان برنامه و بودجه)`, usd: rial * (inp.regionFactor - 1), tone: 'part' as const }] : []),
      { label: 'جمع (ریال، قیمت ۱۴۰۴)', basis: `${fa(rial * inp.regionFactor / 1e9)} میلیارد ریال`, usd: rial * inp.regionFactor, ref, tone: 'sum' },
    ]
    return { unitCost: rial * inp.regionFactor, currency: 'IRR' as const, priceYear: CH8.edition.year, parts: { goods: 0.35, works: 0.6, em: 0.05, other: 0 }, method: `${method}${inp.regionFactor !== 1 ? ` × ضریب منطقه ${inp.regionFactor}` : ''}`, ref, warnings, details }
  }
}

/** price every component and bring it to the base year in USD */
export function priceAll(components: Component[], inp: MegaInputs): Priced[] {
  const baseG = inp.baseYear + 621
  return components.map((c) => {
    const r = price(c, inp)
    const count = Math.max(0, c.count || 0)
    let usd: number
    if (r.currency === 'IRR') {
      const esc = Math.pow(1 + inp.rialEscPct / 100, inp.baseYear - r.priceYear)
      usd = inp.fxRialPerUsd > 0 ? (r.unitCost * esc * count) / inp.fxRialPerUsd : 0
    } else {
      usd = r.unitCost * Math.pow(1 + inp.usdEscPct / 100, baseG - r.priceYear) * count
    }
    return { ...r, id: c.id, kind: c.kind, name: c.name || KIND[c.kind].label, group: KIND[c.kind].group, count, usd }
  })
}

// ===================================================================================================== totals
export interface MegaResult {
  items: Priced[]
  direct: number
  /** the part of `direct` that is already final (the detailed pipeline estimate) */
  fixedTotal: number
  byGroup: Record<Group, number>
  parts: Parts
  owner: number
  risk: RiskResult
  contingency: number
  /** escalation during construction (from the base year to the spend years) */
  buildEscalation: number
  spend: number[]
  total: number
  totalRial: number
}

/** a bell-shaped spend profile over the construction years */
export function spendProfile(years: number): number[] {
  const n = Math.max(1, Math.round(years))
  const w = Array.from({ length: n }, (_, i) => Math.sin(((i + 0.5) / n) * Math.PI))
  const s = w.reduce((a, b) => a + b, 0)
  return w.map((x) => x / s)
}

export function calculate(components: Component[], inp: MegaInputs, fixed: Priced[] = []): MegaResult {
  const priced = priceAll(components.filter((c) => c.kind !== 'pipelineDetailed'), inp)
  const items = [...fixed.map((x) => ({ ...x, final: true })), ...priced]
  const direct = items.reduce((a, x) => a + x.usd, 0)
  const guideDirect = priced.reduce((a, x) => a + x.usd, 0)
  const fixedTotal = direct - guideDirect
  const byGroup = { upstream: 0, process: 0, transport: 0, infra: 0, other: 0 } as Record<Group, number>
  const parts: Parts = { goods: 0, works: 0, em: 0, other: 0 }
  for (const x of items) {
    byGroup[x.group] += x.usd
    for (const k of ['goods', 'works', 'em', 'other'] as const) parts[k] += x.usd * x.parts[k]
  }
  const owner = guideDirect * (inp.ownerPct / 100)
  const risk = simulateRisk({
    sections: priced.filter((x) => x.usd > 0).map((x) => ({ key: (SPREAD_KEY[x.kind] ?? x.kind) as EstSectionResult['key'], label: x.name, chartLabel: x.name, totalUsd: x.usd })),
    indirectShare: inp.ownerPct / 100, risks: inp.schedule?.risks ?? defaultRisks(components, fixed.length > 0), maturity: inp.maturity, confidence: inp.confidence,
  })
  const contingency = risk.contingency
  const spend = spendProfile(inp.buildYears)
  const base = guideDirect + owner + contingency
  const r = inp.usdEscPct / 100
  const buildEscalation = inp.escalateBuild ? base * spend.reduce((a, w, i) => a + w * (Math.pow(1 + r, i + 0.5) - 1), 0) : 0
  const total = base + buildEscalation + fixedTotal
  return { items, direct, fixedTotal, byGroup, parts, owner, risk, contingency, buildEscalation, spend, total, totalRial: total * inp.fxRialPerUsd }
}
/** the risk simulator's spread of each kind (its own table knows pipelines, compressors and telecom) */
const SPREAD_KEY: Partial<Record<Kind, string>> = {
  pipelineOnshore: 'onshore', flowline: 'onshore', pipelineOffshore: 'offshore', compressorStation: 'compressor', pumpStation: 'compressor', telecom: 'telecom',
}

/** a new component with its defaults */
export function newComponent(kind: Kind, name?: string): Component {
  return { id: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, kind, name: name ?? KIND[kind].label, count: 1, p: { ...KIND[kind].defaults } }
}
