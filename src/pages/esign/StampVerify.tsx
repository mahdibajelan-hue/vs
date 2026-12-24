import { useCallback, useEffect, useRef, useState } from 'react'
import { BadgeCheck, CircleAlert, Loader2, Search, ShieldAlert, ShieldCheck, ShieldQuestion, Upload } from 'lucide-react'
import { formatJalaliFa } from '../../lib/jalali'
import { sha256Hex, stampLook, type StampLook } from '../../lib/esign'
import { supabase } from '../../lib/supabaseClient'
import { rosette } from '../../../supabase/functions/esign/mark.ts'
import { colorOf } from '../../../supabase/functions/esign/stampArt.ts'
import './esign.css'

const TITLE: Record<string, string> = { AFC: 'تأییدشده برای اجرا', AFD: 'تأییدشده برای طراحی', OPR: 'تأیید بهره‌بردار' }
const SAY = {
  ok: { tone: 'ok', fa: 'این مهر معتبر است', why: 'مدرک با همین ویرایش، معتبر و جاری است.' }, review: { tone: 'wait', fa: 'معتبر است، ولی ویرایش تازه‌تری در گردش است', why: 'تا تأیید ویرایش تازه، همین ویرایش جاری است. پیش از اجرا با دفتر فنی هماهنگ کنید.' },
  old: { tone: 'bad', fa: 'این ویرایش قدیمی است؛ با آن کار نکنید', why: 'ویرایش تازه‌تری از این مدرک تأیید شده است.' }, void: { tone: 'bad', fa: 'این مهر باطل شده است', why: 'نسخهٔ مهرشده ابطال شده یا تأیید مدرک برداشته شده است.' },
} as const

/** the page behind the QR code of an electronic stamp: whose stamp it is, whether its revision still counts, and what the paper must look like */
export function StampVerify({ initial, onOther }: { initial: { code: string; sha: string | null }; onOther: (code: string) => void }) {
  const [code, setCode] = useState(initial.code.trim().toUpperCase()), [r, setR] = useState<StampLook | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [file, setFile] = useState(''), ref = useRef<HTMLInputElement>(null)
  const look = useCallback(async (c: string, sha: string | null) => {
    const v = c.trim().toUpperCase(); if (v && !v.startsWith('ST-')) { onOther(v); return }
    setBusy(true); setErr('')
    try { const x = await stampLook(v, sha); setR(x); if (x.code) { setCode(x.code); history.replaceState(null, '', `${location.pathname}?verify=${x.code}`) } }
    catch (e) { const m = e instanceof Error ? e.message : String(e); setErr(navigator.onLine === false ? 'اتصال اینترنت نیست.' : /too_many/.test(m) ? 'تعداد بررسی‌ها زیاد بود؛ یک ساعت بعد دوباره تلاش کنید.' : m) } finally { setBusy(false) }
  }, [onOther])
  useEffect(() => { void look(initial.code, initial.sha) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const onFile = async (f: File | undefined) => { if (!f) return; setFile(f.name); await look(code, await sha256Hex(await f.arrayBuffer())) }
  const S = r?.found && r.state ? SAY[r.state] : null, tone = !r ? 'wait' : !r.found ? 'bad' : r.file === false ? 'bad' : S!.tone, color = colorOf(r?.mark ?? 'AFC')
  return (
    <main className="esv" dir="rtl">
      <header className="esv-head"><img src={`${import.meta.env.BASE_URL ?? '/'}farin-logo.webp`} alt="" width={40} height={40} /><div><h1>راستی‌آزمایی مهر</h1><p>مهر الکترونیکی مدارک مهندسی، سامانهٔ فرین</p></div></header>
      <form className="esv-search" onSubmit={(e) => { e.preventDefault(); setFile(''); void look(code, null) }}>
        <label htmlFor="esv-st">کد مهر<input id="esv-st" dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} placeholder="ST-XXXXXXXXXX" autoComplete="off" spellCheck={false} /></label>
        <div className="esv-acts"><button type="submit" disabled={busy || !code.trim()}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} aria-hidden />} بررسی</button>
          <input ref={ref} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = '' }} /><button type="button" className="is-soft" disabled={busy} onClick={() => ref.current?.click()}><Upload size={15} aria-hidden /> بررسی فایل PDF</button></div>
        <small>فایل در همین مرورگر بررسی می‌شود و جایی ارسال نمی‌شود.</small>
      </form>
      {err && <p className="esv-err" role="alert">{err}</p>}
      {r && <section className={`esv-card esv-verdict is-${tone}`} role="status">{tone === 'ok' ? <ShieldCheck size={38} aria-hidden /> : tone === 'bad' ? <ShieldAlert size={38} aria-hidden /> : <ShieldQuestion size={38} aria-hidden />}
        <div><b>{!r.found ? 'این مهر در فرین ثبت نشده است' : r.file === false ? 'این فایل، فایل مهرشدهٔ سامانه نیست' : S!.fa}</b><span>{!r.found ? 'مهر ساختگی است یا کد آن درست خوانده نشده است.' : r.file === false ? 'فایل تغییر کرده یا مهر روی فایل دیگری گذاشته شده است.' : S!.why}{r.newer && r.state !== 'ok' ? ` ویرایش تازه: ${r.newer}` : ''}</span>
          {r.file != null && <small className={r.file ? 'esv-ok' : 'esv-bad'}>{r.file ? <BadgeCheck size={13} aria-hidden style={{ display: 'inline' }} /> : <CircleAlert size={13} aria-hidden style={{ display: 'inline' }} />} {file} {r.file ? 'همان فایل مهرشدهٔ سامانه است.' : 'با اثر انگشت ثبت‌شده یکی نیست.'}</small>}</div>
        {r.code && <code dir="ltr" className="esv-code">{r.code}</code>}</section>}
      {r?.found && <section className="esv-card">
        <h2>با برگهٔ خود مقایسه کنید</h2><p>اگر شماره، عنوان یا ویرایش روی نقشه با این مشخصات فرق دارد، مهر را از مدرک دیگری برداشته‌اند.</p>
        <div className="esv-stamp">
          <svg viewBox="0 0 120 120" role="img" aria-label="نقش گل این مهر">{r.seed && rosette(r.seed, 60, 60, 58).map(([l, pts], i) => <polyline key={i} points={pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')} fill="none" stroke={color} strokeWidth={0.7} opacity={l === 1 ? 0.6 : 1} />)}<circle cx={60} cy={60} r={23} fill={color} /><text x={60} y={66} textAnchor="middle" fontSize={17} fontWeight={800} fill="#fff">{r.mark}</text></svg>
          <dl className="esv-facts"><div><dt>شماره مدرک</dt><dd><bdi dir="ltr">{r.no}</bdi></dd></div><div><dt>ویرایش</dt><dd><bdi dir="ltr">Rev {r.rev}</bdi></dd></div><div><dt>عنوان</dt><dd>{r.title}</dd></div><div><dt>نوع مهر</dt><dd>{TITLE[r.mark ?? ''] ?? r.mark}</dd></div><div><dt>تأییدکننده</dt><dd>{r.who || '—'}</dd></div><div><dt>تاریخ</dt><dd>{r.on ? formatJalaliFa(r.on) : '—'}</dd></div>{r.project && <div><dt>پروژه</dt><dd>{r.project}</dd></div>}</dl></div>
        <p>نقش گل بالا باید با گل روی مهر یکی باشد.</p>
        {r.can_see && r.path ? <PageOne path={r.path} /> : <p className="esv-hint">تصویر صفحهٔ مهرشده فقط برای افراد همین پروژه، پس از ورود به فرین، نمایش داده می‌شود.</p>}
      </section>}
      <footer className="esv-foot">این صفحه آنچه را سامانهٔ فرین دربارهٔ مهر ثبت کرده نشان می‌دهد. بدون بررسی رمزینه، به ظاهر مهر اعتماد نکنید.</footer>
    </main>)
}
/** the stamped page itself, to lay beside the paper in hand */
function PageOne({ path }: { path: string }) {
  const cv = useRef<HTMLCanvasElement>(null), [st, setSt] = useState<'wait' | 'ok' | 'bad'>('wait')
  useEffect(() => {
    let live = true, close: (() => void) | undefined
    void (async () => {
      const { data } = await supabase.storage.from('eng-afd').createSignedUrl(path, 600); if (!data || !live) { if (live) setSt('bad'); return }
      const { openPdf } = await import('../../modules/basicdesign/review/pdf'), o = openPdf(data.signedUrl); close = o.close
      const p = await (await o.ready).getPage(1), v = p.getViewport({ scale: 1 }), vp = p.getViewport({ scale: 1500 / Math.max(v.width, v.height) }), c = cv.current; if (!live || !c) return
      c.width = vp.width; c.height = vp.height; await p.render({ canvas: c, viewport: vp }).promise; if (live) setSt('ok')
    })().catch(() => { if (live) setSt('bad') })
    return () => { live = false; close?.() }
  }, [path])
  return <figure className="esv-page"><figcaption>صفحهٔ اول فایل مهرشده</figcaption>{st === 'wait' && <Loader2 size={18} className="animate-spin" aria-label="در حال باز کردن" />}{st === 'bad' && <span className="esv-dim">فایل باز نشد.</span>}<canvas ref={cv} dir="ltr" hidden={st !== 'ok'} /></figure>
}
