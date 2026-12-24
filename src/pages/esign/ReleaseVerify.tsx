import { useEffect, useRef, useState } from 'react'
import { Loader2, ShieldAlert, ShieldCheck, ShieldQuestion, Upload } from 'lucide-react'
import { formatJalaliFa } from '../../lib/jalali'
import { releaseLook, sha256Hex, type ReleaseLook } from '../../lib/esign'
import './esign.css'

const STATE = { ok: 'جاری', review: 'جاری؛ ویرایش تازه در راه است', old: 'قدیمی؛ استفاده نشود', void: 'باطل؛ استفاده نشود' } as const, fa = (n: number) => n.toLocaleString('fa-IR')
/** the page behind the QR code of a package's list: which of its documents may still be used, and whether the files in hand are the right ones */
export function ReleaseVerify({ code }: { code: string }) {
  const [r, setR] = useState<ReleaseLook | null>(null), [err, setErr] = useState(''), [files, setFiles] = useState<{ name: string; no: string | null }[]>([]), [busy, setBusy] = useState(false), ref = useRef<HTMLInputElement>(null)
  useEffect(() => { releaseLook(code).then(setR).catch((e: unknown) => { const m = e instanceof Error ? e.message : String(e); setErr(navigator.onLine === false ? 'اتصال اینترنت نیست.' : /too_many/.test(m) ? 'تعداد بررسی‌ها زیاد بود؛ یک ساعت بعد دوباره تلاش کنید.' : m) }) }, [code])
  const docs = r?.docs ?? [], bad = docs.filter((d) => d.state === 'old' || d.state === 'void').length, wait = docs.filter((d) => d.state === 'review').length, dead = r?.status === 'void', tone = !r?.found || dead || bad ? 'bad' : wait ? 'wait' : 'ok'
  const check = async (l: File[]) => { if (!l.length) return; setBusy(true); const out: typeof files = []; for (const f of l) { const h = await sha256Hex(await f.arrayBuffer()), d = docs.find((x) => x.sha && x.sha === h); out.push({ name: f.name, no: d ? `${d.no} Rev ${d.rev}` : null }) } setFiles(out); setBusy(false) }
  return (
    <main className="esv" dir="rtl">
      <header className="esv-head"><img src={`${import.meta.env.BASE_URL ?? '/'}farin-logo.webp`} alt="" width={40} height={40} /><div><h1>راستی‌آزمایی بستهٔ مدارک</h1><p>مدارک مهرشدهٔ مهندسی، سامانهٔ فرین</p></div></header>
      {err && <p className="esv-err" role="alert">{err}</p>}
      {!r && !err && <Loader2 size={22} className="animate-spin" aria-label="در حال بررسی" />}
      {r && <section className={`esv-card esv-verdict is-${tone}`} role="status">{tone === 'ok' ? <ShieldCheck size={38} aria-hidden /> : tone === 'bad' ? <ShieldAlert size={38} aria-hidden /> : <ShieldQuestion size={38} aria-hidden />}
        <div><b>{!r.found ? 'این بسته در فرین ثبت نشده است' : dead ? 'این بسته باطل شده است' : bad ? `${fa(bad)} مدرک این بسته دیگر معتبر نیست` : wait ? `همهٔ مدارک جاری است؛ ویرایش تازهٔ ${fa(wait)} مدرک در راه است` : 'همهٔ مدارک این بسته جاری است'}</b><span>{!r.found ? 'کد ساختگی است یا درست خوانده نشده است.' : dead ? 'از مدارک آن بدون هماهنگی با دفتر فنی استفاده نکنید.' : bad ? r.next ? `ویرایش‌های تازه در بستهٔ ${r.next} تحویل شده است.` : 'ویرایش تازه را از دفتر فنی بگیرید.' : 'پیش از هر استفادهٔ مهم، دوباره بررسی کنید.'}</span></div>
        <code dir="ltr" className="esv-code">{code.trim().toUpperCase()}</code></section>}
      {r?.found && <section className="esv-card">
        <dl className="esv-facts"><div><dt>شمارهٔ بسته</dt><dd><bdi dir="ltr">{r.code}</bdi></dd></div><div><dt>گیرنده</dt><dd>{r.recipient}</dd></div><div><dt>تاریخ تحویل</dt><dd>{r.on ? formatJalaliFa(r.on.slice(0, 10)) : '—'}</dd></div><div><dt>گواهی تثبیت</dt><dd><bdi dir="ltr">{r.freeze}</bdi></dd></div></dl>
        <div className="esv-rl"><table><thead><tr><th>شماره مدرک</th><th>عنوان</th><th>Rev</th><th>وضعیت امروز</th></tr></thead><tbody>{docs.map((d) => <tr key={d.no}><td><bdi dir="ltr">{d.no}</bdi></td><td>{d.title}</td><td><bdi>{d.rev}</bdi></td><td className={d.state === 'ok' ? 'esv-ok' : d.state === 'review' ? undefined : 'esv-bad'}>{STATE[d.state]}</td></tr>)}</tbody></table></div>
      </section>}
      {r?.found && <section className="esv-card"><h2>فایل‌های در دست خود را بسنجید</h2><p>فایل‌ها در همین مرورگر بررسی می‌شوند و جایی ارسال نمی‌شوند.</p>
        <input ref={ref} type="file" multiple accept="application/pdf,.pdf" hidden onChange={(e) => { void check([...(e.target.files ?? [])]); e.target.value = '' }} /><div className="esv-acts"><button type="button" className="is-soft" disabled={busy} onClick={() => ref.current?.click()}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} aria-hidden />} انتخاب فایل‌های PDF</button></div>
        {files.length > 0 && <ul className="esv-rf">{files.map((f, i) => <li key={i} className={f.no ? 'esv-ok' : 'esv-bad'}><bdi>{f.name}</bdi>: {f.no ? <>همان فایل مهرشدهٔ <bdi dir="ltr">{f.no}</bdi> است.</> : 'جزو مدارک مهرشدهٔ این بسته نیست یا تغییر کرده است.'}</li>)}</ul>}</section>}
      <footer className="esv-foot">این صفحه آنچه را سامانهٔ فرین دربارهٔ این بسته ثبت کرده نشان می‌دهد.</footer>
    </main>)
}
