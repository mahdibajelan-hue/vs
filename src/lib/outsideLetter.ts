import { supabase } from './supabaseClient'

/** The function that carries a letter to somebody without an account (functions/cor-send). Throws its one-word reason. */
export async function corSend<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('cor-send', { body })
  if (error) {
    let why = 'failed'
    try { why = String(((await (error as { context?: Response }).context?.json()) as { error?: string })?.error ?? 'failed') } catch { if (navigator.onLine === false) why = 'offline' }
    throw new Error(why)
  }
  return data as T
}
export const WHY: Record<string, string> = {
  unknown: 'این لینک شناخته نشد. آن را کامل از پیام فرستنده باز کنید.', expired: 'مهلت این لینک تمام شده است. از فرستنده لینک تازه بخواهید.', revoked: 'فرستنده این لینک را بسته است.', void: 'این نامه باطل شده است؛ به آن استناد نکنید.', locked: 'رمز بیش از اندازه اشتباه وارد شد. از فرستنده رمز تازه بخواهید.',
  closed: 'زمان این بازدید تمام شد؛ دوباره کد را وارد کنید.', wait: 'یک کد همین حالا فرستاده شد؛ یک دقیقه صبر کنید.', too_many: 'درخواست بیش از اندازه بود؛ یک ساعت دیگر دوباره تلاش کنید.', wrong_code: 'کد درست نیست.', expired_code: 'این کد تمام شده است؛ کد تازه بخواهید.', too_many_tries: 'این کد بیش از پنج بار اشتباه وارد شد؛ کد تازه بخواهید.',
  name: 'نام و نام خانوادگی خود را بنویسید.', channel_off: 'این راه ارسال هنوز روی سرور فعال نیست.', sms_cap_reached: 'سقف پیامک این ماه پر شده است.', sms_send_failed: 'پنل پیامک پیام را نپذیرفت.', mail_failed: 'سرور ایمیل پیام را نپذیرفت.', file_missing: 'فایل پیدا نشد؛ به فرستنده خبر دهید.', offline: 'اتصال اینترنت نیست.', failed: 'انجام نشد؛ کمی بعد دوباره تلاش کنید.', not_allowed: 'برای این کار مجوز ندارید.',
}
export const why = (e: unknown): string => { const m = e instanceof Error ? e.message : String(e); return WHY[m] ?? (m.startsWith('mail ') ? `${WHY.mail_failed} (${m.slice(5)})` : WHY.failed) }
