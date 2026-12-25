import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { BadgeCheck, FileText, Loader2, Paperclip, ShieldAlert } from 'lucide-react'
import { formatJalaliFa } from '../../lib/jalali'
import { openOnClick } from '../../lib/openOnClick'
import { corSend, why } from '../../lib/outsideLetter'
import { tehranDateTime } from '../../lib/today'
import '../esign/esign.css'
import './outside.css'

interface Door { state: 'ok' | 'expired' | 'revoked' | 'void' | 'locked'; way: 'sms' | 'email' | 'pin'; no: string; date: string | null; name: string; org: string; mask: string }
interface Letter { no: string; date: string | null; subject: string; to: string; from: string; project: string | null; reply_by: string | null; ack_at: string | null; ack_name: string | null; name: string; attachments: string[] }
const fa = (s: string) => s.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const key = (t: string) => `farin.letter.${t}`

/** The page behind the link of a letter sent to somebody without an account: he proves himself with a code, reads the letter and confirms having received it. */
export function OutsideLetterPage({ token }: { token: string }) {
  const [door, setDoor] = useState<Door | null>(null), [letter, setLetter] = useState<Letter | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(''), [sent, setSent] = useState(false), [code, setCode] = useState(''), [name, setName] = useState('')
  const [session, setSession] = useState(() => { try { return sessionStorage.getItem(key(token)) ?? '' } catch { return '' } })
  const keep = (s: string) => { setSession(s); try { if (s) sessionStorage.setItem(key(token), s); else sessionStorage.removeItem(key(token)) } catch { /* private mode: until the page closes */ } }
  const run = async (what: string, f: () => Promise<void>) => { setBusy(what); setErr(''); try { await f() } catch (e) { if (e instanceof Error && e.message === 'closed') { keep(''); setLetter(null); setSent(false); setCode('') } setErr(why(e)) } finally { setBusy('') } }
  const read = useCallback(async (s: string) => { const l = await corSend<Letter>({ action: 'read', token, session: s }); setLetter(l); setName((n) => n || l.ack_name || '') }, [token])
  useEffect(() => {
    let on = true
    void corSend<Door>({ action: 'door', token }).then((d) => { if (on) setDoor(d) }, (e) => { if (on) setErr(why(e)) })
    let s = ''; try { s = sessionStorage.getItem(key(token)) ?? '' } catch { /* private mode */ }
    if (s) read(s).catch(() => { if (on) keep('') })
    return () => { on = false }
  }, [token, read]) // eslint-disable-line react-hooks/exhaustive-deps
  const ask = () => run('code', async () => { await corSend({ action: 'code', token }); setSent(true) })
  const enter = (e: FormEvent) => { e.preventDefault(); void run('enter', async () => { const r = await corSend<{ session: string }>({ action: 'enter', token, code }); keep(r.session); await read(r.session) }) }
  const open = (n: number, file: string) => {
    const tab = n === 0 ? openOnClick('در حال باز کردن نامه…') : null
    void run(`f${n}`, async () => {
      try {
        const b = await corSend<Blob>({ action: 'file', token, session, n }), url = URL.createObjectURL(n === 0 ? new Blob([b], { type: 'application/pdf' }) : b)
        if (!tab?.go(url)) { const a = document.createElement('a'); a.href = url; a.download = file; document.body.appendChild(a); a.click(); a.remove() }
        setTimeout(() => URL.revokeObjectURL(url), 120_000)
      } catch (e) { tab?.cancel(); throw e }
    })
  }
  const ack = (e: FormEvent) => { e.preventDefault(); void run('ack', async () => { setLetter(await corSend<Letter>({ action: 'ack', token, session, name })) }) }
  const spin = (k: string) => busy === k && <Loader2 size={16} className="animate-spin" aria-hidden />
  const facts = letter ? ([['شماره', fa(letter.no)], ['تاریخ', letter.date ? formatJalaliFa(letter.date) : ''], ['موضوع', letter.subject], ['گیرنده', letter.to], ['امضاکننده', letter.from], ['پروژه', letter.project ?? ''], ['مهلت پاسخ', letter.reply_by ? formatJalaliFa(letter.reply_by) : '']] as [string, string][]).filter(([, v]) => v) : []
  const shut = door && door.state !== 'ok'
  return (
    <main className="esv osl" dir="rtl">
      <header className="esv-head"><img src={`${import.meta.env.BASE_URL ?? '/'}farin-logo.webp`} alt="" width={40} height={40} /><div><h1>نامه برای شما</h1><p>شرکت مهندسی و توسعه گاز ایران</p></div></header>
      {!door && !err && <Loader2 size={22} className="animate-spin" aria-label="در حال باز کردن" />}
      {shut && <section className="esv-card esv-verdict is-bad" role="status"><ShieldAlert size={34} aria-hidden /><div><b>این نامه از این لینک باز نمی‌شود</b><p>{why(new Error(door.state))}</p></div></section>}
      {door && !shut && !letter && <section className="esv-card">
        <h2>{[door.name, door.org].filter(Boolean).join('، ')}</h2>
        <p>نامهٔ شمارهٔ <b><bdi>{fa(door.no)}</bdi></b>{door.date && ` به تاریخ ${formatJalaliFa(door.date)}`} برای شما صادر شده است. {door.way === 'pin' ? 'رمز شش‌رقمی را که فرستنده به شما داده است وارد کنید.' : <>برای دیدن آن، کدی به {door.way === 'sms' ? 'تلفن همراه' : 'ایمیل'} شما فرستاده می‌شود: <bdi dir="ltr">{fa(door.mask)}</bdi></>}</p>
        {door.way !== 'pin' && !sent ? <button type="button" className="osl-main" disabled={!!busy} onClick={() => void ask()}>{spin('code')} فرستادن کد</button>
          : <form onSubmit={enter}><label>{door.way === 'pin' ? 'رمز' : 'کد'} شش‌رقمی<input autoFocus inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/[^\d۰-۹٠-٩]/g, ''))} /></label>
            <div><button type="submit" className="osl-main" disabled={!!busy || code.length < 6}>{spin('enter')} دیدن نامه</button>{door.way !== 'pin' && <button type="button" className="osl-soft" disabled={!!busy} onClick={() => void ask()}>{spin('code')} کد نرسید؛ دوباره بفرست</button>}</div></form>}
      </section>}
      {letter && <>
        <section className="esv-card"><dl className="esv-facts osl-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd><bdi>{v}</bdi></dd></div>)}</dl>
          <div className="osl-files"><button type="button" className="osl-main" disabled={!!busy} onClick={() => open(0, `letter-${letter.no.replace(/[^0-9A-Za-z-]+/g, '-')}.pdf`)}>{spin('f0') || <FileText size={17} aria-hidden />} باز کردن نامه</button>
            {letter.attachments.map((a, i) => <button key={i} type="button" className="osl-soft" disabled={!!busy} onClick={() => open(i + 1, a)}>{spin(`f${i + 1}`) || <Paperclip size={15} aria-hidden />} <bdi>{a}</bdi></button>)}</div></section>
        <section className="esv-card">{letter.ack_at ? <p className="osl-done" role="status"><BadgeCheck size={20} aria-hidden /> دریافت این نامه در {tehranDateTime(letter.ack_at)} به نام «{letter.ack_name}» اعلام شد.</p>
          : <form onSubmit={ack}><h2>اعلام وصول</h2><p>«دریافت این نامه را تأیید می‌کنم. اعلام وصول به معنی پذیرش مفاد نامه نیست.»</p><label>نام و نام خانوادگی<input autoComplete="name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></label>
            <div><button type="submit" className="osl-main" disabled={!!busy || name.trim().length < 3}>{spin('ack')} دریافت را اعلام می‌کنم</button></div></form>}</section>
      </>}
      {err && <p className="esv-err" role="alert">{err}</p>}
      <footer className="esv-foot">زمان باز شدن نامه و اعلام وصول، همراه با نشانی اینترنتی و نوع دستگاه شما، در سابقهٔ نامه ثبت می‌شود.</footer>
    </main>
  )
}
