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
const RULED: Record<string, Partial<Record<Level, string>>> = {
  risk: {
    view: 'ریسک‌ها، اقدام‌ها و گزارش‌ها را می‌بیند؛ چیزی ثبت نمی‌کند',
    entry: 'ریسک، اقدام، کنترل و شاخص ثبت و ویرایش می‌کند',
    approve: 'دربارهٔ پذیرش ریسک تصمیم می‌گیرد؛ خودش ریسک ثبت نمی‌کند',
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
  return {
    levels: ruled ? PLAIN_LEVELS : [...LEVELS],
    shown: (l: Level) => (ruled ? plainLevel(l) : l),
    does: (l: Level) => (ruled ? { does: RULED[module]?.[plainLevel(l)] ?? LEVEL[plainLevel(l)].does, plain: true } : levelIn(module, l)),
    note: ruled ? '' : moduleNote(module, role),
  }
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
