import { useCallback, useEffect, useState } from 'react'
import { Copy, Loader2 } from 'lucide-react'
import { copyTold, docHolders, issueCopy, pdfUrl, type Holders as H } from '../../lib/esign'
import { formatJalaliFa } from '../../lib/jalali'

const fa = (n: number | string) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]), day = (s: string) => formatJalaliFa(s.slice(0, 10))
const NEWS = { revoked: 'سند باطل شد', replaced: 'نسخهٔ تازه آمد' }

/** who has the paper: numbered copies for named people, and the users who opened the official file */
export function Holders({ id, signed }: { id: string; signed: boolean }) {
  const [h, setH] = useState<H | null>(null), [f, setF] = useState({ name: '', org: '', contact: '', purpose: '' }), [on, setOn] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const load = useCallback(() => { docHolders(id).then(setH).catch((e: Error) => setErr(e.message)) }, [id])
  useEffect(load, [load])
  const go = async (fn: () => Promise<string | void>, tab: boolean) => { const w = tab ? window.open('', '_blank') : null; setBusy(true); setErr(''); try { const u = await fn(); if (w && u) w.location.href = u; load() } catch (e) { w?.close(); setErr((e as Error).message) } finally { setBusy(false) } }
  return (
    <section className="esc-ver">
      <h4>رونوشت‌ها و دارندگان سند {signed && <button type="button" className="esc-btn is-ghost" onClick={() => setOn(!on)} aria-expanded={on}><Copy size={14} aria-hidden /> صدور رونوشت شماره‌دار</button>}</h4>
      <p className="esc-note">شمارهٔ رونوشت و نام گیرنده پایین هر صفحه چاپ می‌شود و در لایه‌های پنهان هم هست؛ اگر برگه‌ای درز کند، «آزمایشگاه اصالت» گیرندهٔ آن را نشان می‌دهد.</p>
      {on && <form className="esc-form" onSubmit={(e) => { e.preventDefault(); void go(async () => { const r = await issueCopy(id, { ...f, userId: null }); setF({ name: '', org: '', contact: '', purpose: '' }); setOn(false); return r.url }, true) }}>
        {([['name', 'نام گیرنده'], ['org', 'شرکت / واحد'], ['contact', 'تلفن یا ایمیل'], ['purpose', 'برای چه کاری']] as const).map(([k, l]) => <label key={k}>{l}<input value={f[k]} dir="auto" required={k === 'name'} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>)}
        <div className="is-wide"><button type="submit" className="esc-btn" disabled={busy || f.name.trim().length < 3}>{busy ? <Loader2 size={15} className="animate-spin" /> : null} ساخت رونوشت</button></div></form>}
      {err && <p className="esv-err" role="alert">{err}</p>}
      {h && h.copies.length > 0 && <div className="esc-tablewrap"><table className="esc-table is-tight"><thead><tr><th>شماره</th><th>گیرنده</th><th>تاریخ</th><th>خبررسانی</th><th /></tr></thead><tbody>{h.copies.map((c) => <tr key={c.id}><td>{fa(c.no)}<small> · نسخهٔ {fa(c.version)}</small></td><td><b>{c.name}</b><small> {[c.org, c.contact, c.purpose].filter(Boolean).join(' · ')}</small></td><td>{day(c.at)}</td>
        <td>{!c.news ? '—' : c.told_at ? `${NEWS[c.news]}؛ خبر داده شد (${day(c.told_at)})` : <><em className="esv-chip is-wait">{NEWS[c.news]}</em> <button type="button" className="esc-link" disabled={busy} onClick={() => void go(() => copyTold(c.id), false)}>خبر دادم</button></>}</td>
        <td>{!c.path ? <small className="esv-dim">فایل ساخته نشد</small> : <button type="button" className="esc-link" disabled={busy} onClick={() => void go(() => pdfUrl(c.path!), true)}>باز کردن</button>}</td></tr>)}</tbody></table></div>}
      {h && h.holders.length > 0 && <p className="esc-note">فایل رسمی را باز کرده‌اند: {h.holders.map((x) => `${x.name} (نسخهٔ ${fa(x.version)}، ${fa(x.times)} بار)`).join('، ')}. با ابطال یا نسخهٔ تازه، ربات بله به آنان خبر می‌دهد.</p>}
      {h && !h.copies.length && !h.holders.length && <p className="esc-note">هنوز کسی فایل رسمی را دریافت نکرده است.</p>}
    </section>
  )
}
