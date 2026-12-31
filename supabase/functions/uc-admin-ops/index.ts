import { createClient } from 'npm:@supabase/supabase-js@2'
import { handle } from './handler.ts'
import { dispatch, normPhone } from '../sms/send.ts'
import { accessText } from './accessText.ts'

Deno.serve((req: Request) => {
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return handle(req, {
    verifyToken: async (jwt) => {
      const { data, error } = await admin.auth.getUser(jwt)
      return error || !data.user ? null : data.user.id
    },
    sessionOk: async (jwt) => {
      const { data } = await createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${jwt}` } } }).rpc('sec_session_ok')
      return data === true
    },
    isActiveAdmin: async (id) => {
      const { data } = await admin.from('profiles').select('is_admin, account_status').eq('id', id).maybeSingle()
      return !!data && data.is_admin === true && data.account_status === 'active'
    },
    createUser: (args) => admin.auth.admin.createUser(args) as never,
    inviteUserByEmail: (email, data) => admin.auth.admin.inviteUserByEmail(email, { data }) as never,
    updateUserById: (async (id: string, attrs: { password?: string; ban_duration?: string }) => {
      const r = await admin.auth.admin.updateUserById(id, attrs)
      // a new password, or a closed account: the sessions opened before it end now
      if (!r.error && (attrs.password || (attrs.ban_duration && attrs.ban_duration !== 'none'))) { const { error } = await admin.rpc('sec_end_sessions', { p_user: id }); if (error) console.error('sec_end_sessions', error.message) }
      return r
    }) as never,
    generateLink: ({ type, email, data, redirectTo }) =>
      (type === 'invite'
        ? admin.auth.admin.generateLink({ type: 'invite', email, options: { data, redirectTo } })
        : admin.auth.admin.generateLink({ type: 'recovery', email, options: { redirectTo } })) as never,
    emailOf: async (id) => {
      const { data } = await admin.auth.admin.getUserById(id)
      return data?.user?.email ?? null
    },
    removeFactors: async (id) => {
      const { data, error } = await admin.auth.admin.mfa.listFactors({ userId: id })
      if (error) return { removed: 0, error }
      let removed = 0
      for (const f of data?.factors ?? []) { const r = await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId: id }); if (r.error) return { removed, error: r.error }; if (f.status === 'verified') removed++ }
      const { error: e } = await admin.rpc('sec_end_sessions', { p_user: id }); if (e) console.error('sec_end_sessions', e.message)
      return { removed, error: null }
    },
    sendAccess: async (id, x) => {
      const key = Deno.env.get('SMS_API_KEY') ?? '', { data: s } = await admin.from('sec_settings').select('*').eq('id', 1).maybeSingle()
      if (!s?.sms_enabled) return { error: 'ارسال پیامک در «امنیت و پیامک» خاموش است' }
      if (!key) return { error: 'کلید پنل پیامک روی سرور ثبت نشده است' }
      const { data: p } = await admin.from('profiles').select('phone').eq('id', id).maybeSingle(), phone = normPhone(p?.phone ?? '')
      if (!phone) return { error: 'شمارهٔ موبایل معتبری در حساب کاربر ثبت نشده است' }
      const t = new Date(Date.now() + 3.5 * 3600_000), from = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1) - 3.5 * 3600_000).toISOString()
      const { count } = await admin.from('sms_log').select('id', { count: 'exact', head: true }).eq('ok', true).gte('at', from)
      if ((count ?? 0) >= s.sms_monthly_cap) return { error: 'سقف پیامک این ماه پر شده است' }
      // neither the password nor the link is kept in the log
      const row = { user_id: id, phone, kind: 'account', ref: 'access', body: `مشخصات ورود حساب ${x.email} (رمز یا لینک در سابقه نگه داشته نمی‌شود)`, provider: s.sms_provider }
      try {
        const r = x.link ? await dispatch({ ...s, sms_templates: {} }, key, phone, 'account', accessText(x), {}) : await dispatch(s, key, phone, 'account', accessText(x), { email: x.email, password: x.password })
        await admin.from('sms_log').insert({ ...row, ok: true, provider_ref: r.ref, via: r.via })
        return { phone: `${phone.slice(0, 4)}***${phone.slice(-3)}` }
      } catch (e) {
        const hide = [x.password, x.link].filter(Boolean) as string[], m = hide.reduce((a, h) => a.replaceAll(h, '***'), e instanceof Error ? e.message : String(e)).slice(0, 300)
        await admin.from('sms_log').insert({ ...row, ok: false, error: m })
        return { error: `پنل پیامک نپذیرفت: ${m}` }
      }
    },
    updateProfile: async (id, patch) => {
      const { error } = await admin.from('profiles').update(patch).eq('id', id)
      return { error }
    },
  })
})
