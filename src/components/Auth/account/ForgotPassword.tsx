import { useEffect, useState } from 'react'
import { ArrowRight, Check, KeyRound, Loader2, Mail, MessageCircle, Send, Smartphone } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { account, CHANNEL_FA, nationalIdOk, type Channel } from '../../../lib/account'
import { PasswordField } from '../AuthGate'
import { JalaliDateInput } from '../../common/JalaliDateInput'

const ICON = { bale: MessageCircle, sms: Smartphone, email: Mail } as const

/**
 * «فراموشی رمز عبور»: the sign-in email or mobile number with the person's national id and birth date (they must be the
 * account's own), the way to receive the code (only ways the person proved before; email is always the sign-in address
 * itself), then the code and a new password. The answers never say whether such an account exists or what did not match.
 */
export function ForgotPassword({ onBack, onDone }: { onBack: () => void; onDone: (id: string) => void }) {
  const [on, setOn] = useState<(Record<Channel, boolean> & { identity?: boolean }) | null>(null)
  const [id, setId] = useState('')
  const [nid, setNid] = useState('')
  const [birth, setBirth] = useState('')
  const [ch, setCh] = useState<Channel | null>(null)
  const [step, setStep] = useState<'ask' | 'code' | 'done'>('ask')
  const [code, setCode] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => {
    void supabase.rpc('sec_reset_channels').then(({ data }) => {
      const c = (data ?? { bale: false, sms: false, email: false }) as Record<Channel, boolean> & { identity?: boolean }
      setOn(c); setCh((['bale', 'sms', 'email'] as Channel[]).find((k) => c[k]) ?? null)
    })
  }, [])
  const any = on && (on.bale || on.sms || on.email)
  const askId = on?.identity !== false

  const send = async () => {
    setErr('')
    if (id.trim().length < 5) { setErr('ایمیل ورود یا شمارهٔ همراه خود را بنویسید.'); return }
    if (askId && !nationalIdOk(nid)) { setErr('کد ملی درست نیست؛ ۱۰ رقم آن را بنویسید.'); return }
    if (askId && !birth) { setErr('تاریخ تولد خود را انتخاب کنید.'); return }
    if (!ch) return
    setBusy(true)
    try { await account({ action: 'reset_send', id: id.trim(), channel: ch, nationalId: nid, birthDate: birth }); setStep('code'); setCode('') } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  const reset = async () => {
    setErr('')
    if (code.length < 6) { setErr('کد ۶ رقمی را بنویسید.'); return }
    if (pw.length < 8) { setErr('رمز عبور تازه دست‌کم ۸ نویسه باشد.'); return }
    if (pw !== pw2) { setErr('رمز عبور و تکرار آن یکسان نیستند.'); return }
    setBusy(true)
    try { await account({ action: 'reset_verify', id: id.trim(), channel: ch, code, password: pw, nationalId: nid, birthDate: birth }); setStep('done') } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }

  return (
    <div className="fp">
      <div className="mb-4 flex items-center justify-center gap-1.5">
        <KeyRound size={14} style={{ color: 'var(--radar-green)' }} aria-hidden />
        <p className="lc-title text-sm font-bold">بازیابی رمز عبور</p>
      </div>
      {!on ? <p className="lc-label text-center text-xs"><Loader2 size={14} className="inline animate-spin" /></p>
        : !any ? <p className="lc-label text-xs leading-6">بازیابی رمز فعلاً فعال نیست؛ برای تعیین رمز تازه با مدیر سامانه تماس بگیرید.</p>
        : step === 'done' ? (
          <div className="flex flex-col items-center gap-2 py-2 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-green-500/15 text-green-400"><Check size={22} /></span>
            <p className="text-sm font-bold text-green-300">رمز عبور تازه ثبت شد</p>
            <button type="button" className="fp-primary" onClick={() => onDone(id.includes('@') ? id.trim() : '')}>ورود با رمز تازه</button>
          </div>
        ) : step === 'ask' ? (
          <div className="space-y-3">
            <label className="block">
              <span className="mb-1 block lc-label text-xs">ایمیل ورود یا شمارهٔ همراه</span>
              <input className="input" dir="ltr" value={id} onChange={(e) => setId(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} placeholder="person@example.com / 09xxxxxxxxx" autoFocus />
            </label>
            {askId && <div className="fp-id">
              <label className="block">
                <span className="mb-1 block lc-label text-xs">کد ملی</span>
                <input className="input" dir="ltr" inputMode="numeric" maxLength={10} value={nid} onChange={(e) => setNid(e.target.value.replace(/[^\d۰-۹٠-٩]/g, ''))} placeholder="۱۰ رقم" autoComplete="off" />
              </label>
              <label className="block">
                <span className="mb-1 block lc-label text-xs">تاریخ تولد</span>
                <JalaliDateInput value={birth} onChange={setBirth} />
              </label>
            </div>}
            <fieldset>
              <legend className="mb-1 lc-label text-xs">کد را از کجا بگیرید؟</legend>
              <div className="fp-ch">
                {(['bale', 'sms', 'email'] as Channel[]).filter((k) => on[k]).map((k) => {
                  const I = ICON[k]
                  return <button key={k} type="button" aria-pressed={ch === k} className={ch === k ? 'is-on' : ''} onClick={() => setCh(k)}><I size={14} aria-hidden /> {CHANNEL_FA[k]}</button>
                })}
              </div>
            </fieldset>
            <p className="lc-label text-[11px] leading-5">کد فقط از راهی فرستاده می‌شود که پیش‌تر در پروفایل خود تأیید کرده‌اید (ایمیل: همان ایمیل ورود).</p>
            {err && <p role="alert" className="text-xs text-red-400">{err}</p>}
            <button type="button" className="fp-primary" disabled={busy} onClick={send}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} فرستادن کد</button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="lc-label text-xs leading-6">اگر حسابی با این مشخصات{askId ? '، کد ملی و تاریخ تولد' : ''} باشد و {ch && CHANNEL_FA[ch]} آن تأیید شده باشد، کد ۶ رقمی برایش فرستاده شد (تا ۱۰ دقیقه معتبر است).</p>
            <label className="block">
              <span className="mb-1 block lc-label text-xs">کد</span>
              <input className="input text-center tracking-[.4em]" dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/[^\d۰-۹]/g, ''))} placeholder="------" autoFocus />
            </label>
            <PasswordField label="رمز عبور تازه" value={pw} onChange={setPw} placeholder="دست‌کم ۸ نویسه" />
            <PasswordField label="تکرار رمز عبور تازه" value={pw2} onChange={setPw2} />
            {err && <p role="alert" className="text-xs text-red-400">{err}</p>}
            <button type="button" className="fp-primary" disabled={busy} onClick={reset}>{busy ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />} ثبت رمز تازه</button>
            <button type="button" className="fp-link" disabled={busy} onClick={() => { setStep('ask'); setErr('') }}>کد نرسید؟ دوباره بفرست</button>
          </div>
        )}
      <button type="button" className="fp-link mt-3" onClick={onBack}><ArrowRight size={13} aria-hidden /> بازگشت به ورود</button>
    </div>
  )
}
