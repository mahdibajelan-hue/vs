import { create } from 'zustand'
import type { Session } from '@supabase/supabase-js'
import { passwordRefusal } from '../lib/twoStep'
import { supabase } from '../lib/supabaseClient'
import { useModuleStore } from './useModuleStore'
import { useModuleAccessStore } from './useModuleAccessStore'
import { navStorage } from '../lib/navMemory'
import { takeLinkedPlace } from '../lib/urlNav'
import { myAccount, type AccountState } from '../lib/account'

export interface Profile {
  id: string
  email: string
  fullName: string
  avatarUrl: string
  positionTitle: string
  phone: string
  isAdmin: boolean
  profileCompleted: boolean
  accountStatus: 'active' | 'disabled' | 'blocked'
}

interface ProfileRow {
  id: string
  email: string
  full_name: string
  avatar_url: string
  position_title: string
  phone: string
  is_admin: boolean
  profile_completed: boolean
  account_status?: 'active' | 'disabled' | 'blocked' | null
}

interface AuthState {
  session: Session | null
  profile: Profile | null
  /** True until the initial getSession() call resolves — avoids flashing the login screen. */
  authLoading: boolean
  /** True while the profiles row for a signed-in session is being fetched. */
  profileLoading: boolean
  isAuthed: boolean
  /** Why the last session was ended by the app itself (e.g. the account was disabled) — shown on the login card. */
  authNotice: string | null
  /** national id, birth date and the proven ways to reach the person (null before the server has security/007) */
  account: AccountState | null

  currentUser: () => Profile | null

  signIn: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>
  signOut: () => Promise<void>
  updatePassword: (newPassword: string) => Promise<{ ok: boolean; error?: string }>
  refreshProfile: () => Promise<void>
  refreshAccount: () => Promise<void>
}

function profileFromRow(row: ProfileRow): Profile {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    avatarUrl: row.avatar_url,
    positionTitle: row.position_title,
    phone: row.phone,
    isAdmin: row.is_admin,
    profileCompleted: row.profile_completed,
    accountStatus: row.account_status ?? 'active',
  }
}

const INACTIVE_NOTICE = {
  disabled: 'حساب شما غیرفعال شده است. برای فعال‌سازی با مدیر سیستم تماس بگیرید.',
  blocked: 'حساب شما مسدود شده است. برای اطلاع از دلیل با مدیر سیستم تماس بگیرید.',
} as const

async function loadProfile(userId: string) {
  try {
    // one's own full row (phone and the rest) comes from my_profile(): other people's are not readable (usermgmt/004)
    const { data } = await supabase.rpc('my_profile').eq('id', userId).maybeSingle()
    const row = data as ProfileRow | null
    // A disabled / blocked account (changed by an admin, possibly mid-session) must not stay signed in.
    if (row && row.account_status && row.account_status !== 'active') {
      useAuthStore.setState({ authNotice: INACTIVE_NOTICE[row.account_status], profile: null, profileLoading: false })
      await supabase.auth.signOut()
      return
    }
    const account = row ? await myAccount().catch(() => null) : null
    useAuthStore.setState({ profile: row ? profileFromRow(row) : null, account, profileLoading: false })
  } catch {
    // Never leave profileLoading stuck true — that would hang RootApp's loading spinner forever.
    useAuthStore.setState({ profileLoading: false })
  }
}

export const useAuthStore = create<AuthState>()((_set, get) => ({
  session: null,
  profile: null,
  authLoading: true,
  profileLoading: false,
  isAuthed: false,
  authNotice: null,
  account: null,

  currentUser: () => get().profile,

  signIn: async (email, password) => {
    useAuthStore.setState({ authNotice: null })
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) return { ok: false, error: translateAuthError(error.message) }
    // Tell a disabled / blocked user why right here, instead of flashing "success" and signing them out again.
    // The policy function answers before the second step too; the profile itself opens only after it.
    const { data: pol } = await supabase.rpc('sec_my_policy')
    const status = (pol as { account_status?: 'active' | 'disabled' | 'blocked' } | null)?.account_status
    if (status && status !== 'active') {
      await supabase.auth.signOut()
      return { ok: false, error: INACTIVE_NOTICE[status] }
    }
    return { ok: true }
  },

  // this device only: signing out here must not close the same account on the phone or in another window
  // (a global sign-out leaves those windows with a token the server functions no longer accept)
  signOut: async () => {
    await supabase.auth.signOut({ scope: 'local' })
  },

  updatePassword: async (newPassword) => {
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) return { ok: false, error: passwordRefusal(error) }
    await supabase.auth.signOut({ scope: 'others' }) // whoever was in with the old password is out
    return { ok: true }
  },

  refreshProfile: async () => {
    const userId = get().session?.user.id
    if (userId) await loadProfile(userId)
  },

  refreshAccount: async () => {
    useAuthStore.setState({ account: await myAccount().catch(() => null) })
  },
}))

function translateAuthError(message: string): string {
  if (/banned|user is banned/i.test(message)) return INACTIVE_NOTICE.blocked
  if (message.includes('Invalid login credentials')) return 'ایمیل یا رمز عبور اشتباه است'
  if (message.includes('User already registered')) return 'این ایمیل قبلاً ثبت‌نام کرده است'
  if (message.includes('Password should be at least')) return 'رمز عبور باید حداقل ۸ کاراکتر باشد'
  if (message.includes('Unable to validate email')) return 'ایمیل وارد شده معتبر نیست'
  if (/failed to fetch|networkerror|network request failed|load failed/i.test(message)) {
    return 'ارتباط با سرور برقرار نشد — اتصال اینترنت خود را بررسی و دوباره تلاش کنید'
  }
  return 'خطایی در ورود رخ داد — لطفاً دوباره تلاش کنید'
}

supabase.auth.onAuthStateChange((_event, session) => {
  const prevUserId = useAuthStore.getState().session?.user.id
  useAuthStore.setState({ session, isAuthed: !!session, authLoading: false })
  if (session?.user && session.user.id !== prevUserId) {
    // A new sign-in (or a different user than before) must never inherit whichever module the
    // previous session happened to be sitting in — always land back on the hub. A page refresh
    // restores the same user's session: that user stays on the page they were on (navMemory).
    // A link opened before signing in (a report sent by a colleague) opens once the user is in.
    const newUser = navStorage.get('user') !== session.user.id
    if (!takeLinkedPlace(newUser) && newUser) useModuleStore.getState().exitToHub()
    navStorage.set('user', session.user.id)
    useAuthStore.setState({ profileLoading: true })
    loadProfile(session.user.id)
    useModuleAccessStore.getState().fetchAccess()
  } else if (!session) {
    navStorage.set('user', null)
    useModuleStore.getState().exitToHub()
    useAuthStore.setState({ profile: null, profileLoading: false })
    useModuleAccessStore.getState().reset()
    // Everything loaded for the account that just left (projects, notifications, kartabl, module data) lives in
    // memory; the next person to sign in on this browser must start from nothing, so the page starts over.
    if (prevUserId) freshStart()
  }
  // a different account signed in without signing out first (another tab): same clean start
  if (session?.user && prevUserId && session.user.id !== prevUserId) freshStart()
})

/** forget the place and data of the previous account and reload the page */
function freshStart() {
  try { sessionStorage.removeItem('rasta.nav.project') } catch { /* private mode */ }
  if (typeof window !== 'undefined') window.location.reload()
}

/**
 * Is the session still open on the server? Reading data only checks the token's signature, so a session closed
 * elsewhere (signed out on another device, ended by an admin) keeps «working» until a server function refuses it with
 * «نشست معتبر نیست». Asked at start and when the app comes back to the foreground; a closed session is ended here too.
 */
let lastCheck = 0
async function checkSessionAlive(force = false) {
  if (!useAuthStore.getState().session) return
  if (!force && Date.now() - lastCheck < 60_000) return
  lastCheck = Date.now()
  const { error } = await supabase.auth.getUser()
  const status = (error as { status?: number } | null)?.status
  if (error && (status === 401 || status === 403 || /session.*(not found|missing|expired)|invalid.*(jwt|token)/i.test(error.message))) {
    useAuthStore.setState({ authNotice: 'نشست شما بسته شده است (مثلاً با خروج در دستگاه یا پنجرهٔ دیگری). لطفاً دوباره وارد شوید.' })
    await supabase.auth.signOut({ scope: 'local' })
  }
}
if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void checkSessionAlive() })
  window.addEventListener('focus', () => void checkSessionAlive())
}

supabase.auth
  .getSession()
  .then(({ data }) => {
    useAuthStore.setState({ session: data.session, isAuthed: !!data.session, authLoading: false })
    if (data.session?.user) {
      useAuthStore.setState({ profileLoading: true })
      loadProfile(data.session.user.id)
      useModuleAccessStore.getState().fetchAccess()
      void checkSessionAlive(true)
    }
  })
  .catch(() => {
    // If the initial session check itself fails (network hiccup, etc.), don't leave the app
    // stuck on the loading spinner forever — fall back to the login screen.
    useAuthStore.setState({ authLoading: false })
  })
