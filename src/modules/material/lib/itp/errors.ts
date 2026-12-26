import { explainMaterialError } from '../control/errors'

const CODES: Record<string, string> = {
  side_maker: 'تشکیل پرونده و تهیهٔ ITP با پیمانکار، مشاور، کارفرما یا مدیر متریال همین پروژه است؛ نقش را در تنظیمات ← نقش‌ها و دسترسی بدهید',
  side_contractor: 'این کار با پیمانکار است؛ نقش «پیمانکار» در تنظیمات ← نقش‌ها و دسترسی داده می‌شود', side_consultant: 'این کار با مشاور است؛ نقش «مشاور» را در این پروژه ندارید', side_employer: 'این کار با کارفرماست؛ نقش «کارفرما» یا سمت مدیر پروژه لازم است', side_manager: 'تأیید نهایی فقط با مدیر پروژهٔ کارفرماست (سمت «مدیر پروژه» در تیم پروژه)',
  itp_empty: 'ITP هیچ ایستگاهی ندارد', itp_too_long: 'ITP بیش از ۵۰۰ ایستگاه دارد', itp_row_invalid: 'یکی از ردیف‌های ITP شماره، مرحله یا عنوان ندارد یا کد آن نامعتبر است', itp_no_twice: 'شمارهٔ دو ایستگاه یکی است', itp_incomplete: 'فرم کامل نیست', itp_locked: 'این نسخهٔ ITP قفل است؛ برای تغییر، ویرایش تازه بسازید',
  itp_open: 'یک ویرایش باز از ITP وجود دارد؛ اول آن را به نتیجه برسانید', itp_no_control: 'هیچ ایستگاهی برای مشاور یا بازرس کد ندارد؛ کدهای H، W، A یا R را وارد کنید', itp_not_approved: 'تا ITP این کالا تصویب نشود، درخواست بازرسی ثبت نمی‌شود', approval_ref_required: 'شماره یا مرجع تصویب را بنویسید', template_not_approved: 'این الگو هنوز تصویب نشده است',
  serial_used: 'برای این شمارهٔ سریال پرونده وجود دارد', dossier_closed: 'این پرونده لغو شده است', dossier_has_records: 'این پرونده سابقهٔ بازرسی دارد و لغو نمی‌شود',
  point_not_asked: 'این ایستگاه برای مشاور یا بازرس کنترلی ندارد', point_done: 'این ایستگاه قبلاً گذشته است', point_busy: 'این ایستگاه درخواست باز دارد', ncr_not_answered: 'اول به NCR این ایستگاه پاسخ دهید، سپس بازرسی مجدد بخواهید',
  hold_needs_visit: 'ایستگاه Hold بدون بازدید بازرس بسته نمی‌شود؛ بازرس را تخصیص دهید یا پیمانکار Waiver بخواهد', witness_not_due: 'این Witness را فقط وقتی می‌توان با مدارک بست که دعوت در مهلت مقرر بوده، تاریخ آن گذشته و گزارش سازنده پیوست شده باشد', inspector_expired: 'اعتبار حساب این بازرس تمام شده یا غیرفعال است', inspector_conflict: 'این شخص در همین پروژه سمت یا نقش دیگری دارد و نمی‌تواند بازرس شخص ثالث باشد',
  verdict_rejected: 'نتیجهٔ بازرس «مردود» است؛ پذیرش کامل ممکن نیست', not_your_visit: 'این بازرسی به شما تخصیص داده نشده است', not_your_goods: 'فقط بازرسی که همین کالا را بازرسی کرده Release Note صادر می‌کند', result_note_required: 'برای هر نتیجه‌ای جز «قبول»، شرح لازم است', date_past: 'تاریخ پیشنهادی گذشته است', date_future: 'تاریخ بازرسی نمی‌تواند در آینده باشد',
  waiver_reason: 'دلیل عبور را کامل بنویسید (دست‌کم ۲۰ نویسه)', waiver_handling: 'این ایستگاه مغایرت باز دارد؛ تعیین کنید با آن چه می‌شود', ncr_needs_visit: 'ایستگاه مردود با مدرک بسته نمی‌شود؛ بازرسی مجدد یا Waiver لازم است', ncr_goods: 'این NCR به پروندهٔ کالا وصل است و فقط همان‌جا جلو می‌رود',
  release_qty: 'مقدار ترخیص از مقدار باقی‌ماندهٔ پرونده بیشتر است', book_locked: 'Final Book تحویل و قفل شده است؛ برای مدرک تازه آن را با ذکر علت بازگشایی کنید', book_not_complete: 'هنوز مدرک الزامی باقی مانده است', doc_expired: 'اعتبار این مدرک گذشته است', doc_has_files: 'این سطر مدرک یا سابقه دارد و حذف نمی‌شود', file_invalid: 'یکی از فایل‌ها به این پروژه تعلق ندارد', step_up_required: 'برای این امضا رمز یک‌بارمصرف لازم است', log_kept: 'سابقه تغییر نمی‌کند', inspection_open: 'یک بازرسی یا Waiver باز وجود دارد؛ پس از بسته‌شدن آن ادامه دهید',
}
export function explainItpError(error: { message: string }): string {
  const m = error.message ?? ''
  const lock = m.match(/station_locked:(\S+)/)
  if (lock) return `این ایستگاه قفل است؛ اول ایستگاه ${lock[1]} باید بگذرد`
  const paper = m.match(/paper_missing:(.+)/)
  if (paper) return `مدرک لازم پیوست نشده است: ایستگاه ${paper[1]}`
  const gap = m.match(/release_gap:(.+)/)
  if (gap) return `هنوز آمادهٔ ترخیص نیست: ${gap[1]}`
  const hit = Object.keys(CODES).find((k) => m.includes(k))
  return hit ? CODES[hit] : explainMaterialError(error)
}
