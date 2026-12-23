import { useEffect, useState } from 'react'
import { Loader2, Printer } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { chainCheck, siteUrl } from '../../lib/esign'
import { formatJalaliFa } from '../../lib/jalali'
import { openPrintDocument } from '../../lib/printWindow'
import { LH_CSS, headHtml } from '../../modules/office/lib/letterhead'
import { GUIDE, GUIDE_FAQ, GUIDE_LEAD, GUIDE_LIMITS, GUIDE_SHORT, GUIDE_TITLE } from './guideText'

const fa = (n: number | string) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
interface State { t: string; v: string; ok: boolean; /** what to do so that the text holds */ fix?: string }

/** how the installation really stands now: what the text promises «when it is set» is answered here */
async function readState(): Promise<State[]> {
  const [sec, set, seals, anchors, docs, chain] = await Promise.all([
    supabase.from('sec_settings').select('login_2fa, sign_2fa').eq('id', 1).maybeSingle(), supabase.from('esg_settings').select('seal_public_key, anchor_to, alert_to').eq('id', 1).maybeSingle(),
    supabase.from('esg_seals').select('signed_pdf, tsa').limit(1000), supabase.from('esg_anchors').select('at').order('at', { ascending: false }).limit(1), supabase.from('esg_documents').select('id', { count: 'exact', head: true }).eq('status', 'signed'), chainCheck().catch(() => null)])
  const s = sec.data as { login_2fa: string; sign_2fa: boolean } | null, e = set.data as { seal_public_key: string | null; anchor_to: string[]; alert_to: string[] } | null, z = (seals.data ?? []) as { signed_pdf: boolean; tsa: boolean }[], last = (anchors.data as { at: string }[] | null)?.[0]?.at
  return [
    { t: 'ارتباط رمزشده', v: location.protocol === 'https:' ? 'برقرار' : 'برقرار نیست', ok: location.protocol === 'https:', fix: 'سامانه را با نشانی https باز کنید.' },
    { t: 'مرحلهٔ دوم هنگام ورود', v: { off: 'خاموش', optional: 'اختیاری', required: 'اجباری' }[s?.login_2fa ?? 'off'] ?? '—', ok: s?.login_2fa === 'required', fix: 'در «امنیت و پیامک» آن را اجباری کنید.' },
    { t: 'مرحلهٔ دوم برای امضاهای غیرمالی', v: s?.sign_2fa ? 'روشن' : 'خاموش', ok: !!s?.sign_2fa, fix: 'در «امنیت و پیامک» آن را روشن کنید.' },
    { t: 'کد یک‌بارمصرف برای صورت‌وضعیت‌ها', v: 'همیشه اجباری', ok: true },
    { t: 'کلید مهر سامانه', v: e?.seal_public_key ? 'فعال' : 'هنوز استفاده نشده', ok: !!e?.seal_public_key, fix: 'با ساخت اولین فایل رسمی فعال می‌شود.' },
    { t: 'فایل‌های مهرشدهٔ سرور', v: fa(z.filter((x) => x.signed_pdf).length), ok: z.some((x) => x.signed_pdf) },
    { t: 'مهر زمانی مستقل', v: z.some((x) => x.tsa) ? 'فعال' : 'فعال نیست', ok: z.some((x) => x.tsa), fix: 'روی سرور timestamp-setup.sh را اجرا کنید.' },
    { t: 'زنجیرهٔ سوابق', v: chain ? (chain.ok ? `سالم، ${fa(chain.checked)} رویداد` : 'ناسالم') : 'بررسی نشد', ok: !!chain?.ok, fix: 'برگهٔ «سوابق و زنجیره» را بررسی کنید.' },
    { t: 'آخرین هش روزانه', v: last ? formatJalaliFa(last.slice(0, 10)) : 'ثبت نشده', ok: !!last && Date.now() - +new Date(last) < 3 * 864e5, fix: 'در «سوابق و زنجیره» لنگر امروز را ثبت کنید.' },
    { t: 'گیرندگان هش روزانه', v: `${fa(e?.anchor_to?.length ?? 0)} نفر`, ok: (e?.anchor_to?.length ?? 0) >= 3, fix: 'دست‌کم سه نفر را در «سوابق و زنجیره» انتخاب کنید.' },
    { t: 'گیرندگان هشدار جعل', v: `${fa(e?.alert_to?.length ?? 0)} نفر`, ok: (e?.alert_to?.length ?? 0) > 0, fix: 'در «سوابق و زنجیره» انتخاب کنید.' },
    { t: 'اسناد امضاشده و معتبر', v: fa(docs.count ?? 0), ok: true },
  ]
}

/** «راهنما»: where the validity of a document comes from, to read here or to print and hand over */
export function Guide() {
  const [st, setSt] = useState<State[] | null>(null)
  useEffect(() => { let on = true; readState().then((x) => { if (on) setSt(x) }).catch(() => { if (on) setSt([]) }); return () => { on = false } }, [])
  const todo = st?.filter((x) => !x.ok && x.fix) ?? []
  return (
    <section className="esc-body esc-guide">
      <div className="esc-lead"><h3>{GUIDE_TITLE}</h3><p>{GUIDE_LEAD}</p>
        <ul>{GUIDE_SHORT.map((x) => <li key={x}>{x}</li>)}</ul>
        <button type="button" className="esc-btn" disabled={!st} onClick={() => openPrintDocument(guideHtml(st ?? []), { print: true })}>{st ? <Printer size={15} aria-hidden /> : <Loader2 size={15} className="animate-spin" />} چاپ راهنما</button></div>
      {todo.length > 0 && <div className="esc-lead is-todo" role="status"><h3>پیش از چاپ، این {fa(todo.length)} مورد را تکمیل کنید</h3><p>وضعیت واقعی تنظیمات در نسخهٔ چاپی هم می‌آید.</p><ul>{todo.map((x) => <li key={x.t}><b>{x.t}: {x.v}.</b> {x.fix}</li>)}</ul></div>}
      {GUIDE.map((p) => <article key={p.id} className="esc-lead"><h3>{p.title}</h3><p>{p.lead}</p><dl>{p.items.map((i) => <div key={i.t}><dt>{i.t}</dt><dd>{i.d}{i.k && <small> <bdi>{i.k}</bdi></small>}</dd></div>)}</dl></article>)}
      <article className="esc-lead"><h3>پرسش‌های رایج</h3><dl>{GUIDE_FAQ.map((x) => <div key={x.q}><dt>{x.q}</dt><dd>{x.a}</dd></div>)}</dl></article>
      <article className="esc-lead"><h3>حدود این سامانه</h3><ul>{GUIDE_LIMITS.map((x) => <li key={x}>{x}</li>)}</ul></article>
      {st && st.length > 0 && <article className="esc-lead"><h3>وضعیت فعلی تنظیمات</h3><dl>{st.map((x) => <div key={x.t}><dt>{x.t}</dt><dd>{x.v}</dd></div>)}</dl></article>}
    </section>
  )
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const rows = (x: [string, string, string?][]) => `<table>${x.map(([a, b, k]) => `<tr><th>${esc(a)}</th><td>${esc(b)}${k ? ` <small dir="auto">${esc(k)}</small>` : ''}</td></tr>`).join('')}</table>`
const list = (x: string[]) => `<ul>${x.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`
export function guideHtml(st: State[]): string {
  const now = new Date(), today = formatJalaliFa(new Date(+now + 3.5 * 36e5).toISOString().slice(0, 10)), url = `${siteUrl()}?verify=`
  return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>${GUIDE_TITLE}</title><style>${LH_CSS}
  @page { size: A4; margin: 15mm 16mm 17mm; @bottom-center { content: 'صفحهٔ ' counter(page) ' از ' counter(pages); font: 8pt Vazirmatn, Tahoma; color: #595d6c; } }
  body { font-size: 10.2pt; line-height: 1.95; } h1 { margin: 6mm 0 2mm; font-size: 17pt; color: var(--navy); line-height: 1.5; } h2 { margin: 7mm 0 1mm; font-size: 12.5pt; color: var(--navy); break-after: avoid; } p { margin: 0 0 2mm; break-after: avoid; }
  table { width: 100%; border-collapse: collapse; } tr { break-inside: avoid; } th, td { border-top: .7px solid var(--line); padding: 2mm 0; vertical-align: top; text-align: start; } th { width: 45mm; padding-inline-end: 5mm; font-weight: 700; color: var(--navy); } small { color: var(--muted); font-size: 8.6pt; }
  ul { margin: 1mm 0; padding-inline-start: 6mm; } li { break-inside: avoid; } .sum { background: var(--soft); padding: 3mm 4mm; } .faq th { width: 58mm; }
  @media screen { body { max-width: 190mm; margin: 10mm auto; padding: 0 8mm; } }</style></head><body>
  ${headHtml({ company: 'شرکت مهندسی و توسعهٔ گاز ایران', project: 'سامانهٔ فرین — مرکز اعتبار اسناد', meta: [['تاریخ', today]] })}
  <h1>${GUIDE_TITLE}</h1><p>${GUIDE_LEAD}</p><div class="sum">${list(GUIDE_SHORT)}</div>
  ${GUIDE.map((p) => `<h2>${esc(p.title)}</h2><p>${esc(p.lead)}</p>${rows(p.items.map((i) => [i.t, i.d, i.k]))}${p.id === 'check' ? `<p style="margin-top:2mm">نشانی راستی‌آزمایی: <bdi dir="ltr">${esc(url)}</bdi></p>` : ''}`).join('')}
  <h2>پرسش‌های رایج</h2><div class="faq">${rows(GUIDE_FAQ.map((x) => [x.q, x.a]))}</div>
  <h2>حدود این سامانه</h2>${list(GUIDE_LIMITS)}
  ${st.length ? `<h2>وضعیت تنظیمات در ${today}</h2>${rows(st.map((x) => [x.t, x.v]))}` : ''}</body></html>`
}
