import { createClient } from 'npm:@supabase/supabase-js@2'
import { handle } from './handler.ts'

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
    updateProfile: async (id, patch) => {
      const { error } = await admin.from('profiles').update(patch).eq('id', id)
      return { error }
    },
  })
})
