import { viewAs } from '../../../lib/viewAs'
import { useState } from 'react'
import { LogOut, ShieldCheck } from 'lucide-react'
import { useAuthStore } from '../../../store/useAuthStore'
import { Shell } from '../AuthGate'
import { ProfileForm } from '../ProfileForm'
import { ContactVerify } from './ContactVerify'

/** whether the signed-in person must finish his account before entering (and the admin's skip for this tab) */
export function useAccountGate(): boolean {
  const profile = useAuthStore((s) => s.profile)
  const acct = useAuthStore((s) => s.account)
  const [skipped] = useSkip()
  if (!profile || viewAs) return false
  if (!profile.profileCompleted) return true
  if (!acct) return false   // the server has no account checks yet
  if (!acct.identity_ok) return true
  return !acct.contact_ok && !(profile.isAdmin && skipped)
}
const SKIP_KEY = 'farin.account.skip'
function useSkip(): [boolean, () => void] {
  const [v, setV] = useState(() => { try { return sessionStorage.getItem(SKIP_KEY) === '1' } catch { return false } })
  return [v, () => { try { sessionStorage.setItem(SKIP_KEY, '1') } catch { /* private mode */ } setV(true); location.reload() }]
}

/**
 * Before entering: the person's details (name, position, mobile, national id, birth date), then at least one way of
 * reaching him proven by a one-time code (Bale, SMS or email — whichever the admin turned on). Without them no module opens.
 */
export function AccountGate() {
  const profile = useAuthStore((s) => s.profile)
  const acct = useAuthStore((s) => s.account)
  const refreshAccount = useAuthStore((s) => s.refreshAccount)
  const signOut = useAuthStore((s) => s.signOut)
  const [, skip] = useSkip()
  if (!profile) return null
  const out = <button type="button" className="mx-auto mt-4 flex items-center gap-1.5 text-xs text-muted hover:text-secondary" onClick={() => void signOut()}><LogOut size={13} aria-hidden /> خروج از حساب</button>
  if (!profile.profileCompleted || (acct && !acct.identity_ok)) {
    return (
      <Shell title="تکمیل مشخصات" subtitle="پیش از ورود، مشخصات خود را کامل کنید. کد ملی و تاریخ تولد فقط برای شناسایی شما در سامانه است." wide>
        <ProfileForm mode="forced" />
        {out}
      </Shell>
    )
  }
  return (
    <Shell title="تأیید راه ارتباطی" subtitle="دست‌کم یکی از راه‌های زیر را با کد یک‌بارمصرف تأیید کنید؛ اگر رمز عبور را فراموش کنید، از همین راه بازیابی می‌شود." wide>
      {acct && <ContactVerify acct={acct} onChange={() => void refreshAccount()} />}
      <p className="mt-3 flex items-start gap-1.5 text-[11.5px] leading-6 text-muted"><ShieldCheck size={14} className="mt-1 shrink-0" aria-hidden /> با تأیید یکی از راه‌ها، این صفحه خودبه‌خود بسته می‌شود و وارد سامانه می‌شوید.</p>
      {profile.isAdmin && <button type="button" className="mx-auto mt-3 block text-xs text-muted underline" onClick={skip}>مدیر سامانه: فعلاً رد شو (فقط در این زبانه)</button>}
      {out}
    </Shell>
  )
}
