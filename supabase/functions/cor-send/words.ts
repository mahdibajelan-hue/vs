// The words of the messages a recipient outside gets. Shared with the tests.
const fa = (s: unknown) => String(s ?? '').replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
export const COMPANY = 'شرکت مهندسی و توسعه گاز ایران'
export interface Send { name: string; org: string; no: string; subject: string | null; secret: boolean; way: string; until: string; attach: boolean }
const day = (iso: string) => new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: 'Asia/Tehran', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso))
/** only an address of a site, without anything that could be more than that */
export const siteOf = (own: string | undefined, asked: unknown): string | null => { const s = own || String(asked ?? ''); return /^https:\/\/[a-z0-9.-]+(:\d+)?(\/[\w-]+)*\/?$/i.test(s) ? s.replace(/\/?$/, '/') : null }
export const linkOf = (site: string, token: string): string => `${site}?letter=${token}`
export const smsText = (x: Send, link: string): string => `سامانه فرین\nنامهٔ شمارهٔ ${fa(x.no)} برای شما صادر شده است:\n${link}`
const how = (x: Send) => (x.way === 'pin' ? 'برای دیدن نامه، رمزی را که فرستنده به شما می‌دهد وارد کنید.' : `برای دیدن نامه، کدی را که پس از باز کردن لینک به ${x.way === 'sms' ? 'تلفن همراه' : 'ایمیل'} شما فرستاده می‌شود وارد کنید.`)
export function mail(x: Send, link: string): { subject: string; text: string; html: string } {
  const head = [x.name || x.org, x.name && x.org].filter(Boolean).join('، '), what = `نامهٔ شمارهٔ ${fa(x.no)}${x.subject ? ` با موضوع «${x.subject}»` : ''} برای شما صادر شده است.`
  const more = [how(x), x.attach ? 'فایل نامه پیوست این ایمیل نیز هست.' : '', 'پس از دیدن نامه، دریافت آن را در همان صفحه اعلام فرمایید. اعلام وصول به معنی پذیرش مفاد نامه نیست.', `این لینک ویژهٔ شماست و تا ${day(x.until)} کار می‌کند؛ لطفاً آن را برای دیگران نفرستید.`].filter(Boolean)
  return {
    subject: `نامهٔ شمارهٔ ${fa(x.no)} — ${COMPANY}`, text: [head, 'با سلام و احترام،', what, link, ...more, COMPANY].filter(Boolean).join('\n\n'),
    html: `<div dir="rtl" lang="fa" style="font-family:Tahoma,Arial,sans-serif;font-size:15px;line-height:2;color:#1f2937;max-width:560px;margin:0 auto"><p style="border-bottom:3px solid #17365f;padding-bottom:10px;font-weight:bold;color:#17365f">${esc(COMPANY)}</p>${head ? `<p>${esc(head)}</p>` : ''}<p>با سلام و احترام،</p><p>${esc(what)}</p><p style="margin:24px 0"><a href="${esc(link)}" style="background:#17365f;color:#fff;text-decoration:none;padding:12px 26px;border-radius:10px;display:inline-block">دیدن نامه</a></p>${more.map((t) => `<p>${esc(t)}</p>`).join('')}<p style="color:#6b7280;font-size:12.5px">اگر دکمه کار نمی‌کند، این نشانی را در مرورگر باز کنید:<br><span dir="ltr">${esc(link)}</span></p></div>`,
  }
}
export const codeText = (code: string): string => `کد دیدن نامه: ${code}\nاین کد تا ۱۰ دقیقه معتبر است. آن را به کسی ندهید.\n${COMPANY}`
