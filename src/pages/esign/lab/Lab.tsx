import { useRef, useState } from 'react'
import { Loader2, ScanSearch } from 'lucide-react'
import { DOC_STATUS, lab, type LabAnswer } from '../../../lib/esign'
import { formatJalaliFa } from '../../../lib/jalali'
import type { Found } from './labCore'

const fa = (n: number | string) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
type Row = { name: string; tone: 'ok' | 'wait' | 'bad' | 'muted'; say: string; why: string }
interface Out { rows: Row[]; answer: LabAnswer | null; code: string | null; copy: number }

/** what each layer says, in words; the limits come from trials with simulated printing, scanning and photocopying */
function judge(f: Found, a: LabAnswer | null, cmp: { weave: number | null; grains: number | null }, emblem: { copy: number; version: number } | null, pdf: boolean, dpi: number): Row[] {
  const d = f.dots[0], pc = (x: number) => `${fa(Math.round(x * 100))}٪`
  return [
    d ? { name: 'کد نقطه‌ای حاشیه', tone: 'ok', say: `${d.tag.code} · نسخهٔ ${fa(d.tag.version)}${d.tag.copy ? ` · رونوشت ${fa(d.tag.copy)}` : ' · فایل اصلی، نه رونوشت'}`, why: `${fa(d.tiles)} خانهٔ سالم خوانده شد.${f.dots.length > 1 ? ' کد سند دیگری هم در برگه هست؛ برگه می‌تواند از دو سند سر هم شده باشد.' : ''}` }
      : { name: 'کد نقطه‌ای حاشیه', tone: 'wait', say: 'خوانده نشد', why: 'حاشیهٔ برگه بریده شده، کیفیت اسکن کم است یا سند از این نشان‌ها ندارد.' },
    cmp.weave == null ? { name: 'نوار بسامدی', tone: 'wait', say: 'خوانده نشد', why: 'برای یافتن جای آن، QR صفحهٔ اول باید دیده شود.' }
      : cmp.weave > 0.7 ? { name: 'نوار بسامدی', tone: 'ok', say: `متعلق به همین سند (${pc(cmp.weave)})`, why: 'بسامدهای نوار با کلید سرور برای همین شناسه و نسخه یکی است.' }
        : { name: 'نوار بسامدی', tone: 'bad', say: `با این سند جور نیست (${pc(Math.max(0, cmp.weave))})`, why: 'نشان از سند دیگری آمده، ساختگی است یا بخشی از آن پوشیده شده است.' },
    cmp.grains == null ? { name: 'الگوی تشخیص کپی', tone: 'wait', say: 'خوانده نشد', why: 'برای یافتن جای آن، QR صفحهٔ اول باید دیده شود.' }
      : pdf ? { name: 'الگوی تشخیص کپی', tone: cmp.grains > 0.6 ? 'ok' : 'bad', say: `${pc(Math.max(0, cmp.grains))} شباهت در خود فایل`, why: 'این لایه برای کاغذ است؛ در فایل باید نزدیک ۹۰٪ باشد.' }
        : dpi < 280 ? { name: 'الگوی تشخیص کپی', tone: 'wait', say: `${pc(Math.max(0, cmp.grains))}، قابل قضاوت نیست`, why: 'برای این لایه، برگه را با دقت ۳۰۰ نقطه در اینچ یا بیشتر اسکن کنید.' }
          : cmp.grains > 0.68 ? { name: 'الگوی تشخیص کپی', tone: 'ok', say: `${pc(cmp.grains)}؛ شبیه چاپ مستقیم`, why: 'ریزدانه‌ها سالم مانده‌اند. مرز ۶۸٪ از آزمون شبیه‌سازی آمده است؛ آن را با چاپگر و اسکنر خودتان بسنجید.' }
            : { name: 'الگوی تشخیص کپی', tone: cmp.grains > 0.2 ? 'wait' : 'bad', say: `${pc(Math.max(0, cmp.grains))}؛ ${cmp.grains > 0.2 ? 'شبیه فتوکپی یا چاپ بی‌کیفیت' : 'با این سند جور نیست'}`, why: 'فتوکپی ریزدانه‌ها را از بین می‌برد. این نشانه به‌تنهایی جعل را ثابت نمی‌کند.' },
    !pdf ? { name: 'پیام پنهان نگاره', tone: 'muted', say: 'فقط در فایل PDF', why: 'این لایه با چاپ از بین می‌رود.' }
      : emblem && a?.record_ok ? { name: 'پیام پنهان نگاره', tone: 'ok', say: `سالم · نسخهٔ ${fa(emblem.version)}${emblem.copy ? ` · رونوشت ${fa(emblem.copy)}` : ''}`, why: 'پیام و مهر کلید سرور در بیت‌های نگاره درست است.' }
        : emblem ? { name: 'پیام پنهان نگاره', tone: 'bad', say: 'ساختگی', why: 'پیام خوانده شد، ولی مهر آن با کلید سرور جور نیست.' }
          : { name: 'پیام پنهان نگاره', tone: 'wait', say: 'پیدا نشد', why: 'فایل دوباره ذخیره یا فشرده شده، یا پیش از این نشان‌ها ساخته شده است.' },
  ]
}

/** «آزمایشگاه اصالت» (system administrator): a suspicious file or scan goes in, what every hidden layer says comes out */
export function Lab() {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [out, setOut] = useState<Out | null>(null), [name, setName] = useState(''), ref = useRef<HTMLInputElement>(null)
  const run = async (f: File | undefined) => {
    if (!f) return
    setBusy(true); setErr(''); setOut(null); setName(f.name)
    try {
      const [{ compare, readPage }, { emblemOf, openPaper }, { grains }] = await Promise.all([import('./labCore'), import('./labFile'), import('../../../../supabase/functions/esign/hidden.ts')])
      const paper = await openPaper(f)
      try {
        const first = await paper.page(1, 300), dpi = Math.max(first.width, first.height) / 11.69; await new Promise((r) => setTimeout(r, 30))
        let found = readPage(first); if (paper.pages > 1 && !found.weave) { const two = readPage(await paper.page(2, 300)); if (two.weave) found = { ...found, qr: found.qr ?? two.qr, weave: two.weave, grains: two.grains } } // a certificate: the mark stands on its annex
        const em = paper.pdf ? await emblemOf(new Uint8Array(await f.arrayBuffer())) : null
        const code = found.dots[0]?.tag.code ?? found.qr?.mark?.code ?? /FD-[A-Z2-9]{10}/.exec(found.qr?.text ?? '')?.[0] ?? em?.record.code ?? null, version = found.dots[0]?.tag.version ?? found.qr?.mark?.version ?? em?.record.version ?? 1, copy = found.dots[0]?.tag.copy || em?.record.copy || 0
        const answer = code ? await lab(code, version, copy, em?.hex ?? null) : null
        const cmp = answer ? compare(found, { bits: answer.bits, grains: grains(Uint8Array.from(atob(answer.grains), (c) => c.charCodeAt(0))) }) : { weave: null, grains: null }
        setOut({ rows: judge(found, answer, cmp, em?.record ?? null, paper.pdf, dpi), answer, code, copy })
      } finally { paper.close() }
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  const a = out?.answer
  return (
    <section className="esc-body">
      <div className="esc-lead"><h3>آزمایشگاه اصالت</h3><p>فایل PDF یا اسکن برگهٔ مشکوک را انتخاب کنید تا لایه‌های پنهان آن خوانده شود. فایل در همین مرورگر می‌ماند. برای اسکن، صفحهٔ اول را کامل، رنگی و با دقت ۳۰۰ نقطه در اینچ بگیرید.</p>
        <input ref={ref} type="file" hidden accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => { void run(e.target.files?.[0]); e.target.value = '' }} />
        <button type="button" className="esc-btn" disabled={busy} onClick={() => ref.current?.click()}>{busy ? <Loader2 size={15} className="animate-spin" /> : <ScanSearch size={15} aria-hidden />} {busy ? 'در حال خواندن…' : 'انتخاب فایل یا اسکن'}</button></div>
      {err && <p className="esv-err" role="alert">{err}</p>}
      {out && <>
        <div className="esc-lead" role="status"><h3>{out.code ? <><code dir="ltr">{out.code}</code> {a?.found ? a.title : 'در فرین ثبت نشده است'}</> : 'نشانی از فرین پیدا نشد'}</h3>
          <p>{name}{a?.found && a.status ? ` · ${DOC_STATUS[a.status].fa} · نسخهٔ جاری ${fa(a.current_version ?? 1)}` : ''}</p>
          {a?.copy && <p className="esv-result is-ok"><span><b>رونوشت شمارهٔ {fa(a.copy.no)}: {a.copy.name}{a.copy.org ? `، ${a.copy.org}` : ''}</b><small>صادرشده در {formatJalaliFa(a.copy.at.slice(0, 10))}{a.copy.purpose ? ` برای ${a.copy.purpose}` : ''}. این برگه از نسخهٔ همین گیرنده آمده است.</small></span></p>}</div>
        <div className="esc-tablewrap"><table className="esc-table"><thead><tr><th>لایه</th><th>نتیجه</th><th>توضیح</th></tr></thead><tbody>{out.rows.map((r) => <tr key={r.name}><td><b>{r.name}</b></td><td><em className={`esv-chip is-${r.tone}`}>{r.say}</em></td><td>{r.why}</td></tr>)}</tbody></table></div>
        <p className="esc-note">این لایه‌ها کمکی‌اند. حکم نهایی را هش فایل، مهر دیجیتال و QR امضاشده در صفحهٔ راستی‌آزمایی می‌دهند.</p>
      </>}
    </section>
  )
}
