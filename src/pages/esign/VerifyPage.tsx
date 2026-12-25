import { useCallback, useEffect, useRef, useState } from 'react'
import { BadgeCheck, CircleAlert, FileSearch, FileText, KeyRound, Loader2, PackageCheck, Search, ShieldAlert, ShieldCheck, ShieldQuestion, Stamp, Upload } from 'lucide-react'
import { formatJalaliFa } from '../../lib/jalali'
import { tehranDateTime } from '../../lib/today'
import { AUTH_FA, DOC_CLASS, DOC_STATUS, DOC_TYPE, checkFile, figures, noteForged, sealedPdf, sha256Hex, shortHash, stampLook, verify, verifyReport, type FileCheck, type VerifyResult } from '../../lib/esign'
import { checkMark, type Mark } from '../../../supabase/functions/esign/mark.ts'
import { canonical } from '../../../supabase/functions/esign/seal.ts'
import { VERDICT, verdictOf } from './verdict'
import { CompareFigures, type FigureRow } from './CompareFigures'
import { ComparePages } from './lab/ComparePages'
import { ReleaseVerify } from './ReleaseVerify'
import { LetterVerify } from './LetterVerify'
import { StampVerify } from './StampVerify'
import './esign.css'

const fa = (n: number | string) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const when = (iso?: string | null) => (iso ? tehranDateTime(iso) : '—')
const FACT_FA: Record<string, string> = { docs: 'تعداد مدارک', no: 'شماره', contract: 'شمارهٔ قرارداد', cutoff: 'تاریخ مبنا', this: 'کارکرد این صورت‌وضعیت', payable: 'خالص قابل پرداخت', amount: 'مبلغ مصوب', days: 'زمان مصوب', date: 'تاریخ', items: 'تعداد مصوبه‌ها', people: 'تعداد حاضران', rev: 'بازنگری', rows: 'تعداد ردیف‌ها', files: 'تعداد فایل‌ها' }
const factText = (k: string, v: string) => (!v ? '—' : k === 'cutoff' || k === 'date' ? (/^\d{4}-\d\d-\d\d/.test(v) ? formatJalaliFa(v.slice(0, 10)) : fa(v)) : ['items', 'people', 'rows', 'files', 'docs'].includes(k) ? fa(v) : k === 'this' || k === 'payable' ? `${Number(v).toLocaleString('fa-IR')} ریال` : k === 'amount' ? Number(v).toLocaleString('fa-IR') : k === 'days' ? `${fa(v)} روز` : v)
const STATE_FA: Record<string, string> = { pending: 'در انتظار', signed: 'امضا کرد', rejected: 'مخالفت کرد', skipped: 'امضا نکرد' }
/** the system's public key as last seen here: a phone without a connection can still check a QR code */
const KEY = 'farin.seal.key'
const keptKey = () => { try { return localStorage.getItem(KEY) } catch { return null } }

/** does the system's key hold the words of this signature? null: this browser has no Ed25519 */
async function sealHolds(key: string, sig: string, text: string): Promise<boolean | null> {
  const raw = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
  try { return await crypto.subtle.verify({ name: 'Ed25519' }, await crypto.subtle.importKey('raw', raw(key) as BufferSource, { name: 'Ed25519' }, false, ['verify']), raw(sig) as BufferSource, new TextEncoder().encode(text)) } catch { return null }
}

/**
 * «راستی‌آزمایی سند»: public (no sign-in). One answer at the top — genuine, outdated, revoked, altered, forged … — from
 * the document's record, the file chosen here and the signature inside the paper's own QR code. The code alone shows the
 * state only; the paper's holder (check code or QR) sees dates, roles and figures; names and the file need a sign-in. Files are
 * hashed in this browser and not sent anywhere.
 */
export function VerifyPage({ initialCode }: { initialCode: string }) {
  const [stamp, setStamp] = useState<{ code: string; sha: string | null } | null>(/^\s*ST-/i.test(initialCode) ? { code: initialCode, sha: null } : null)
  if (/^\s*LT-/i.test(initialCode)) return <LetterVerify code={initialCode} />
  if (/^\s*RL-/i.test(initialCode)) return <ReleaseVerify code={initialCode} />
  return stamp ? <StampVerify initial={stamp} onOther={(code) => { history.replaceState(null, '', `${location.pathname}?verify=${encodeURIComponent(code)}`); location.reload() }} /> : <DocVerify initialCode={initialCode} onStamp={setStamp} />
}
function DocVerify({ initialCode, onStamp }: { initialCode: string; onStamp: (s: { code: string; sha: string | null }) => void }) {
  const q0 = useRef(new URLSearchParams(location.search)), s0 = useRef(/^#s=([\w-]+)/.exec(location.hash)?.[1] ?? null)
  const [code, setCode] = useState(initialCode), [check, setCheck] = useState(q0.current.get('k') ?? '')
  const [r, setR] = useState<VerifyResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [file, setFile] = useState<{ name: string; sha: string; res: FileCheck & { ours: boolean } } | null>(null)
  const [qr, setQr] = useState<{ ok: boolean | null; mark: Mark } | null>(null)
  const [pkg, setPkg] = useState<{ ok: boolean; why: string } | null>(null)
  const [chosen, setChosen] = useState<File | null>(null), [seals, setSeals] = useState<Record<string, boolean | null>>({}), told = useRef('')
  const [said, setSaid] = useState<boolean | null>(null), [sheet, setSheet] = useState<{ code: string; rows: FigureRow[]; words?: string | null } | null>(null), [missing, setMissing] = useState<string[]>([])
  const [pageNo, setPageNo] = useState(''), [pageSeal, setPageSeal] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const pkgRef = useRef<HTMLInputElement>(null)

  const look = useCallback(async (c: string, k: string, keep = false) => {
    const v = c.trim().toUpperCase()
    if (!v) return
    if (v.startsWith('RL-') || v.startsWith('LT-')) { location.assign(`${location.pathname}?verify=${encodeURIComponent(v)}`); return }
    if (v.startsWith('ST-')) { onStamp({ code: v, sha: null }); return }
    setBusy(true); setErr(''); setPkg(null); setSaid(null); setMissing([]); if (!keep) { setFile(null); setChosen(null) }
    // the QR code speaks for itself first: this part needs no connection when the key has been seen before
    const payload = s0.current, known = keptKey()
    if (payload && known) setQr(await checkMark(payload, known))
    try {
      const x = await verify(v, k || null); setR(x)
      if (x.seal_public_key) { try { localStorage.setItem(KEY, x.seal_public_key) } catch { /* private window */ } if (payload) setQr(await checkMark(payload, x.seal_public_key)) }
      // every figure of the summary, not only the two inside the QR code; without them those two are still there
      setSheet(null); if (x.found && !x.light && (x.level ?? 1) > 1) void figures(x.code ?? v, k || null).then((g) => setSheet({ code: x.code ?? v, rows: g.figures, words: g.words })).catch(() => undefined)
      const u = new URL(location.href); u.searchParams.set('verify', v); if (k && k.length < 20) u.searchParams.set('k', k); else u.searchParams.delete('k'); history.replaceState(null, '', u)
    } catch (e) { setErr(navigator.onLine === false ? 'اتصال اینترنت نیست؛ فقط امضای درون QR بررسی شد و ابطال یا نسخهٔ تازه معلوم نیست.' : e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }, [])
  useEffect(() => { if (initialCode) void look(initialCode, check) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const onFile = async (f: File | undefined) => {
    if (!f) return
    setBusy(true); setErr('')
    try {
      const data = new Uint8Array(await f.arrayBuffer()), sha = await sha256Hex(data), text = new TextDecoder('latin1').decode(data)
      // a registered file says itself which document it is, whatever code stands in the field; an altered one still names it inside
      const own = await checkFile('', sha), typed = own.match ? '' : code.trim().toUpperCase()
      if (!own.match) { const st = await stampLook('', sha).catch(() => null); if (st?.found) { onStamp({ code: st.code!, sha }); return } } // a stamped drawing
      const plain = /FD-[A-Z2-9]{10}/.exec(text)?.[0] ?? null, read = own.match || plain || !text.startsWith('%PDF-') ? null : await (await import('./lab/labFile')).codeInPdf(f), inside = plain ?? read
      const res = own.match ? own : typed || inside ? await checkFile(typed || inside!, sha) : own, ours = !!read || (!!plain && /Farin/.test(text)), c = typed || res.code || inside || ''
      setChosen(f); setFile({ name: f.name, sha, res: { ...res, ours } })
      if (c) { setCode(c); await look(c, res.match ? sha : check, true) } else setR(null)
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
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


  // the seal of every single signature is checked here, in the reader's own browser, not taken from the server's word
  useEffect(() => {
    let on = true; setSeals({})
    const key = r?.seal_public_key, all = (r?.versions ?? []).flatMap((x) => x.signatures ?? []).filter((g) => g.keyed && g.text)
    if (key && all.length) void Promise.all(all.map(async (g) => [g.seal, await sealHolds(key, g.keyed!, g.text!)] as const)).then((x) => { if (on) setSeals(Object.fromEntries(x)) })
    return () => { on = false }
  }, [r])
  // a QR code with a wrong signature is reported once; the watchers of forgery get a message
  useEffect(() => { if (qr?.ok === false && r && told.current !== qr.mark.code) { told.current = qr.mark.code; void noteForged(qr.mark.code).catch(() => undefined) } }, [qr, r])

  const open = async (fn: () => Promise<string>) => { const w = window.open('', '_blank'); setBusy(true); setErr(''); try { const u = await fn(); if (w) w.location.href = u } catch (e) { w?.close(); setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) } }
  const report = () => open(async () => URL.createObjectURL(await verifyReport(r?.code ?? code, check || null, file ? { name: file.name, sha256: file.sha } : null, qr ? s0.current : null)))
  const v = r ? verdictOf({ r, file: file?.res, qr: qr && { ok: qr.ok, version: qr.mark.version, hash: qr.mark.hash }, said }) : file && !file.res.found ? 'copy' : null, V = v ? VERDICT[v] : null
  const held = r?.versions?.find((x) => x.version === (r.held_version ?? r.current_version))
  // the figures of the signed QR code first: they are what was printed; the record's own when there is no QR
  const facts = qr?.ok && qr.mark.facts.length ? qr.mark.facts : r?.facts ?? []
  const differs = qr?.ok && r?.facts && qr.mark.version === r.current_version ? qr.mark.facts.filter((f) => { const x = r.facts!.find((y) => y.k === f.k); return x && x.v !== f.v }) : []
  const full = sheet?.rows.length && sheet.code === r?.code ? sheet : null, sums = ['this', 'payable', 'amount', 'days']
  const rows: FigureRow[] = [...facts.filter((f) => f.v && !(full && sums.includes(f.k))).map((f) => ({ label: FACT_FA[f.k] ?? f.k, value: factText(f.k, f.v), key: f.k === 'payable' })), ...(full?.rows ?? [])]
  // a file that was changed: which of the registered figures it no longer holds
  useEffect(() => {
    if (!chosen || !full || v !== 'altered') { setMissing([]); return }
    let on = true; void import('./lab/labFile').then((m) => m.figuresMissing(chosen, full.rows.map((x) => x.value))).then((x) => { if (on) setMissing(full.rows.filter((y) => x.includes(y.value)).map((y) => y.label)) }).catch(() => undefined)
    return () => { on = false }
  }, [chosen, full, v])
  const sealAt = held?.page_seals?.[Number(pageNo.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))) - 1], sealOk = sealAt ? sealAt.replace('-', '') === pageSeal.toUpperCase().replace(/[^A-Z0-9]/g, '') : null
  return (
    <main className="esv" dir="rtl">
      <header className="esv-head">
        <img src={`${import.meta.env.BASE_URL ?? '/'}farin-logo.webp`} alt="" width={40} height={40} />
        <div><h1>راستی‌آزمایی سند</h1><p>مرکز اعتبار اسناد سامانهٔ فرین</p></div>
      </header>

      <form className="esv-search" onSubmit={(e) => { e.preventDefault(); s0.current = null; setQr(null); void look(code, check) }}>
        <div className="esv-two"><label htmlFor="esv-code">شناسهٔ سند<input id="esv-code" dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} placeholder="FD-XXXXXXXXXX" autoComplete="off" spellCheck={false} /></label>
          <label htmlFor="esv-k">کد کنترل روی برگه<input id="esv-k" dir="ltr" value={check} maxLength={8} onChange={(e) => setCheck(e.target.value.toUpperCase())} placeholder="اختیاری" autoComplete="off" spellCheck={false} /></label></div>
        <div className="esv-acts"><button type="submit" disabled={busy || !code.trim()}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} aria-hidden />} بررسی</button>
          <input ref={fileRef} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = '' }} />
          <button type="button" className="is-soft" onClick={() => fileRef.current?.click()} disabled={busy}><Upload size={15} aria-hidden /> بررسی فایل PDF</button></div>
        <small>فایل در همین مرورگر بررسی می‌شود و جایی ارسال نمی‌شود.</small>
      </form>
      {err && <p className="esv-err" role="alert">{err}</p>}

      {!r && qr && <section className={`esv-card esv-verdict is-${qr.ok ? 'ok' : qr.ok === false ? 'bad' : 'wait'}`}><Stamp size={34} aria-hidden /><div><b>{qr.ok ? 'امضای QR درست است' : qr.ok === false ? VERDICT.forged.fa : 'این مرورگر امضای QR را بررسی نمی‌کند'}</b><small>{qr.mark.code} · نسخهٔ {fa(qr.mark.version)}</small></div></section>}
      {V && <section className={`esv-card esv-verdict is-${V.tone}`} role="status">
        {V.tone === 'ok' ? <ShieldCheck size={38} aria-hidden /> : V.tone === 'bad' ? <ShieldAlert size={38} aria-hidden /> : <ShieldQuestion size={38} aria-hidden />}
        <div><b>{V.fa}</b><span>{V.why}</span>
          {r?.found && <small>{DOC_TYPE[r.type ?? ''] ?? r.type} · {DOC_CLASS[r.class ?? ''] ?? r.class} · نسخهٔ جاری {fa(r.current_version ?? 1)}{r.title ? ` · ${r.title}` : ''}</small>}
          {r?.status === 'revoked' && r.revoked_at && <small>تاریخ ابطال: {when(r.revoked_at)}{r.revoke_reason ? ` — ${r.revoke_reason}` : ''}</small>}
          {file?.res.match && file.res.copy ? <small>رونوشت شمارهٔ {fa(file.res.copy)}{file.res.name ? ` · صادرشده برای ${file.res.name}` : ''}</small> : file?.res.match && file.res.what === 'original' && file.res.name ? <small>نام ثبت‌شدهٔ فایل: <bdi>{file.res.name}</bdi></small> : null}
          {file && <small dir="ltr">{file.name} · SHA-256 {shortHash(file.sha)}</small>}</div>
        {r?.found && <code dir="ltr" className="esv-code">{r.code}</code>}
      </section>}

      {rows.length > 0 && <CompareFigures rows={rows} words={full?.words} signed={qr?.ok === true} said={said} ask={!file && (v === 'paper' || v === 'matched' || v === 'mismatch')} onSaid={setSaid} onFile={() => fileRef.current?.click()} missing={missing} />}
      {differs.length > 0 && <p className="esv-err" role="alert">ارقام QR با سابقهٔ سامانه یکی نیست: {differs.map((x) => FACT_FA[x.k] ?? x.k).join('، ')}</p>}

      {held?.page_seals && held.page_seals.length > 0 && <section className="esv-card">
        <h2>بررسی یک صفحه</h2><p>مهر صفحه، پایین هر صفحه چاپ شده است و به محتوای همان صفحه بستگی دارد. دامنهٔ ردیف‌ها و جمع صفحه را هم با برگه مقایسه کنید.</p>
        <div className="esv-two"><label htmlFor="esv-p">شمارهٔ صفحه<input id="esv-p" inputMode="numeric" value={pageNo} onChange={(e) => setPageNo(e.target.value)} /></label><label htmlFor="esv-ps">مهر صفحه<input id="esv-ps" dir="ltr" value={pageSeal} placeholder="XXXX-XXXX" autoComplete="off" onChange={(e) => setPageSeal(e.target.value.toUpperCase())} /></label></div>
        {pageNo && pageSeal.length >= 8 && <div className={`esv-result ${sealOk ? 'is-ok' : 'is-bad'}`} role="status">{sealOk ? <BadgeCheck size={18} aria-hidden /> : <CircleAlert size={18} aria-hidden />}<span><b>{sealOk ? 'مهر این صفحه درست است' : sealOk === null ? `این سند ${fa(held.page_seals.length)} صفحه دارد` : 'مهر این صفحه درست نیست'}</b></span></div>}
        {held.page_facts?.some((x) => x.rows) && <div className="esv-scroll"><table className="esv-sigs"><thead><tr><th>صفحه</th><th>از ردیف</th><th>تا ردیف</th><th>تعداد</th><th>جمع صفحه (ریال)</th></tr></thead><tbody>{held.page_facts.filter((x) => x.rows).map((x) => <tr key={x.page}><td>{fa(x.page)}</td><td><bdi>{x.from ?? '—'}</bdi></td><td><bdi>{x.to ?? '—'}</bdi></td><td>{fa(x.rows)}</td><td>{x.sum != null ? x.sum.toLocaleString('fa-IR') : '—'}</td></tr>)}</tbody></table></div>}
      </section>}

      {r?.light && r.signed && <section className="esv-card"><h2>تأییدها</h2><table className="esv-sigs"><thead><tr><th>نقش</th><th>نام</th><th>زمان</th></tr></thead><tbody>{r.signed.map((x, i) => <tr key={i}><td>{x.role}</td><td>{x.name ?? '—'}</td><td>{when(x.at)}</td></tr>)}</tbody></table></section>}

      {(r?.level ?? 1) > 1 && r?.versions?.map((x) => (
        <section key={x.version} className="esv-card">
          <h2>نسخهٔ {fa(x.version)} <em className={`esv-chip is-${DOC_STATUS[x.status]?.tone}`}>{DOC_STATUS[x.status]?.fa}</em></h2>
          <dl className="esv-hashes">
            <div><dt>هش محتوا (SHA-256)</dt><dd dir="ltr"><code>{x.content_sha256}</code></dd></div>
            <div><dt>هش فایل نهایی</dt><dd dir="ltr">{x.pdf_sha256 ? <code>{x.pdf_sha256}</code> : <span className="esv-dim">ثبت نشده</span>}</dd></div>
            <div><dt>باز شدن / بسته شدن</dt><dd>{when(x.opened_at)} — {when(x.closed_at)}</dd></div>
            <div><dt>مهر دیجیتال فایل</dt><dd>{x.signed_pdf ? `دارد${x.tsa ? '، همراه مهر زمانی' : ''}` : <span className="esv-dim">ندارد</span>}</dd></div>
          </dl>
          <div className="esv-scroll"><table className="esv-sigs">
            <thead><tr><th>نقش</th><th>امضاکننده</th><th>نتیجه</th><th>زمان</th><th>روش تأیید</th><th>مهر امضا</th></tr></thead>
            <tbody>
              {x.signatures?.map((g, i) => <tr key={`s${i}`}><td>{g.role}</td><td>{g.name ?? '—'}{g.position ? <small> — {g.position}</small> : null}</td><td className={g.decision === 'approve' ? 'esv-ok' : 'esv-bad'}>{g.decision === 'approve' ? 'تأیید و امضا' : 'مخالفت'}{!g.hash_ok && ' (هش ناسازگار)'}</td><td>{when(g.signed_at)}</td><td>{AUTH_FA[g.auth] ?? g.auth}{g.legacy && <small> (سابقهٔ پیشین)</small>}</td><td>{!g.keyed ? <span className="esv-dim">—</span> : !g.text ? 'دارد' : seals[g.seal] == null ? <span className="esv-dim">در این مرورگر بررسی نشد</span> : seals[g.seal] ? <span className="esv-ok">درست</span> : <span className="esv-bad">نادرست</span>}</td></tr>)}
              {x.signers?.filter((s) => s.state !== 'signed' && s.state !== 'rejected').map((s, i) => <tr key={`p${i}`} className="esv-dim"><td>{s.role}</td><td>{s.name ?? '—'}</td><td>{STATE_FA[s.state] ?? s.state}</td><td>—</td><td>—</td><td>—</td></tr>)}
              {!x.signatures?.length && !x.signers?.length && <tr><td colSpan={6} className="esv-dim">امضایی ثبت نشده است.</td></tr>}
            </tbody>
          </table></div>
        </section>
      ))}
      {r?.can_see && r.document_id && held?.has_file && <ComparePages documentId={r.document_id} file={chosen} />}
      {r?.found && !r.can_see && <p className="esv-hint">{(r.level ?? 1) === 1 ? 'با شناسهٔ تنها، فقط وضعیت سند نمایش داده می‌شود. کد کنترل یا QR برگه، تاریخ‌ها و ارقام را نشان می‌دهد.' : 'نام امضاکنندگان و فایل سند فقط برای افراد مجاز، پس از ورود به فرین، نمایش داده می‌شود.'}</p>}

      {r && <section className="esv-card esv-tools">
        <div><h2><FileText size={17} aria-hidden /> گزارش رسمی راستی‌آزمایی</h2><p>نتیجهٔ همین بررسی به‌صورت PDF با مهر دیجیتال سامانه.</p><button type="button" disabled={busy} onClick={() => void report()}><FileText size={15} aria-hidden /> دریافت گزارش</button>
          {held?.has_file && r.document_id && <button type="button" disabled={busy} onClick={() => void open(() => sealedPdf(r.document_id!))}><FileSearch size={15} aria-hidden /> باز کردن فایل رسمی</button>}</div>
        <div><h2><PackageCheck size={17} aria-hidden /> بررسی بستهٔ اثبات امضا</h2><p>فایل JSON بستهٔ اثبات را انتخاب کنید تا مهر رمزنگاری‌شدهٔ سامانه روی آن بررسی شود.</p>
          <input ref={pkgRef} type="file" accept="application/json,.json" hidden onChange={(e) => void onPackage(e.target.files?.[0])} />
          <button type="button" onClick={() => pkgRef.current?.click()}><Upload size={15} aria-hidden /> انتخاب بسته</button>
          {pkg && <div className={`esv-result ${pkg.ok ? 'is-ok' : 'is-bad'}`} role="status">{pkg.ok ? <BadgeCheck size={18} aria-hidden /> : <CircleAlert size={18} aria-hidden />}<span><b>{pkg.ok ? 'مهر معتبر است' : 'مهر تأیید نشد'}</b><small>{pkg.why}</small></span></div>}
          {r.seal_public_key && <p className="esv-key"><KeyRound size={13} aria-hidden /> کلید عمومی مهر سامانه: <code dir="ltr">{r.seal_public_key}</code></p>}</div>
      </section>}

      <footer className="esv-foot">این صفحه آنچه را سامانهٔ فرین دربارهٔ سند ثبت کرده نشان می‌دهد و به‌تنهایی گواهی «امضای الکترونیکی مطمئن» به معنای قانون تجارت الکترونیکی نیست.</footer>
    </main>
  )
}
