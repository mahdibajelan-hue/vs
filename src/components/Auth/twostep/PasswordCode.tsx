import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { digits, passwordNeedsCode, verifyTotp } from '../../../lib/twoStep'

/**
 * The sign-in service changes the password of an account with Google Authenticator only in a session that has given its code. Whoever has not
 * (a password an admin has just reset, a session that came in by SMS) is asked for it here, beside the new password.
 */
export function usePasswordCode(inputClass: string): { needed: boolean; ready: boolean; field: ReactNode; /** gives the code; throws the reason in Persian */ pass: () => Promise<void>; /** the server asked for it after all */ ask: () => Promise<void> } {
  const [factor, setFactor] = useState<string | null>(null), [code, setCode] = useState('')
  const ask = useCallback(async () => { setFactor(await passwordNeedsCode().catch(() => null)) }, [])
  useEffect(() => { void ask() }, [ask])
  return {
    needed: !!factor, ready: !factor || code.length === 6, ask,
    pass: async () => { if (!factor) return; try { await verifyTotp(factor, code); setFactor(null) } finally { setCode('') } },
    field: factor && (
      <label className="block">
        <span className="mb-1 block text-xs text-secondary">کد شش‌رقمی <bdi>Google Authenticator</bdi></span>
        <input className={inputClass} dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={11} value={code} onChange={(e) => setCode(digits(e.target.value))} placeholder="۶ رقم" />
        <span className="mt-1 block text-[11px] leading-5 text-muted">این حساب Google Authenticator دارد؛ برنامه را روی گوشی باز کنید و کد ردیف «Farin» را بنویسید. رمز بدون آن عوض نمی‌شود.</span>
      </label>
    ),
  }
}
