/**
 * Digital forms of the execution module, derived from the attached QC workbooks (QC_FORM_2.xlsx / QC_FORM_welding.xlsx).
 * Every form is data: header fields, line columns, the counters printed at the bottom of the paper form (today / until now) and who signs.
 * A form can be switched on or off per project; fields that exist on paper but are not built are listed in `notBuilt` (shown in the coverage matrix).
 */
export type FieldKind = 'text' | 'num' | 'select' | 'date' | 'time' | 'km'
export interface Opt { value: string; label: string }
export interface FieldDef { key: string; label: string; en?: string; kind: FieldKind; options?: Opt[]; req?: boolean; unit?: string; wide?: boolean; hint?: string }
/** A counter of the paper form: «تا امروز / امروز / جمع» computed from the lines. `groupBy` splits it (e.g. per wall thickness). */
export interface MetricDef { key: string; label: string; unit: string; op: 'count' | 'sum'; fields?: string[]; groupBy?: string; where?: { field: string; eq: string } }
export type FormGroup = 'pipeline' | 'weld' | 'rt' | 'coating' | 'ground' | 'qc'
export type Signer = 'contractor' | 'supervision' | 'rt_contractor' | 'consultant' | 'site_head' | 'project_control' | 'employer'
export interface FormDef {
  key: string; title: string; en: string; group: FormGroup; kind: 'daily' | 'record'; sheet: string
  header: FieldDef[]; columns: FieldDef[]; metrics: MetricDef[]; resources?: boolean; signers: Signer[]
  /** the line table is optional (a record is one set of header fields) */
  noLines?: boolean
  notBuilt?: string[]
  /** a short hint shown above the table */
  hint?: string
}

export const SIGNER_LABEL_FA: Record<Signer, string> = { contractor: 'نماینده پیمانکار', supervision: 'نماینده دستگاه نظارت', rt_contractor: 'نماینده پیمانکار رادیوگرافی', consultant: 'مشاور', site_head: 'سرپرست کارگاه پیمانکار', project_control: 'کنترل پروژه پیمانکار', employer: 'نمایندهٔ کارفرما' }
export const FORM_GROUP_LABEL_FA: Record<FormGroup, string> = { pipeline: 'عملیات خط لوله (ریسه، خمکاری، فیت‌آپ)', weld: 'جوشکاری و تعمیر', rt: 'رادیوگرافی', coating: 'پوشش و بازرسی', ground: 'عملیات خاکی و حفاظت', qc: 'سوابق صلاحیت و کیفیت' }

const accRej: Opt[] = [{ value: 'acc', label: 'پذیرفته' }, { value: 'rej', label: 'مردود' }]
const yesNo: Opt[] = [{ value: 'yes', label: 'بله' }, { value: 'no', label: 'خیر' }]
const f = (key: string, label: string, kind: FieldKind = 'text', extra: Partial<FieldDef> = {}): FieldDef => ({ key, label, kind, ...extra })
const sec = f('sec', 'شماره سکشن (Sec)'), weldNo = f('weldNo', 'شماره سرجوش (Weld No.)', 'text', { req: true, hint: 'مثلاً W45' }), pipeNo = f('pipeNo', 'شماره لوله (Pipe No.)', 'text', { hint: 'مثلاً P1102' }), remark = f('remark', 'ملاحظات', 'text', { wide: true })
const eqOpts: Opt[] = [{ value: 'ok', label: 'موجود و کالیبره' }, { value: 'uncal', label: 'موجود، کالیبره نیست' }, { value: 'na', label: 'موجود نیست' }]
const weather: FieldDef = f('weather', 'وضعیت جوی', 'select', { options: [{ value: 'sunny', label: 'آفتابی' }, { value: 'cloudy', label: 'ابری' }, { value: 'rainy', label: 'بارانی' }, { value: 'snowy', label: 'برفی' }, { value: 'stormy', label: 'طوفانی (باد و خاک)' }] })
const pipeSpec = f('pipeSpec', 'مشخصات لوله (Pipe / Grade / Code)', 'text', { hint: 'مثلاً 30" API 5L X60 API 1104', wide: true })
const wps = f('wpsNo', 'شماره WPS')
const size = f('sizeIn', 'قطر (in)', 'num', { unit: 'in' })
const okBad: Opt[] = [{ value: 'ok', label: 'مناسب' }, { value: 'bad', label: 'نامناسب' }]
const okRej: Opt[] = [{ value: 'ok', label: 'تأیید' }, { value: 'rej', label: 'مردود' }]
const hasNo: Opt[] = [{ value: 'has', label: 'دارد' }, { value: 'none', label: 'ندارد' }]
const FJ_WEATHER: Opt[] = [{ value: 'ok', label: 'مناسب' }, { value: 'rainy', label: 'بارانی' }, { value: 'stormy', label: 'طوفانی (باد و خاک)' }]
const FJ_SAND: Opt[] = [{ value: 'ok', label: 'تأیید' }, { value: 'soil', label: 'خاک زیاد' }, { value: 'wet', label: 'مرطوب' }, { value: 'greasy', label: 'آلوده به چربی' }]
/** the four clock positions the field-joint coating is measured at (four points at each) */
export const FJ_CLOCKS = [3, 6, 9, 12] as const


export const FORMS: FormDef[] = [
  { key: 'pipe_entry', title: 'صورتجلسه ورود لوله‌های ۳۰ اینچ به کارگاه', en: 'Pipe delivery record', group: 'pipeline', kind: 'daily', sheet: 'Pipe inter', signers: ['supervision', 'contractor'],
    header: [f('loadType', 'نوع بارگیری', 'text', { hint: 'زمینی' }), f('origin', 'مبداء بارگیری', 'text', { wide: true }), f('depot', 'محل دپو / انبار تخلیه', 'text', { hint: 'مثلاً دپوی کیلومتر ۴۰ — در انتخاب لوله برای ریسه فیلتر می‌شود' }), f('thkSet', 'ضخامت‌های جدول جمع‌بندی (in)', 'text', { hint: '0.406, 0.438, 0.688, 0.750' })],
    columns: [f('wayBill', 'شماره WAY BILL'), pipeNo, f('lengthM', 'طول بارنامه (m)', 'num', { req: true, unit: 'm' }), f('thkIn', 'ضخامت (in)', 'num', { req: true, unit: 'in' }), size, f('billNo', 'شماره بارنامه'), f('truckNo', 'شماره کامیون'), f('loadDate', 'تاریخ بارگیری', 'date'), f('unloadDate', 'تاریخ تخلیه', 'date'), f('status', 'وضعیت')],
    metrics: [{ key: 'joints', label: 'تعداد شاخه', unit: 'شاخه', op: 'count', groupBy: 'thkIn' }, { key: 'length', label: 'متراژ لوله', unit: 'm', op: 'sum', fields: ['lengthM'], groupBy: 'thkIn' }] },
  { key: 'pipe_permit', title: 'فرم مجوز خروج لوله‌های فولادی پوشش سه‌لایه پلی‌اتیلن', en: 'Pipe factory release permit', group: 'pipeline', kind: 'daily', sheet: 'Pipe release', signers: ['supervision', 'contractor'],
    hint: 'برگ مجوز خروج کارخانهٔ سازنده؛ هر گزارش یک برگ (یک کامیون) است و با صورتجلسهٔ ورود لوله تطبیق داده می‌شود.',
    header: [f('supplier', 'تولیدکننده (نام شرکت)', 'text', { wide: true }), f('docNo', 'شماره سند'), f('docDate', 'تاریخ سند', 'date'), f('buyer', 'خریدار'), f('billNo', 'شماره بارنامه'), f('thkIn', 'ضخامت (in)', 'num'), f('sizeIn', 'سایز لوله (in)', 'num'), f('receiver', 'تحویل‌گیرندهٔ لوله‌ها (نام)'), f('truck', 'وسیله نقلیه شماره'), f('driver', 'به رانندگی'), f('exitDate', 'تاریخ خروج', 'date'), f('carrier', 'شرکت حمل و نقل')],
    columns: [f('goods', 'مشخصات کالا', 'text', { hint: 'PIPE COATED 30" 3 LAY PE' }), pipeNo, f('lengthM', 'متراژ شاخه (m)', 'num', { unit: 'm' }), f('checked', 'تأیید تحویل', 'select', { options: [{ value: 'yes', label: '✓' }] })],
    metrics: [{ key: 'joints', label: 'تعداد شاخه', unit: 'شاخه', op: 'count' }, { key: 'length', label: 'متراژ', unit: 'm', op: 'sum', fields: ['lengthM'] }] },
  { key: 'string', title: 'گزارش روزانه عملیات ریسه', en: 'Stringing daily report', group: 'pipeline', kind: 'daily', sheet: 'string', signers: ['supervision', 'contractor'],
    header: [f('thkSet', 'ضخامت‌های جدول جمع‌بندی (in)', 'text', { hint: '0.406, 0.438, 0.688, 0.750' })],
    columns: [f('pipeNo', 'شماره لوله', 'text', { req: true, hint: 'از لوله‌های واردشده به کارگاه انتخاب کنید' }), f('lengthM', 'طول لوله', 'num', { req: true, unit: 'm' }), f('thkIn', 'ضخامت', 'num', { req: true, unit: 'in' }), f('origin', 'وضعیت', 'select', { options: [{ value: 'factory', label: 'حمل از کارخانه' }, { value: 'depot', label: 'حمل از دپو' }] }), f('km', 'محل ریسه (کیلومتر)', 'km')],
    metrics: [{ key: 'joints', label: 'تعداد شاخه', unit: 'شاخه', op: 'count', groupBy: 'thkIn' }, { key: 'length', label: 'متراژ', unit: 'm', op: 'sum', fields: ['lengthM'], groupBy: 'thkIn' }] },
  { key: 'bend', title: 'گزارش روزانه خمکاری', en: 'Bending daily report', group: 'pipeline', kind: 'daily', sheet: 'bend', signers: ['contractor', 'supervision'],
    header: [f('machine', 'BEND MACHINE MODEL')],
    columns: [f('km', 'LOCATION Km', 'km'), pipeNo, f('diaIn', 'DIA (in)', 'num', { unit: 'in' }), f('lengthM', 'LENGTH (m)', 'num', { unit: 'm' }), f('wtMm', 'W.T (mm)', 'num', { unit: 'mm' }), f('dirLR', 'Bend DIRECT. Left/Right', 'text', { hint: 'مثلاً IPR 8°' }), f('dirSO', 'Bend DIRECT. Sag/Over', 'text', { hint: 'مثلاً SB 6°' }), f('ovalPct', 'OVALITY %', 'num'), f('ovalMm', 'OVALITY mm', 'num'), f('result', 'BEND RESULT', 'select', { options: [{ value: 'acc', label: 'ACC.' }, { value: 'rej', label: 'REJ.' }], req: true })],
    metrics: [{ key: 'bends', label: 'تعداد خم', unit: 'عدد', op: 'count' }, { key: 'accepted', label: 'خم پذیرفته', unit: 'عدد', op: 'count', where: { field: 'result', eq: 'acc' } }] },
  { key: 'fitup', title: 'گزارش روزانه فیت‌آپ', en: 'DAILY FIT UP REPORT', group: 'pipeline', kind: 'daily', sheet: 'Fit up', signers: ['contractor', 'consultant'],
    hint: 'طول لوله زیر ستون ضخامت همان لوله جمع می‌شود (A تا D).',
    header: [wps, pipeSpec, f('thkSet', 'ضخامت‌های ستون‌های A تا D (in)', 'text', { hint: '0.406, 0.438, 0.688, 0.750' })],
    columns: [f('sec', 'Sec No.'), f('jointNo', 'Joint No.', 'text', { req: true, hint: 'خودکار از سرجوش‌گذاری روی خط — مثلاً W45' }), f('pipeNo2', 'لولهٔ قبل (Pipe No.)', 'text', { hint: 'از لوله‌های ریسه‌شده انتخاب کنید' }), f('pipeNo', 'لولهٔ بعد (PIPE No.)', 'text', { hint: 'از لوله‌های ریسه‌شده انتخاب کنید' }), f('lengthM', 'Length (m)', 'num', { unit: 'm' }), f('thkIn', 'Thickness (in)', 'num'), f('sizeIn', 'SIZE (inch)', 'num', { unit: 'in' }), f('bendDeg', 'BEND (DEGREE)', 'text', { hint: 'مثلاً OB 1.5°' }), f('result', 'RESULT', 'select', { options: [{ value: 'acc', label: 'ACC' }, { value: 'rej', label: 'REJ' }], req: true }), f('remark', 'REMARK', 'text', { wide: true })],
    metrics: [{ key: 'len', label: 'Total length', unit: 'm', op: 'sum', fields: ['lengthM'], groupBy: 'thkIn' }, { key: 'joints', label: 'Total number of joints', unit: 'joint', op: 'count', groupBy: 'thkIn' }] },
  { key: 'welding', title: 'گزارش روزانه جوشکاری', en: 'DAILY WELDING REPORT', group: 'weld', kind: 'daily', sheet: 'welding', signers: ['consultant', 'contractor'],
    hint: 'هر سرجوش دو سطر مهر جوشکار دارد: L (سمت چپ لوله) و R (سمت راست لوله). طول لوله زیر ستون ضخامت همان لوله جمع می‌شود.',
    header: [wps, pipeSpec, f('thkSet', 'ضخامت‌های ستون‌های A تا D (in)', 'text', { hint: '0.406, 0.438, 0.688, 0.750' })],
    columns: [f('sec', 'Sec No.'), f('weldNo', 'WELD No.', 'text', { req: true }), f('pipeNo', 'PIPE No.'), f('km', 'کیلومتر سرجوش', 'num', { unit: 'km' }), f('lengthM', 'Length (m)', 'num', { unit: 'm' }), f('thkIn', 'Thickness (in)', 'num'), f('sizeIn', 'SIZE (inch)', 'num', { unit: 'in' }), f('bendDeg', 'BEND (DEGREE)', 'num'),
      f('stampRootC', 'L · Root (چپ)'), f('stampHotC', 'L · Hot (چپ)'), f('stampFillC', 'L · Fill (چپ)'), f('stampCapC', 'L · CAP (چپ)'), f('stampRoot', 'R · Root (راست)'), f('stampHot', 'R · Hot (راست)'), f('stampFill', 'R · Fill (راست)'), f('stampCap', 'R · CAP (راست)'),
      f('vt', 'VT Result', 'select', { options: [{ value: 'acc', label: 'ACC' }, { value: 'rej', label: 'REJ' }] }), f('remark', 'REMARK', 'text', { wide: true })],
    metrics: [{ key: 'len', label: 'Total length', unit: 'm', op: 'sum', fields: ['lengthM'], groupBy: 'thkIn' }, { key: 'joints', label: 'Total number of joints', unit: 'joint', op: 'count', groupBy: 'thkIn' }, { key: 'vtAcc', label: 'VT پذیرفته', unit: 'سرجوش', op: 'count', where: { field: 'vt', eq: 'acc' } }] },
  { key: 'weld_repair', title: 'گزارش روزانه عملیات تعمیرات جوش', en: 'Daily Weld Repair Report', group: 'weld', kind: 'daily', sheet: 'Rep rep', signers: ['contractor', 'supervision'], resources: true,
    header: [],
    columns: [f('sec', 'Sec.'), f('weldNo', 'Weld no.', 'text', { req: true }), f('stamp', 'STAMP No.'), f('defectType', 'Defect Type', 'text', { hint: 'RP (H.B)' }), f('defectLoc', 'Location of Defect', 'text', { hint: 'Cm: (119 - 125)' }), f('repairDone', 'Repair Status', 'select', { options: [{ value: 'notdone', label: 'Not Done' }, { value: 'done', label: 'Done' }] }), f('vtCheck', 'VT CHEEK', 'select', { options: [{ value: 'acc', label: 'ACC' }, { value: 'rej', label: 'REJ' }] }), f('rtReportNo', 'RT Report No.'), f('rtReqNo', 'RT Request No.')],
    metrics: [{ key: 'repairs', label: 'تعداد تعمیر', unit: 'سرجوش', op: 'count' }, { key: 'done', label: 'تعمیرشده', unit: 'سرجوش', op: 'count', where: { field: 'repairDone', eq: 'done' } }] },
  { key: 'tie_in', title: 'گزارش روزانه عملیات TIE- IN & CONNECTION', en: 'Daily Tie-in & Connection Report', group: 'weld', kind: 'daily', sheet: 'CONE REP', signers: ['supervision', 'contractor'], resources: true,
    header: [f('km', 'کیلومتر', 'km'), f('workPlace', 'محل کار', 'text', { hint: 'Sec: 39' }), f('workType', 'نوع کار و متراژ', 'text', { hint: 'TIE IN-CONNECTION' }), pipeSpec, f('weldersCount', 'تعداد جوشکاران', 'num'), f('routeN', 'سمت مسیر (تعداد)', 'num'), f('canalN', 'سمت کانال (تعداد)', 'num'), f('wid1', 'WELDERS ID — ROOT & HOT 0-180'), f('wid2', 'ROOT & HOT 180-0'), f('wid3', 'FILLING & CAP 0-180'), f('wid4', 'FILLING & CAP 180-0'), f('tieSecFrom', 'TIE IN از سکشن'), f('tieSecTo', 'تا سکشن')],
    columns: [f('sec', 'SEC'), f('weldNo', 'WELD NO.', 'text', { req: true }), f('pipeNo', 'PIPE NO.'), f('lengthM', 'LENGTH', 'num', { unit: 'm' }), f('thkIn', 'THK', 'num'), f('bendDeg', 'BEND', 'num'), f('cutM', 'L (برش‌شده) برای کروکی', 'num')],
    metrics: [{ key: 'welds', label: 'تعداد سرجوش', unit: 'سرجوش', op: 'count', groupBy: 'thkIn' }, { key: 'length', label: 'متراژ', unit: 'm', op: 'sum', fields: ['lengthM'], groupBy: 'thkIn' }],
    hint: 'کروکی پایین فرم از سه ردیف اول جدول ساخته می‌شود.' },
  { key: 'rt_request', title: 'درخواست رادیوگرافی کامل', en: 'Radiography Request - Full', group: 'rt', kind: 'daily', sheet: 'Req full', signers: ['contractor', 'consultant'],
    header: [pipeSpec, f('reqNo', 'REQ NO:')],
    columns: [f('sec', 'sec'), f('weldNo', 'WELD NO', 'text', { req: true }), f('thkIn', 'THK (inch)', 'num'), f('odIn', 'DIA/OD (INCH)', 'num'), f('stampRootC', 'L · Root'), f('stampHotC', 'L · Hot'), f('stampFillC', 'L · Fill'), f('stampCapC', 'L · CAP'), f('stampRoot', 'R · Root'), f('stampHot', 'R · Hot'), f('stampFill', 'R · Fill'), f('stampCap', 'R · CAP'), f('remark', 'Remark', 'text', { wide: true })],
    metrics: [{ key: 'welds', label: 'سرجوش درخواستی', unit: 'سرجوش', op: 'count' }] },
  { key: 'rt_request_rp', title: 'درخواست رادیوگرافی تعمیری (RP / RS / RT)', en: 'Radiography Request - Repair (RP / RS / RT)', group: 'rt', kind: 'daily', sheet: 'Req rp.rs.rt', signers: ['consultant', 'contractor'],
    hint: 'رادیوگرافی دوباره فقط از سگمنت تعمیرشدهٔ سرجوش گرفته می‌شود.',
    header: [pipeSpec, f('reqNo', 'REQ NO:')],
    columns: [sec, weldNo, f('thkIn', 'ضخامت (in)', 'num'), f('odIn', 'قطر (in)', 'num'), f('repKind', 'نوع درخواست', 'select', { options: [{ value: 'RP', label: 'RP' }, { value: 'RS', label: 'RS' }, { value: 'RT', label: 'RT' }] }), f('stNo', 'مهر جوشکار تعمیر (St No.)'), f('segment', 'سگمنت تعمیرشده (cm)', 'text', { hint: '119 - 125' }), remark],
    metrics: [{ key: 'welds', label: 'سرجوش درخواستی', unit: 'سرجوش', op: 'count' }] },
  { key: 'rt_report', title: 'گزارش رادیوگرافی', en: 'Radiography Report', hint: 'ردیف‌ها از تفسیر فیلم در ماژول کیفیت (تأیید نهایی بازرس NDT) نوشته می‌شوند.', group: 'rt', kind: 'daily', sheet: 'rep rt.', signers: ['supervision', 'contractor', 'rt_contractor'],
    header: [f('rtContractor', 'پیمانکار رادیوگرافی'), f('code', 'کد / استاندارد'), f('source', 'نوع منبع', 'select', { options: [{ value: 'x', label: 'X-Ray' }, { value: 'gamma', label: 'Gamma-Ray' }] }), f('iqi', 'IQI'), f('sensitivity', 'حساسیت'), f('focal', 'Focal Spot'), f('strength', 'قدرت منبع'), f('isotope', 'ایزوتوپ'), f('film', 'نوع فیلم'), f('technique', 'روش', 'select', { options: [{ value: 'SWSI', label: 'SWSI' }, { value: 'DWSI', label: 'DWSI' }, { value: 'DWDI', label: 'DWDI' }] }), f('groove', 'نوع شیار (Groove)'), f('sfd', 'SFD/FFD'), f('exposure', 'زمان تابش'), f('ug', 'Ug (mm)', 'num'), f('process', 'فرایند جوشکاری')],
    columns: [f('rtReqNo', 'شماره درخواست RT'), sec, weldNo, f('odIn', 'OD (in)', 'num'), f('thkIn', 'ضخامت (in)', 'num'), f('result', 'نتیجه', 'select', { options: [{ value: 'acc', label: 'پذیرفته (Acc.)' }, { value: 'rep', label: 'تعمیر (Rep.)' }], req: true }), f('repairKind', 'نوع تعمیر', 'select', { options: [{ value: 'RS', label: 'RS' }, { value: 'RT', label: 'RT' }, { value: 'CO', label: 'CO' }, { value: 'RC', label: 'RC' }] }), f('defect', 'نوع و محل عیب (CR/PO/BT/IC…)')],
    metrics: [{ key: 'films', label: 'سرجوش رادیوگرافی‌شده', unit: 'سرجوش', op: 'count' }, { key: 'accepted', label: 'پذیرفته', unit: 'سرجوش', op: 'count', where: { field: 'result', eq: 'acc' } }, { key: 'repair', label: 'نیازمند تعمیر', unit: 'سرجوش', op: 'count', where: { field: 'result', eq: 'rep' } }] },
  { key: 'coating_line', title: 'گزارش پوشش خط لوله', en: 'Pipeline coating report', group: 'coating', kind: 'daily', sheet: 'Coating.', signers: ['consultant', 'contractor'],
    header: [f('approvedBy', 'تأییدکننده (Approved by)')],
    columns: [sec, f('jointNo', 'شماره اتصال', 'text', { req: true }), f('brand', 'مارک پوشش'), f('blast', 'سندبلاست سطح', 'select', { options: accRej }), f('vt', 'کنترل چشمی (VT)', 'select', { options: accRej }), f('lengthM', 'متراژ عایق‌کاری‌شده (m)', 'num', { unit: 'm' })],
    metrics: [{ key: 'joints', label: 'سرجوش عایق‌کاری‌شده', unit: 'سرجوش', op: 'count' }, { key: 'length', label: 'متراژ عایق‌کاری‌شده', unit: 'm', op: 'sum', fields: ['lengthM'] }] },
  { key: 'coating_daily', title: 'گزارش روزانه پوشش (ITP)', en: 'Coating daily report', group: 'coating', kind: 'daily', sheet: 'Coating', signers: ['consultant', 'contractor'],
    header: [f('spec', 'مرجع مشخصات'), f('ambientC', 'دمای محیط (°C)', 'num'), f('pipeC', 'دمای لوله (°C)', 'num'), f('humidity', 'رطوبت نسبی (٪)', 'num'), f('sandCond', 'وضعیت شن سندبلاست', 'select', { options: [{ value: 'ok', label: 'مناسب' }, { value: 'soil', label: 'خاک زیاد' }, { value: 'wet', label: 'مرطوب' }, { value: 'grain', label: 'دانه‌بندی نامناسب' }] }), f('airPressure', 'فشار هوا (psi)', 'num'), f('cleanliness', 'درجه تمیزی', 'select', { options: [{ value: 'sa25', label: 'SA 2½' }, { value: 'other', label: 'سایر / مردود' }] }), f('roughness', 'زبری سطح (µm)', 'num'), f('insulationType', 'نوع عایق')],
    columns: [sec, f('jointNo', 'شماره اتصال', 'text', { req: true }), f('coatType', 'نوع / جنس پوشش'), f('batchNo', 'شماره بچ'), f('prodDate', 'تاریخ تولید', 'date'), f('primerA', 'پرایمر A'), f('primerB', 'پرایمر B'), f('primerPct', 'درصد حجمی پرایمر', 'num'), f('lengthM', 'متراژ (m)', 'num', { unit: 'm' })],
    metrics: [{ key: 'joints', label: 'تعداد', unit: 'سرجوش', op: 'count' }, { key: 'length', label: 'متراژ', unit: 'm', op: 'sum', fields: ['lengthM'] }] },
  { key: 'fj_coating', title: 'گزارش روزانه عملیات اعمال پوشش سرجوش', en: 'Daily Field-Joint Coating Report', group: 'coating', kind: 'daily', sheet: 'Coating1', signers: ['supervision', 'contractor'],
    hint: 'هر ردیف یک برگ یک سرجوش است (مثل فرم کاغذی): شرایط محیطی، آماده‌سازی سطح، مشخصات غلاف و پرایمر و ضخامت‌سنجی در ساعت ۳، ۶، ۹ و ۱۲.',
    header: [f('contractNo', 'Contract No.'), f('formNo', 'Form No.')],
    columns: [weldNo, sec, f('time', 'ساعت', 'time'),
      f('humidity', 'رطوبت نسبی (٪)', 'num'), f('ambientC', 'دمای محیط (°C)', 'num'), f('dewC', 'نقطهٔ شبنم (°C)', 'num'), f('pipeC', 'دمای سطح لوله (°C)', 'num'),
      f('weather', 'وضعیت جوی', 'select', { options: FJ_WEATHER }),
      f('sandCond', 'وضعیت شن سندبلاست', 'select', { options: FJ_SAND }), f('grading', 'دانه‌بندی', 'select', { options: okBad }),
      f('airPressure', 'فشار هوای سندبلاست', 'num'), f('airMoist', 'رطوبت همراه هوا', 'select', { options: hasNo }), f('airOil', 'روغن همراه هوا', 'select', { options: hasNo }), f('airOk', 'وضعیت هوای سندبلاست', 'select', { options: okBad }),
      f('cleanliness', 'درجهٔ تمیزی سطح SA 2½', 'select', { options: [{ value: 'ok', label: 'تأیید' }, { value: 'rej', label: 'مردود' }, { value: 'redo', label: 'آماده‌سازی مجدد' }] }),
      f('rough1', 'زبری سطح (۱) µm', 'num'), f('rough2', 'زبری (۲)', 'num'), f('rough3', 'زبری (۳)', 'num'), f('rough4', 'زبری (۴)', 'num'), f('roughOk', 'نتیجهٔ زبری (حداقل ۶۵ µm)', 'select', { options: okRej }),
      f('cutback', 'زبری لوله در محل CUT BACK', 'select', { options: okRej }), f('contam', 'آلودگی سطح (نمک، روغن، گرد و خاک)', 'select', { options: hasNo }),
      f('maker', 'غلاف — شرکت و کشور سازنده'), f('sleeveType', 'غلاف — نوع عایق سرجوش'), f('prodNo', 'غلاف — شمارهٔ تولید'), f('prodDate', 'غلاف — تاریخ تولید'),
      f('primerType', 'پرایمر — نوع و کد'), f('baseNo', 'Base-A شمارهٔ تولید'), f('baseDate', 'Base-A تاریخ تولید'), f('baseMix', 'Base-A نسبت ترکیب'), f('cureNo', 'Cure-B شمارهٔ تولید'), f('cureDate', 'Cure-B تاریخ تولید'), f('cureMix', 'Cure-B نسبت ترکیب'),
      ...FJ_CLOCKS.flatMap((h) => [1, 2, 3, 4].map((n) => f(`t${h}_${n}`, `ضخامت ساعت ${h} — نقطهٔ ${n} (µm)`, 'num'))),
      f('result', 'نتیجه', 'select', { options: accRej }), remark],
    metrics: [{ key: 'joints', label: 'سرجوش پوشش‌داده‌شده', unit: 'سرجوش', op: 'count' }, { key: 'accepted', label: 'پذیرفته', unit: 'سرجوش', op: 'count', where: { field: 'result', eq: 'acc' } }] },
  { key: 'bond_test', title: 'گزارش عملیات تست پوشش سرجوش', en: 'Field-joint coating test report', group: 'coating', kind: 'daily', sheet: 'new bond test / bond test', signers: ['supervision', 'contractor'],
    hint: 'هر ردیف یک برگ آزمون یک سرجوش است (مثل فرم کاغذی).',
    header: [f('formNo', 'Form No.', 'text', { hint: 'BO - 054' }), f('contractNo', 'Contract No.'), weather],
    columns: [f('weldNo', 'شماره سرجوش', 'text', { req: true }), f('sec', 'شماره سکشن'), f('testTime', 'ساعت', 'time'),
      f('adhPipe', 'چسبندگی به سطح لوله (kg/cm²)', 'num'), f('adhPipeOk', 'نتیجه (سطح لوله)', 'select', { options: [{ value: 'ok', label: 'تأیید' }, { value: 'rej', label: 'مردود' }] }), f('adhMain', 'چسبندگی به پوشش اصلی (kg/cm²)', 'num'), f('adhMainOk', 'نتیجه (پوشش اصلی)', 'select', { options: [{ value: 'ok', label: 'تأیید' }, { value: 'rej', label: 'مردود' }] }),
      f('sepType', 'نوع جدایش', 'select', { options: [{ value: 'pe_adhesive', label: 'جدایش لایه پلی‌اتیلن از چسب' }, { value: 'epoxy', label: 'جدایش لایه پلی‌اتیلن و چسب از لایه اپوکس' }, { value: 'full', label: 'جدایش کامل پوشش از سطح لوله' }] }),
      f('defects', 'شرایط ظاهری — عیوب مشاهده‌شده', 'select', { options: [{ value: 'none', label: 'بدون عیب' }, { value: 'air', label: 'وجود هوا زیر پوشش' }, { value: 'wrinkle', label: 'چروک' }, { value: 'crack', label: 'ترک' }, { value: 'burn', label: 'سوختگی' }, { value: 'edge', label: 'عدم خروج چسب از لبه‌های نوار' }, { value: 'hole', label: 'منفذ' }] }),
      f('patch', 'چسبندگی پچ سرجوش (Closure Patch)', 'select', { options: [{ value: 'ok', label: 'مناسب' }, { value: 'bad', label: 'نامناسب' }] }), f('overlap', 'همپوشانی (Over Lap) مناسب روی پوشش اصلی لوله', 'select', { options: [{ value: 'yes', label: 'دارد' }, { value: 'no', label: 'ندارد' }] }), f('appearance', 'نتیجه شرایط ظاهری', 'select', { options: [{ value: 'ok', label: 'تأیید' }, { value: 'rej', label: 'عدم تأیید' }] }),
      f('holVolt', 'ولتاژ آزمایش منفذیابی', 'select', { options: [{ value: 'ok', label: 'تأیید' }, { value: 'rej', label: 'عدم تأیید' }] }), f('holCount', 'تعداد منافذ', 'num'), f('holAction', 'وضعیت منفذیابی', 'select', { options: [{ value: 'repair', label: 'تعمیر' }, { value: 'defect', label: 'منافذ' }, { value: 'final', label: 'تأیید نهایی' }] }),
      f('eqPsy', 'رطوبت‌سنج (Psychrometer)', 'select', { options: eqOpts }), f('eqPyro', 'دماسنج (Pyrometer)', 'select', { options: eqOpts }), f('eqRough', 'زبری‌سنج سطح', 'select', { options: eqOpts }), f('eqHol', 'منفذیاب (Holiday Detector)', 'select', { options: eqOpts }), f('eqThk', 'ضخامت‌سنج پوشش', 'select', { options: eqOpts }), f('eqPeel', 'دستگاه آزمایش چسبندگی (Peel Test)', 'select', { options: eqOpts }),
      f('result', 'نتیجه نهایی برگ', 'select', { options: accRej, req: true }), remark],
    metrics: [{ key: 'tests', label: 'آزمایش انجام‌شده', unit: 'مورد', op: 'count' }, { key: 'accepted', label: 'پذیرفته', unit: 'مورد', op: 'count', where: { field: 'result', eq: 'acc' } }] },
  // the earthworks before the pipe: route preparation by cross sections and ground type (GSI 1–8), trench by L × W × D
  { key: 'route', title: 'گزارش روزانه عملیات مسیرسازی', en: 'Right-of-way grading daily report', group: 'ground', kind: 'daily', sheet: 'route', signers: ['contractor', 'supervision'],
    hint: 'برای هر بازه، ابتدا و انتها، حجم (محاسبه‌شده از نیم‌رخ‌ها در اکسل یا نرم‌افزار تخصصی) و نوع زمین بر پایهٔ GSI از ۱ تا ۸.',
    header: [f('contractNo', 'Contract NO.')],
    columns: [f('kmFrom', 'از کیلومتر', 'km', { req: true }), f('kmTo', 'تا کیلومتر', 'km', { req: true }), f('lengthM', 'طول (m)', 'num', { unit: 'm' }), f('volM3', 'حجم (m³)', 'num', { unit: 'm³', req: true }),
      f('gsi', 'نوع زمین (GSI)', 'select', { req: true, options: [1, 2, 3, 4, 5, 6, 7, 8].map((g) => ({ value: String(g), label: `نوع ${g}` })) }), f('remark', 'توضیحات', 'text', { wide: true })],
    metrics: [{ key: 'vol', label: 'حجم مسیرسازی', unit: 'm³', op: 'sum', fields: ['volM3'], groupBy: 'gsi' }, { key: 'length', label: 'طول مسیر ساخته‌شده', unit: 'm', op: 'sum', fields: ['lengthM'] }] },
  { key: 'trench', title: 'گزارش روزانه عملیات حفاری کانال', en: 'Trench excavation daily report', group: 'ground', kind: 'daily', sheet: 'trench', signers: ['contractor', 'supervision'],
    hint: 'مقطع کانال ذوزنقه‌ای: سطح مقطع = (عرض کف + عرض دهانه) ÷ ۲ × عمق؛ حجم = سطح مقطع × طول؛ با درصد زمین سنگی به حفاری در خاک نرم و در زمین سنگی تقسیم می‌شود.',
    header: [f('contractNo', 'Contract NO.')],
    columns: [f('sec', 'Sec.No.'), f('kmFrom', 'از کیلومتر', 'km', { req: true }), f('kmTo', 'تا کیلومتر', 'km', { req: true }), f('lengthM', 'طول (m)', 'num', { unit: 'm' }), f('bottomM', 'عرض کف (m)', 'num', { unit: 'm', req: true }), f('topM', 'عرض دهانه (m)', 'num', { unit: 'm', req: true }), f('depthM', 'ارتفاع / عمق (m)', 'num', { unit: 'm', req: true }), f('areaM2', 'سطح مقطع (m²)', 'num', { unit: 'm²' }),
      f('volM3', 'حجم (m³)', 'num', { unit: 'm³' }), f('rockPct', 'درصد زمین سنگی', 'num', { unit: '%' }), f('soilM3', 'خاک نرم (m³)', 'num', { unit: 'm³' }), f('rockM3', 'سنگی (m³)', 'num', { unit: 'm³' }), f('remark', 'توضیحات', 'text', { wide: true })],
    metrics: [{ key: 'length', label: 'طول کانال حفاری‌شده', unit: 'm', op: 'sum', fields: ['lengthM'] }, { key: 'soil', label: 'حفاری در خاک نرم', unit: 'm³', op: 'sum', fields: ['soilM3'] }, { key: 'rock', label: 'حفاری در زمین سنگی', unit: 'm³', op: 'sum', fields: ['rockM3'] }, { key: 'vol', label: 'حجم کل حفاری', unit: 'm³', op: 'sum', fields: ['volM3'] }] },
  { key: 'lowering', title: 'Lowering and Holiday Report', en: 'Lowering and Holiday Report', group: 'ground', kind: 'daily', sheet: 'LOW1', signers: ['contractor', 'consultant'],
    hint: 'ردیف «Main» در جدول اول و ردیف «Crossing» در جدول «Passage With Crossing» چاپ می‌شود.',
    header: [f('contractNo', 'Contract No.'), f('formNo', 'Form No.'), f('specRef', 'Specification Refrence', 'text', { hint: 'IGS-C-PL-100' }), f('standard', 'Application Standard', 'text', { hint: 'API-1104' }), weather],
    columns: [f('kind', 'نوع ردیف', 'select', { options: [{ value: 'main', label: 'Main' }, { value: 'crossing', label: 'Crossing' }], req: true }), f('lineSec', 'Line/Sec No.'), f('crossing', 'Crossing Name/Type'), f('weldFrom', 'Weld No. From'), f('weldTo', 'Weld No. To'), f('kmFrom', 'Location (Km) From', 'km'), f('kmTo', 'Location (Km) To', 'km'), f('loweredM', 'Lowered (m)', 'num', { unit: 'm' }), f('loweredNo', 'Lowered (No)', 'num'), f('crossingM', 'Length(m) — عبور', 'num'), f('holiday', 'Holiday Result', 'select', { options: [{ value: 'acc', label: 'ACC' }, { value: 'rej', label: 'REJ' }] }), f('holVoltKv', 'ولتاژ هالیدی (kV)', 'num'),
      f('trenchDepthM', 'عمق کانال (m)', 'num', { unit: 'm' }), f('trenchWidthM', 'عرض کف کانال (m)', 'num', { unit: 'm' }), f('trenchOk', 'ابعاد کانال (سیویل)', 'select', { options: [{ value: 'acc', label: 'ACC' }, { value: 'rej', label: 'REJ' }] }),
      f('padHeightCm', 'ارتفاع بالشتک (cm)', 'num'), f('padSpacingM', 'فاصلهٔ بالشتک‌ها (m)', 'num', { unit: 'm' }), f('padOk', 'بالشتک‌ها (سیویل)', 'select', { options: [{ value: 'acc', label: 'ACC' }, { value: 'rej', label: 'REJ' }] }), remark],
    metrics: [{ key: 'lowM', label: 'Lowered (m)', unit: 'm', op: 'sum', fields: ['loweredM'] }, { key: 'lowN', label: 'Lowered (No)', unit: 'No', op: 'sum', fields: ['loweredNo'] }, { key: 'holidayOk', label: 'Holiday پذیرفته', unit: 'مورد', op: 'count', where: { field: 'holiday', eq: 'acc' } }] },
  { key: 'sand', title: 'گزارش روزانه عملیات خاک سرندی', en: 'Sand padding daily report', group: 'ground', kind: 'daily', sheet: 'sand', signers: ['contractor', 'supervision'],
    header: [f('contractNo', 'Contract NO.')],
    columns: [f('sec', 'Sec.No.'), f('jointFrom', 'Joint From'), f('jointTo', 'Joint To'), f('kmFrom', 'Km From', 'km'), f('kmTo', 'Km TO', 'km'), f('lengthM', 'طول عملیات (m)', 'num', { unit: 'm' }), f('result', 'Result', 'select', { options: [{ value: 'acc', label: 'Acc' }, { value: 'rej', label: 'Rej' }] }), f('remark', 'Remark', 'text', { wide: true })],
    metrics: [{ key: 'length', label: 'خاک سرندی', unit: 'm', op: 'sum', fields: ['lengthM'] }] },
  { key: 'backfill', title: 'گزارش روزانه بکفیل و گرده ماهی', en: 'Backfill & bund daily report', group: 'ground', kind: 'daily', sheet: 'fill', signers: ['contractor', 'supervision'],
    header: [f('contractNo', 'Contract NO.')],
    columns: [f('kind', 'نوع', 'select', { options: [{ value: 'backfill', label: 'بکفیل' }, { value: 'bund', label: 'گرده‌ماهی' }], req: true }), f('sec', 'Sec.No.'), f('jointFrom', 'Joint From'), f('jointTo', 'Joint To'), f('kmFrom', 'Km From', 'km'), f('kmTo', 'Km TO', 'km'), f('lengthM', 'طول (m)', 'num', { unit: 'm' }), f('result', 'Result', 'select', { options: [{ value: 'acc', label: 'Acc' }, { value: 'rej', label: 'Rej' }] }), f('remark', 'Remark', 'text', { wide: true })],
    metrics: [{ key: 'backfill', label: 'بکفیل', unit: 'm', op: 'sum', fields: ['lengthM'], where: { field: 'kind', eq: 'backfill' } }, { key: 'bund', label: 'گرده‌ماهی', unit: 'm', op: 'sum', fields: ['lengthM'], where: { field: 'kind', eq: 'bund' } }] },
  { key: 'rock_shield', title: 'گزارش روزانه عملیات راکشیلدبندی', en: 'Rock Shield', group: 'ground', kind: 'daily', sheet: 'Rock Shield', signers: ['contractor', 'supervision'],
    hint: 'فقط در مناطقی که روی میز کار «نیازمند راکشیلد» علامت خورده‌اند.',
    header: [f('contractNo', 'Contract'), f('standard', 'Application Standard', 'text', { hint: 'API 1104 - 2021' }), weather],
    columns: [f('sec', 'Sec No'), f('jointFrom', 'Weld No. From'), f('jointTo', 'Weld No. To'), f('lengthM', 'Length (m)', 'num', { unit: 'm' }), f('kmFrom', 'Location (Km) از', 'km'), f('kmTo', 'Location (Km) تا', 'km'), f('sheetNo', 'Sheet (NO)', 'num'), f('remark', 'Remark', 'text', { wide: true })],
    metrics: [{ key: 'length', label: 'راکشیلد بندی', unit: 'm', op: 'sum', fields: ['lengthM'] }] },
  { key: 'geotextile', title: 'گزارش روزانه عملیات نصب ژئوتکستایل', en: 'Geotextile', group: 'ground', kind: 'daily', sheet: 'Geotextile', signers: ['contractor', 'supervision'],
    hint: 'فقط در مناطق تحکیم بستر که روی میز کار برای ژئوتکستایل علامت خورده‌اند.',
    header: [f('contractNo', 'Contract'), f('standard', 'Application Standard', 'text', { hint: 'API 1104 - 2021' }), weather],
    columns: [f('sec', 'Sec No'), f('jointFrom', 'Weld No. From'), f('jointTo', 'Weld No. To'), f('lengthM', 'Length (m)', 'num', { unit: 'm' }), f('kmFrom', 'Location (Km) از', 'km'), f('kmTo', 'Location (Km) تا', 'km'), f('rollNo', 'Roll (NO)', 'num'), f('gsm', 'گرماژ (g/m²)', 'num', { unit: 'g/m²' }), f('product', 'نوع / سازنده'), f('remark', 'Remark', 'text', { wide: true })],
    metrics: [{ key: 'length', label: 'نصب ژئوتکستایل', unit: 'm', op: 'sum', fields: ['lengthM'] }] },
  { key: 'geogrid', title: 'گزارش روزانه عملیات نصب ژئوگرید (تحکیم بستر)', en: 'Geogrid', group: 'ground', kind: 'daily', sheet: 'Geogrid', signers: ['contractor', 'supervision'],
    hint: 'فقط در مناطق تحکیم بستر که روی میز کار برای ژئوگرید علامت خورده‌اند.',
    header: [f('contractNo', 'Contract'), f('standard', 'Application Standard', 'text', { hint: 'API 1104 - 2021' }), weather],
    columns: [f('sec', 'Sec No'), f('jointFrom', 'Weld No. From'), f('jointTo', 'Weld No. To'), f('lengthM', 'Length (m)', 'num', { unit: 'm' }), f('kmFrom', 'Location (Km) از', 'km'), f('kmTo', 'Location (Km) تا', 'km'), f('rollNo', 'Roll (NO)', 'num'), f('tensileMd', 'استحکام کششی طولی MD (kN/m)', 'num', { unit: 'kN/m' }), f('tensileCd', 'استحکام کششی عرضی CD (kN/m)', 'num', { unit: 'kN/m' }), f('product', 'نوع / سازنده'), f('remark', 'Remark', 'text', { wide: true })],
    metrics: [{ key: 'length', label: 'نصب ژئوگرید', unit: 'm', op: 'sum', fields: ['lengthM'] }] },
  { key: 'price_rows', title: 'صورتجلسهٔ ردیف‌های فهرست‌بها', en: 'Price-list rows', group: 'ground', kind: 'daily', sheet: '', signers: ['contractor', 'supervision'],
    hint: 'برای کارهایی که در هیچ صورتجلسهٔ دیگری شمرده نمی‌شوند. مقدار تأییدشده مستقیم در پیشرفت و صورت‌وضعیت می‌آید.',
    header: [], columns: [], metrics: [] },
  { key: 'pqr', title: 'برگه ثبت PQR', en: 'PQR record sheet', group: 'qc', kind: 'record', sheet: 'pqr / PQR', signers: ['consultant'], noLines: false,
    header: [f('process', 'فرایند جوشکاری', 'text', { req: true }), f('jointDesign', 'طرح اتصال (Joint design)'), f('wpqtNo', 'شماره WPQT'), f('wpsNo', 'شماره WPS'), f('polarity', 'پلاریته'), f('brand', 'مارک الکترود'), f('electrodeClass', 'کلاس الکترود (Root / Hot & Fill & Cap)', 'text', { wide: true }), f('welderNo', 'شماره جوشکار'), f('welderName', 'نام جوشکار'), f('position', 'وضعیت جوشکاری (Position)'), f('batchNo', 'شماره بچ'), f('preheat', 'پیش‌گرمایش حداقل (°C)', 'num'), f('preheatMethod', 'روش پیش‌گرمایش'), f('baseDia', 'قطر (in)', 'text'), f('baseThk', 'ضخامت (in)', 'num'), f('baseGrade', 'گرید فلز پایه'), f('heatNo', 'Heat No.'), f('qcName', 'نام QC / بازرس')],
    columns: [f('aws', 'کلاس AWS'), f('lenMm', 'طول الکترود (mm)', 'num'), f('dia', 'قطر الکترود (mm)', 'num'), f('elecNo', 'ELEC. NO'), f('interpass', 'دمای بین پاس (°C)', 'num'), f('polarity', 'پلاریته'), f('weldLenCm', 'طول جوش (cm)', 'num'), f('timeMin', 'زمان جوش (min)', 'num'), f('speed', 'سرعت پیشروی (cm/min)', 'num'), f('direction', 'جهت جوشکاری'), f('heatInput', 'حرارت ورودی (kJ/mm)', 'num'), f('volts', 'ولتاژ (V)', 'num'), f('amps', 'آمپر (A)', 'num')],
    metrics: [{ key: 'passes', label: 'تعداد پاس', unit: 'پاس', op: 'count' }],
    notBuilt: ['تصویر طرح اتصال و ترتیب پاس‌ها (SKETCH / RUNS)', 'پیوست نتایج آزمون‌های مکانیکی'], hint: 'هر ردیف یک پاس جوش است.' },
  { key: 'wqt', title: 'آزمون صلاحیت جوشکار (WQT)', en: 'Welder qualification test', group: 'qc', kind: 'record', sheet: 'WQT', signers: ['supervision', 'contractor'], noLines: true,
    header: [f('welderName', 'نام جوشکار', 'text', { req: true }), f('welderId', 'شناسه جوشکار (Welder ID)', 'text', { req: true }), f('stamp', 'مهر جوشکار (Stamp)', 'text', { req: true }), f('wqtNo', 'شماره WQT'), f('standard', 'استاندارد مرجع'), f('testDate', 'تاریخ آزمون', 'date'), f('process', 'فرایند'), f('type', 'نوع اتصال'), f('baseMaterial', 'فلز پایه'), f('thickness', 'ضخامت'), f('couponDia', 'قطر نمونه'), f('position', 'وضعیت جوشکاری'), f('depositThk', 'ضخامت رسوب جوش'), f('range', 'محدودهٔ صلاحیت'), f('progression', 'جهت پیشروی', 'select', { options: [{ value: 'up', label: 'Up hill' }, { value: 'down', label: 'Down hill' }] }), f('filler', 'کلاس فلز پرکننده'), f('backing', 'Backing', 'select', { options: yesNo }), f('visual', 'بازرسی چشمی', 'select', { options: accRej }), f('rtReport', 'شماره/تاریخ گزارش رادیوگرافی'), f('mechanical', 'آزمون مکانیکی (نوع و نتیجه)'), f('qualified', 'نتیجه', 'select', { options: [{ value: 'yes', label: 'واجد صلاحیت' }, { value: 'no', label: 'فاقد صلاحیت' }], req: true }), f('validTo', 'اعتبار تا', 'date')],
    columns: [], metrics: [{ key: 'tests', label: 'آزمون', unit: 'مورد', op: 'count' }], notBuilt: ['تصویر کارت و امضای دستی'] },
  { key: 'welder_card', title: 'کارت صلاحیت جوشکار', en: 'Welder qualification card', group: 'qc', kind: 'record', sheet: 'CARD WELDER', signers: ['consultant', 'contractor'],
    header: [f('welderName', 'نام جوشکار', 'text', { req: true }), f('welderId', 'شناسه', 'text', { req: true }), f('stamp', 'مهر (Stamp)', 'text', { req: true }), f('process', 'فرایند'), f('manual', 'نوع'), f('position', 'وضعیت جوشکاری'), f('matSpec', 'مشخصات فلز'), f('material', 'مواد'), f('thickness', 'ضخامت'), f('electrode', 'الکترود'), f('testDate', 'تاریخ آزمون', 'date'), f('validTo', 'اعتبار کارت تا', 'date')],
    columns: [f('thkIn', 'ضخامت (in)', 'num'), f('electrode', 'الکترود'), f('sizeIn', 'قطر (in)', 'num'), f('pos', 'Pos'), f('baseMat', 'فلز پایه'), f('wpsNo', 'WPS'), f('wqtNo', 'WQT'), f('direction', 'جهت', 'select', { options: [{ value: 'up', label: 'Up hill' }, { value: 'down', label: 'Down hill' }] }), f('pass', 'پاس', 'select', { options: [{ value: 'root', label: 'Root & Hot' }, { value: 'fill', label: 'Filling & Cap' }] })],
    metrics: [], notBuilt: ['عکس جوشکار روی کارت'], hint: 'هر ردیف یک محدودهٔ صلاحیت است.' },
]

export const FORM_BY_KEY: Record<string, FormDef> = Object.fromEntries(FORMS.map((x) => [x.key, x]))
/** a minute whose lines are rows of the contract's price list (activity and quantity), not cells of a paper form */
export const ROWS_FORM = 'price_rows'
export const DAILY_FORMS = FORMS.filter((x) => x.kind === 'daily')

/* ── the project's own form definitions (settings → technical form library) ─────────────────────────────────────── */
/** a change to one field of a built-in form: its label, help, unit, choices, whether it must be filled, or hidden */
export interface FieldEdit { label?: string; hint?: string; unit?: string; req?: boolean; hidden?: boolean; options?: Opt[] }
/** a project's change to a built-in form: texts, field edits, and fields added to its header or its table */
export interface FormEdit { title?: string; en?: string; hint?: string; header?: Record<string, FieldEdit>; columns?: Record<string, FieldEdit>; addHeader?: FieldDef[]; addColumns?: FieldDef[] }
/** what a project keeps in its settings: edits of the built-in forms and its own forms */
export interface FormDefs { edits?: Record<string, FormEdit>; custom?: FormDef[] }

/** the forms as the program ships them (the edits are always applied to these, never on top of each other) */
export const BASE_FORMS: readonly FormDef[] = FORMS.map((f) => ({ ...f, header: f.header.map((x) => ({ ...x })), columns: f.columns.map((x) => ({ ...x })) }))
export const BASE_KEYS = new Set(BASE_FORMS.map((f) => f.key))
const editField = (f: FieldDef, e?: FieldEdit): FieldDef | null => {
  if (!e) return f
  if (e.hidden && !f.req) return null
  const out: FieldDef = { ...f }
  if (e.label?.trim()) out.label = e.label.trim()
  if (e.hint !== undefined) out.hint = e.hint || undefined
  if (e.unit !== undefined) out.unit = e.unit || undefined
  if (e.req !== undefined && !BASE_REQ.has(f.key)) out.req = e.req
  if (e.options?.length && f.options) out.options = f.options.map((o) => ({ ...o, label: e.options!.find((x) => x.value === o.value)?.label || o.label })).concat(e.options.filter((x) => !f.options!.some((o) => o.value === x.value)))
  return out
}
/** fields the program itself needs filled (a weld number, a result…): they stay required and shown */
const BASE_REQ = new Set(BASE_FORMS.flatMap((f) => [...f.header, ...f.columns].filter((x) => x.req).map((x) => x.key)))
/** one built-in form with a project's edit */
export function editedForm(b: FormDef, e?: FormEdit): FormDef {
  if (!e) return { ...b, header: [...b.header], columns: [...b.columns] }
  const header = b.header.map((x) => editField(x, e.header?.[x.key])).filter((x): x is FieldDef => !!x).concat((e.addHeader ?? []).filter((x) => !b.header.some((y) => y.key === x.key)))
  const columns = b.columns.map((x) => editField(x, e.columns?.[x.key])).filter((x): x is FieldDef => !!x).concat((e.addColumns ?? []).filter((x) => !b.columns.some((y) => y.key === x.key)))
  return { ...b, title: e.title?.trim() || b.title, en: e.en?.trim() || b.en, hint: e.hint !== undefined ? e.hint || undefined : b.hint, header, columns }
}
let appliedSig = ''
/**
 * Puts a project's form definitions in force: every list of forms the program reads (FORMS, FORM_BY_KEY, DAILY_FORMS)
 * is rebuilt in place from the shipped forms with the project's edits, and its own forms are added after them.
 * Returns true when something changed.
 */
export function applyFormDefs(defs: FormDefs | undefined): boolean {
  const sig = JSON.stringify(defs ?? {})
  if (sig === appliedSig) return false
  appliedSig = sig
  const next = BASE_FORMS.map((b) => editedForm(b, defs?.edits?.[b.key]))
  for (const c of defs?.custom ?? []) if (c?.key && !BASE_KEYS.has(c.key) && !next.some((x) => x.key === c.key)) next.push({ ...c, header: c.header ?? [], columns: c.columns ?? [], metrics: c.metrics ?? [], signers: c.signers?.length ? c.signers : ['contractor', 'supervision'], kind: c.kind ?? 'daily' })
  FORMS.splice(0, FORMS.length, ...next)
  for (const k of Object.keys(FORM_BY_KEY)) delete FORM_BY_KEY[k]
  for (const f of next) FORM_BY_KEY[f.key] = f
  DAILY_FORMS.splice(0, DAILY_FORMS.length, ...next.filter((x) => x.kind === 'daily'))
  return true
}
/** the fields a project added to a built-in form (they have no place on the form's own sheet: printed under it) */
export const addedFields = (f: FormDef): FieldDef[] => { const b = BASE_FORMS.find((x) => x.key === f.key); return b ? [...f.header, ...f.columns].filter((x) => ![...b.header, ...b.columns].some((y) => y.key === x.key)) : [] }

/** Fields every form shares (kept in columns of ex_reports rather than in `data`). */
export const COMMON_FIELDS = ['پروژه', 'قرارداد / پیمانکار', 'تاریخ شمسی', 'شماره گزارش (خودکار)', 'جبهه کاری', 'ایستگاه / محدوده', 'شیفت', 'وضعیت آب‌وهوا', 'امضای نماینده پیمانکار و دستگاه نظارت']

export const STOPPAGE_CATEGORY_FA: Record<string, string> = { material: 'کمبود متریال', drawing: 'نقشه / مدارک', land: 'زمین / حق عبور', permit: 'مجوز', weather: 'شرایط جوی', equipment: 'ماشین‌آلات', manpower: 'نیروی انسانی', hse: 'HSE', other: 'سایر' }

/** Quality forms by subject (welding, radiography, coating, PQR): read by the quality-control module's dashboards. */
export const QC_FORM_GROUPS: FormGroup[] = ['weld', 'rt', 'coating']
export const isQcRelated = (key: string) => { const f = FORM_BY_KEY[key]; return !!f && (QC_FORM_GROUPS.includes(f.group) || key === 'pqr') }
/** Forms ENTERED in the quality-control module: only the PQR record. Every daily site minute — welding, repair, tie-in,
 *  RT request and report, coating, field-joint coating and its test — is entered in the execution module's day page. */
export const isQcForm = (key: string) => key === 'pqr'
/** WQT and the welder's card are issued by the competency module's personnel register */
export const isCompetencyForm = (key: string) => key === 'wqt' || key === 'welder_card'
export type FormScope = 'execution' | 'qc'
export const inScope = (key: string, scope: FormScope) => (scope === 'qc' ? isQcForm(key) : !isQcForm(key) && !isCompetencyForm(key))
