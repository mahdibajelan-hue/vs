import { useEffect, useRef, useState } from 'react'
import { Copy, KeyRound, Loader2, MessageSquareText, ShieldCheck, Smartphone } from 'lucide-react'
import { digits, enrollTotp, smsSend, smsVerify, verifyTotp, type Purpose, type SecPolicy } from '../../../lib/twoStep'
import './twostep.css'

/** six digits, Persian or Latin, one box that a phone fills from the SMS (one-time-code) */
export function CodeInput({ value, onChange, onEnter, autoFocus }: { value: string; onChange: (v: string) => void; onEnter?: () => void; autoFocus?: boolean }) {
  return (
    <input className="ts-code" dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={11} autoFocus={autoFocus} aria-label="کد شش‌رقمی"
      placeholder="••••••" value={value} onChange={(e) => onChange(digits(e.target.value))} onKeyDown={(e) => { if (e.key === 'Enter' && value.length === 6) onEnter?.() }} />
  )
}

/**
 * Pass the second step: the code of Google Authenticator, or one sent by SMS — whichever the admin allowed and the
 * person has. `purpose` decides what is recorded (this sign-in, or a signature in the next minutes); with `onProof` and
 * `methods` the caller decides both (a financial signature: the code counts for one document only).
 */
export function SecondStepForm({ purpose, policy, methods: given, factorId, onDone, onProof, submit = 'تأیید', compact }: { purpose: Purpose; policy?: SecPolicy; methods?: { totp: boolean; sms: boolean }; factorId: string | null; onDone?: () => void; onProof?: (method: 'totp' | 'sms') => Promise<void>; submit?: string; compact?: boolean }) {
  const methods = (purpose === 'login' ? policy?.login_methods : policy?.sign_methods) ?? []
  const smsOn = given ? given.sms : purpose === 'login' ? !!policy?.sms_login : !!policy?.sms_sign
  const canTotp = !!factorId && (given ? given.totp : methods.includes('totp'))
  const canSms = smsOn && (!!given || !!policy?.phone_masked)
  const [method, setMethod] = useState<'totp' | 'sms'>(canTotp ? 'totp' : 'sms')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [wait, setWait] = useState(0)
  useEffect(() => { if (!wait) return; const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t) }, [wait])

  const send = async () => {
    setBusy(true); setErr(null)
    try { setSentTo(await smsSend(purpose)); setWait(60) } catch (e) { setErr((e as Error).message) }
    setBusy(false)
  }
  const check = async () => {
    if (code.length !== 6) return
    setBusy(true); setErr(null)
    try {
      if (method === 'totp') await verifyTotp(factorId!, code, onProof ? undefined : purpose)
      else await smsVerify(purpose, code)
      if (onProof) await onProof(method); else onDone?.()
    } catch (e) { setErr((e as Error).message); setCode('') }
    setBusy(false)
  }

  if (!canTotp && !canSms) return <p className="ts-note is-bad">هیچ روش تأییدی برای شما آماده نیست: Google Authenticator را در «حساب من» فعال کنید{smsOn ? ' یا شمارهٔ همراه خود را در پروفایل ثبت کنید' : ''}.</p>
  return (
    <div className={`ts-form ${compact ? 'is-compact' : ''}`}>
      {canTotp && canSms && (
        <div className="ts-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={method === 'totp'} onClick={() => { setMethod('totp'); setCode(''); setErr(null) }}><Smartphone size={14} aria-hidden /> Google Authenticator</button>
          <button type="button" role="tab" aria-selected={method === 'sms'} onClick={() => { setMethod('sms'); setCode(''); setErr(null) }}><MessageSquareText size={14} aria-hidden /> پیامک</button>
        </div>
      )}
      {purpose === 'sign' && (method === 'totp' || sentTo) ? (
        <div className="ts-lead">
          <b>{method === 'totp' ? <>رمز یک‌بارمصرف <bdi>Google Authenticator</bdi> خود را وارد کنید</> : 'رمز پیامک‌شده را وارد کنید'}</b>
          <span>{method === 'totp' ? 'برنامه را روی گوشی باز کنید و رمز شش‌رقمی ردیف «Farin» را در کادر زیر بنویسید؛' : <>رمز شش‌رقمی به شمارهٔ <bdi dir="ltr">{sentTo}</bdi> فرستاده شد؛ آن را در کادر زیر بنویسید؛</>} سپس دکمهٔ «{submit}» را بزنید تا امضای شما نهایی شود.</span>
        </div>
      ) : method === 'totp' ? (
        <p className="ts-note">برنامهٔ <b>Google Authenticator</b> را روی گوشی باز کنید و کد شش‌رقمی ردیف «Farin» را وارد کنید.</p>
      ) : sentTo ? (
        <p className="ts-note">کد به شمارهٔ <b dir="ltr">{sentTo}</b> فرستاده شد و تا ۵ دقیقه معتبر است.</p>
      ) : (
        <p className="ts-note">یک کد شش‌رقمی به {policy?.phone_masked ? <>شمارهٔ <b dir="ltr">{policy.phone_masked}</b></> : 'تلفن همراه شما'} پیامک می‌شود.</p>
      )}
      {method === 'sms' && (
        <button type="button" className="ts-btn is-ghost" disabled={busy || wait > 0} onClick={send}>
          <MessageSquareText size={14} aria-hidden /> {wait > 0 ? `ارسال دوباره تا ${wait.toLocaleString('fa-IR')} ثانیه` : sentTo ? 'ارسال دوبارهٔ کد' : 'ارسال کد با پیامک'}
        </button>
      )}
      {(method === 'totp' || sentTo) && <>
        <CodeInput value={code} onChange={(v) => { setCode(v); setErr(null) }} onEnter={check} autoFocus />
        <button type="button" className="ts-btn" disabled={busy || code.length !== 6} onClick={check}>
          {busy ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />} {submit}
        </button>
      </>}
      {err && <p className="ts-note is-bad" role="alert">{err}</p>}
    </div>
  )
}

/** setting up Google Authenticator: install, scan the QR code (or type the key), confirm with the first code */
export function TotpSetup({ onDone, onCancel, purpose, onUnavailable }: { onDone: () => void; onCancel?: () => void; purpose?: Purpose; onUnavailable?: () => void }) {
  const [step, setStep] = useState<{ id: string; qr: string; secret: string } | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    enrollTotp().then(setStep).catch((e: Error) => {
      setErr(e.message)
      // the server cannot set up an authenticator at all: do not trap the person behind a step nobody can pass
      if (/روی سرور فعال نیست/.test(e.message)) onUnavailable?.()
    })
  }, [])
  const confirm = async () => {
    if (!step || code.length !== 6) return
    setBusy(true); setErr(null)
    try { await verifyTotp(step.id, code, purpose); onDone() } catch (e) { setErr((e as Error).message); setCode('') }
    setBusy(false)
  }
  return (
    <div className="ts-setup">
      <ol className="ts-steps">
        <li><b>برنامه را نصب کنید</b><span>Google Authenticator یا Microsoft Authenticator (رایگان، از Play Store / App Store).</span></li>
        <li><b>کد QR را اسکن کنید</b><span>در برنامه «+» و سپس «Scan a QR code» را بزنید.</span></li>
        <li><b>کد شش‌رقمی را وارد کنید</b><span>عددی که برنامه برای «Farin» نشان می‌دهد.</span></li>
      </ol>
      {!step && !err && <div className="ts-qr is-wait"><Loader2 size={22} className="animate-spin" /></div>}
      {step && <>
        <div className="ts-qr"><img src={step.qr} alt="کد QR برای Google Authenticator" width={180} height={180} /></div>
        <p className="ts-secret">اسکن ممکن نیست؟ این کلید را دستی وارد کنید:
          <button type="button" dir="ltr" onClick={() => { void navigator.clipboard?.writeText(step.secret); setCopied(true) }}>{step.secret.replace(/(.{4})/g, '$1 ').trim()} <Copy size={12} aria-hidden /></button>
          {copied && <em>کپی شد</em>}
        </p>
        <CodeInput value={code} onChange={(v) => { setCode(v); setErr(null) }} onEnter={confirm} />
        <button type="button" className="ts-btn" disabled={busy || code.length !== 6} onClick={confirm}>{busy ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />} فعال‌سازی</button>
      </>}
      {err && <p className="ts-note is-bad" role="alert">{err}</p>}
      {onCancel && <button type="button" className="ts-btn is-ghost" onClick={onCancel}>انصراف</button>}
    </div>
  )
}
