/**
 * Admin-only account operations that need the service-role key and therefore cannot run in the browser:
 * create a user, set a user's password, make a one-time sign-in link, and block / unblock sign-in at the auth layer.
 * None of it needs the project's e-mail service: an account is made with an initial password or with an invite link the
 * admin copies and sends by any channel (SMS, messenger, e-mail). `must_change_password` in the user's metadata makes the
 * app ask the person for a password of their own at the first sign-in.
 *
 * Kept free of Deno / Supabase imports (everything it touches arrives through `Deps`) so the same file can be
 * unit-tested in Node with fakes — see supabase/functions/uc-admin-ops/handler.test.mjs.
 */

export interface AuthResult<T> {
  data: T
  error: { message: string } | null
}

export interface Deps {
  /** Verifies the caller's JWT and returns their user id (null when invalid). */
  verifyToken(jwt: string): Promise<string | null>
  /** True while the caller's session is open and passed the second step that is asked of him (sec_session_ok). */
  sessionOk(jwt: string): Promise<boolean>
  /** True only for a profile that is an admin AND currently active. */
  isActiveAdmin(userId: string): Promise<boolean>
  createUser(args: { email: string; password: string; email_confirm: boolean; user_metadata: Record<string, unknown> }): Promise<AuthResult<{ user: { id: string } | null }>>
  inviteUserByEmail(email: string, data: Record<string, unknown>): Promise<AuthResult<{ user: { id: string } | null }>>
  updateUserById(id: string, attrs: { password?: string; ban_duration?: string; user_metadata?: Record<string, unknown> }): Promise<AuthResult<unknown>>
  /** an invite (new account) or recovery (existing account) link, created without sending any e-mail */
  generateLink(args: { type: 'invite' | 'recovery'; email: string; data?: Record<string, unknown>; redirectTo?: string }): Promise<AuthResult<{ user: { id: string } | null; properties: { action_link: string } | null }>>
  /** the e-mail of an account (for a recovery link) */
  emailOf(id: string): Promise<string | null>
  /** takes every authenticator off an account and ends its sessions; how many there were */
  removeFactors(id: string): Promise<{ removed: number; error: { message: string } | null }>
  /** sends the sign-in details by SMS to the number in the account; the masked number, or why it did not go */
  sendAccess(id: string, x: { email: string; password?: string; link?: string; site: string }): Promise<{ phone: string } | { error: string }>
  updateProfile(id: string, patch: Record<string, unknown>): Promise<{ error: { message: string } | null }>
}

const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const USER_TYPES = ['project_manager', 'owner', 'consultant', 'contractor', 'supervisor', 'other']
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const MIN_PASSWORD = 8

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
}

const str = (v: unknown, max = 200): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')
/** where a sign-in link lands: the app's own address, as the admin's browser sees it (http/https only) */
const redirectOf = (v: unknown): string | undefined => { const s = str(v, 1000); return /^https?:\/\/[^\s]+$/i.test(s) ? s : undefined }

export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (req.method !== 'POST') return json(405, { ok: false, error: 'method_not_allowed' })

  const bearer = /^Bearer\s+(.+)$/i.exec(req.headers.get('Authorization') ?? '')
  if (!bearer) return json(401, { ok: false, error: 'نشست معتبر نیست' })
  const callerId = await deps.verifyToken(bearer[1]).catch(() => null)
  if (!callerId) return json(401, { ok: false, error: 'نشست معتبر نیست' })
  if (!(await deps.sessionOk(bearer[1]).catch(() => false))) return json(403, { ok: false, error: 'مرحلهٔ دوم ورود انجام نشده است؛ دوباره وارد شوید' })
  if (!(await deps.isActiveAdmin(callerId).catch(() => false))) return json(403, { ok: false, error: 'فقط مدیر سیستم مجاز به این عملیات است' })

  let body: Record<string, unknown>
  try {
    body = (await req.json()) as Record<string, unknown>
  } catch {
    return json(400, { ok: false, error: 'درخواست نامعتبر است' })
  }

  switch (body.action) {
    case 'create_user': {
      const email = str(body.email, 254).toLowerCase()
      const password = typeof body.password === 'string' ? body.password : ''
      const fullName = str(body.full_name)
      const userType = str(body.user_type) || 'other'
      if (!EMAIL_RE.test(email)) return json(400, { ok: false, error: 'ایمیل معتبر نیست' })
      if (!fullName) return json(400, { ok: false, error: 'نام و نام خانوادگی را وارد کنید' })
      if (!USER_TYPES.includes(userType)) return json(400, { ok: false, error: 'نوع کاربر نامعتبر است' })
      if (password && password.length < MIN_PASSWORD) return json(400, { ok: false, error: `رمز عبور باید حداقل ${MIN_PASSWORD} کاراکتر باشد` })
      // password (default when one is given): usable at once · link: an invite link to copy and send · email: the invitation e-mail
      const mode = password ? 'password' : body.mode === 'email' ? 'email' : 'link'
      const mustChange = mode === 'link' || body.must_change !== false
      const meta = { full_name: fullName, must_change_password: mustChange }

      let link: string | null = null
      let created: AuthResult<{ user: { id: string } | null }>
      if (mode === 'password') created = await deps.createUser({ email, password, email_confirm: true, user_metadata: meta })
      else if (mode === 'email') created = await deps.inviteUserByEmail(email, meta)
      else {
        const g = await deps.generateLink({ type: 'invite', email, data: meta, redirectTo: redirectOf(body.redirect_to) })
        created = { data: { user: g.data?.user ?? null }, error: g.error }
        link = g.data?.properties?.action_link ?? null
        if (!g.error && !link) created = { data: { user: null }, error: { message: 'لینک دعوت ساخته نشد' } }
      }
      const id = created.data?.user?.id
      if (created.error || !id) {
        const dup = /already|registered|exists/i.test(created.error?.message ?? '')
        const mail = /sending|smtp|email rate|rate limit/i.test(created.error?.message ?? '')
        return json(dup ? 409 : 500, { ok: false, error: dup ? 'برای این ایمیل قبلاً حساب ساخته شده است' : mail ? 'سرویس ایمیل پروژه اجازهٔ ارسال دعوت‌نامه نداد؛ روش «رمز اولیه» یا «لینک دعوت» را به‌کار ببرید' : 'ساخت حساب انجام نشد — ' + (created.error?.message ?? 'خطای ناشناخته') })
      }
      const patch: Record<string, unknown> = {
        full_name: fullName,
        position_title: str(body.position_title),
        phone: str(body.phone, 40),
        organization: str(body.organization),
        user_type: userType,
      }
      if (body.is_admin === true) patch.is_admin = true
      const upd = await deps.updateProfile(id, patch)
      if (upd.error) return json(500, { ok: false, id, error: 'حساب ساخته شد ولی ثبت مشخصات انجام نشد — ' + upd.error.message })
      return json(200, { ok: true, id, mode, invited: mode === 'email', link })
    }

    case 'set_password': {
      const userId = str(body.user_id)
      const password = typeof body.password === 'string' ? body.password : ''
      if (!UUID_RE.test(userId)) return json(400, { ok: false, error: 'شناسه کاربر نامعتبر است' })
      if (password.length < MIN_PASSWORD) return json(400, { ok: false, error: `رمز عبور باید حداقل ${MIN_PASSWORD} کاراکتر باشد` })
      const res = await deps.updateUserById(userId, { password, ...(body.must_change === true ? { user_metadata: { must_change_password: true } } : {}) })
      if (res.error) return json(500, { ok: false, error: 'تغییر رمز انجام نشد — ' + res.error.message })
      return json(200, { ok: true })
    }

    case 'access_link': {
      // a one-time link that signs the person in and asks for a new password — "forgot password" without e-mail
      const userId = str(body.user_id)
      if (!UUID_RE.test(userId)) return json(400, { ok: false, error: 'شناسه کاربر نامعتبر است' })
      const email = await deps.emailOf(userId).catch(() => null)
      if (!email) return json(404, { ok: false, error: 'حساب کاربر پیدا نشد' })
      const flag = await deps.updateUserById(userId, { user_metadata: { must_change_password: true } })
      if (flag.error) return json(500, { ok: false, error: 'ساخت لینک انجام نشد — ' + flag.error.message })
      const g = await deps.generateLink({ type: 'recovery', email, redirectTo: redirectOf(body.redirect_to) })
      const link = g.data?.properties?.action_link
      if (g.error || !link) return json(500, { ok: false, error: 'ساخت لینک انجام نشد — ' + (g.error?.message ?? 'خطای ناشناخته') })
      return json(200, { ok: true, link })
    }

    case 'send_access': {
      const userId = str(body.user_id), site = redirectOf(body.site), link = redirectOf(typeof body.link === 'string' && body.link.length <= 1000 ? body.link : ''), password = typeof body.password === 'string' ? body.password : ''
      if (!UUID_RE.test(userId)) return json(400, { ok: false, error: 'شناسه کاربر نامعتبر است' })
      if (!site || (!link && password.length < MIN_PASSWORD) || password.length > 100) return json(400, { ok: false, error: 'مشخصات ورود کامل نیست' })
      const email = await deps.emailOf(userId).catch(() => null)
      if (!email) return json(404, { ok: false, error: 'حساب کاربر پیدا نشد' })
      // a password that stood in an SMS is for the first sign-in only
      const flag = link ? { error: null } : await deps.updateUserById(userId, { user_metadata: { must_change_password: true } })
      if (flag.error) return json(500, { ok: false, error: 'پیامک فرستاده نشد — ' + flag.error.message })
      const r = await deps.sendAccess(userId, { email, site, ...(link ? { link } : { password }) })
      return 'error' in r ? json(502, { ok: false, error: r.error }) : json(200, { ok: true, phone: r.phone })
    }

    case 'reset_second_step': {
      // a lost or changed phone: the person sets up the authenticator again at the next sign-in
      const userId = str(body.user_id)
      if (!UUID_RE.test(userId)) return json(400, { ok: false, error: 'شناسه کاربر نامعتبر است' })
      const res = await deps.removeFactors(userId)
      if (res.error) return json(500, { ok: false, error: 'حذف Google Authenticator انجام نشد — ' + res.error.message })
      return json(200, { ok: true, removed: res.removed })
    }

    case 'set_ban': {
      const userId = str(body.user_id)
      if (!UUID_RE.test(userId)) return json(400, { ok: false, error: 'شناسه کاربر نامعتبر است' })
      if (userId === callerId) return json(400, { ok: false, error: 'نمی‌توانید ورود حساب خودتان را مسدود کنید' })
      const res = await deps.updateUserById(userId, { ban_duration: body.banned === true ? '876000h' : 'none' })
      if (res.error) return json(500, { ok: false, error: 'تغییر وضعیت ورود انجام نشد — ' + res.error.message })
      return json(200, { ok: true })
    }

    default:
      return json(400, { ok: false, error: 'عملیات ناشناخته است' })
  }
}
