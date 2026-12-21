import { useEffect, useRef, useState } from 'react'
import { BadgeCheck, Link2, Loader2, Mail, MessageCircle, Send, Smartphone } from 'lucide-react'
import { account, baleCheckLink, baleNewCode, baleState, CHANNEL_FA, type AccountState, type Channel } from '../../../lib/account'
import { QRCodeSVG } from 'qrcode.react'
import { openOnClick } from '../../../lib/openOnClick'

const ICON = { bale: MessageCircle, sms: Smartphone, email: Mail } as const

/**
 * «راه‌های تأیید و بازیابی»: each way a one-time code reaches the person, and whether it is proven. A code sent by Bale
 * proves his Bale, by SMS his phone, by email his email. A proven way is also how a forgotten password is reset.
 */
export function ContactVerify({ acct, onChange }: { acct: AccountState; onChange: () => void }) {
  const order: Channel[] = ['bale', 'sms', 'email']
  return (
    <div className="acv">
      {order.map((ch) => <Row key={ch} ch={ch} acct={acct} onChange={onChange} />)}
    </div>
  )
}

function Row({ ch, acct, onChange }: { ch: Channel; acct: AccountState; onChange: () => void }) {
  const on = acct.channels[ch]
  const verified = ch === 'bale' ? acct.bale_verified : ch === 'sms' ? acct.phone_verified : acct.email_verified
  const target = ch === 'sms' ? acct.phone : ch === 'email' ? acct.email : ''
  const [sent, setSent] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const I = ICON[ch]
  const run = async (fn: () => Promise<void>) => { setBusy(true); setMsg(null); try { await fn() } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }) } finally { setBusy(false) } }
  const send = () => run(async () => { const r = await account({ action: 'send', channel: ch }); setSent(r.to ?? ''); setCode('') })
  const check = () => run(async () => { await account({ action: 'check', channel: ch, code }); setSent(null); setCode(''); setMsg({ ok: true, text: 'تأیید شد.' }); onChange() })

  const state = !on ? 'فعلاً فعال نیست' : verified ? 'تأییدشده' : 'تأیید نشده'
  return (
    <div className={`acv-row ${verified ? 'is-ok' : ''} ${!on ? 'is-off' : ''}`}>
      <div className="acv-head">
        <span className="acv-ico" aria-hidden><I size={16} /></span>
        <span className="acv-name"><b>{CHANNEL_FA[ch]}</b><small dir={ch === 'bale' ? undefined : 'ltr'}>{ch === 'bale' ? (acct.bale_linked ? 'حساب بله وصل است' : 'حساب بله هنوز وصل نیست') : target || (ch === 'sms' ? 'شماره‌ای ثبت نشده' : '—')}</small></span>
        <em className="acv-state">{verified && <BadgeCheck size={13} aria-hidden />}{state}</em>
      </div>
      {on && !verified && (
        ch === 'bale' && !acct.bale_linked ? <BaleLink onLinked={onChange} />
        : ch === 'sms' && !target ? <p className="acv-hint">اول شمارهٔ همراه را در مشخصات بنویسید و ذخیره کنید.</p>
        : sent === null ? (
          <button type="button" className="acv-btn" disabled={busy} onClick={send}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} aria-hidden />} فرستادن کد تأیید</button>
        ) : (
          <div className="acv-code">
            <p className="acv-hint">کد ۶ رقمی {ch === 'bale' ? 'در بله' : ch === 'sms' ? `به ${sent}` : `به ${sent}`} فرستاده شد.</p>
            <div className="acv-code-row">
              <input className="input" inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={6} placeholder="------" value={code} aria-label="کد تأیید"
                onChange={(e) => setCode(e.target.value.replace(/[^\d۰-۹]/g, ''))} onKeyDown={(e) => { if (e.key === 'Enter' && code.length >= 6) void check() }} />
              <button type="button" className="acv-btn is-primary" disabled={busy || code.length < 6} onClick={check}>{busy ? <Loader2 size={14} className="animate-spin" /> : <BadgeCheck size={14} aria-hidden />} تأیید</button>
            </div>
            <button type="button" className="acv-link" disabled={busy} onClick={send}>کد نرسید؟ دوباره بفرست</button>
          </div>
        )
      )}
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`acv-msg ${msg.ok ? 'is-ok' : 'is-bad'}`}>{msg.text}</p>}
    </div>
  )
}

/**
 * linking Bale once, in as few taps as possible: «اتصال به بله» opens the bot with a one-time code; in Bale «شروع» links
 * at once, and if Bale drops the code the bot offers «📱 اتصال با شمارهٔ همراه من» (Bale shares the person's own
 * verified number). The page checks by itself every few seconds and closes when the link is made. On a computer a QR
 * code opens the same link on the phone. The code itself can also be sent to the bot as a last resort.
 */
export function BaleLink({ onLinked }: { onLinked: () => void }) {
  const [bot, setBot] = useState<{ configured: boolean; bot: string } | null>(null)
  const [code, setCode] = useState('')
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState(false)
  const poll = useRef<number | null>(null)
  const desktop = typeof window !== 'undefined' && window.matchMedia?.('(hover: hover) and (pointer: fine)').matches
  useEffect(() => { void baleState().then(setBot); return () => { if (poll.current) window.clearInterval(poll.current) } }, [])
  if (!bot) return <p className="acv-hint"><Loader2 size={13} className="animate-spin" /> …</p>
  if (!bot.configured) return <p className="acv-hint">ربات بلهٔ سامانه هنوز روی سرور فعال نشده است.</p>
  const watch = () => {
    let n = 0
    if (poll.current) window.clearInterval(poll.current)
    setWaiting(true)
    poll.current = window.setInterval(async () => {
      if (++n > 100) { window.clearInterval(poll.current!); poll.current = null; setWaiting(false); return }
      if (await baleCheckLink().catch(() => false)) { window.clearInterval(poll.current!); poll.current = null; setWaiting(false); onLinked() }
    }, 3000)
  }
  const start = async () => {
    setBusy(true); setErr('')
    // on a phone Bale opens at once; on a computer the QR code below opens it on the phone
    const tab = desktop ? null : openOnClick('در حال باز کردن بله…')
    try {
      const c = code || await baleNewCode()
      setCode(c)
      const u = `https://ble.ir/${bot.bot}?start=${c}`
      setUrl(u)
      if (tab && !tab.go(u)) { /* the link stays on the page */ }
      watch()
    } catch (e) { tab?.cancel(); setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  const copy = async () => { try { await navigator.clipboard.writeText(code); setCopied(true); window.setTimeout(() => setCopied(false), 2000) } catch { /* the code is selectable */ } }
  return (
    <div className="acv-code acv-bale">
      {!code ? <>
        <p className="acv-hint">یک بار حساب بلهٔ خود را به ربات «ندا» وصل کنید؛ کمتر از یک دقیقه طول می‌کشد.</p>
        <button type="button" className="acv-btn is-primary acv-bale-go" disabled={busy} onClick={start}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Link2 size={15} aria-hidden />} اتصال به بله</button>
      </> : <>
        <ol className="acv-steps">
          <li>{desktop ? 'با دوربین گوشی این کد را اسکن کنید تا ربات «ندا» در بله باز شود:' : <>ربات «ندا» در بله باز می‌شود{url && <> (اگر باز نشد <a className="acv-link" href={url} target="_blank" rel="noopener noreferrer">اینجا بزنید</a>)</>}.</>}</li>
          <li>در بله دکمهٔ <b>«شروع»</b> را بزنید.</li>
          <li>اگر وصل نشد، دکمهٔ <b>«📱 اتصال با شمارهٔ همراه من»</b> را در پایین صفحهٔ بله بزنید و تأیید کنید.</li>
        </ol>
        {desktop && url && <div className="acv-qr"><QRCodeSVG value={url} size={148} marginSize={2} /><a className="acv-link" href={url} target="_blank" rel="noopener noreferrer">یا باز کردن بلهٔ وب در همین رایانه</a></div>}
        <p className="acv-wait" role="status">{waiting ? <><Loader2 size={14} className="animate-spin" aria-hidden /> منتظر اتصال… این صفحه خودش باز می‌شود.</> : <button type="button" className="acv-link" onClick={watch}>دوباره بررسی کن</button>}</p>
        <details className="acv-more">
          <summary>باز هم وصل نشد؟</summary>
          <p className="acv-hint">ربات <b dir="ltr">@{bot.bot}</b> را در بله جستجو کنید و فقط این کد را برایش بفرستید:</p>
          <div className="acv-code-row"><b dir="ltr" className="acv-bigcode select-all">{code}</b><button type="button" className="acv-btn" onClick={copy}>{copied ? 'کپی شد' : 'کپی کد'}</button></div>
          <p className="acv-hint">شمارهٔ همراه شما باید در پروفایل فرین ثبت باشد تا دکمهٔ «اتصال با شمارهٔ همراه من» کار کند.</p>
        </details>
      </>}
      {err && <p role="alert" className="acv-msg is-bad">{err}</p>}
    </div>
  )
}
