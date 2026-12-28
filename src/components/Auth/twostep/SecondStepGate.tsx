import { viewAs } from '../../../lib/viewAs'
import { useCallback, useEffect, useState } from 'react'
import { create } from 'zustand'
import { Loader2, LogOut } from 'lucide-react'
import { useAuthStore } from '../../../store/useAuthStore'
import { useModuleAccessStore } from '../../../store/useModuleAccessStore'
import { myPolicy, totpFactor, type SecPolicy } from '../../../lib/twoStep'
import { SECOND_STEP } from '../../../lib/supabaseClient'
import { Shell } from '../AuthGate'
import { SecondStepForm, TotpSetup } from './TwoStep'

/**
 * After the password: the second step of sign-in, when the admin asked for it («اجباری» for everyone, or «اختیاری»
 * for those who turned Google Authenticator on). Someone who must but has no method yet sets up Google Authenticator
 * here first. A session that passed it is remembered on the server (sec_verified / aal2), so a refresh does not ask again.
 */
/** the user whose sign-in passed (or did not need) the second step in this tab */
export const useTwoStepPass = create<{ passed: string | null; set: (id: string | null) => void }>()((set) => ({ passed: viewAs?.id ?? null, set: (passed) => set({ passed }) }))

// made obligatory while this window was open: the server refuses its requests, so the code is asked here instead of leaving every page in error
if (typeof window !== 'undefined') window.addEventListener(SECOND_STEP, () => { if (!viewAs && useTwoStepPass.getState().passed) useTwoStepPass.getState().set(null) })

export function SecondStepGate() {
  const signOut = useAuthStore((s) => s.signOut)
  const userId = useAuthStore((s) => s.session?.user.id)
  const [state, setState] = useState<{ policy: SecPolicy | null; factor: { id: string; verified: boolean } | null } | null>(null)
  const load = useCallback(async () => {
    const [policy, factor] = await Promise.all([myPolicy(), totpFactor().catch(() => null)])
    setState({ policy, factor })
  }, [])
  useEffect(() => { setState(null); void load() }, [load, userId])

  if (!state) return <div className="flex h-screen w-screen items-center justify-center"><Loader2 size={26} className="animate-spin text-brand-400" /></div>
  const { policy, factor } = state
  const hasTotp = !!factor?.verified
  const needed = !!policy && policy.login_2fa !== 'off' && !policy.login_ok && (policy.login_2fa === 'required' || hasTotp)
  if (!needed) return <Pass id={userId ?? null} />

  const canSms = policy!.sms_login && !!policy!.phone_masked
  const mustSetUp = !hasTotp && !canSms
  return (
    <Shell title="ورود دومرحله‌ای" subtitle={mustSetUp ? 'برای ورود به سامانه، ابتدا Google Authenticator را روی گوشی خود فعال کنید' : 'برای امنیت حساب، مرحلهٔ دوم ورود را تأیید کنید'} wide={mustSetUp}>
      {mustSetUp
        ? <TotpSetup purpose="login" onDone={() => void load()} onUnavailable={() => useTwoStepPass.getState().set(userId ?? null)} />
        : <SecondStepForm purpose="login" policy={policy!} factorId={hasTotp ? factor!.id : null} onDone={() => void load()} />}
      <button type="button" onClick={() => void signOut()} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 px-5 py-2 text-[13px] text-secondary hover:bg-white/5 transition-colors">
        <LogOut size={14} aria-hidden /> خروج و ورود با حساب دیگر
      </button>
    </Shell>
  )
}

function Pass({ id }: { id: string | null }) {
  useEffect(() => {
    // before the second step the server gave neither the profile nor the modules: they are read now, then the app opens
    void (async () => {
      if (id && !useAuthStore.getState().profile) {
        await Promise.all([useAuthStore.getState().refreshProfile(), useModuleAccessStore.getState().fetchAccess()])
        await useAuthStore.getState().refreshAccount()
      }
      useTwoStepPass.getState().set(id)
    })()
  }, [id])
  return <div className="flex h-screen w-screen items-center justify-center"><Loader2 size={26} className="animate-spin text-brand-400" /></div>
}
