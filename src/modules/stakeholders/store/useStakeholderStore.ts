import { create } from 'zustand'
import { supabase } from '../../../lib/supabaseClient'
import type { Concern, EngagementLog, Stakeholder } from '../types'
import { todayTehran } from '../../../lib/today'
import { allPages } from '../../../lib/pages'

type Row = Record<string, unknown>
const s = (v: unknown) => (v == null ? '' : String(v))
const sn = (v: unknown) => (v == null || v === '' ? null : String(v))

const shOf = (r: Row): Stakeholder => ({
  id: s(r.id), projectId: s(r.master_project_id), code: s(r.code), name: s(r.name), organization: s(r.organization), roleTitle: s(r.role_title),
  category: r.category as Stakeholder['category'], side: r.side === 'internal' ? 'internal' : 'external', phone: s(r.phone), email: s(r.email),
  power: Number(r.power ?? 3), interest: Number(r.interest ?? 3), attitude: r.attitude as Stakeholder['attitude'],
  current: r.engagement_current as Stakeholder['current'], desired: r.engagement_desired as Stakeholder['desired'],
  owner: s(r.owner), ownerEmail: s(r.owner_email), channel: s(r.channel), frequencyDays: r.frequency_days == null ? null : Number(r.frequency_days),
  expectations: s(r.expectations), strategy: s(r.strategy), note: s(r.note), active: r.is_active !== false, createdAt: s(r.created_at),
})
const logOf = (r: Row): EngagementLog => ({
  id: s(r.id), stakeholderId: s(r.stakeholder_id), happenedOn: s(r.happened_on), kind: r.kind as EngagementLog['kind'], subject: s(r.subject), summary: s(r.summary),
  attendees: s(r.attendees), sentiment: r.sentiment as EngagementLog['sentiment'], nextAction: s(r.next_action), nextDue: sn(r.next_due), nextOwner: s(r.next_owner),
  nextOwnerEmail: s(r.next_owner_email), nextDone: !!r.next_done, createdBy: sn(r.created_by),
})
const concernOf = (r: Row, work: Row[]): Concern => ({
  id: s(r.id), stakeholderId: s(r.stakeholder_id), raisedOn: s(r.raised_on), title: s(r.title), description: s(r.description), category: r.category as Concern['category'],
  priority: r.priority as Concern['priority'], status: r.status as Concern['status'], owner: s(r.owner), ownerEmail: s(r.owner_email), dueDate: sn(r.due_date),
  resolution: s(r.resolution), resolvedOn: sn(r.resolved_on),
  work: work.filter((w) => w.concern_id === r.id).map((w) => ({ target: w.target === 'risk' ? 'risk' : 'issue', id: s(w.ref_id), code: s(w.code), state: s(w.state), done: !!w.done })),
})

export type StakeholderInput = Omit<Stakeholder, 'id' | 'projectId' | 'createdAt' | 'active'>
export type LogInput = Omit<EngagementLog, 'id' | 'createdBy' | 'nextDone'>
export type ConcernInput = Omit<Concern, 'id' | 'resolvedOn' | 'work'>

const shRow = (p: StakeholderInput) => ({
  code: p.code.trim(), name: p.name.trim(), organization: p.organization, role_title: p.roleTitle, category: p.category, side: p.side, phone: p.phone, email: p.email.trim(),
  power: p.power, interest: p.interest, attitude: p.attitude, engagement_current: p.current, engagement_desired: p.desired, owner: p.owner, owner_email: p.ownerEmail.trim().toLowerCase(),
  channel: p.channel, frequency_days: p.frequencyDays, expectations: p.expectations, strategy: p.strategy, note: p.note,
})
const concernRow = (p: ConcernInput) => ({
  stakeholder_id: p.stakeholderId, raised_on: p.raisedOn, title: p.title.trim(), description: p.description, category: p.category, priority: p.priority, status: p.status,
  owner: p.owner, owner_email: p.ownerEmail.trim().toLowerCase(), due_date: p.dueDate, resolution: p.resolution,
})

interface State {
  projectId: string | null
  loading: boolean
  error: string | null
  stakeholders: Stakeholder[]
  logs: EngagementLog[]
  concerns: Concern[]
  load: (projectId: string) => Promise<void>
  saveStakeholder: (p: StakeholderInput, by: string, id?: string) => Promise<string | null>
  setActive: (id: string, active: boolean) => Promise<boolean>
  addLog: (p: LogInput, by: string) => Promise<boolean>
  setFollowUpDone: (id: string, done: boolean) => Promise<boolean>
  /** makes the issue or the risk of a concern (once) and gives its code */
  raiseConcern: (id: string, to: 'issue' | 'risk') => Promise<string | null>
  saveConcern: (p: ConcernInput, by: string, id?: string) => Promise<boolean>
}

const friendly = (m: string) => (/concern_work_is_open/.test(m) ? 'این نگرانی به مانع یا ریسک تبدیل شده و آن هنوز باز است؛ با بسته شدن آن، نگرانی هم خودکار رفع می‌شود.' : /not_authorized_for_project/.test(m) ? 'در ماژول مقصد عضو این پروژه نیستید؛ از مدیر پروژه بخواهید این نگرانی را تبدیل کند.' : /no_mapping/.test(m) ? 'این پروژه هنوز در ماژول مقصد ساخته نشده است.' : /duplicate key|unique/i.test(m) ? 'این کد ذینفع در این پروژه قبلاً ثبت شده است.' : /row-level security|permission/i.test(m) ? 'دسترسی ثبت در این پروژه را ندارید.' : m)

export const useStakeholderStore = create<State>()((set, get) => {
  const run = async (p: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await p
    if (error) { set({ error: friendly(error.message) }); return false }
    set({ error: null })
    const pid = get().projectId; if (pid) await get().load(pid)
    return true
  }
  return {
    projectId: null, loading: false, error: null, stakeholders: [], logs: [], concerns: [],

    load: async (projectId) => {
      // another project's people are never left on the screen while — or if — this one cannot be read
      set(get().projectId === projectId ? { loading: get().loading } : { loading: true, projectId, stakeholders: [], logs: [], concerns: [] })
      const all = (table: string, order: string, ascending: boolean) => allPages<Row>((x, y) => supabase.from(table).select('*').eq('master_project_id', projectId).order(order, { ascending }).order('id').range(x, y))
      try {
        const [a, b, c, w] = await Promise.all([all('sh_stakeholders', 'code', true), all('sh_engagements', 'happened_on', false), all('sh_concerns', 'raised_on', false), supabase.rpc('sh_concern_work', { p_project: projectId })])
        if (get().projectId === projectId) set({ loading: false, error: null, stakeholders: a.map(shOf), logs: b.map(logOf), concerns: c.map((r) => concernOf(r, (w.data ?? []) as Row[])) })
      } catch (e) { if (get().projectId === projectId) set({ loading: false, error: (e as { message?: string }).message ?? 'خطا در خواندن' }) }
    },

    saveStakeholder: async (p, by, id) => {
      const pid = get().projectId
      if (!pid) return null
      if (id) {
        const ok = await run(supabase.from('sh_stakeholders').update({ ...shRow(p), updated_at: new Date().toISOString() }).eq('id', id))
        return ok ? id : null
      }
      const { data, error } = await supabase.from('sh_stakeholders').insert({ ...shRow(p), master_project_id: pid, created_by: by }).select('id').single()
      if (error) { set({ error: friendly(error.message) }); return null }
      await get().load(pid)
      return String((data as Row).id)
    },
    setActive: (id, active) => run(supabase.from('sh_stakeholders').update({ is_active: active, updated_at: new Date().toISOString() }).eq('id', id)),

    addLog: async (p, by) => {
      const pid = get().projectId
      if (!pid) return false
      return run(supabase.from('sh_engagements').insert({
        stakeholder_id: p.stakeholderId, master_project_id: pid, happened_on: p.happenedOn, kind: p.kind, subject: p.subject.trim(), summary: p.summary, attendees: p.attendees,
        sentiment: p.sentiment, next_action: p.nextAction.trim(), next_due: p.nextAction.trim() ? p.nextDue : null, next_owner: p.nextOwner, next_owner_email: p.nextOwnerEmail.trim().toLowerCase(), created_by: by,
      }))
    },
    setFollowUpDone: (id, done) => run(supabase.from('sh_engagements').update({ next_done: done, next_done_at: done ? new Date().toISOString() : null }).eq('id', id)),

    raiseConcern: async (id, to) => {
      const { data, error } = await supabase.rpc('sh_concern_raise', { p_concern: id, p_to: to })
      if (error) { set({ error: friendly(error.message) }); return null }
      const pid = get().projectId; if (pid) await get().load(pid)
      return s((data as Row).code)
    },

    saveConcern: async (p, by, id) => {
      const pid = get().projectId
      if (!pid) return false
      const done = p.status === 'resolved' || p.status === 'closed'
      const row = { ...concernRow(p), resolved_on: done ? todayTehran() : null, updated_at: new Date().toISOString() }
      if (id) {
        const prev = get().concerns.find((c) => c.id === id)
        return run(supabase.from('sh_concerns').update({ ...row, resolved_on: done ? prev?.resolvedOn ?? row.resolved_on : null }).eq('id', id))
      }
      return run(supabase.from('sh_concerns').insert({ ...row, master_project_id: pid, created_by: by }))
    },
  }
})
