export type AccordStatus = 'waiting' | 'accepted' | 'refused' | 'withdrawn' | 'ended'
export interface AccordRow { id: string; code: string; project_id: string | null; title: string; status: AccordStatus; /** signed by the other party alone (013) */ single?: boolean; sender_name: string; sender_org: string; party: string; party_name: string; party_title: string; party_org: string; sent_at: string; opened_at: string | null; answered_at: string | null; ended_at: string | null; mine: boolean; keeps: boolean }
export interface Accord extends AccordRow { body: string; project: string | null; sender_title: string; sender_sign: string | null; party_sign: string | null; sent_method: string; answer_method: string | null; note: string; end_reason: string }
/** what the person who has just come in has to sign before the letters of a project open to him */
export interface Due { id: string; status: 'waiting' | 'refused'; project_id: string; project: string; answered_at: string | null }
export interface AccordText { active: boolean; title: string; body: string; org: string; owner_title: string; owner_name?: string; updated_at?: string }
/** the agreement a letter's delivery rests on */
export interface LetterAccord { user: string; name: string; code: string; at: string }

export const ACCORD_FA: Record<AccordStatus, { label: string; tone: 'good' | 'warn' | 'bad' | 'neutral' }> = { waiting: { label: 'منتظر تأیید', tone: 'warn' }, accepted: { label: 'پذیرفته و امضاشده', tone: 'good' }, refused: { label: 'پذیرفته نشد', tone: 'bad' }, withdrawn: { label: 'پس گرفته شد', tone: 'neutral' }, ended: { label: 'پایان‌یافته', tone: 'neutral' } }
export const scopeText = (project: string | null | undefined): string => (project ? `نامه‌های پروژهٔ «${project}»` : 'نامه‌های همهٔ پروژه‌های میان دو طرف')

export const ACCORD_TITLE = 'توافق‌نامهٔ ابلاغ و مکاتبهٔ الکترونیکی'
/** the text offered to the administrator, who may change it; what is signed is kept word for word on the server */
export const ACCORD_BODY = `اینجانب، که نام، سمت و شرکتم در بالا آمده است، به نمایندگی از آن شرکت می‌پذیرم که مکاتبات رسمی این پروژه با کارفرما در سامانهٔ فرین به شرح زیر انجام شود:
۱. نشانی رسمی: کارتابل من در سامانهٔ فرین، نشانی رسمی شرکت برای دریافت نامه، ابلاغ، اخطار و ترانسمیتال این پروژه است. نامه‌ای که با امضای الکترونیکی سامانه به آن برسد، نامهٔ رسمی و کتبی به شمار می‌رود.
۲. زمان ابلاغ: نامه زمانی ابلاغ‌شده است که آن را در سامانه باز کنم یا وصول آن را اعلام کنم؛ و در هر حال، حداکثر با پایان سومین روز کاری پس از قرار گرفتن نامه در کارتابل من.
۳. پاسخ: پاسخ نامه‌ای را که مهلت پاسخ دارد، در همان مهلت و از طریق همین سامانه ثبت می‌کنم. پاسخی که از راه دیگری فرستاده شود، در سامانه نیز ثبت می‌شود.
۴. اعتبار سوابق: سوابق سامانه، شامل زمان قرار گرفتن نامه در کارتابل، باز شدن، اعلام وصول و پاسخ، معتبر و قابل استناد است، مگر آنکه خلاف آن ثابت شود.
۵. حفظ حقوق: باز کردن نامه یا اعلام وصول آن، به معنی پذیرش مفاد نامه نیست و حق پاسخ و اعتراض شرکت محفوظ است.
۶. حساب کاربری: مسئول نگهداری گذرواژه و رمز یک‌بارمصرف خود هستم و کاری که با حساب من انجام شود، کار خود من شمرده می‌شود. تغییر نماینده یا از دست رفتن دسترسی را بی‌درنگ و کتبی اعلام می‌کنم.
۷. اختلال: اگر سامانه در دسترس نباشد، نامه از راه‌های دیگر پیش‌بینی‌شده در قرارداد فرستاده می‌شود و زمان اختلال در مهلت‌ها حساب نمی‌شود.
۸. نسبت با قرارداد: این توافق‌نامه مکمل قرارداد است. اگر قرارداد برای سندی روش ابلاغ ویژه‌ای تعیین کرده باشد، همان روش مقدم است.
۹. مدت: این توافق‌نامه از زمان امضای من معتبر است و تا پایان قرارداد یا اعلام کتبی پایان آن ادامه دارد. پایان آن اثری بر نامه‌های پیشین ندارد و با آن، دسترسی من به مکاتبات این پروژه بسته می‌شود.
اختیار پذیرش این توافق‌نامه را از طرف شرکتی که نام آن در بالا آمده است دارم.`

/** what the other party declares with his code; the server writes the same words into the record (011_accords.sql) */
export const ACCEPT = 'متن این توافق‌نامه را خواندم و آن را می‌پذیرم. می‌دانم که از این پس باید به نامه‌هایی که در این سامانه به من می‌رسد، در مهلت خود پاسخ بدهم.'

/** «۱. نشانی رسمی: …» → its number, its heading and its words; other lines stay plain paragraphs */
export function clauses(body: string): { no: string; head: string; text: string }[] {
  return body.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = /^([۰-۹0-9]{1,2})[.)-]\s*(?:([^:：]{2,40})[:：]\s*)?(.+)$/.exec(l)
    return m ? { no: m[1], head: m[2] ?? '', text: m[3] } : { no: '', head: '', text: l }
  })
}
const MSG: Record<string, string> = {
  step_up_required: 'برای امضا، رمز یک‌بارمصرف لازم است؛ دوباره بزنید و رمز را وارد کنید.', step_up_cancelled: 'امضا انجام نشد؛ مرحلهٔ رمز لغو شد.', sign_suspended: 'امضای الکترونیکی شما تعلیق یا ابطال شده است؛ به مدیر سامانه خبر دهید.',
  accord_incomplete: 'عنوان، نام شرکت کارفرما و متن (دست‌کم ۱۰۰ نویسه) را کامل کنید.', accord_exists: 'با یکی از این افراد برای همین محدوده توافق‌نامه‌ای در جریان یا پذیرفته‌شده هست؛ او را از انتخاب بردارید.', accord_answered: 'وضعیت این توافق‌نامه پیش‌تر مشخص شده است؛ صفحه را تازه کنید.',
  accord_unread: 'نخست متن توافق‌نامه را باز کنید و بخوانید.', reason_required: 'نوشتن علت لازم است.', person_not_in_project: 'یکی از این افراد به این پروژه دسترسی ندارد، یا خود شما انتخاب شده‌اید.', not_allowed: 'این کار فقط با مدیر سامانه است.', not_found: 'توافق‌نامه پیدا نشد یا به آن دسترسی ندارید.',
}
export const explainAccord = (m: string): string => MSG[Object.keys(MSG).find((k) => new RegExp(`\\b${k}\\b`).test(m)) ?? ''] ?? 'انجام نشد؛ کمی بعد دوباره امتحان کنید.'
