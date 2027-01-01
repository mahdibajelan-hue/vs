/**
 * Where a spoken command can take the person: every module and its tabs, with the words people use for them. Nothing here opens anything; who may go
 * where is asked at the moment of going (act.ts). `npm test` checks that every tab named here still exists in its module. Pure.
 */
import { normalise } from '../../reporting/lib/assistantCore'
import type { ModuleKey } from '../../../store/useModuleStore'

/** «tab» or «tab:sub», its name on the page, other words for it */
export type Tab = [id: string, fa: string, ...say: string[]]
export interface Place {
  module: ModuleKey
  fa: string
  say: string[]
  /** the page is about one project: without one the person is asked which */
  one?: true
  /** where the rows of this module are searched and filtered */
  list?: string
  /** words for those rows: «ریسک‌های بحرانی را فیلتر کن» */
  rows?: string[]
  tabs: Tab[]
}

export const PLACES: Place[] = [
  { module: 'risk', fa: 'مدیریت ریسک', say: ['مدیریت ریسک', 'ماژول ریسک', 'بخش ریسک', 'ریسک'], list: 'register', rows: ['ریسک'], tabs: [
    ['register', 'شناسایی و ثبت', 'رجیستر', 'ثبت ریسک', 'فهرست', 'لیست'], ['assessment', 'ارزیابی', 'ماتریس'], ['quant', 'تحلیل کمی زمان و هزینه', 'تحلیل کمی', 'مونت کارلو'], ['response', 'پاسخ و اقدام', 'پاسخ'], ['monitoring', 'پایش و اثربخشی', 'پایش'],
    ['dashboard', 'داشبورد'], ['portfolio', 'هوش پورتفولیو'], ['integration', 'یکپارچگی'], ['kpi', 'شاخص‌ها', 'شاخص'], ['reports', 'گزارش‌ها', 'گزارش'], ['alerts', 'اعلان و تشدید', 'هشدارها', 'اعلان'], ['settings', 'تنظیمات'], ['help', 'راهنما']] },
  { module: 'taskissue', fa: 'موانع و اقدامات', say: ['مدیریت موانع و اقدامات', 'موانع و اقدامات', 'مدیریت موانع', 'مدیریت مسائل', 'موانع', 'مسائل', 'مسئله ها', 'مشکلات', 'مانع ها'], list: 'issues', rows: ['مسئله', 'مساله', 'مسائل', 'مانع', 'موانع', 'مشکل', 'مشکلات'], tabs: [
    ['mywork', 'کارهای من'], ['issues', 'مسائل', 'فهرست', 'لیست', 'رجیستر'], ['tracking', 'پیگیری', 'پیگیری ها'], ['calendar', 'تقویم کاری', 'تقویم'], ['decisions', 'تصمیم‌ها', 'تصمیم'], ['tower', 'برج کنترل'], ['knowledge', 'دانش', 'درس آموخته'], ['notifications', 'اعلان و تشدید', 'اعلان'], ['settings', 'تنظیمات']] },
  { module: 'change', fa: 'مدیریت تغییرات', say: ['مدیریت تغییرات', 'مدیریت تغییر', 'تغییرات', 'درخواست های تغییر', 'درخواست تغییر'], list: 'requests', rows: ['درخواست تغییر', 'درخواست های تغییر', 'تغییرات'], tabs: [
    ['dashboard', 'داشبورد'], ['requests', 'درخواست‌ها', 'فهرست', 'لیست'], ['rules', 'قواعد تصویب', 'قواعد'], ['reports', 'گزارش‌ها', 'گزارش'], ['help', 'راهنما']] },
  { module: 'finance', fa: 'کنترل قراردادها و مالی', say: ['کنترل قراردادها و مالی', 'قراردادها و مالی', 'قرارداد و مالی', 'مدیریت مالی', 'مالی', 'امور مالی'], list: 'contracts:list', rows: ['قرارداد', 'قراردادها'], tabs: [
    ['dashboard', 'داشبورد'], ['contracts:list', 'قراردادها', 'قرارداد', 'فهرست قراردادها', 'پرونده قرارداد'], ['contracts:changes', 'تغییرات و الحاقیه', 'الحاقیه'], ['contracts:guarantees', 'ضمانت‌نامه و مفاصاحساب', 'ضمانت نامه', 'مفاصاحساب'], ['contracts:claims', 'ادعا و حسن انجام کار', 'ادعا', 'ادعاها', 'کلیم'], ['contracts:docs', 'متن قرارداد و پرسش', 'متن قرارداد'],
    ['budget:plan', 'بودجه و هزینه', 'بودجه'], ['budget:cost', 'هزینهٔ نهایی'], ['budget:annual', 'بودجهٔ کل و سالانه', 'بودجه سالانه'], ['cash:project', 'نقدینگی', 'جریان نقدی'], ['attention', 'نیازمند تصمیم'], ['admin:reports', 'گزارش‌ها', 'گزارش'], ['admin:settings', 'تنظیمات']] },
  { module: 'statements', fa: 'صورت‌وضعیت‌ها', say: ['تولید صورت وضعیت', 'صورت وضعیت'], one: true, list: 'list', rows: ['صورت وضعیت'], tabs: [
    ['dash', 'داشبورد'], ['list', 'صورت‌وضعیت‌ها', 'فهرست', 'لیست'], ['pay', 'تأیید نهایی و پرداخت', 'پرداخت ها', 'پرداخت'], ['reports', 'گزارش‌ها', 'گزارش'], ['settings', 'تنظیمات و توالی پرداخت', 'تنظیمات', 'توالی پرداخت']] },
  { module: 'execution', fa: 'مدیریت اجرا', say: ['مدیریت اجرا', 'ماژول اجرا', 'بخش اجرا', 'اجرا'], one: true, tabs: [
    ['dashboard', 'داشبورد'], ['station', 'پایپینگ و تجهیزات ایستگاه', 'تست پک', 'نصب تجهیزات'], ['station:twin', 'دوقلوی دیجیتال ایستگاه', 'دوقلوی ایستگاه', 'پلات پلن'], ['daily:line', 'میز کار خط', 'میز کار', 'ثبت روزانه'], ['daily:rows', 'صورتجلسه از روی فهرست‌بها', 'صورتجلسه کارگاه'], ['daily:forms', 'بایگانی گزارشات روزانه', 'گزارش روزانه', 'گزارش های روزانه', 'گزارشات روزانه'],
    ['review', 'کارتابل بررسی'], ['progress', 'پیشرفت فیزیکی'], ['outlook:dash', 'پیش‌بینی اتمام پروژه', 'پیش بینی اتمام'], ['outlook:crew', 'بهره‌وری اکیپ‌ها', 'بهره وری'], ['plan:lookahead', 'برنامهٔ سه‌هفته‌ای', 'برنامه کوتاه مدت'], ['plan:readiness', 'آمادگی فعالیت‌ها'],
    ['reports:builder', 'گزارش‌های دوره‌ای', 'گزارش ساز'], ['reports:mgmt', 'گزارش مدیریتی'], ['reports:delays', 'تأخیرات و کلیم', 'تاخیرات'], ['photos', 'عکس‌های کارگاه', 'عکس ها', 'عکس کارگاه'], ['gaps', 'کامل‌بودن و کسری', 'کسری ها'], ['settings:roles', 'تنظیمات']] },
  { module: 'weldqc', fa: 'کنترل کیفیت', say: ['کنترل کیفیت', 'کنترل کیفی', 'بخش کیفیت', 'ماژول کیفیت', 'کیفیت'], one: true, list: 'joints', rows: ['سرجوش'], tabs: [
    ['home', 'میز کیفیت'], ['dash', 'داشبورد جوش', 'داشبورد'], ['joints', 'شناسنامهٔ سرجوش‌ها', 'سرجوش'], ['log', 'دفتر جوش'], ['search', 'جست‌وجوی عیوب', 'عیوب جوش'], ['welders', 'عملکرد جوشکاران', 'جوشکاران', 'جوشکار'], ['repairs', 'تحلیل تعمیرات', 'تعمیرات'], ['wps', 'WPS', 'دستورالعمل جوش'], ['filmuse', 'مصرف فیلم'],
    ['coating', 'پوشش سرجوش', 'پوشش کاران'], ['linecoat', 'تست پوشش خط', 'هالیدی', 'پوشش خط'], ['pretest', 'پیش‌تست قطعات عبوری', 'پیش تست'], ['ncr', 'NCR و مغایرت‌ها', 'ان سی ار', 'عدم انطباق', 'مغایرت ها'], ['capa', 'اقدام اصلاحی و پیشگیرانه', 'اقدام اصلاحی'], ['kpi', 'شاخص‌های کیفیت', 'شاخص ها'], ['csqc', 'کیفیت ایستگاه'], ['forms', 'فرم‌ها', 'صدور فرم'], ['guide', 'راهنما']] },
  { module: 'testing', fa: 'آزمایش‌ها (هیدروتست)', say: ['هیدروتست', 'هیدرو تست', 'ازمایش ها', 'تست فشار'], one: true, tabs: [['dash', 'داشبورد'], ['line', 'هیدروتست خط'], ['stations', 'هیدروتست ایستگاه‌ها', 'هیدروتست ایستگاه'], ['settings', 'تنظیمات']] },
  { module: 'stationpiping', fa: 'ایستگاه‌های مسیر', say: ['ایستگاه های مسیر', 'ایستگاه های شیر', 'پایپینگ ایستگاه های مسیر', 'لانچر و رسیور'], one: true, tabs: [['dash', 'داشبورد'], ['stations', 'ایستگاه‌ها'], ['daily', 'کارکرد روزانه'], ['welders', 'جوشکاران و NDT', 'جوشکاران']] },
  { module: 'pssr', fa: 'آمادگی راه‌اندازی', say: ['امادگی راه اندازی', 'پیش راه اندازی', 'راه اندازی', 'پی اس اس ار', 'pssr'], one: true, list: 'punches', rows: ['پانچ'], tabs: [['dash', 'داشبورد آمادگی', 'داشبورد'], ['map', 'نقشهٔ آمادگی', 'نقشه'], ['systems', 'سیستم‌ها', 'سیستم'], ['punches', 'پانچ‌لیست', 'پانچ'], ['settings', 'تنظیمات']] },
  { module: 'scheduling', fa: 'برنامه‌ریزی و کنترل زمان', say: ['برنامه ریزی و کنترل زمان', 'کنترل زمان', 'برنامه ریزی', 'برنامه زمان بندی', 'زمان بندی', 'کنترل پروژه'], one: true, tabs: [
    ['dash', 'داشبورد برنامه', 'داشبورد'], ['health', 'سلامت و منحنی S', 'منحنی اس', 'سلامت برنامه', 'منحنی پیشرفت'], ['lifeplan', 'مستر پلن چرخهٔ عمر', 'مستر پلن', 'مسترپلن'], ['import', 'ورود برنامه'], ['versions', 'نسخه‌ها و خط مبنا', 'خط مبنا', 'بیس لاین'], ['gantt', 'گانت', 'گانت چارت', 'نمودار گانت'], ['analysis', 'تحلیل انحراف', 'انحراف'], ['links', 'اتصال‌ها و آمادگی'], ['delay', 'تحلیل تأخیرات', 'تاخیرات'], ['resources', 'منابع و هیستوگرام', 'منابع', 'هیستوگرام'], ['edit', 'ویرایش برنامه']] },
  { module: 'basicdesign', fa: 'مدیریت طراحی پایه', say: ['مدیریت طراحی پایه', 'طراحی پایه', 'بیسیک'], one: true, list: 'register', tabs: [
    ['dash', 'داشبورد'], ['my', 'کارهای من'], ['register', 'فهرست مدارک', 'مدارک'], ['transmittals', 'ترانسمیتال'], ['validity', 'اعتبار فنی'], ['freeze', 'تثبیت طراحی', 'تثبیت'], ['contract', 'قرارداد'], ['statements', 'صورت‌وضعیت'], ['reports', 'گزارش‌ها', 'گزارش'], ['settings', 'تنظیمات']] },
  { module: 'engineering', fa: 'مهندسی و طراحی تفصیلی', say: ['مهندسی و طراحی تفصیلی', 'طراحی تفصیلی', 'مدیریت مهندسی', 'مهندسی', 'مدارک مهندسی'], one: true, list: 'register', rows: ['مدرک', 'مدارک', 'نقشه ها'], tabs: [
    ['dash', 'داشبورد مهندسی', 'داشبورد'], ['my', 'کارهای من'], ['register', 'فهرست مدارک', 'مدارک'], ['links', 'بسته‌های کاری'], ['impact', 'شش هفتهٔ آینده'], ['transmittals', 'ترانسمیتال'], ['validity', 'اعتبار فنی'], ['freeze', 'تثبیت طراحی', 'تثبیت'], ['reports', 'گزارش‌ها', 'گزارش'], ['settings', 'تنظیمات']] },
  { module: 'material', fa: 'کنترل و تأمین کالا', say: ['کنترل و تامین کالا', 'کنترل کالا', 'تامین کالا', 'مدیریت کالا', 'متریال', 'کالا', 'تدارکات'], one: true, list: 'packages:packages', rows: ['بسته خرید', 'بسته های خرید'], tabs: [
    ['dashboard', 'داشبورد'], ['myTasks:mine', 'کارهای من'], ['mto:match', 'نیاز و کنترل MTO', 'ام تی او'], ['packages:packages', 'بسته‌های خرید', 'خرید', 'خرید و سفارش گذاری'], ['packages:orders', 'سفارش‌های خرید', 'سفارش ها', 'سفارشات'], ['make:dossiers', 'پروندهٔ کالا'], ['make:inspections', 'بازرسی‌ها', 'بازرسی'], ['receive:shipments', 'محموله‌ها', 'محموله'], ['receive:receiving', 'رسید کالا', 'دریافت کالا'],
    ['stock:stock', 'موجودی انبار', 'موجودی', 'انبار'], ['stock:count', 'انبارگردانی'], ['use:usage', 'مصرف کالا', 'تحلیل مصرف', 'مصرف'], ['reports', 'گزارش‌ها', 'گزارش'], ['settings:roles', 'تنظیمات']] },
  { module: 'landacq', fa: 'تملک و آزادسازی اراضی', say: ['تملک و ازادسازی اراضی', 'ازادسازی اراضی', 'تحصیل اراضی', 'تملک اراضی', 'تملک', 'اراضی', 'ازادسازی', 'زمین'], list: 'parcels', rows: ['قطعه', 'پارسل'], tabs: [
    ['mytasks', 'کارهای من'], ['tower', 'برج کنترل'], ['map', 'نقشه'], ['parcels', 'قطعه‌ها', 'پارسل'], ['stations', 'ایستگاه‌ها'], ['crossings', 'عبور از تأسیسات', 'تقاطع ها', 'عبورها', 'مجوز عبور'], ['plan', 'برنامهٔ آزادسازی', 'برنامه'], ['schedule', 'تطبیق با برنامه'], ['fronts', 'جبهه‌های کاری', 'جبهه ها'], ['reports', 'گزارش‌ها', 'گزارش'], ['actions', 'اقدام‌ها', 'اقدام'], ['finance', 'مالی و بودجه', 'مالی', 'بودجه'], ['settings', 'تنظیمات']] },
  { module: 'stakeholders', fa: 'مدیریت ذی‌نفعان', say: ['مدیریت ذی نفعان', 'ذی نفعان', 'ذینفعان'], one: true, list: 'register', rows: ['ذی نفع', 'ذینفع', 'ذینفعان'], tabs: [['dash', 'داشبورد'], ['register', 'شناسنامهٔ ذی‌نفعان', 'فهرست', 'لیست'], ['grid', 'ماتریس قدرت و علاقه', 'ماتریس قدرت'], ['engagement', 'ماتریس سطح تعامل', 'سطح تعامل'], ['log', 'تعاملات و پیگیری‌ها', 'تعاملات'], ['concerns', 'نگرانی‌ها و انتظارات', 'نگرانی ها', 'انتظارات']] },
  { module: 'delivery', fa: 'راهبرد و روش اجرا', say: ['راهبرد و روش اجرا', 'روش اجرا', 'راهبرد اجرا'], one: true, tabs: [['dash', 'داشبورد تصمیم', 'داشبورد'], ['wizard', 'اطلاعات پروژه'], ['weights', 'وزن معیارها', 'وزن ها'], ['options', 'گزینه‌ها و راهبردها', 'گزینه ها'], ['scenarios', 'سناریو و حساسیت', 'سناریو'], ['report', 'گزارش توجیهی', 'گزارش'], ['decision', 'تصمیم و نسخه‌ها', 'تصمیم']] },
  { module: 'correspondence', fa: 'مکاتبات', say: ['مکاتبات', 'نامه ها', 'نامه نگاری', 'دبیرخانه'], list: 'letters', rows: ['نامه', 'نامه ها'], tabs: [['letters', 'نامه‌ها', 'نامه'], ['accords', 'توافق‌نامه‌ها', 'توافق نامه'], ['settings', 'تنظیمات']] },
  { module: 'supervision', fa: 'حضور و غیاب دستگاه نظارت', say: ['حضور و غیاب دستگاه نظارت', 'حضور و غیاب', 'دستگاه نظارت'], tabs: [['me', 'ورود و خروج من', 'ورود و خروج'], ['month', 'حضور و غیاب ماه', 'ماه'], ['facilities', 'تسهیلات'], ['menu', 'منوی غذا', 'غذا'], ['report', 'گزارش ماه', 'گزارش'], ['roster', 'نفرات و خودروها', 'نفرات', 'خودروها'], ['settings', 'تنظیمات']] },
  { module: 'missions', fa: 'مأموریت و گزارش بازدید', say: ['ماموریت و گزارش بازدید', 'ماموریت اداری', 'ماموریت ها', 'ماموریت', 'گزارش بازدید'], list: 'list', rows: ['ماموریت'], tabs: [['dashboard', 'داشبورد'], ['list', 'مأموریت‌ها', 'فهرست', 'لیست'], ['findings', 'یافته‌ها', 'یافته'], ['plans', 'الگوهای بازدید', 'الگوی بازدید'], ['sets', 'سؤال‌ها']] },
  { module: 'office', fa: 'مدیریت دفاتر و صورت‌جلسات', say: ['مدیریت دفاتر و صورت جلسات', 'مدیریت دفاتر', 'مدیریت دفتر', 'دفتر مدیریت', 'ماژول دفتر'], list: 'minutes', rows: ['صورت جلسه', 'صورت جلسات'], tabs: [
    ['dash', 'داشبورد دفتر', 'داشبورد'], ['requests', 'تماس‌ها و درخواست‌ها', 'تماس ها', 'درخواست های ملاقات'], ['meetings', 'جلسات و تقویم', 'تقویم جلسات', 'تقویم دفتر', 'جلسات دفتر'], ['committees', 'کارگروه‌ها و کمیته‌ها', 'کارگروه ها', 'کمیته ها'], ['mine', 'جلسات من'], ['minutes', 'صورت‌جلسات و مصوبات', 'صورت جلسات', 'صورت جلسه ها', 'مصوبات'], ['items', 'امور مهم و پیگیری‌ها', 'امور مهم'], ['reports', 'گزارش‌ها', 'گزارش'], ['settings', 'تنظیمات ارتباطات', 'تنظیمات']] },
  { module: 'executive', fa: 'مدیریت سبد پروژه‌ها', say: ['مدیریت سبد پروژه ها', 'مدیریت سبد', 'سبد پروژه ها', 'پورتفولیو', 'پرتفولیو', 'پورتفو'], tabs: [['dashboard', 'داشبورد'], ['overview', 'نمای کلی'], ['priority', 'اولویت‌بندی'], ['performance', 'عملکرد و پیش‌بینی', 'عملکرد'], ['scenario', 'سناریو و بودجه', 'سناریو'], ['resources', 'ظرفیت منابع'], ['issues', 'موانع و مسائل'], ['risk', 'ریسک و وابستگی', 'وابستگی ها'], ['decisions', 'تصمیم‌های سبد', 'تصمیم ها'], ['pipeline', 'مراحل چرخهٔ عمر']] },
  { module: 'reporting', fa: 'گزارش هوشمند و تحلیل', say: ['گزارش هوشمند و تحلیل', 'گزارش هوشمند', 'گزارش گیری', 'ماژول گزارش'], tabs: [['home', 'نمای مدیریتی'], ['reports', 'گزارش‌های دوره‌ای'], ['builder', 'گزارش‌ساز'], ['analysis', 'مرکز تحلیل'], ['settings', 'تنظیمات']] },
  { module: 'estimator', fa: 'برآورد پروژه‌ها', say: ['براورد پروژه ها', 'براورد هزینه', 'ماژول براورد', 'براورد'], tabs: [['library', 'کتابخانه'], ['calc', 'ماشین‌حساب‌ها', 'ماشین حساب']] },
  { module: 'routeplanner', fa: 'مسیریابی خطوط لوله', say: ['مسیریابی هوشمند خطوط لوله', 'مسیریابی هوشمند', 'مسیریابی'], tabs: [['dash', 'داشبورد'], ['projects', 'تعریف پروژه'], ['routes', 'مسیرهای اولیه'], ['layers', 'لایه‌های مکانی', 'لایه ها'], ['analysis', 'تحلیل مکانی و ریسک', 'تحلیل مکانی'], ['alt', 'مسیرهای جایگزین'], ['cost', 'برآورد هزینه'], ['compare', 'مقایسه و بهینه‌سازی', 'مقایسه'], ['report', 'گزارش توجیهی', 'گزارش']] },
  { module: 'competency', fa: 'ارزیابی شایستگی عوامل فنی', say: ['ارزیابی شایستگی عوامل فنی', 'ارزیابی شایستگی', 'شایستگی'], tabs: [['personnel', 'پرسنل', 'افراد']] },
  { module: 'admin', fa: 'مدیریت کاربران و داده‌های پایه', say: ['مدیریت کاربران', 'کاربران', 'داده های پایه', 'اطلاعات پایه'], tabs: [['users', 'کاربران'], ['roles', 'نقش‌ها', 'نقش ها و دسترسی'], ['masterdata:projects', 'پروژه‌ها', 'تعریف پروژه ها'], ['masterdata:organizations', 'سازمان‌ها', 'سازمان']] },
  { module: 'projectdashboard', fa: 'داشبورد پروژه', say: ['داشبورد پروژه'], one: true, tabs: [] },
  { module: 'healthcenter', fa: 'مرکز سلامت پروژه', say: ['مرکز سلامت پروژه', 'مرکز سلامت', 'سلامت پروژه'], one: true, tabs: [] },
  { module: 'stagegate', fa: 'چرخهٔ عمر (Stage-Gate)', say: ['چرخه عمر پروژه', 'چرخه عمر', 'استیج گیت', 'گیت ها'], one: true, tabs: [] },
  { module: 'pipepulse', fa: 'Farin Piping', say: ['فرین پایپینگ', 'پایپ پالس', 'farin piping', 'پایپینگ خط'], tabs: [] },
  { module: 'pipelinedigitaltwin', fa: 'دوقلوی دیجیتال', say: ['دوقلوی دیجیتال', 'دو قلوی دیجیتال', 'دوقلو', 'دیجیتال توین'], one: true, tabs: [] },
]

/** letters, digits and single spaces; the little hamza of «پروژهٔ» is not a letter */
export const plain = (s: string) => normalise(s.replace(/\u0654/g, '')).replace(/[-–—/\\+_()«»"'.:؛;!؟?،,*]/g, ' ').replace(/\s+/g, ' ').trim()
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const made = new Map<string, RegExp>()
/** the phrase as it may be said or written: joined or apart, one or many, with «ـش» or «ـم» */
export function phrase(p: string): RegExp {
  let r = made.get(p); if (r) return r
  r = new RegExp(`(?<![^ ])${plain(p).split(' ').map(esc).join(' ?')}(?: ?(?:هایش|هاشون|هایی|های|ها|ای|ی|اش|ش|م))?(?![^ ])`)
  made.set(p, r); return r
}
export interface Hit { place: Place; tab?: Tab; /** the words that named it */ said: string[]; rest: string }
const GENERIC = /^(داشبورد|تنظیمات|گزارش( ?ها)?|راهنما|فهرست|لیست|نقشه|برنامه|ماه|مالی|بودجه|منابع|تصمیم( ?ها)?|اقدام( ?ها)?|پیگیری( ?ها)?|شاخص( ?ها)?|پرداخت( ?ها)?|خرید|مصرف|سوابق|افراد|سیستم( ?ها)?|گزینه( ?ها)?|وزن( ?ها)?|دانش|پاسخ|پایش|ارزیابی|تقویم|اعلان|ماتریس|سناریو|مقایسه|قرارداد|انحراف|عملکرد|ایستگاه( ?ها)?|یافته( ?ها)?|نقش( ?ها)?|پروژه ?ها|رجیستر|کتابخانه|قواعد|کارهای من|برج کنترل|مدارک|نفرات|غذا|نگرانی ها|فرم ها|اعتبار فنی|تاخیرات|جوشکاران|صورت ?وضعیت|بازرسی( ?ها)?|گزارش توجیهی|کاربران)$/
function best(n: string, list: { say: string; of: number }[]): { of: number; m: string } | null {
  let hit: { of: number; m: string } | null = null
  for (const x of list) { const m = phrase(x.say).exec(n)?.[0]; if (m && (!hit || m.replace(/ /g, '').length > hit.m.replace(/ /g, '').length)) hit = { of: x.of, m } }
  return hit
}
const tabHit = (p: Place, n: string) => best(n, p.tabs.flatMap(([, fa, ...say], of) => [fa, ...say].map((s) => ({ say: s, of }))))
const cut = (n: string, m: string) => n.replace(m, ' ').replace(/\s+/g, ' ').trim()

/** the page that is meant; several when the same name stands in several modules */
export function placeIn(said: string, at: string | null = null): Hit[] {
  // «ریسک» after «مدیریت ریسک» is still its name, not one of its rows
  return read(said, at).map((h) => { const own = new Set(plain(`${h.place.fa} ${h.tab?.[1] ?? ''}`).split(' ').flatMap((w) => [w, w.replace(/(های|ها)$/, '')])); return h.said.length && h.rest.split(' ').some((w) => own.has(w)) ? { ...h, rest: h.rest.split(' ').filter((w) => !own.has(w) && w !== 'ها').join(' ') } : h })
}
function read(said: string, at: string | null): Hit[] {
  const n = plain(said), here = PLACES.find((p) => p.module === at), own = here && tabHit(here, n)
  const mod = best(n, PLACES.flatMap((p, of) => p.say.map((s) => ({ say: s, of }))))
  const size = (m?: { m: string } | null) => m?.m.replace(/ /g, '').length ?? 0
  // the tabs of the page one stands on come first, unless another module is named more fully
  // «تنظیمات در مکاتبات»: the module named after «در» holds the page named before it
  const at2 = / (?:در|توی?|از) (.+)$/.exec(n), inn = at2 && best(at2[1], PLACES.flatMap((p, of) => p.say.map((s) => ({ say: s, of })))), before = at2 ? n.slice(0, at2.index) : ''
  if (at2 && inn) { const p = PLACES[inn.of], t = tabHit(p, before); if (t) return [{ place: p, tab: p.tabs[t.of], said: [t.m, inn.m], rest: cut(`${cut(before, t.m)} ${cut(at2[1], inn.m)}`, '  ') }] }
  if (here && own && size(own) >= size(mod)) return [{ place: here, tab: here.tabs[own.of], said: [own.m], rest: cut(n, own.m) }]
  // a tab with a name of its own says its module too
  const far = PLACES.flatMap((p) => { const t = tabHit(p, n); return t && !GENERIC.test(t.m) && !GENERIC.test(plain(p.tabs[t.of][1])) ? [{ p, t }] : [] }), top = Math.max(0, ...far.map((x) => size(x.t)))
  if (top > size(mod)) return far.filter((x) => size(x.t) === top).map(({ p, t }) => {
    const rest = cut(n, t.m), name = best(rest, p.say.map((s) => ({ say: s, of: 0 })))
    return { place: p, tab: p.tabs[t.of], said: name ? [t.m, name.m] : [t.m], rest: name ? cut(rest, name.m) : rest, sure: !!name }
  }).sort((a, b) => Number(b.sure) - Number(a.sure)).filter((x, _, l) => !l[0].sure || x.sure).map(({ sure: _, ...x }) => x)
  if (!mod) return []
  const p = PLACES[mod.of], rest = cut(n, mod.m), t = tabHit(p, rest)
  return [t ? { place: p, tab: p.tabs[t.of], said: [mod.m, t.m], rest: cut(rest, t.m) } : { place: p, said: [mod.m], rest }]
}
/** the module whose rows are named: «ریسک‌های بحرانی» */
export function rowsIn(said: string): { place: Place; m: string } | null {
  const n = plain(said), h = best(n, PLACES.flatMap((p, of) => (p.rows ?? []).map((s) => ({ say: s, of }))))
  return h ? { place: PLACES[h.of], m: h.m } : null
}
