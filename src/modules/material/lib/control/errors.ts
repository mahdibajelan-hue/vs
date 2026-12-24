import { friendlyErrorMessage } from '../../../../lib/friendlyError'

/** Messages for the codes raised by the material-control functions and triggers. */
export const MATERIAL_ERROR_CODES: Record<string, string> = {
  not_allowed: 'نقش شما اجازهٔ این کار را ندارد', separation_of_duties: 'ثبت‌کننده نمی‌تواند همان مورد را تأیید کند', reason_required: 'نوشتن علت لازم است', resolution_required: 'نوشتن نتیجهٔ تعیین تکلیف لازم است',
  evidence_required: 'مدرک یا توضیح اثبات انجام کار لازم است', stage_locked: 'مرحلهٔ ارسال‌شده یا تأییدشده تغییر نمی‌کند', stage_not_applicable: 'این مرحله برای قلم غیرقابل‌اعمال است', already_submitted: 'مرحله در انتظار تأیید است',
  nothing_new_to_submit: 'مقدار جدیدی برای ارسال نیست', qty_exceeds_item: 'مقدار انجام‌شده از مقدار قلم بیشتر است', not_awaiting_decision: 'این مرحله در انتظار تصمیم نیست', insufficient_stock: 'موجودی قابل‌مصرف کافی نیست',
  qty_must_be_positive: 'مقدار باید بیشتر از صفر باشد', no_issue_mapping: 'این پروژه هنوز به ماژول مدیریت موانع و اقدامات متصل نشده است', no_risk_mapping: 'این پروژه هنوز به ماژول مدیریت ریسک متصل نشده است', no_sources: 'حداقل یک قلم انتخاب کنید',
  not_pending: 'این مورد دیگر در انتظار تصمیم نیست', target_not_found: 'رکورد مقصد پیدا نشد', risk_not_linked: 'این ریسک از متریال ایجاد یا به آن وصل نشده است',
  stage_not_backed: 'این مرحله پشتوانهٔ ثبت‌شده ندارد: برای مراحل سفارش تا ارسال باید سفارش خرید و برای ورود به کارگاه باید رسید انبار ثبت شده باشد',
  double_order_blocked: 'این قلم قبلاً به‌اندازهٔ نیاز در بسته یا سفارش آمده است؛ برای سفارش مجدد «استثنا» را با ذکر علت ثبت کنید',
  decision_invalid: 'این تصمیم برای این مغایرت ممکن نیست', settle_qty_invalid: 'مقدار جدید پیمان با تصمیم نمی‌خواند: در کسر کار باید کمتر و در اضافه کار بیشتر از مقدار فعلی پیمان باشد',
  change_pending: 'برای مقدار پیمان این قلم یک درخواست تغییر در انتظار تصمیم است؛ اول آن را در «کنترل MTO ← تغییرات» تأیید یا رد کنید', change_already_approved: 'تغییر مقدار پیمان این تصمیم تأیید شده است؛ برای برگرداندن آن، تغییر تازه‌ای از پروندهٔ قلم درخواست کنید',
  design_place_sum: 'جمع مقدار محل‌ها باید با مقدار همان ردیف طراحی برابر و هر مقدار بیشتر از صفر باشد',
  design_rev_required: 'شمارهٔ ویرایش طراحی را بنویسید', design_rev_exists: 'این ویرایش برای همین بخش قبلاً وارد شده است؛ شمارهٔ ویرایش تازه بنویسید یا پیش‌نویس قبلی را حذف کنید', design_open_lines: 'تا همهٔ ردیف‌ها تعیین تکلیف نشوند، ویرایش طراحی نهایی نمی‌شود', design_split_wrong: 'جمع سهم‌ها با مقدار ردیف طراحی یکی نیست', design_superseded: 'این ویرایش جایگزین شده و دیگر تغییر نمی‌کند',
  mrs_not_inspected: 'تا بازرسی ورودی همهٔ ردیف‌های سالم تمام نشود (ردیف در انتظار یا قرنطینه نماند)، MRS امضا نمی‌شود', mrs_nothing_sound: 'این رسید کالای سالم و پذیرفته‌شده ندارد', mrs_already_signed: 'این امضا قبلاً ثبت شده است',
  insufficient_in_store: 'موجودی این قلم در انبار انتخاب‌شده کمتر از این مقدار است؛ انبار مبدأ را عوض کنید یا اول انتقال ثبت کنید', reserved_for_other: 'این مقدار برای جبهه یا ایستگاه دیگری رزرو شده است؛ جبههٔ درست را در حواله بنویسید یا تخصیص را اصلاح کنید',
  signer_role_missing: 'یکی از امضاکنندگان نقش لازم را در این پروژه ندارد؛ نقش‌ها در «تنظیمات ← نقش‌ها و دسترسی» تعیین می‌شود', signers_must_differ: 'امضای سرپرست کارگاه و سرپرست نظارت باید از دو نفر باشد',
  mrs_locked: 'این رسید امضای MRS دارد و تغییر نمی‌کند؛ برای اصلاح، مدیر باید MRS را بازگشایی کند', part_qty_invalid: 'مقدار پذیرفته باید بیشتر از صفر و کمتر از مقدار ردیف باشد',
  signers_required: 'سرپرست کارگاه، سرپرست نظارت و انباردار باید مشخص شوند', previous_signature_missing: 'امضای مرحلهٔ قبلی هنوز ثبت نشده است', invalid_kind: 'نوع رکورد نامعتبر است', transfer_places_required: 'مبدأ و مقصد (دو انبار متفاوت) را مشخص کنید', work_op_required: 'نوع عملیات (مثلاً جوشکاری) را بنویسید',
}
export function explainMaterialError(error: { message: string }): string {
  const m = error.message ?? ''
  const hit = Object.keys(MATERIAL_ERROR_CODES).find((k) => m.includes(k))
  return hit ? MATERIAL_ERROR_CODES[hit] : friendlyErrorMessage(error)
}
