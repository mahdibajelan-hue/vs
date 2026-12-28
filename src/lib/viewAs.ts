import { SUPABASE_URL } from './runtimeConfig'

/**
 * «دیدن سامانه از چشم او»: an admin opens a tab with ?as=<user id> and this whole tab is answered as that person (usermgmt/019).
 * The server decides: every request carries the header, runs with the person's own rules and cannot write. Here the page only keeps the
 * tab consistent with that: what the server cannot hold back (files, server functions, the sign-in itself) is refused before it leaves,
 * and nothing this tab remembers reaches the admin's own windows. This file is imported first (main.tsx).
 */
const KEY = 'farin.viewAs', UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
export const VIEW_AS_REFUSED = 'در حالت «از چشم او» چیزی ثبت یا ارسال نمی‌شود.'
export interface ViewAs { id: string; name: string; started: boolean }

function read(): ViewAs | null {
  if (typeof window === 'undefined') return null
  try {
    const u = new URL(window.location.href), as = u.searchParams.get('as')
    if (as && UUID.test(as)) {
      sessionStorage.clear() // a tab of its own: no place remembered from elsewhere
      sessionStorage.setItem(KEY, JSON.stringify({ id: as, name: '', started: false }))
      u.searchParams.delete('as')
      window.history.replaceState(null, '', u.href)
    }
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as ViewAs | null
    return v && UUID.test(v.id) ? v : null
  } catch { return null }
}
export const viewAs: ViewAs | null = read()

type State = { phase: 'wait' | 'on' | 'failed'; name: string; refused: number }
let state: State = { phase: 'wait', name: viewAs?.name ?? '', refused: 0 }
const listeners = new Set<() => void>()
const put = (p: Partial<State>) => { state = { ...state, ...p }; listeners.forEach((f) => f()) }
export const viewAsState = { get: () => state, subscribe: (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } } }
/** the address that opens the home page as that person */
export const viewAsHref = (id: string) => `${home()}?as=${id}`
const home = () => new URL(import.meta.env.BASE_URL, window.location.href).pathname
export function leaveViewAs() { try { sessionStorage.clear() } catch { /* nothing kept */ } window.close(); window.history.replaceState(null, '', home()); window.location.reload() } // a tab the browser will not close goes back to the admin's own home page

/** what may leave this tab; the reason a request is refused, or null. Pure, so it is tested on its own */
export function refusal(method: string, path: string): string | null {
  const m = method.toUpperCase(), read = m === 'GET' || m === 'HEAD'
  if (path.startsWith('/rest/v1/')) return read || (m === 'POST' && path.startsWith('/rest/v1/rpc/')) ? null : VIEW_AS_REFUSED
  if (path.startsWith('/auth/v1/')) return (read && !path.startsWith('/auth/v1/admin')) || (m === 'POST' && path === '/auth/v1/token') ? null : VIEW_AS_REFUSED
  if (path.startsWith('/storage/v1/')) return read || (m === 'POST' && /^\/storage\/v1\/object\/(sign|list|info)\//.test(path)) ? null : VIEW_AS_REFUSED
  return VIEW_AS_REFUSED // server functions act with the admin's own rights
}

if (viewAs) {
  const base = SUPABASE_URL ? new URL(SUPABASE_URL) : null, prefix = base ? base.pathname.replace(/\/$/, '') : ''
  const raw = window.fetch.bind(window)
  const answer = (message: string, code = 'VIEW_AS') => new Response(JSON.stringify({ code, message, error: message, details: null, hint: null }), { status: 403, headers: { 'Content-Type': 'application/json' } })
  let touched = 0
  for (const e of ['pointerdown', 'keydown']) window.addEventListener(e, () => { touched = Date.now() }, true)
  const refuse = () => { if (Date.now() - touched < 2500) put({ refused: state.refused + 1 }); return answer(VIEW_AS_REFUSED) }

  // nothing is read before the server has said that this tab really is the other person, and read-only
  let opening: Promise<boolean> | null = null
  const open = (h: Headers) => (opening ??= (async () => {
    try {
      const call = async (fn: string, body: unknown, as: boolean) => {
        const hh = new Headers({ apikey: h.get('apikey') ?? '', authorization: h.get('authorization') ?? '', 'Content-Type': 'application/json' })
        if (as) hh.set('x-view-as', viewAs.id)
        const r = await raw(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: hh, body: JSON.stringify(body) })
        return r.ok ? ((await r.json()) as { id?: string; name?: string; read_only?: boolean }) : null
      }
      if (!viewAs.started) {
        const s = await call('um_view_as_start', { p_user: viewAs.id }, false)
        if (s?.id !== viewAs.id) throw new Error('refused')
        viewAs.name = s.name ?? ''; viewAs.started = true
        sessionStorage.setItem(KEY, JSON.stringify(viewAs))
      }
      const c = await call('um_view_as_check', {}, true)
      if (c?.id !== viewAs.id || c.read_only !== true) throw new Error('not in view')
      put({ phase: 'on', name: viewAs.name })
      return true
    } catch { put({ phase: 'failed' }); return false }
  })())

  window.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, window.location.href)
    if (!base || url.origin !== base.origin || !url.pathname.startsWith(`${prefix}/`) || !/^\/(rest|auth|storage|functions|realtime|graphql)\//.test(url.pathname.slice(prefix.length))) return raw(input, init)
    const path = url.pathname.slice(prefix.length), method = init?.method ?? (input instanceof Request ? input.method : 'GET')
    if (refusal(method, path)) return refuse()
    if (!path.startsWith('/rest/v1/')) return raw(input, init)
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
    if (!(await open(headers))) return answer('دیدن از چشم او باز نشد.')
    headers.set('x-view-as', viewAs.id)
    const r = await raw(input, { ...init, headers })
    if (!r.ok && method.toUpperCase() === 'POST' && (await r.clone().text().catch(() => '')).includes('25006')) return refuse()
    return r
  }

  // what the pages remember in this tab stays in this tab; only the sign-in itself (kept fresh by any window) and the look are shared
  const real = window.localStorage, own = new Map<string, string>([['farin.toolbar.guide.seen', '1']]), shared = (k: string) => k.startsWith('sb-'), look = (k: string) => /theme/i.test(k)
  const shim: Storage = {
    get length() { return own.size },
    key: (i) => [...own.keys()][i] ?? null,
    getItem: (k) => (shared(k) ? real.getItem(k) : own.get(k) ?? (look(k) ? real.getItem(k) : null)),
    setItem: (k, v) => { if (shared(k)) real.setItem(k, v); else own.set(k, String(v)) },
    removeItem: (k) => { if (shared(k)) real.removeItem(k); else own.delete(k) },
    clear: () => own.clear(),
  }
  Object.defineProperty(window, 'localStorage', { configurable: true, value: shim })
}

interface AuthLike { getSession: unknown; getUser: unknown; onAuthStateChange: unknown; signOut: unknown }
/** the sign-in of this tab is the admin's; the pages are told it is the other person's (their own id is what they ask with) */
export function disguiseAuth(auth: AuthLike) {
  if (!viewAs) return
  const user = <T,>(u: T): T => (u ? { ...u, id: viewAs.id, email: '', phone: '', user_metadata: {}, factors: [] } : u)
  const session = <T extends { user: unknown } | null>(s: T): T => (s ? { ...s, user: user(s.user) } : s)
  type S = { user: unknown } | null
  const a = auth as { getSession: () => Promise<{ data: { session: S } }>; getUser: () => Promise<{ data: { user: unknown } }>; onAuthStateChange: (f: (e: string, s: S) => unknown) => unknown; signOut: () => Promise<{ error: null }> }
  const getSession = a.getSession.bind(a), getUser = a.getUser.bind(a), onChange = a.onAuthStateChange.bind(a)
  a.getSession = async () => { const r = await getSession(); return { ...r, data: { ...r.data, session: session(r.data.session) } } }
  a.getUser = async () => { const r = await getUser(); return { ...r, data: { ...r.data, user: user(r.data.user) } } }
  a.onAuthStateChange = (f) => onChange((e, s) => f(e, session(s)))
  a.signOut = async () => { leaveViewAs(); return { error: null } } // «خروج» here closes the view, not the admin's sign-in
}
