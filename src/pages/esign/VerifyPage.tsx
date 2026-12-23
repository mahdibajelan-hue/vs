import { useEffect, useRef, useState } from 'react'
import { BadgeCheck, CircleAlert, FileCheck2, FileSearch, KeyRound, Loader2, PackageCheck, Search, ShieldAlert, ShieldCheck, Upload } from 'lucide-react'
import { formatJalaliFa } from '../../lib/jalali'
import { AUTH_FA, DOC_CLASS, DOC_STATUS, DOC_TYPE, checkFile, sha256Hex, shortHash, verify, type VerifyResult } from '../../lib/esign'
import { canonical } from '../../../supabase/functions/esign/seal.ts'
import './esign.css'

const fa = (n: number | string) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const when = (iso?: string | null) => (iso ? `${formatJalaliFa(iso.slice(0, 10))}، ${new Date(iso).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' })}` : '—')
const FACT_FA: Record<string, string> = { no: 'شمارهٔ صورت‌وضعیت', contract: 'شمارهٔ قرارداد', cutoff: 'تاریخ مبنا', this: 'کارکرد این صورت‌وضعیت', payable: 'خالص قابل پرداخت' }
const STATE_FA: Record<string, string> = { pending: 'در انتظار', signed: 'امضا کرد', rejected: 'مخالفت کرد', skipped: 'امضا نکرد' }

/**
 * «راستی‌آزمایی سند»: public (no sign-in). From the QR code on a document or its code: is it a document of Farin, its
 * state, its versions with their SHA-256, who signed in which role, when and how, and whether the stored content still
 * matches its hash. A file can be checked against it (its SHA-256 is computed in this browser; the file itself is not
 * sent anywhere), and an evidence package's seal can be checked with the system's public key. The title and content
 * show only to people allowed to see the document.
 */
export function VerifyPage({ initialCode }: { initialCode: string }) {
  const [code, setCode] = useState(initialCode)
  const [r, setR] = useState<VerifyResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [file, setFile] = useState<{ name: string; sha: string; res: Awaited<ReturnType<typeof checkFile>> } | null>(null)
  const [pkg, setPkg] = useState<{ ok: boolean; why: string } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const pkgRef = useRef<HTMLInputElement>(null)

  const look = async (c: string) => {
    const v = c.trim().toUpperCase()
    if (!v) return
    setBusy(true); setErr(''); setFile(null); setPkg(null)
    try {
      setR(await verify(v))
      const u = new URL(location.href); u.searchParams.set('verify', v); history.replaceState(null, '', u)
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  useEffect(() => { if (initialCode) void look(initialCode) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const onFile = async (f: File | undefined) => {
    if (!f || !r?.code) return
    setBusy(true)
    try { const sha = await sha256Hex(await f.arrayBuffer()); setFile({ name: f.name, sha, res: await checkFile(r.code, sha) }) }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  const onPackage = async (f: File | undefined) => {
    if (!f) return
    try {
      const p = JSON.parse(await f.text()) as { manifest?: unknown; seal?: { alg: string; public_key: string; signature: string } | null }
      if (!p.manifest || !p.seal) { setPkg({ ok: false, why: 'این فایل، بستهٔ اثبات مُهرشدهٔ فرین نیست (مُهر ندارد).' }); return }
      const known = r?.seal_public_key
      if (known && known !== p.seal.public_key) { setPkg({ ok: false, why: 'کلید مُهر این بسته با کلید رسمی سامانه یکی نیست.' }); return }
      const raw = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
      const key = await crypto.subtle.importKey('raw', raw(p.seal.public_key) as BufferSource, { name: 'Ed25519' }, false, ['verify'])
      const ok = await crypto.subtle.verify({ name: 'Ed25519' }, key, raw(p.seal.signature) as BufferSource, new TextEncoder().encode(canonical(p.manifest)))
      setPkg(ok ? { ok: true, why: known ? 'مُهر سامانه معتبر است و محتوای بسته پس از صدور تغییر نکرده است.' : 'امضای بسته با کلید درون آن درست است (کلید رسمی سامانه هنوز اعلام نشده است).' }
                : { ok: false, why: 'مُهر با محتوای بسته جور نیست: بسته پس از صدور تغییر کرده یا ساختگی است.' })
    } catch (e) {
      setPkg({ ok: false, why: /Ed25519|algorithm|NotSupported/i.test(String(e)) ? 'این مرورگر بررسی امضای Ed25519 را پشتیبانی نمی‌کند؛ با مرورگر به‌روز (Chrome، Firefox یا Safari تازه) امتحان کنید.' : 'فایل بسته خوانده نشد.' })
    }
  }

  const st = r?.status ? DOC_STATUS[r.status] : null
  const latest = r?.versions?.[0]
  return (
    <main className="esv" dir="rtl">
      <header className="esv-head">
        <img src={`${import.meta.env.BASE_URL ?? '/'}farin-logo.webp`} alt="" width={40} height={40} />
        <div><h1>راستی‌آزمایی سند</h1><p>مرکز اعتبار اسناد و امضای الکترونیکی سامانهٔ فرین</p></div>
      </header>

      <form className="esv-search" onSubmit={(e) => { e.preventDefault(); void look(code) }}>
        <label htmlFor="esv-code">شناسهٔ سند</label>
        <div><input id="esv-code" dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} placeholder="FD-XXXXXXXXXX" autoComplete="off" spellCheck={false} />
          <button type="submit" disabled={busy}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} aria-hidden />} بررسی</button></div>
      </form>
      {err && <p className="esv-err" role="alert">{err}</p>}

      {r && !r.found && <section className="esv-card esv-none"><ShieldAlert size={28} aria-hidden /><div><b>سندی با این شناسه در فرین ثبت نشده است</b><span>شناسه را دوباره بررسی کنید. سندی که این‌جا پیدا نشود، از سامانهٔ فرین صادر نشده یا شناسهٔ آن نادرست است.</span></div></section>}

      {r?.found && st && (
        <>
          <section className={`esv-card esv-verdict is-${st.tone}`}>
            {st.tone === 'ok' ? <ShieldCheck size={34} aria-hidden /> : st.tone === 'bad' ? <ShieldAlert size={34} aria-hidden /> : <BadgeCheck size={34} aria-hidden />}
            <div>
              <span className="esv-k">وضعیت</span>
              <b>{st.fa}</b>
              <span>{DOC_TYPE[r.type ?? ''] ?? r.type} · {DOC_CLASS[r.class ?? ''] ?? r.class}{r.title ? ` · ${r.title}` : ''}{r.source_code ? ` (${r.source_code})` : ''}</span>
              {!r.can_see && <small>عنوان و محتوای سند فقط برای افراد مجاز (پس از ورود) نمایش داده می‌شود.</small>}
              {r.status === 'revoked' && <small>ابطال: {when(r.revoked_at)}{r.revoke_reason ? ` — ${r.revoke_reason}` : ''}</small>}
              {latest && <small>محتوای ثبت‌شده {latest.intact ? 'با هش خود یکی است ✓' : 'با هش خود یکی نیست ✗ (دستکاری در سوابق)'}</small>}
            </div>
            <code dir="ltr" className="esv-code">{r.code}</code>
          </section>

          {r.facts && r.facts.length > 0 && (
            <section className="esv-card">
              <h2>با برگهٔ خود مقایسه کنید</h2>
              <p>این ارقام از محتوای امضاشده خوانده شده است و باید با برگه یکی باشد.</p>
              <dl className="esv-hashes">{r.facts.map((f) => <div key={f.k}><dt>{FACT_FA[f.k] ?? f.k}</dt><dd><b>{f.k === 'cutoff' ? (f.v ? formatJalaliFa(f.v) : '—') : f.k === 'this' || f.k === 'payable' ? `${Number(f.v).toLocaleString('fa-IR')} ریال` : f.k === 'no' ? fa(f.v) : <bdi>{f.v || '—'}</bdi>}</b></dd></div>)}</dl>
            </section>
          )}

          {r.versions?.map((v) => (
            <section key={v.version} className="esv-card">
              <h2>نسخهٔ {fa(v.version)} <em className={`esv-chip is-${DOC_STATUS[v.status]?.tone}`}>{DOC_STATUS[v.status]?.fa}</em></h2>
              <dl className="esv-hashes">
                <div><dt>هش محتوا (SHA-256)</dt><dd dir="ltr"><code>{v.content_sha256}</code></dd></div>
                <div><dt>هش فایل نهایی</dt><dd dir="ltr">{v.pdf_sha256 ? <code>{v.pdf_sha256}</code> : <span className="esv-dim">ثبت نشده</span>}</dd></div>
                <div><dt>باز شدن / بسته شدن</dt><dd>{when(v.opened_at)} — {when(v.closed_at)}</dd></div>
                <div><dt>تمامیت محتوا</dt><dd className={v.intact ? 'esv-ok' : 'esv-bad'}>{v.intact ? 'سالم' : 'ناسازگار با هش'}</dd></div>
              </dl>
              <table className="esv-sigs">
                <thead><tr><th>امضاکننده</th><th>نقش</th><th>نتیجه</th><th>زمان</th><th>روش احراز هویت</th></tr></thead>
                <tbody>
                  {v.signatures.map((g, i) => (
                    <tr key={`s${i}`}><td>{g.name}{g.position ? <small> — {g.position}</small> : null}</td><td>{g.role}</td>
                      <td className={g.decision === 'approve' ? 'esv-ok' : 'esv-bad'}>{g.decision === 'approve' ? 'تأیید و امضا' : 'مخالفت'}{!g.hash_ok && ' (هش ناسازگار)'}</td>
                      <td>{when(g.signed_at)}</td><td>{AUTH_FA[g.auth] ?? g.auth}{g.legacy && <small> (سابقهٔ پیشین)</small>}</td></tr>
                  ))}
                  {v.signers.filter((s) => s.state !== 'signed' && s.state !== 'rejected').map((s, i) => (
                    <tr key={`p${i}`} className="esv-dim"><td>{s.name}</td><td>{s.role}</td><td>{STATE_FA[s.state] ?? s.state}</td><td>—</td><td>—</td></tr>
                  ))}
                  {!v.signatures.length && !v.signers.length && <tr><td colSpan={5} className="esv-dim">امضایی ثبت نشده است.</td></tr>}
                </tbody>
              </table>
            </section>
          ))}

          <section className="esv-card esv-tools">
            <div>
              <h2><FileSearch size={17} aria-hidden /> این فایل همان سند است؟</h2>
              <p>فایل PDF سند را انتخاب کنید. هش آن در همین مرورگر محاسبه می‌شود و فقط هش (نه خود فایل) با سوابق مقایسه می‌شود.</p>
              <input ref={fileRef} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
              <button type="button" onClick={() => fileRef.current?.click()} disabled={busy}><Upload size={15} aria-hidden /> انتخاب فایل</button>
              {file && (
                <div className={`esv-result ${file.res.match ? 'is-ok' : 'is-bad'}`} role="status">
                  {file.res.match ? <FileCheck2 size={18} aria-hidden /> : <CircleAlert size={18} aria-hidden />}
                  <span><b>{file.res.match ? `همان نسخهٔ ${fa(file.res.version ?? 0)} است (${DOC_STATUS[file.res.status!]?.fa ?? ''})` : 'با هیچ نسخهٔ ثبت‌شدهٔ این سند یکی نیست'}</b>
                    <small dir="ltr">{file.name} · SHA-256 {shortHash(file.sha)}</small>
                    {!file.res.match && <small>اگر فایل از سامانه دریافت شده و بعد ویرایش، دوباره ذخیره یا چاپ و اسکن شده باشد، هش آن عوض می‌شود.</small>}</span>
                </div>
              )}
            </div>
            <div>
              <h2><PackageCheck size={17} aria-hidden /> بررسی بستهٔ اثبات امضا</h2>
              <p>فایل JSON بستهٔ اثبات را انتخاب کنید تا مُهر رمزنگاری‌شدهٔ سامانه (Ed25519) روی آن بررسی شود.</p>
              <input ref={pkgRef} type="file" accept="application/json,.json" hidden onChange={(e) => void onPackage(e.target.files?.[0])} />
              <button type="button" onClick={() => pkgRef.current?.click()}><Upload size={15} aria-hidden /> انتخاب بسته</button>
              {pkg && <div className={`esv-result ${pkg.ok ? 'is-ok' : 'is-bad'}`} role="status">{pkg.ok ? <BadgeCheck size={18} aria-hidden /> : <CircleAlert size={18} aria-hidden />}<span><b>{pkg.ok ? 'مُهر معتبر است' : 'مُهر تأیید نشد'}</b><small>{pkg.why}</small></span></div>}
              {r.seal_public_key && <p className="esv-key"><KeyRound size={13} aria-hidden /> کلید عمومی مُهر سامانه: <code dir="ltr">{r.seal_public_key}</code></p>}
            </div>
          </section>
        </>
      )}

      <footer className="esv-foot">
        این صفحه آنچه را سامانهٔ فرین دربارهٔ سند ثبت کرده نشان می‌دهد: شناسه، نسخه‌ها، هش‌ها و امضاها (هر امضا به هش همان نسخه بسته است و با رضایت صریح و مرحلهٔ دوم احراز هویت ثبت شده). این صفحه به‌تنهایی گواهی «امضای الکترونیکی مطمئن» به معنای قانون تجارت الکترونیکی نیست.
      </footer>
    </main>
  )
}
