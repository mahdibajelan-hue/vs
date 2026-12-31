import { create } from 'zustand'
import { supabase } from '../../../lib/supabaseClient'
import { friendlyErrorMessage } from '../../../lib/friendlyError'
import { useAccessStore } from '../../masterdata/store/useAccessStore'
import { useMasterDataStore } from '../../masterdata/store/useMasterDataStore'
import { productRoleFor } from '../lib/access'
import { setPosition } from '../lib/people'
import { PRODUCTS } from '../types'
import type { AccountStatus, AuditCategory, AuditEntry, Membership, OrgReach, OverrideEffect, PermissionOverride, ProductKey, UcProject, UcUser, UserType } from '../types'

const MEMBER_TABLE: Record<ProductKey, string> = { pipepulse: 'project_members', risk: 'rm_project_members', issues: 'im_project_members' }
const PROJECT_TABLE: Record<ProductKey, string> = { pipepulse: 'projects', risk: 'rm_projects', issues: 'im_projects' }

export interface Result {
  ok: boolean
  error?: string
  /** The change was saved, but a follow-up step (e.g. closing sign-in at the auth layer) failed. */
  warning?: string
}

interface ProfileRow {
  phone_verified_at?: string | null; email_verified_at?: string | null; bale_verified_at?: string | null
  id: string
  email: string
  full_name: string
  position_title: string
  phone: string
  organization: string | null
  user_type: string | null
  is_admin: boolean
  avatar_url: string
  profile_completed: boolean
  account_status: string | null
  status_reason: string | null
  status_changed_at: string | null
  status_changed_by: string | null
  created_at: string
  deleted_at?: string | null
}
interface AuthInfoRow {
  user_id: string
  last_sign_in_at: string | null
  auth_created_at: string | null
  banned_until: string | null
  email_confirmed_at: string | null
}
interface AuditRow {
  id: number
  at: string
  actor_id: string | null
  target_id: string | null
  category: string
  action: string
  detail: Record<string, unknown> | null
}

function userFromRow(r: ProfileRow, auth?: AuthInfoRow): UcUser {
  return {
    id: r.id,
    email: r.email,
    fullName: r.full_name ?? '',
    positionTitle: r.position_title ?? '',
    phone: r.phone ?? '',
    organization: r.organization ?? '',
    userType: (r.user_type ?? 'other') as UserType,
    isAdmin: r.is_admin,
    avatarUrl: r.avatar_url ?? '',
    profileCompleted: r.profile_completed,
    accountStatus: (r.account_status ?? 'active') as AccountStatus,
    statusReason: r.status_reason ?? '',
    statusChangedAt: r.status_changed_at,
    statusChangedBy: r.status_changed_by,
    createdAt: r.created_at,
    lastSignInAt: auth?.last_sign_in_at ?? null,
    authCreatedAt: auth?.auth_created_at ?? null,
    bannedUntil: auth?.banned_until ?? null,
    emailConfirmed: !!auth?.email_confirmed_at,
    deletedAt: r.deleted_at ?? null,
    phoneVerified: !!r.phone_verified_at,
    emailVerified: !!r.email_verified_at,
    baleVerified: !!r.bale_verified_at,
  }
}

/** the profile says active, but the auth server still refuses the sign-in («حساب شما مسدود شده است») */
export const isBanMismatch = (u: Pick<UcUser, 'accountStatus' | 'bannedUntil'>) =>
  u.accountStatus === 'active' && !!u.bannedUntil && Date.parse(u.bannedUntil) > Date.now()

/** the app's own address: where a sign-in link brings the person back */
export const appUrl = () => window.location.origin + window.location.pathname

/** supabase-js wraps non-2xx edge-function replies; the useful Persian message is in the response body. */
async function edgeCall(body: Record<string, unknown>, retried = false): Promise<{ ok: boolean; error?: string; data?: Record<string, unknown> }> {
  const { data, error } = await supabase.functions.invoke('uc-admin-ops', { body })
  // an expired or closed sign-in: renew it once and try again; if it cannot be renewed, say what to do
  if (error && !retried && (error as { context?: Response }).context?.status === 401) {
    const { error: re } = await supabase.auth.refreshSession()
    if (!re) return edgeCall(body, true)
    return { ok: false, error: 'نشست شما بسته شده است (احتمالاً با خروج در دستگاه یا پنجرهٔ دیگری). یک بار از حساب خارج و دوباره وارد شوید، سپس تکرار کنید.' }
  }
  if (!error) return { ok: true, data: (data ?? {}) as Record<string, unknown> }
  let message = ''
  const ctx = (error as { context?: Response }).context
  if (ctx && typeof ctx.json === 'function') {
    try {
      message = ((await ctx.json()) as { error?: string }).error ?? ''
    } catch {
      /* body was not JSON */
    }
  }
  return { ok: false, error: message || 'ارتباط با سرویس مدیریت حساب برقرار نشد — دوباره تلاش کنید' }
}

interface UcState {
  users: UcUser[]
  products: UcProject[]
  memberships: Membership[]
  overrides: PermissionOverride[]
  orgReach: OrgReach[]
  audit: Record<string, AuditEntry[]>
  /** false when the admin-only sign-in info RPC could not be read (last sign-in then shows as unknown). */
  authInfoAvailable: boolean
  loading: boolean
  loaded: boolean
  error: string | null

  load: () => Promise<void>
  loadAudit: (userId: string) => Promise<void>

  updateProfile: (userId: string, patch: Partial<{ full_name: string; position_title: string; phone: string; organization: string; user_type: UserType; is_admin: boolean; avatar_url: string }>) => Promise<Result>
  setStatus: (userId: string, status: AccountStatus, reason: string) => Promise<Result>
  /** what still points to a user (table → rows); empty means they can be deleted completely */
  userRefs: (userId: string) => Promise<{ tbl: string; n: number }[] | null>
  /** delete: completely (no records) · archive: out of the lists, sign-in closed · restore: back in the lists */
  deleteUser: (userId: string, mode: 'delete' | 'archive' | 'restore', reason?: string) => Promise<Result>
  setPassword: (userId: string, password: string, mustChange?: boolean) => Promise<Result>
  /** opens sign-in at the auth server for an account whose profile is already active */
  liftLoginBan: (userId: string) => Promise<Result>
  /** a one-time sign-in link (no e-mail): the person opens it and chooses a new password */
  accessLink: (userId: string) => Promise<Result & { link?: string }>
  sendResetEmail: (email: string) => Promise<Result>
  /** the sign-in details by SMS to the number in the account */
  sendAccess: (userId: string, x: { password?: string; link?: string }) => Promise<Result & { phone?: string }>
  /** takes the authenticator off an account (a lost or changed phone) */
  resetSecondStep: (userId: string) => Promise<{ ok: boolean; error?: string; removed?: number }>
  createUser: (args: { email: string; full_name: string; password?: string; mode?: 'password' | 'link' | 'email'; must_change?: boolean; position_title?: string; phone?: string; organization?: string; user_type?: UserType; is_admin?: boolean }) => Promise<Result & { id?: string; link?: string }>

  /**
   * Make the person a member of these master projects, so every module they may open shows them: the project role
   * (rasta_project_role_assignments), their place in the project's team in master data (master_project_team) and — for
   * the legacy products whose module is open to them — a membership with the product's own role in the mapped project.
   */
  /** add the person to projects with a position (one position per project; an existing one is replaced) */
  joinProjects: (user: UcUser, projectIds: string[], positionKey: string) => Promise<Result & { count?: number }>
  /** The reverse: the person's roles, team places, project-level scopes and product memberships in these projects are removed. */
  leaveProjects: (user: UcUser, projectIds: string[]) => Promise<Result>
  setMemberships: (userId: string, product: ProductKey, projectIds: string[], role: string) => Promise<Result>
  removeMemberships: (userId: string, product: ProductKey, projectIds: string[]) => Promise<Result>
  setOverrides: (userId: string, permissionIds: string[], effect: OverrideEffect, note?: string) => Promise<Result>
  clearOverrides: (userId: string, permissionIds: string[]) => Promise<Result>
}

const UM_ACTIONS = ['position_set', 'position_removed', 'org_position_set', 'org_position_removed', 'module_level', 'view_as']

export const useUserCenterStore = create<UcState>()((set, get) => {
  const fail = (error: { message?: string } | null | undefined): Result => ({ ok: false, error: friendlyErrorMessage(error) })

  return {
    users: [],
    products: [],
    memberships: [],
    overrides: [],
    orgReach: [],
    audit: {},
    authInfoAvailable: true,
    loading: false,
    loaded: false,
    error: null,

    load: async () => {
      set({ loading: true, error: null })
      const [profiles, authInfo, pp, rm, im, mPp, mRm, mIm, ov, org] = await Promise.all([
        // full rows (phone, status notes) only for the admin, through uc_profiles_full (usermgmt/004)
        supabase.rpc('uc_profiles_full'),
        supabase.rpc('uc_auth_info'),
        supabase.from(PROJECT_TABLE.pipepulse).select('id, name'),
        supabase.from(PROJECT_TABLE.risk).select('id, name'),
        supabase.from(PROJECT_TABLE.issues).select('id, name'),
        supabase.from(MEMBER_TABLE.pipepulse).select('project_id, user_id, role'),
        supabase.from(MEMBER_TABLE.risk).select('project_id, user_id, role'),
        supabase.from(MEMBER_TABLE.issues).select('project_id, user_id, role'),
        supabase.from('rasta_user_permission_overrides').select('user_id, permission_id, effect, note, created_at'),
        supabase.from('um_org_positions').select('user_id, program_id, end_date'),
        useMasterDataStore.getState().loaded ? Promise.resolve() : useMasterDataStore.getState().fetchAll(),
        useAccessStore.getState().fetchAll(),
      ])
      const failure = profiles.error ?? pp.error ?? rm.error ?? im.error ?? mPp.error ?? mRm.error ?? mIm.error ?? ov.error
      if (failure) {
        set({ loading: false, error: friendlyErrorMessage(failure) })
        return
      }
      const authById = new Map<string, AuthInfoRow>(((authInfo.data ?? []) as AuthInfoRow[]).map((a) => [a.user_id, a]))
      const toProjects = (product: ProductKey, rows: { id: string; name: string }[] | null): UcProject[] => (rows ?? []).map((r) => ({ product, id: r.id, name: r.name }))
      const toMembers = (product: ProductKey, rows: { project_id: string; user_id: string; role: string }[] | null): Membership[] =>
        (rows ?? []).map((r) => ({ product, projectId: r.project_id, userId: r.user_id, role: r.role }))
      // national id and birth date (security/007): their own table, which only the admin reads in full
      void supabase.from('sec_identity').select('user_id, national_id, birth_date').then(({ data, error }) => {
        if (error) return
        const byId = new Map(((data ?? []) as { user_id: string; national_id: string | null; birth_date: string | null }[]).map((r) => [r.user_id, r]))
        set({ users: get().users.map((u) => ({ ...u, nationalId: byId.get(u.id)?.national_id ?? null, birthDate: byId.get(u.id)?.birth_date ?? null })) })
      })
      set({
        users: ((profiles.data ?? []) as ProfileRow[]).map((r) => userFromRow(r, authById.get(r.id))),
        authInfoAvailable: !authInfo.error,
        products: [...toProjects('pipepulse', pp.data), ...toProjects('risk', rm.data), ...toProjects('issues', im.data)],
        memberships: [...toMembers('pipepulse', mPp.data), ...toMembers('risk', mRm.data), ...toMembers('issues', mIm.data)],
        overrides: ((ov.data ?? []) as { user_id: string; permission_id: string; effect: OverrideEffect; note: string; created_at: string }[]).map((o) => ({
          userId: o.user_id,
          permissionId: o.permission_id,
          effect: o.effect,
          note: o.note,
          createdAt: o.created_at,
        })),
        orgReach: ((org.data ?? []) as { user_id: string; program_id: string | null; end_date: string | null }[]).filter((o) => !o.end_date || o.end_date >= new Date().toLocaleDateString('en-CA')).map((o) => ({ userId: o.user_id, programId: o.program_id })),
        loading: false,
        loaded: true,
      })
    },

    loadAudit: async (userId) => {
      const [{ data, error }, um] = await Promise.all([
        supabase.from('uc_audit').select('*').eq('target_id', userId).order('at', { ascending: false }).limit(300),
        // positions and levels set in «سمت و دسترسی» (usermgmt)
        supabase.from('um_audit').select('id, at, actor, project_id, action, detail').eq('target_user', userId).in('action', UM_ACTIONS).order('at', { ascending: false }).limit(200),
      ])
      if (error) return
      const positions = ((um.data ?? []) as { id: number; at: string; actor: string | null; project_id: string | null; action: string; detail: Record<string, unknown> | null }[])
        .map<AuditEntry>((r) => ({ id: -r.id, at: r.at, actorId: r.actor, targetId: userId, category: 'position', action: 'update', detail: { ...r.detail, act: r.action, project_id: r.project_id } }))
      // one level is stored as a closure and up to ten permissions in the same moment; the history says it once
      const levels = new Set(positions.filter((p) => p.detail.act === 'module_level').map((p) => p.at))
      const entries = ((data ?? []) as AuditRow[]).map<AuditEntry>((r) => ({
        id: r.id,
        at: r.at,
        actorId: r.actor_id,
        targetId: r.target_id,
        category: r.category as AuditCategory,
        action: r.action as AuditEntry['action'],
        detail: r.detail ?? {},
      })).filter((e) => !(levels.has(e.at) && (e.category === 'permission' || e.category === 'module')))
        .concat(positions).sort((a, b) => b.at.localeCompare(a.at))
      set((s) => ({ audit: { ...s.audit, [userId]: entries } }))
    },

    updateProfile: async (userId, patch) => {
      const { error } = await supabase.rpc('uc_admin_update_user', { p_user: userId, p_patch: patch })
      if (error) return fail(error)
      await get().load()
      await get().loadAudit(userId)
      return { ok: true }
    },

    userRefs: async (userId) => {
      const { data, error } = await supabase.rpc('uc_admin_user_refs', { p_user: userId })
      if (error) return null
      return ((data ?? []) as { tbl: string; n: number }[]).map((r) => ({ tbl: r.tbl, n: Number(r.n) }))
    },

    deleteUser: async (userId, mode, reason) => {
      const { error } = await supabase.rpc('uc_admin_delete_user', { p_user: userId, p_mode: mode, p_reason: reason?.trim() || null })
      if (error) return fail(error)
      // an archived account cannot sign in at the auth server either (a completely deleted one no longer exists there)
      const ban = mode === 'archive' ? await edgeCall({ action: 'set_ban', user_id: userId, banned: true }) : { ok: true as const }
      await get().load()
      if (mode !== 'delete') await get().loadAudit(userId)
      return ban.ok ? { ok: true } : { ok: true, warning: `کاربر از فهرست حذف شد اما بستن ورود در سطح احراز هویت انجام نشد: ${'error' in ban ? ban.error : ''}` }
    },

    setStatus: async (userId, status, reason) => {
      const { error } = await supabase.rpc('uc_admin_update_user', { p_user: userId, p_patch: { account_status: status, status_reason: reason.trim() } })
      if (error) return fail(error)
      // The profile flag is enforced in the app and by RLS; the auth-level ban additionally stops new sign-ins and token refresh.
      const ban = await edgeCall({ action: 'set_ban', user_id: userId, banned: status !== 'active' })
      await get().load()
      await get().loadAudit(userId)
      return ban.ok ? { ok: true } : { ok: true, warning: `وضعیت حساب ثبت شد اما بستن ورود در سطح احراز هویت انجام نشد: ${ban.error}` }
    },

    resetSecondStep: async (userId) => {
      const res = await edgeCall({ action: 'reset_second_step', user_id: userId })
      return res.ok ? { ok: true, removed: Number(res.data?.removed ?? 0) } : { ok: false, error: res.error }
    },

    setPassword: async (userId, password, mustChange) => {
      const res = await edgeCall({ action: 'set_password', user_id: userId, password, must_change: mustChange === true })
      if (!res.ok) return { ok: false, error: res.error }
      // an active account still blocked at sign-in (an earlier unblock that did not reach the auth server) is opened too,
      // otherwise the new password would meet «حساب شما مسدود شده است»
      const u = get().users.find((x) => x.id === userId)
      if (u && isBanMismatch(u)) {
        const ban = await edgeCall({ action: 'set_ban', user_id: userId, banned: false })
        await get().load()
        if (!ban.ok) return { ok: true, warning: `رمز ثبت شد اما ورود این حساب هنوز در سطح احراز هویت بسته است: ${ban.error}` }
      }
      return { ok: true }
    },

    liftLoginBan: async (userId) => {
      const res = await edgeCall({ action: 'set_ban', user_id: userId, banned: false })
      await get().load()
      await get().loadAudit(userId)
      return res.ok ? { ok: true } : { ok: false, error: res.error }
    },

    accessLink: async (userId) => {
      const res = await edgeCall({ action: 'access_link', user_id: userId, redirect_to: appUrl() })
      if (!res.ok) return { ok: false, error: res.error }
      await get().loadAudit(userId)
      return { ok: true, link: res.data?.link as string | undefined }
    },

    sendAccess: async (userId, x) => {
      const res = await edgeCall({ action: 'send_access', user_id: userId, site: appUrl(), ...x })
      return res.ok ? { ok: true, phone: String(res.data?.phone ?? '') } : { ok: false, error: res.error }
    },

    sendResetEmail: async (email) => {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + window.location.pathname })
      return error ? fail(error) : { ok: true }
    },

    createUser: async (args) => {
      const res = await edgeCall({ action: 'create_user', ...args, redirect_to: appUrl() })
      if (!res.ok) return { ok: false, error: res.error }
      await get().load()
      return { ok: true, id: res.data?.id as string | undefined, link: (res.data?.link as string | null) ?? undefined }
    },

    setMemberships: async (userId, product, projectIds, role) => {
      if (!projectIds.length) return { ok: true }
      const rows = projectIds.map((project_id) => ({ project_id, user_id: userId, role }))
      const { error } = await supabase.from(MEMBER_TABLE[product]).upsert(rows, { onConflict: 'project_id,user_id' })
      if (error) return fail(error)
      set((s) => ({
        memberships: [
          ...s.memberships.filter((m) => !(m.userId === userId && m.product === product && projectIds.includes(m.projectId))),
          ...projectIds.map((projectId) => ({ product, projectId, userId, role })),
        ],
      }))
      await get().loadAudit(userId)
      return { ok: true }
    },

    joinProjects: async (user, projectIds, positionKey) => {
      if (!projectIds.length) return { ok: true, count: 0 }
      const acc = useAccessStore.getState(), md = useMasterDataStore.getState()
      // 1 · the position in the project's team («ساختار و تیم»): it decides the person's access (usermgmt/014)
      let warning: string | undefined
      for (const projectId of projectIds) {
        const r = await setPosition(user.id, projectId, positionKey, true)
        if (!r.ok) { if (projectId === projectIds[0]) return { ok: false, error: r.error }; warning = `در بعضی پروژه‌ها ثبت نشد: ${r.error}`; }
      }
      // 2 · the legacy products (Farin Piping / Risk / Issues keep their own project members)
      const blocked = new Set(acc.moduleAccess.filter((a) => a.userId === user.id && !a.hasAccess).map((a) => a.moduleKey as string))
      for (const product of PRODUCTS) {
        if (!user.isAdmin && blocked.has(product)) continue
        const sources = acc.projectMappings.filter((m) => m.status === 'confirmed' && m.sourceModule === product && projectIds.includes(m.masterProjectId)).map((m) => m.sourceProjectId)
        const fresh = sources.filter((id) => !get().memberships.some((m) => m.userId === user.id && m.product === product && m.projectId === id))
        if (fresh.length) await get().setMemberships(user.id, product, fresh, productRoleFor(product, user.userType))
      }
      await Promise.all([acc.fetchAll(), md.fetchAll()])
      await get().loadAudit(user.id)
      return { ok: true, count: projectIds.length, warning }
    },

    leaveProjects: async (user, projectIds) => {
      if (!projectIds.length) return { ok: true }
      const acc = useAccessStore.getState(), md = useMasterDataStore.getState()
      const steps = [
        supabase.from('rasta_project_role_assignments').delete().eq('user_id', user.id).in('project_id', projectIds),
        supabase.from('master_project_team').delete().eq('user_id', user.id).in('project_id', projectIds),
        supabase.from('rasta_user_project_scope').delete().eq('user_id', user.id).eq('scope_level', 'project').in('project_id', projectIds),
      ]
      for (const r of await Promise.all(steps)) if (r.error) return fail(r.error)
      for (const product of PRODUCTS) {
        const sources = acc.projectMappings.filter((m) => m.status === 'confirmed' && m.sourceModule === product && projectIds.includes(m.masterProjectId)).map((m) => m.sourceProjectId)
        if (sources.length) await get().removeMemberships(user.id, product, sources)
      }
      await Promise.all([acc.fetchAll(), md.fetchAll()])
      await get().loadAudit(user.id)
      return { ok: true }
    },

    removeMemberships: async (userId, product, projectIds) => {
      if (!projectIds.length) return { ok: true }
      const { error } = await supabase.from(MEMBER_TABLE[product]).delete().eq('user_id', userId).in('project_id', projectIds)
      if (error) return fail(error)
      set((s) => ({ memberships: s.memberships.filter((m) => !(m.userId === userId && m.product === product && projectIds.includes(m.projectId))) }))
      await get().loadAudit(userId)
      return { ok: true }
    },

    setOverrides: async (userId, permissionIds, effect, note = '') => {
      if (!permissionIds.length) return { ok: true }
      const rows = permissionIds.map((permission_id) => ({ user_id: userId, permission_id, effect, note }))
      const { error } = await supabase.from('rasta_user_permission_overrides').upsert(rows, { onConflict: 'user_id,permission_id' })
      if (error) return fail(error)
      const createdAt = new Date().toISOString()
      set((s) => ({
        overrides: [
          ...s.overrides.filter((o) => !(o.userId === userId && permissionIds.includes(o.permissionId))),
          ...permissionIds.map((permissionId) => ({ userId, permissionId, effect, note, createdAt })),
        ],
      }))
      await get().loadAudit(userId)
      return { ok: true }
    },

    clearOverrides: async (userId, permissionIds) => {
      if (!permissionIds.length) return { ok: true }
      const { error } = await supabase.from('rasta_user_permission_overrides').delete().eq('user_id', userId).in('permission_id', permissionIds)
      if (error) return fail(error)
      set((s) => ({ overrides: s.overrides.filter((o) => !(o.userId === userId && permissionIds.includes(o.permissionId))) }))
      await get().loadAudit(userId)
      return { ok: true }
    },
  }
})
