/** the levels of the table, low to high (usermgmt/014) */
export const LEVELS = ['none', 'view', 'entry', 'submit', 'review', 'approve', 'manage'] as const
export type Level = (typeof LEVELS)[number]
export const LEVEL: Record<Level, { short: string; label: string; does: string }> = {
  none: { short: '—', label: 'بسته', does: 'ماژول را نمی‌بیند' },
  view: { short: 'دیدن', label: 'مشاهده', does: 'می‌بیند و خروجی می‌گیرد؛ چیزی ثبت نمی‌کند' },
  entry: { short: 'ثبت', label: 'ثبت', does: 'می‌سازد و ویرایش می‌کند؛ برای مرحلهٔ بعد نمی‌فرستد' },
  submit: { short: 'ارسال', label: 'ثبت و ارسال', does: 'می‌سازد، ویرایش می‌کند و برای بررسی می‌فرستد' },
  review: { short: 'بررسی', label: 'بررسی', does: 'نظر می‌دهد و برای اصلاح برمی‌گرداند؛ تأیید نهایی با او نیست' },
  approve: { short: 'تأیید', label: 'تأیید', does: 'تأیید یا رد نهایی می‌کند؛ خودش داده وارد نمی‌کند' },
  manage: { short: 'کامل', label: 'مدیریت کامل', does: 'همهٔ کارها، با تنظیمات و حذف' },
}
export const isLevel = (v: unknown): v is Level => typeof v === 'string' && (LEVELS as readonly string[]).includes(v)

/** the five modules' own roles that decide there, whatever the level says (read from the functions of each module; see usermgmt/017) */
const BY_ROLE: Record<string, 'execution' | 'materials' | 'issues' | 'risk'> = {
  execution: 'execution', scheduling: 'execution', engineering: 'execution', basicdesign: 'execution', material: 'materials', issues: 'issues', risk: 'risk',
}
/** the server knows only «open» and «closed» here: whoever sees, also writes */
const OPEN_IS_WRITE = new Set(['pssr', 'testing', 'stakeholders', 'pipelinedigitaltwin'])
export const innerRole = (module: string) => BY_ROLE[module] ?? null
/** a module that follows the table knows five levels: «ثبت و ارسال» is «ثبت» there and «بررسی» is «تأیید» */
export const PLAIN_LEVELS: Level[] = ['none', 'view', 'entry', 'approve', 'manage']
export const plainLevel = (l: Level): Level => (l === 'submit' ? 'entry' : l === 'review' ? 'approve' : l)
/** the consultant's review and the employer's approval are two different steps here, so the table keeps both */
const TWO_STEP = new Set(['execution', 'scheduling', 'engineering', 'basicdesign', 'statements', 'change', 'material', 'landacq', 'pssr', 'testing'])
const TWO_STEP_LEVELS: Level[] = ['none', 'view', 'entry', 'review', 'approve', 'manage']
const SEES_OR_WORKS = { view: 'می‌بیند؛ چیزی ثبت نمی‌کند', entry: 'می‌بیند، ثبت و ویرایش می‌کند', approve: 'مثل «ثبت»؛ تأیید جداگانه در این ماژول نیست', manage: 'می‌بیند، ثبت و ویرایش می‌کند' }
const RULED: Record<string, Partial<Record<Level, string>>> = {
  statements: {
    view: 'صورت‌وضعیت‌ها و گزارش‌ها را می‌بیند', entry: 'صورت‌وضعیت را می‌سازد، می‌فرستد و باطل می‌کند', review: 'صورت‌وضعیت ارسال‌شده را با ذکر علت برمی‌گرداند؛ تأیید نهایی با او نیست',
    approve: 'با امضای مالی تأیید می‌کند، برمی‌گرداند و تنظیمات قرارداد با اوست؛ خودش صورت‌وضعیت نمی‌سازد', manage: 'همهٔ کارها',
  },
  change: {
    view: 'درخواست‌ها و مسیر تصویب را می‌بیند', entry: 'درخواست تغییر را ثبت و ارسال می‌کند', review: 'ثبت و ارسال می‌کند و در مرحلهٔ سمت خودش تصمیم می‌گیرد؛ سمت کارفرما ارزیابی و اجرا را هم پیش می‌برد',
    approve: 'علاوه بر آن، تغییر را ارزیابی می‌کند و اجرایش را پیش می‌برد', manage: 'همهٔ کارها، با قواعد مسیر و تصمیم به‌جای نقشی که کسی ندارد',
  },
  material: {
    view: 'اقلام، سفارش‌ها و موجودی را می‌بیند', entry: 'اقلام، سفارش، ورود و حواله را ثبت می‌کند', review: 'مرحله‌ها را بررسی می‌کند، کالا را بازرسی می‌کند، مغایرت را تعیین تکلیف و ضایعات را تأیید می‌کند',
    approve: 'علاوه بر بررسی، مرحله، تغییر مقدار و قیمت و مبنا را تأیید می‌کند؛ خودش ثبت نمی‌کند', manage: 'همهٔ کارهای پروژهٔ خودش',
  },
  landacq: {
    view: 'قطعه‌ها، نقشه و پیشرفت را می‌بیند', entry: 'قطعه، مدرک و مرحله را ثبت و برای بررسی می‌فرستد', review: 'در نوبت نقش خودش (مشاور یا حقوقی کارفرما) قطعه را تأیید یا برگشت می‌دهد؛ ثبت نمی‌کند',
    approve: 'علاوه بر بررسی، پرداخت‌ها و تأیید نهایی با اوست', manage: 'همهٔ کارها، با حذف',
  },
  pssr: {
    view: 'آمادگی و پانچ‌ها را می‌بیند؛ اگر امضاکنندهٔ نامبرده باشد، امضای خودش را می‌زند', entry: 'چک‌لیست، جلسه و پانچ را ثبت و پانچ را می‌بندد', review: 'علاوه بر ثبت، بسته شدن پانچ را تأیید می‌کند',
    approve: 'مثل «بررسی»؛ امضاهای راه‌اندازی به نام افراد است', manage: 'همهٔ کارها، با الگوی چک‌لیست',
  },
  testing: {
    view: 'آزمون‌ها، قرائت‌ها و پوشش را می‌بیند', entry: 'آزمون، قرائت، فرم و عیب پوشش را ثبت می‌کند؛ پذیرش با او نیست', review: 'علاوه بر ثبت، پذیرش قطعهٔ خط با اوست',
    approve: 'علاوه بر آن، پذیرش بستهٔ آزمون ایستگاه با اوست', manage: 'همهٔ کارها',
  },
  stagegate: { view: 'چرخهٔ عمر، معیارها و گیت‌ها را می‌بیند', entry: 'پیشرفت، معیار و برنامه را ثبت می‌کند', approve: 'علاوه بر ثبت، تصمیم گیت را می‌گیرد', manage: 'همهٔ کارها، با تعریف فازها و معیارها' },
  stakeholders: SEES_OR_WORKS, pipelinedigitaltwin: SEES_OR_WORKS, stationpiping: SEES_OR_WORKS,
  execution: {
    view: 'گزارش‌ها، فعالیت‌ها و احجام را می‌بیند؛ چیزی ثبت نمی‌کند',
    entry: 'گزارش روزانه، فعالیت و نسخهٔ مبنا را ثبت و ارسال می‌کند',
    review: 'گزارش‌ها را بررسی، تأیید یا برگشت می‌دهد، احجام را اندازه می‌گیرد و تأخیر را ارزیابی می‌کند؛ تصویب نهایی با او نیست',
    approve: 'علاوه بر بررسی، نسخهٔ مبنا و ردیف‌های خاص را تصویب می‌کند؛ خودش گزارش ثبت نمی‌کند',
    manage: 'همهٔ کارها، با تنظیمات و افراد ماژول',
  },
  scheduling: {
    view: 'برنامه و گزارش‌های زمان را می‌بیند',
    entry: 'برنامه، تأخیر و منابع را ثبت می‌کند و نسخه را می‌فرستد',
    review: 'نسخهٔ ارسال‌شده را تأیید اولیه یا برگشت می‌دهد',
    approve: 'علاوه بر بررسی، نسخه را تصویب و مبنا می‌کند؛ خودش برنامه ثبت نمی‌کند',
    manage: 'همهٔ کارها',
  },
  engineering: {
    view: 'مدارک و پیشرفت مهندسی را می‌بیند',
    entry: 'فهرست مدارک و ترانسمیتال را ثبت می‌کند؛ بهره‌بردار فقط ملاحظه می‌نویسد',
    review: 'سمت مشاور: مدرک را بررسی می‌کند؛ تأیید نهایی با مدیر پروژهٔ مشاور یا سرناظر است. سمت کارفرما: روی مدرک نظر می‌دهد',
    approve: 'مثل «بررسی»؛ در طراحی تفصیلی تأیید مدرک با مشاور است و کارفرما نظر می‌دهد',
    manage: 'همهٔ کارها',
  },
  basicdesign: {
    view: 'مدارک طراحی پایه را می‌بیند',
    entry: 'مدارک و ترانسمیتال را ثبت می‌کند؛ بهره‌بردار فقط ملاحظه می‌نویسد',
    review: 'می‌بیند و در نوبت خودش صورت‌وضعیت طراحی را امضا می‌کند؛ مدرک را تأیید نمی‌کند',
    approve: 'مدارک طراحی پایه را بررسی و تأیید می‌کند',
    manage: 'همهٔ کارها',
  },
  risk: {
    view: 'ریسک‌ها، اقدام‌ها و گزارش‌ها را می‌بیند؛ چیزی ثبت نمی‌کند',
    entry: 'ریسک، اقدام، کنترل و شاخص ثبت و ویرایش می‌کند',
    approve: 'علاوه بر ثبت، دربارهٔ پذیرش ریسک تصمیم می‌گیرد؛ درخواست خودش را نه',
    manage: 'همهٔ کارها: ارزیابی رسمی، بستن و حذف ریسک، سیاست و تنظیمات',
  },
  issues: {
    view: 'مسئله‌ها، اقدام‌ها و گزارش‌ها را می‌بیند؛ فقط روی مسئله‌ای کار می‌کند که نامش در آن است',
    entry: 'مسئله و تصمیم ثبت می‌کند و روی مسئله‌های خودش کار می‌کند؛ مسئلهٔ دیگران را تغییر نمی‌دهد',
    approve: 'علاوه بر ثبت، مسئلهٔ دیگران را ویرایش می‌کند و رفع آن را تأیید یا رد می‌کند؛ نه مسئله‌ای که خودش انجام می‌دهد',
    manage: 'همهٔ کارها، با حذف مسئله و انتشار درس‌آموخته',
  },
}
/** the levels, their words and the note of a module, with or without the rule of the table */
export function moduleLevels(module: string, ruled: boolean, role: string | null) {
  const two = TWO_STEP.has(module), plain = (l: Level): Level => (two ? (l === 'submit' ? 'entry' : l) : plainLevel(l))
  return {
    levels: ruled ? (two ? TWO_STEP_LEVELS : PLAIN_LEVELS) : [...LEVELS],
    shown: (l: Level) => (ruled ? plain(l) : l),
    does: (l: Level) => (ruled ? { does: RULED[module]?.[plain(l)] ?? LEVEL[plain(l)].does, plain: true } : levelIn(module, l)),
    note: ruled ? '' : moduleNote(module, role),
  }
}

/** the modules without projects: what a level adds to a person's own work */
const OWN_WORK: Record<string, Partial<Record<Level, string>> & { any: string }> = {
  missions: { any: 'مأموریت خودش را درخواست و گزارش می‌کند', review: 'مأموریت همه را می‌بیند و بررسی می‌کند', approve: 'مأموریت همه را می‌بیند و تأیید می‌کند', manage: 'مأموریت همه را می‌بیند و تأیید می‌کند؛ الگوها هم با اوست' },
  reporting: { any: 'گزارش‌های پروژه‌هایی را که می‌بیند می‌سازد و الگوی خودش را نگه می‌دارد', review: 'علاوه بر گزارش، یافته‌ها و علت‌ها را بررسی می‌کند', approve: 'علاوه بر گزارش، یافته‌ها و علت‌ها را بررسی می‌کند', manage: 'علاوه بر بررسی، آستانه‌ها را تنظیم می‌کند' },
  estimator: { any: 'فقط برآوردهای خودش را می‌سازد و می‌بیند؛ سطح بالاتر چیزی اضافه نمی‌کند' },
  competency: { any: 'نتایج را می‌بیند و در ارزیابی‌ای که عضو پنل آن است کار می‌کند', manage: 'علاوه بر آن، ارزیابی و آزمون را طراحی می‌کند' },
}
/** what a level really does in one module; plain = the general meaning holds there */
export function levelIn(module: string, l: Level): { does: string; plain: boolean } {
  const only = (does: string) => ({ does, plain: false })
  if (l === 'none') return { does: LEVEL.none.does, plain: true }
  if (BY_ROLE[module]) {
    if (module === 'execution' && l === 'manage') return { does: 'همهٔ کارهای اجرا، برنامه‌ریزی، مهندسی تفصیلی و طراحی پایه، با تنظیمات', plain: true }
    if (module === 'material' && l === 'manage') return only('ماژول باز می‌شود و تنظیماتش هم با اوست؛ بقیه با نقش داخلی')
    return only('فقط ماژول را باز می‌کند؛ کارش با نقش داخلی است')
  }
  if (OPEN_IS_WRITE.has(module)) {
    if (module === 'pssr' && l === 'manage') return { does: 'می‌بیند و ثبت می‌کند، با تنظیمات', plain: true }
    return only('هم می‌بیند و هم ثبت می‌کند')
  }
  if (module === 'stationpiping' && l !== 'view') return only('هم می‌بیند و هم ثبت می‌کند')
  if (OWN_WORK[module]) return only(OWN_WORK[module][l] ?? OWN_WORK[module].any)
  if (module === 'pipepulse') return only('فقط ماژول را باز می‌کند؛ کارش با عضویت در هر خط است')
  if (module === 'statements' && l === 'review') return only('فقط می‌بیند؛ بررسی جدا از تأیید در این ماژول نیست')
  return { does: LEVEL[l].does, plain: true }
}
/** one line above the choices, where the module does not follow the level alone */
export function moduleNote(module: string, role: string | null): string {
  if (BY_ROLE[module]) return `کار این سمت را نقش داخلی‌اش تعیین می‌کند: ${role ? `«${role}»` : 'هنوز نقشی ندارد'}. نقش را در «پیشرفته»، پایین همین صفحه، عوض کنید.`
  if (OPEN_IS_WRITE.has(module)) return 'در این ماژول «مشاهده» از «ثبت» جدا نیست؛ هر سطح بازی اجازهٔ ثبت هم می‌دهد.'
  if (module === 'stationpiping') return 'این ماژول فقط دیدن و ثبت را می‌شناسد؛ از «ثبت» به بالا همه یکی است.'
  if (module === 'pipepulse') return 'در این ماژول کار هر کس با عضویت او در هر خط لوله تعیین می‌شود، نه با این سطح.'
  if (module === 'finance') return 'قرارداد را فقط مدیر سامانه ثبت و ویرایش می‌کند؛ این سطح برای بقیهٔ کارهای مالی است.'
  if (module === 'landacq') return 'اینجا نقش داخلی و این سطح با هم جمع می‌شوند.'
  return ''
}
