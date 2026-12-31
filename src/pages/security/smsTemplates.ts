export type TemplateKind = 'otp' | 'meeting_confirmed' | 'meeting_reminder' | 'letter' | 'issue_alert' | 'account'
/** the texts to register in SMS.ir («ارسال سریع»); the #NAMES# are what templateParams in supabase/functions/sms/send.ts sends */
export const smsTemplates = (site: string): { kind: TemplateKind; label: string; text: string }[] => [
  { kind: 'otp', label: 'کد یک‌بارمصرف (و پیامک آزمایشی)', text: 'سامانه فرین\nکد تأیید شما: #CODE#\nاین کد را به کسی ندهید.' },
  { kind: 'account', label: 'مشخصات ورود حساب تازه', text: `سامانه فرین\nمشخصات ورود شما\nنشانی: ${site}\nنام کاربری: #USER#@#HOST#\nرمز اولیه: #PASS#\nدر اولین ورود، رمز تازه‌ای انتخاب کنید.` },
  { kind: 'meeting_confirmed', label: 'هماهنگی جلسه', text: 'سامانه فرین\nجلسه «#TITLE#» برای #DATE# ساعت #TIME# هماهنگ شد.\nجزئیات در پیام‌رسان بله.' },
  { kind: 'meeting_reminder', label: 'یادآوری جلسه', text: 'سامانه فرین\nیادآوری: جلسه «#TITLE#» ساعت #TIME#\nمحل: #PLACE#' },
  { kind: 'letter', label: 'لینک نامه برای گیرندهٔ بیرونی', text: `شرکت مهندسی و توسعه گاز ایران\nنامه شماره #NUMBER# برای شما صادر شده است:\n${site}?letter=#TOKEN#` },
  { kind: 'issue_alert', label: 'هشدار موانع و اقدامات', text: 'سامانه فرین\nهشدار تازه: #TITLE#\nجزئیات در بخش موانع و اقدامات سامانه.' },
]
