import { useState } from 'react'
import { BadgeCheck, Check, Eye, EyeOff, KeyRound, Loader2, Mail } from 'lucide-react'
import { useAuthStore } from '../../../store/useAuthStore'
import { ForgotPassword } from '../account/ForgotPassword'

type Status = 'idle' | 'submitting' | 'success' | 'error'

/** A real, visible box on the page (not a cramped header form) — reuses the same
 * shake/flash-red/flash-green treatment the old split login screen used (`auth-panel-error`,
 * `auth-panel-success`, `auth-success-check`, all still in index.css). Stays mounted through the
 * success state on its own local `dismissed` flag so the green flash + message actually get seen,
 * even though `isAuthed` (and the module cards' unlocked state) flips the instant sign-in
 * resolves. */
export function LoginCard() {
  const signIn = useAuthStore((s) => s.signIn)
  const authNotice = useAuthStore((s) => s.authNotice)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [status, setStatus] = useState<Status>('idle')
  const [error, setError] = useState('')
  const [dismissed, setDismissed] = useState(false)
  const [forgot, setForgot] = useState(false)

  if (dismissed) return null

  const submit = async () => {
    if (status === 'submitting' || status === 'success') return
    setError('')
    if (!email.trim() || !password) {
      setError('ایمیل و رمز عبور را وارد کنید')
      setStatus('error')
      setTimeout(() => setStatus('idle'), 500)
      return
    }
    setStatus('submitting')
    const res = await signIn(email.trim(), password)
    if (!res.ok) {
      setError(res.error ?? 'ورود ناموفق بود')
      setStatus('error')
      setTimeout(() => setStatus('idle'), 500)
      return
    }
    setStatus('success')
    setTimeout(() => setDismissed(true), 1700)
  }

  return (
    <div
      className={`hub-fade-in login-card mx-auto mb-6 w-full max-w-sm rounded-2xl border p-6 md:mb-2 md:p-5 transition-colors duration-300 ${
        status === 'error' ? 'auth-panel-error' : status === 'success' ? 'auth-panel-success' : ''
      }`}
      style={{
        
        animationDelay: '40ms',
      }}
    >
      {forgot ? (
        <ForgotPassword onBack={() => setForgot(false)} onDone={(id) => { setForgot(false); if (id) setEmail(id); setPassword(''); setError('') }} />
      ) : status === 'success' ? (
        <div className="flex flex-col items-center gap-2 py-3 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-green-500/15 text-green-400">
            <Check size={22} className="auth-success-check" />
          </div>
          <p className="text-sm font-bold text-green-300">ورود با موفقیت انجام شد</p>
          <p className="lc-label text-xs">در حال باز شدن ماژول‌ها...</p>
        </div>
      ) : (
        <>
          <div className="mb-4 flex items-center justify-center gap-1.5">
            <BadgeCheck size={14} style={{ color: 'var(--radar-green)' }} />
            <p className="lc-title text-sm font-bold">ورود به سامانه</p>
          </div>
          {authNotice && !error && (
            <p role="alert" className="mb-3 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs leading-6 text-amber-200">
              {authNotice}
            </p>
          )}
          <div className="space-y-3">
            <label className="block">
              <span className="mb-1 flex items-baseline gap-1.5 lc-label text-xs">
                ایمیل <span className="eyebrow-en" dir="ltr">/ Email</span>
              </span>
              <div className="relative">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && submit()}
                  disabled={status === 'submitting'}
                  className="input !pl-9 focus:!border-[color:var(--radar-green)]"
                  placeholder="person@example.com"
                  dir="ltr"
                  autoFocus
                />
                <Mail size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 lc-icon" />
              </div>
            </label>
            <label className="block">
              <span className="mb-1 flex items-baseline gap-1.5 lc-label text-xs">
                رمز عبور <span className="eyebrow-en" dir="ltr">/ Password</span>
              </span>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && submit()}
                  disabled={status === 'submitting'}
                  className="input !pl-9"
                  placeholder="حداقل ۶ کاراکتر"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 lc-icon hover:text-white"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </label>
            {error && <p className="text-xs text-red-400">{error}</p>}
            <button type="button" className="fp-link -mt-1" onClick={() => { setForgot(true); setError('') }}>رمز عبور را فراموش کرده‌اید؟</button>
            <button
              onClick={submit}
              disabled={status === 'submitting'}
              className="flex w-full items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-black transition-transform hover:scale-[1.02] disabled:opacity-60"
              style={{ background: 'linear-gradient(90deg, var(--radar-green), var(--radar-cyan))' }}
            >
              {status === 'submitting' ? <Loader2 size={16} className="animate-spin" /> : <KeyRound size={15} />}
              {status === 'submitting' ? 'در حال بررسی...' : 'ورود'}
            </button>
            {/* for visitors without an account (an SMS panel's reviewer, a new colleague): what this site is, without signing in */}
            <a href={`${import.meta.env.BASE_URL}about.html`} className="fp-link !mx-auto block w-fit text-center">سامانهٔ فرین چیست؟</a>
          </div>
        </>
      )}
    </div>
  )
}
