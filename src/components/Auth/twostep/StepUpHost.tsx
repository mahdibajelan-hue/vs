import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Loader2, PenLine, X } from 'lucide-react'
import { ALWAYS_CODE, setSignGate } from '../../../lib/supabaseClient'
import { myPolicy, totpFactor, type SecPolicy } from '../../../lib/twoStep'
import { SecondStepForm, TotpSetup } from './TwoStep'
import { finConfirm, finOpen, type FinAsk } from '../../../lib/esign'
import { formatJalaliFa } from '../../../lib/jalali'
import './twostep.css'

const SIGN_FA: Record<string, string> = {
  cor_ack: 'اعلام وصول نامه', ex_report_sign: 'امضای صورت‌جلسهٔ کارگاهی', ex_doc_sign: 'امضای سند گزارش', ex_person_sign: 'امضای فرم پرسنلی', ms_sign_form: 'امضای هزینهٔ مأموریت',
  ms_sign_step: 'امضای هزینهٔ مأموریت', ofc_mn_sign: 'امضای صورت‌جلسه', ofc_mn_sign_for: 'امضای صورت‌جلسه', ofc_mn_chair_decide: 'تصمیم رئیس جلسه دربارهٔ صورت‌جلسه', mtl_req_create: 'ثبت و امضای حوالهٔ انبار', mtl_req_sign: 'امضای حوالهٔ انبار', mtl_mrs_sign: 'امضای MRS', mtl_count_sign: 'امضای انبارگردانی', sv_sign: 'امضای گزارش ماهانهٔ نظارت',
  wq_sign: 'امضای تفسیر جوش', wq_passport_sign: 'امضای شناسنامهٔ جوش', wq_capa_sign: 'امضای جلسهٔ اقدام اصلاحی', ex_bd_freeze_sign: 'امضای گواهی تثبیت طراحی پایه', ex_dd_freeze_sign: 'امضای گواهی تثبیت طراحی تفصیلی', ex_bd_transmittal_issue: 'امضا و صدور ترانسمیتال', ex_dd_transmittal_issue: 'امضا و صدور ترانسمیتال',
}

/**
 * The browser's own modal dialog: it lives in the top layer, above every form and window of every module whatever their
 * z-index is, and the page behind it cannot be clicked or reached by Tab. Escape gives up the signature only, not the
 * form behind it.
 */
function TopDialog({ label, wide, onClose, children }: { label: string; wide?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d || d.open) return
    d.showModal()
    // showModal puts the focus on the first button (the close one): the code box is what the person needs
    d.querySelector<HTMLElement>('.ts-code')?.focus()
    return () => d.close()
  }, [])
  return createPortal(
    <dialog ref={ref} className="ts-modal-back" aria-label={label} dir="rtl" onCancel={(e) => { e.preventDefault(); onClose() }} onKeyDown={(e) => e.stopPropagation()}>
      <div className={`ts-modal ${wide ? 'is-fin' : ''}`}>{children}</div>
    </dialog>,
    document.body,
  )
}

/**
 * Before a signature: when the admin turned on «تأیید دومرحله‌ای برای امضا», the signing call waits here for the code
 * of Google Authenticator or an SMS. One check covers the signatures of the next few minutes (sec_settings.step_up_minutes).
 * Mounted once for the whole app; it registers itself as the gate of lib/supabaseClient.
 */
export function StepUpHost() {
  const [ask, setAsk] = useState<{ fn: string; policy: SecPolicy; factor: string | null } | null>(null)
  const [fin, setFin] = useState<{ fn: string; id: string } | null>(null)
  const [setup, setSetup] = useState(false)
  const done = useRef<((ok: boolean) => void) | null>(null)
  const cache = useRef<{ at: number; policy: SecPolicy | null } | null>(null)
  /** when the last code was accepted: papers that always ask for one ask again only after step_up_minutes, as the server does */
  const passed = useRef(0)

  useEffect(() => {
    setSignGate(async (fn, financialId, force) => {
      // a financial signature: the commitment and a fresh code for that document, every time
      if (financialId) return new Promise<boolean>((resolve) => { done.current = (ok) => { cache.current = null; resolve(ok) }; setFin({ fn, id: financialId }) })
      // the policy is read at most every 20 seconds while signing several things in a row
      if (force || !cache.current || Date.now() - cache.current.at > 20_000) cache.current = { at: Date.now(), policy: await myPolicy() }
      const policy = cache.current.policy
      if (!policy || (!force && (policy.sign_2fa ? policy.sign_ok : !ALWAYS_CODE.has(fn) || Date.now() - passed.current < (policy.step_up_minutes - 1) * 60_000))) return true
      const f = await totpFactor().catch(() => null)
      return new Promise<boolean>((resolve) => {
        done.current = (ok) => { cache.current = null; if (ok) passed.current = Date.now(); resolve(ok) }
        setSetup(false)
        setAsk({ fn, policy, factor: f?.verified ? f.id : null })
      })
    })
    return () => setSignGate(null)
  }, [])

  const close = (ok: boolean) => { done.current?.(ok); done.current = null; setAsk(null); setFin(null) }
  if (fin) return <FinancialAsk fn={fin.fn} id={fin.id} onClose={close} />
  if (!ask) return null
  const canSms = ask.policy.sms_sign && !!ask.policy.phone_masked
  const nothing = !ask.factor && !canSms
  return (
    <TopDialog label="تأیید دومرحله‌ای امضا" onClose={() => close(false)}>
        <header><span><PenLine size={17} aria-hidden /></span><div><b>تأیید امضا</b><small>{SIGN_FA[ask.fn] ?? 'امضای مدرک'}</small></div>
          <button type="button" className="ts-x" onClick={() => close(false)} aria-label="انصراف"><X size={16} /></button></header>
        {nothing && !setup && <>
          <p className="ts-note is-bad">هنوز روشی برای تأیید ندارید.</p>
          {ask.policy.sign_methods.includes('totp') && <button type="button" className="ts-btn" onClick={() => setSetup(true)}>راه‌اندازی Google Authenticator</button>}
        </>}
        {setup
          ? <TotpSetup purpose="sign" onDone={() => close(true)} onCancel={() => setSetup(false)} />
          : !nothing && <SecondStepForm purpose="sign" policy={ask.policy} factorId={ask.factor} onDone={() => close(true)} submit="تأیید و ثبت امضا" compact />}
        {!nothing && !setup && <p className="ts-foot">پس از تأیید، تا {ask.policy.step_up_minutes.toLocaleString('fa-IR')} دقیقه برای امضاهای بعدی دوباره رمز خواسته نمی‌شود.</p>}
    </TopDialog>
  )
}

const FACT_FA: Record<string, string> = { contract: 'قرارداد', cutoff: 'تاریخ مبنا', this: 'کارکرد این دوره (ریال)', payable: 'خالص قابل پرداخت (ریال)' }
const fact = (k: string, v: string | number) => (k === 'cutoff' ? formatJalaliFa(String(v)) : k === 'contract' ? String(v) : Math.round(Number(v)).toLocaleString('fa-IR'))

/**
 * A financial signature: what is being signed, the commitment the signer accepts, then a one-time code for this very
 * document. The server keeps the text and the code's time with the signature; the code is spent by one signature.
 */
function FinancialAsk({ fn, id, onClose }: { fn: string; id: string; onClose: (ok: boolean) => void }) {
  const [a, setA] = useState<FinAsk | null>(null)
  const [factor, setFactor] = useState<string | null>(null)
  const [agree, setAgree] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [round, setRound] = useState(0)
  useEffect(() => {
    let on = true
    setA(null)
    Promise.all([finOpen(fn, id), totpFactor().catch(() => null)]).then(([x, f]) => { if (on) { setA(x); setFactor(f?.verified ? f.id : null) } }).catch((e: Error) => { if (on) setErr(e.message) })
    return () => { on = false }
  }, [fn, id, round])
  const confirm = async (method: 'totp' | 'sms') => {
    try { await finConfirm(a!.id, method); onClose(true) } catch (e) { setErr((e as Error).message); setRound((r) => r + 1) }
  }
  return (
    <TopDialog label="امضای سند مالی" wide onClose={() => onClose(false)}>
        <header><span><PenLine size={17} aria-hidden /></span><div><b>امضای سند مالی</b><small>{a?.title ?? 'در حال آماده‌سازی…'}</small></div>
          <button type="button" className="ts-x" onClick={() => onClose(false)} aria-label="انصراف"><X size={16} /></button></header>
        {err && <p className="ts-note is-bad" role="alert">{err}</p>}
        {!a && !err && <div className="ts-wait" role="status" aria-label="در حال بارگذاری"><Loader2 size={20} className="animate-spin" /></div>}
        {a && <>
          <dl className="ts-facts">{a.facts.filter((x) => x.v != null && x.v !== '').map((x) => <div key={x.k}><dt>{FACT_FA[x.k] ?? x.k}</dt><dd>{x.k === 'contract' ? <bdi>{x.v}</bdi> : fact(x.k, x.v!)}</dd></div>)}</dl>
          <section className="ts-commit" aria-label="تعهدنامه"><b>تعهدنامهٔ امضا</b><p>{a.commitment}</p></section>
          <label className="ts-agree"><input type="checkbox" checked={agree} onChange={(e) => { setAgree(e.target.checked); setErr(null) }} /> متن بالا را خواندم و مسئولیت این امضا را می‌پذیرم.</label>
          {agree && <SecondStepForm key={a.id} purpose="sign" methods={{ totp: a.totp, sms: a.sms }} factorId={factor} onProof={confirm} submit="تأیید و امضا" compact />}
        </>}
    </TopDialog>
  )
}
