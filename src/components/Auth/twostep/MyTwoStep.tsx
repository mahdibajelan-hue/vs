import { useEffect, useState } from 'react'
import { Loader2, ShieldCheck, ShieldOff, Smartphone } from 'lucide-react'
import { myPolicy, removeTotp, totpFactor, type SecPolicy } from '../../../lib/twoStep'
import { TotpSetup } from './TwoStep'
import './twostep.css'

/** «ورود دومرحله‌ای من»: turn Google Authenticator on or off for one's own account, and see what the admin asks for */
export function MyTwoStep() {
  const [policy, setPolicy] = useState<SecPolicy | null>(null)
  const [factor, setFactor] = useState<{ id: string; verified: boolean } | null | undefined>(undefined)
  const [setup, setSetup] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const load = async () => { const [p, f] = await Promise.all([myPolicy(), totpFactor().catch(() => null)]); setPolicy(p); setFactor(f) }
  useEffect(() => { void load() }, [])
  if (factor === undefined) return <Loader2 size={16} className="animate-spin" />
  const on = !!factor?.verified
  const off = async () => {
    if (!factor || !window.confirm('Google Authenticator از حساب شما برداشته شود؟')) return
    setBusy(true)
    try { await removeTotp(factor.id); setMsg('برداشته شد.'); await load() } catch (e) { setMsg((e as Error).message) }
    setBusy(false)
  }
  return (
    <div className="ts-mine">
      <div className={`ts-state ${on ? 'is-on' : ''}`}>
        {on ? <ShieldCheck size={20} aria-hidden /> : <ShieldOff size={20} aria-hidden />}
        <div>
          <b>{on ? 'Google Authenticator فعال است' : 'Google Authenticator فعال نیست'}</b>
          <small>{policy?.login_2fa === 'required' ? 'ورود دومرحله‌ای برای همهٔ کاربران اجباری است.' : policy?.login_2fa === 'optional' ? (on ? 'هر بار ورود، کد برنامه هم پرسیده می‌شود.' : 'با فعال‌کردن، هر بار ورود علاوه بر رمز، کد برنامه هم پرسیده می‌شود.') : 'ادمین هنوز ورود دومرحله‌ای را روشن نکرده؛ فعال‌کردن آن برای امضای مدارک هم به کار می‌آید.'}</small>
        </div>
        {!setup && (on
          ? <button type="button" className="ts-btn is-ghost" disabled={busy || policy?.login_2fa === 'required'} onClick={off} title={policy?.login_2fa === 'required' ? 'در حالت اجباری نمی‌توانید آن را بردارید' : undefined}>برداشتن</button>
          : <button type="button" className="ts-btn" onClick={() => { setSetup(true); setMsg(null) }}><Smartphone size={14} aria-hidden /> فعال‌سازی</button>)}
      </div>
      {setup && <TotpSetup onDone={() => { setSetup(false); setMsg('فعال شد. از ورود بعدی، کد برنامه هم پرسیده می‌شود.'); void load() }} onCancel={() => setSetup(false)} />}
      {msg && <p className="ts-note">{msg}</p>}
    </div>
  )
}
