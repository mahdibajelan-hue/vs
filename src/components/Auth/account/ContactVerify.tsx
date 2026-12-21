import { useEffect, useRef, useState } from 'react'
import { BadgeCheck, Link2, Loader2, Mail, MessageCircle, Send, Smartphone } from 'lucide-react'
import { account, baleCheckLink, baleNewCode, baleState, CHANNEL_FA, type AccountState, type Channel } from '../../../lib/account'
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

/** linking Bale once: the bot opens with a one-time code; after «شروع» the link is found by itself */
export function BaleLink({ onLinked }: { onLinked: () => void }) {
  const [bot, setBot] = useState<{ configured: boolean; bot: string } | null>(null)
  const [code, setCode] = useState('')
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const poll = useRef<number | null>(null)
  useEffect(() => { void baleState().then(setBot); return () => { if (poll.current) window.clearInterval(poll.current) } }, [])
  if (!bot) return <p className="acv-hint"><Loader2 size={13} className="animate-spin" /> …</p>
  if (!bot.configured) return <p className="acv-hint">ربات بلهٔ سامانه هنوز روی سرور فعال نشده است.</p>
  const start = async () => {
    setBusy(true); setErr('')
    const tab = openOnClick('در حال باز کردن بله…')
    try {
      const c = await baleNewCode()
      setCode(c)
      const u = `https://ble.ir/${bot.bot}?start=${c}`
      setUrl(tab.go(u) ? '' : u)
      let n = 0
      if (poll.current) window.clearInterval(poll.current)
      poll.current = window.setInterval(async () => {
        if (++n > 36) { window.clearInterval(poll.current!); poll.current = null; return }
        if (await baleCheckLink().catch(() => false)) { window.clearInterval(poll.current!); poll.current = null; onLinked() }
      }, 5000)
    } catch (e) { tab.cancel(); setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  return (
    <div className="acv-code">
      <p className="acv-hint">برای دریافت کد در بله، حساب بلهٔ خود را یک بار به ربات سامانه وصل کنید.</p>
      <div className="acv-code-row">
        <button type="button" className="acv-btn is-primary" disabled={busy} onClick={start}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Link2 size={14} aria-hidden />} اتصال به بله</button>
        {code && <button type="button" className="acv-btn" onClick={async () => { if (await baleCheckLink().catch(() => false)) onLinked(); else setErr('هنوز «شروع» در بله زده نشده است.') }}>«شروع» را زدم</button>}
      </div>
      {url && <a className="acv-link" href={url} target="_blank" rel="noopener noreferrer">باز کردن بله</a>}
      {code && <p className="acv-hint">اگر بله باز نشد، ربات <b dir="ltr">@{bot.bot}</b> را در بله پیدا کنید و بفرستید: <b dir="ltr" className="select-all">/start {code}</b></p>}
      {err && <p role="alert" className="acv-msg is-bad">{err}</p>}
    </div>
  )
}
