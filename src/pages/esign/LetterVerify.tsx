import { useEffect, useRef, useState } from 'react'
import { Loader2, ShieldAlert, ShieldCheck, ShieldQuestion, Upload } from 'lucide-react'
import { formatJalaliFa } from '../../lib/jalali'
import { sha256Hex } from '../../lib/esign'
import { supabase } from '../../lib/supabaseClient'
import './esign.css'

interface Look { found: boolean; dir?: 'out' | 'in'; their_no?: string; status?: 'issued' | 'void'; no?: string; date?: string | null; sha?: string | null; subject?: string; to?: string; from?: string; project?: string }
/** The page behind the QR code of a letter: is it genuine and still valid, and is the file in hand the letter that was issued. No sign-in. */
export function LetterVerify({ code }: { code: string }) {
  const check = new URLSearchParams(location.search).get('k') ?? ''
  const [r, setR] = useState<Look | null>(null), [err, setErr] = useState(''), [file, setFile] = useState<{ name: string; ok: boolean } | null>(null), ref = useRef<HTMLInputElement>(null)
  useEffect(() => { void supabase.rpc('cor_look', { p_code: code, p_check: check || null }).then(({ data, error }) => { if (error || !data) setErr(navigator.onLine === false ? 'اتصال اینترنت نیست.' : 'بررسی انجام نشد؛ کمی بعد دوباره تلاش کنید.'); else setR(data as Look) }) }, [code, check])
  const ok = r?.found && r.status === 'issued'
  // the code alone shows that such a letter exists, not that the sheet or file in hand is the same: only the file's hash does
  const tone = !ok || file?.ok === false ? 'bad' : file?.ok ? 'ok' : 'wait'
  const facts = r?.found ? ([['شماره', (r.no ?? '').replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])], ['شمارهٔ فرستنده', r.their_no], ['تاریخ', r.date ? formatJalaliFa(r.date) : ''], ['موضوع', r.subject], ['گیرنده', r.to], [r.dir === 'in' ? 'فرستنده' : 'امضاکننده', r.from], ['پروژه', r.project]] as [string, string | undefined][]).filter(([, v]) => v) : []
  return (
    <main className="esv" dir="rtl">
      <header className="esv-head"><img src={`${import.meta.env.BASE_URL ?? '/'}farin-logo.webp`} alt="" width={40} height={40} /><div><h1>راستی‌آزمایی نامه</h1><p>نامه‌های ثبت‌شده در سامانهٔ فرین</p></div></header>
      {err && <p className="esv-err" role="alert">{err}</p>}
      {!r && !err && <Loader2 size={22} className="animate-spin" aria-label="در حال بررسی" />}
      {r && <section className={`esv-card esv-verdict is-${tone}`} role="status">{tone === 'ok' ? <ShieldCheck size={38} aria-hidden /> : tone === 'bad' ? <ShieldAlert size={38} aria-hidden /> : <ShieldQuestion size={38} aria-hidden />}
        <div><b>{!r.found ? 'این نامه در فرین ثبت نشده است' : !ok ? 'این نامه باطل شده است' : file?.ok === false ? 'فایل شما با نامهٔ ثبت‌شده یکی نیست' : file?.ok ? (r.dir === 'in' ? 'همان فایل ثبت‌شده است' : 'این نامه اصیل و دست‌نخورده است') : 'نامه‌ای با این شناسه ثبت و معتبر است'}</b><p>{!r.found ? 'کد را با نامه مقایسه کنید.' : !ok ? 'به این نامه استناد نکنید.' : file?.ok === false ? 'فایل پس از صدور تغییر کرده یا دوباره ذخیره شده است؛ به آن استناد نکنید.' : file?.ok ? 'فایل شما بیت‌به‌بیت همان است که در سامانه ثبت شده است.' : `اسکن، خود برگه را نمی‌بیند. موارد زیر را با نامهٔ در دست خود مقایسه کنید${r.sha ? ' و برای اطمینان کامل، فایل PDF را بسنجید' : ''}.`}</p></div>
        <code dir="ltr" className="esv-code">{code.trim().toUpperCase()}</code></section>}
      {facts.length > 0 && <section className="esv-card"><dl className="esv-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd><bdi>{v}</bdi></dd></div>)}</dl></section>}
      {r?.found && r.sha && <section className="esv-card"><h2>فایل نامه را بسنجید</h2><p>فایل PDF در همین مرورگر بررسی می‌شود و جایی ارسال نمی‌شود.</p>
        <input ref={ref} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void f.arrayBuffer().then(sha256Hex).then((h) => setFile({ name: f.name, ok: h === r.sha })) }} />
        <div className="esv-acts"><button type="button" className="is-main" onClick={() => ref.current?.click()}><Upload size={16} /> انتخاب فایل</button></div>
        {file && <ul className="esv-rf"><li className={file.ok ? 'esv-ok' : 'esv-bad'}><bdi>{file.name}</bdi>: {file.ok ? 'همان نامهٔ صادرشده است.' : 'با نامهٔ صادرشده یکی نیست.'}</li></ul>}</section>}
      <footer className="esv-foot">این صفحه آنچه را سامانهٔ فرین دربارهٔ این نامه ثبت کرده نشان می‌دهد.</footer>
    </main>)
}
