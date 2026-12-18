import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../../lib/supabaseClient'

/** The three sides of a project: who enters data, who verifies it, who approves it. */
export type Side = 'contractor' | 'consultant' | 'employer'
export const SIDE: Record<Side, { label: string; duty: string; color: string }> = {
  contractor: { label: 'پیمانکار', duty: 'ورود اطلاعات', color: 'var(--uc-side-contractor)' },
  consultant: { label: 'مشاور', duty: 'بررسی و صحه‌گذاری', color: 'var(--uc-side-consultant)' },
  employer: { label: 'کارفرما', duty: 'تصویب', color: 'var(--uc-side-employer)' },
}
export const isSide = (s: unknown): s is Side => s === 'contractor' || s === 'consultant' || s === 'employer'

/** modules whose roles follow the person's position on a project */
export type RoleModule = 'issues' | 'risk' | 'landacq' | 'execution' | 'materials'
export const MODULE_FA: Record<RoleModule, string> = {
  issues: 'موانع و اقدامات', risk: 'ریسک', landacq: 'تملک اراضی', execution: 'اجرا', materials: 'مصالح',
}
export const ROLE_MODULES: RoleModule[] = ['issues', 'risk', 'landacq', 'execution', 'materials']

const ROLE_FA: Record<string, string> = {
  admin: 'مدیر', pursuer: 'مسئول انجام', approver: 'تأییدکننده', project_manager: 'مدیر پروژه', risk_manager: 'مدیر ریسک',
  risk_owner: 'مالک ریسک', team_member: 'عضو تیم', management: 'مدیریت', contractor: 'پیمانکار', consultant: 'مشاور',
  employer_legal: 'حقوقی کارفرما', executive: 'مجری', supervision: 'نظارت', employer: 'کارفرما', manager: 'مدیر',
  site_head: 'سرپرست کارگاه', planner: 'برنامه‌ریز', claims: 'ادعاها', payment: 'صورت‌وضعیت', viewer: 'مشاهده‌گر',
  storekeeper: 'انباردار', controller: 'کنترل‌کننده', inspector: 'بازرس',
}
export const roleFa = (r: string) => ROLE_FA[r] ?? r

export interface PositionRef { project: string; code: string; key: string; title: string; side: Side | null }
export interface PersonRow {
  personKey: string
  userId: string | null
  fullName: string
  email: string
  phone: string
  organization: string
  accountStatus: string | null
  hasAccount: boolean
  origin: 'user' | 'team' | 'supervision'
  originProject: string
  projectCount: number
  positions: PositionRef[]
  sides: Side[]
  noPosition: boolean
  noPhone: boolean
  overrideCount: number
}

interface PeopleRpcRow {
  person_key: string; user_id: string | null; full_name: string | null; email: string | null; phone: string | null; organization: string | null
  account_status: string | null; has_account: boolean; origin: PersonRow['origin']; origin_project: string | null; project_count: number
  positions: PositionRef[] | null; sides: string[] | null; no_position: boolean; no_phone: boolean; override_count: number
}

export function toPersonRow(r: PeopleRpcRow): PersonRow {
  return {
    personKey: r.person_key, userId: r.user_id, fullName: (r.full_name ?? '').trim(), email: r.email ?? '', phone: r.phone ?? '',
    organization: r.organization ?? '', accountStatus: r.account_status, hasAccount: r.has_account, origin: r.origin,
    originProject: r.origin_project ?? '', projectCount: r.project_count ?? 0,
    positions: (r.positions ?? []).map((p) => ({ ...p, side: isSide(p.side) ? p.side : null })),
    sides: (r.sides ?? []).filter(isSide), noPosition: r.no_position, noPhone: r.no_phone, overrideCount: r.override_count ?? 0,
  }
}

/** everyone the admin manages, with and without an account, plus the to-do flags of each */
export function usePeople() {
  const [rows, setRows] = useState<PersonRow[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const reload = useCallback(async () => {
    setLoading(true)
    const { data, error: e } = await supabase.rpc('um_people_list')
    setLoading(false)
    if (e) { setError(e.message.includes('um_people_list') ? 'به‌روزرسانی پایگاه داده هنوز روی سرور نصب نشده است.' : 'فهرست افراد بارگذاری نشد.'); return }
    setError('')
    setRows(((data ?? []) as PeopleRpcRow[]).map(toPersonRow))
  }, [])
  useEffect(() => { void reload() }, [reload])
  return { rows, error, loading, reload }
}

export interface PersonPosition extends PositionRef { projectId: string; tier: 'site' | 'senior' | null; start: string | null; end: string | null; gives: Partial<Record<RoleModule, string>> }
export interface PersonModuleRole { module: RoleModule; projectId: string | null; project: string; role: string; source: 'team' | 'manual' }
export interface PersonOverview {
  positions: PersonPosition[]
  moduleRoles: PersonModuleRole[]
  projectRoles: { project: string; name: string }[]
  signing: { kind: 'pssr' | 'supervision'; project: string; label: string }[]
}

export function usePersonOverview(userId: string) {
  const [data, setData] = useState<PersonOverview | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    setData(null); setError('')
    supabase.rpc('um_person_overview', { p_user: userId }).then(({ data: d, error: e }) => {
      if (!live) return
      if (e || !d) { setError('سمت‌ها و نقش‌های این فرد بارگذاری نشد.'); return }
      const j = d as { positions: (PositionRef & { project_id: string; tier: PersonPosition['tier']; start: string | null; end: string | null; gives: PersonPosition['gives'] })[]; module_roles: (Omit<PersonModuleRole, 'projectId'> & { project_id: string | null })[]; project_roles: PersonOverview['projectRoles']; signing: PersonOverview['signing'] }
      setData({
        positions: (j.positions ?? []).map((p) => ({ ...p, side: isSide(p.side) ? p.side : null, projectId: p.project_id })),
        moduleRoles: (j.module_roles ?? []).map((m) => ({ ...m, projectId: m.project_id })),
        projectRoles: j.project_roles ?? [],
        signing: j.signing ?? [],
      })
    })
    return () => { live = false }
  }, [userId])
  return { data, error }
}

/** a module role compared with what the person's position on that project gives */
export type RoleState = 'match' | 'differs' | 'missing' | 'extra'
export interface RoleCompare { module: RoleModule; state: RoleState; want: string; have: string; source: 'team' | 'manual' | null }
export function compareRoles(pos: PersonPosition, roles: PersonModuleRole[]): RoleCompare[] {
  const here = roles.filter((r) => r.projectId === pos.projectId)
  return ROLE_MODULES.flatMap((m): RoleCompare[] => {
    const want = pos.gives[m]
    const have = here.filter((r) => r.module === m)
    if (!want && !have.length) return []
    if (!want) return have.map((h) => ({ module: m, state: 'extra' as RoleState, want: '', have: h.role, source: h.source }))
    if (!have.length) return [{ module: m, state: 'missing' as RoleState, want, have: '', source: null }]
    return have.map((h) => ({ module: m, state: (h.role === want ? 'match' : 'differs') as RoleState, want, have: h.role, source: h.source }))
  })
}
