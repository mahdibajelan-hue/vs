import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Fingerprint, Loader2, PenLine, Smartphone, X } from 'lucide-react'
import { setSignGate } from '../../../lib/supabaseClient'
import { myPolicy, totpFactor, type SecPolicy } from '../../../lib/twoStep'
import { SecondStepForm, TotpSetup } from './TwoStep'
import { deviceKeyError, deviceKeyStepUp, onPhoneNow } from '../../../lib/identityLevel'
import './twostep.css'

const SIGN_FA: Record<string, string> = {
  ex_report_sign: 'امضای گزارش روزانه', ex_doc_sign: 'امضای سند گزارش', ex_person_sign: 'امضای فرم پرسنلی', ms_sign_form: 'امضای فرم مأموریت',
  ms_sign_step: 'امضای مرحلهٔ مأموریت', ofc_mn_sign: 'امضای صورتجلسه', mtl_req_sign: 'امضای حوالهٔ انبار', sv_sign: 'امضای گزارش ماهانهٔ نظارت',
  wq_sign: 'امضای تفسیر جوش', wq_passport_sign: 'امضای شناسنامهٔ جوش', wq_capa_sign: 'امضای جلسهٔ اقدام اصلاحی',
}

/**
 * Before a signature: when the admin turned on «تأیید دومرحله‌ای برای امضا», the signing call waits here for the code
 * of Google Authenticator or an SMS. One check covers the signatures of the next few minutes (sec_settings.step_up_minutes).
 * Mounted once for the whole app; it registers itself as the gate of lib/supabaseClient.
 */
export function StepUpHost() {
  const [ask, setAsk] = useState<{ fn: string; policy: SecPolicy; factor: string | null } | null>(null)
  const [fin, setFin] = useState<string | null>(null)
  const [setup, setSetup] = useState(false)
  const done = useRef<((ok: boolean) => void) | null>(null)
  const cache = useRef<{ at: number; policy: SecPolicy | null } | null>(null)

  useEffect(() => {
    setSignGate(async (fn, financial) => {
      // a financial signature: the device key, every time (an SMS or authenticator code is not accepted there)
      if (financial) return new Promise<boolean>((resolve) => { done.current = (ok) => { cache.current = null; resolve(ok) }; setFin(fn) })
      // the policy is read at most every 20 seconds while signing several things in a row
      if (!cache.current || Date.now() - cache.current.at > 20_000) cache.current = { at: Date.now(), policy: await myPolicy() }
      const policy = cache.current.policy
      if (!policy || !policy.sign_2fa || policy.sign_ok) return true
      const f = await totpFactor().catch(() => null)
      return new Promise<boolean>((resolve) => {
        done.current = (ok) => { cache.current = null; resolve(ok) }
        setSetup(false)
        setAsk({ fn, policy, factor: f?.verified ? f.id : null })
      })
    })
    return () => setSignGate(null)
  }, [])

  const close = (ok: boolean) => { done.current?.(ok); done.current = null; setAsk(null); setFin(null) }
  if (fin) return createPortal(<DeviceKeyAsk onClose={close} />, document.body)
  if (!ask) return null
  const canSms = ask.policy.sms_sign && !!ask.policy.phone_masked
  const nothing = !ask.factor && !canSms
  return createPortal(
    <div className="ts-modal-back" onClick={() => close(false)}>
      <div className="ts-modal" role="dialog" aria-modal="true" aria-label="تأیید دومرحله‌ای امضا" dir="rtl" onClick={(e) => e.stopPropagation()}>
        <header><span><PenLine size={17} aria-hidden /></span><div><b>تأیید امضا</b><small>{SIGN_FA[ask.fn] ?? 'امضای مدرک'}</small></div>
          <button type="button" className="ts-x" onClick={() => close(false)} aria-label="انصراف"><X size={16} /></button></header>
        <p className="ts-note">پیش از ثبت امضا، هویت خود را با کد شش‌رقمی تأیید کنید. تا {ask.policy.step_up_minutes.toLocaleString('fa-IR')} دقیقه، امضاهای بعدی بدون پرسش دوباره انجام می‌شود.</p>
        {nothing && !setup && <>
          <p className="ts-note is-bad">هنوز روشی برای تأیید ندارید.</p>
          {ask.policy.sign_methods.includes('totp') && <button type="button" className="ts-btn" onClick={() => setSetup(true)}>راه‌اندازی Google Authenticator</button>}
        </>}
        {setup
          ? <TotpSetup purpose="sign" onDone={() => close(true)} onCancel={() => setSetup(false)} />
          : !nothing && <SecondStepForm purpose="sign" policy={ask.policy} factorId={ask.factor} onDone={() => close(true)} compact />}
      </div>
    </div>,
    document.body,
  )
}

/** the second step of a financial signature: fingerprint / Face ID on the registered device */
function DeviceKeyAsk({ onClose }: { onClose: (ok: boolean) => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const phone = onPhoneNow()
  const go = async () => {
    setBusy(true); setErr(null)
    try { await deviceKeyStepUp(); onClose(true) } catch (e) { setErr(deviceKeyError(e)) } finally { setBusy(false) }
  }
  return (
    <div className="ts-modal-back" onClick={() => onClose(false)}>
      <div className="ts-modal" role="dialog" aria-modal="true" aria-label="تأیید امضای مالی" dir="rtl" onClick={(e) => e.stopPropagation()}>
        <header><span><Fingerprint size={17} aria-hidden /></span><div><b>تأیید امضای مالی</b><small>امضای صورت‌وضعیت</small></div>
          <button type="button" className="ts-x" onClick={() => onClose(false)} aria-label="انصراف"><X size={16} /></button></header>
        {phone ? <p className="ts-note">با اثر انگشت، چهره یا قفل صفحهٔ همین گوشی، امضا را تأیید کنید.</p>
          : <><p className="ts-note">امضای اسناد مالی فقط با گوشی یا تبلت خودتان تأیید می‌شود؛ رمز رایانه پذیرفته نیست.</p>
            <ol className="ts-steps"><li>بلوتوث رایانه و گوشی روشن و گوشی به اینترنت وصل باشد.</li><li>دکمهٔ زیر را بزنید تا مرورگر کد QR نشان دهد.</li><li>QR را با دوربین گوشی ثبت‌شده بخوانید و با اثر انگشت یا چهره تأیید کنید.</li></ol></>}
        {err && <p className="ts-note is-bad" role="alert">{err}</p>}
        <button type="button" className="ts-btn" disabled={busy} onClick={() => void go()}>
          {busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : phone ? <Fingerprint size={15} aria-hidden /> : <Smartphone size={15} aria-hidden />} {phone ? 'تأیید با اثر انگشت یا چهره' : 'تأیید با گوشی (نمایش QR)'}
        </button>
      </div>
    </div>
  )
}
