import { useCallback, useEffect } from 'react'
import { create } from 'zustand'
import { supabase } from '../../../lib/supabaseClient'
import { useMasterDataStore } from '../../masterdata/store/useMasterDataStore'
import { useUserCenterStore } from '../store/useUserCenterStore'
import type { ModuleAccess } from './explain'
import type { Level } from './levels'
import type { Side } from './people'

/**
 * What a person opens and why, as the server decides it (um_person_access, usermgmt/015–016). The page, the ring and the
 * header all read this one answer; nothing here works access out again.
 */
export interface OrgPosition { id: string; key: string; title: string; side: Side | null; scope: 'all' | 'program'; program_id: string | null; place: string; end: string | null; projects: number }
export interface PersonAccess { rule: boolean; admin: boolean; org_positions: OrgPosition[]; modules: ModuleAccess[] }

export type AccessChange =
  | { kind: 'org'; position: string; scope: 'all' | 'program'; program: string | null; end: string | null }
  | { kind: 'org_remove'; id: string }
  | { kind: 'project'; project: string; position: string }
  | { kind: 'project_remove'; project: string }
export interface AccessEffect {
  projects_before: number
  projects_after: number
  opens: { label: string; level: Level | null; inner: string[] }[]
  closes: { label: string }[]
  changes: { label: string; from: Level | null; to: Level | null; inner_from: string[]; inner_to: string[] }[]
}

const ERR: Record<string, string> = {
  admin_only: 'فقط مدیر سیستم می‌تواند این کار را بکند.', unknown_position: 'این سمت در کاتالوگ نیست یا غیرفعال است.', bad_scope: 'طرح را انتخاب کنید.',
  expiry_in_past: 'تاریخ پایان باید بعد از امروز باشد.', not_found: 'این سمت پیش‌تر حذف شده است؛ صفحه را تازه کنید.', unknown_level: 'این سطح شناخته نشد.',
  'Could not find the function': 'به‌روزرسانی پایگاه داده هنوز روی سرور نصب نشده است.',
}
const errFa = (e: { message: string } | null, fallback: string) => (e ? Object.entries(ERR).find(([k]) => e.message.includes(k))?.[1] ?? fallback : '')

interface Cache { by: Record<string, PersonAccess>; error: Record<string, string>; fetch: (userId: string) => Promise<void> }
const useCache = create<Cache>()((set) => ({
  by: {},
  error: {},
  fetch: async (userId) => {
    const { data, error } = await supabase.rpc('um_person_access', { p_user: userId })
    if (error || !data) { set((s) => ({ error: { ...s.error, [userId]: errFa(error, 'دسترسی‌های این فرد بارگذاری نشد.') || 'دسترسی‌های این فرد بارگذاری نشد.' } })); return }
    set((s) => ({ by: { ...s.by, [userId]: data as PersonAccess }, error: { ...s.error, [userId]: '' } }))
  },
}))

/** the answer already read for this person; the file page itself keeps it fresh with useKeepAccessFresh */
export function usePersonAccess(userId: string) {
  const data = useCache((s) => s.by[userId]) ?? null
  const error = useCache((s) => s.error[userId]) ?? ''
  const fetch = useCache((s) => s.fetch)
  const reload = useCallback(() => fetch(userId), [fetch, userId])
  return { data, error, reload }
}

/** reads the person's access when the file opens and again whenever `signals` (roles, team, closures, …) change */
export function useKeepAccessFresh(userId: string, signals: unknown[]) {
  const fetch = useCache((s) => s.fetch)
  useEffect(() => {
    const t = setTimeout(() => void fetch(userId), 120)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetch, userId, ...signals])
}

/** after a change: everything the file and the list read about people */
export async function refreshPerson(userId: string) {
  useMasterDataStore.setState({ teamLoaded: false })
  await Promise.all([useCache.getState().fetch(userId), useMasterDataStore.getState().ensureTeam(), useUserCenterStore.getState().load(), useUserCenterStore.getState().loadAudit(userId)])
}

export async function previewAccess(userId: string, change: AccessChange): Promise<{ effect: AccessEffect | null; error: string }> {
  const { data, error } = await supabase.rpc('um_access_preview', { p_user: userId, p_change: change })
  return { effect: error ? null : (data as AccessEffect), error: errFa(error, 'اثر این تغییر حساب نشد.') }
}
export async function setOrgPosition(userId: string, c: { position: string; scope: 'all' | 'program'; program: string | null; end: string | null }) {
  const { error } = await supabase.rpc('um_set_org_position', { p_user: userId, p_position: c.position, p_scope: c.scope, p_program: c.program, p_end: c.end })
  return errFa(error, 'سمت ثبت نشد؛ دوباره تلاش کنید.')
}
export async function removeOrgPosition(id: string) {
  const { error } = await supabase.rpc('um_remove_org_position', { p_id: id })
  return errFa(error, 'سمت حذف نشد؛ دوباره تلاش کنید.')
}
export async function setModuleLevel(userId: string, module: string, level: Level | 'position', reason = '', expires: string | null = null) {
  const { error } = await supabase.rpc('um_set_module_level', { p_user: userId, p_module: module, p_level: level, p_reason: reason, p_expires: expires })
  return errFa(error, 'ذخیره نشد؛ دوباره تلاش کنید.')
}
