import { create } from 'zustand'
import { supabase } from '../../../lib/supabaseClient'

/**
 * Data of «مرکز مدیریت جلسات و مصوبات». Everything is read through row-level security (supabase/office/008_minutes.sql):
 * a person sees the minutes of the office (if they are in it), of their projects, and those they take part in or carry
 * a resolution of. The workflow (send to the chair, approve, sign, publish, amend, new version) runs only through the
 * database functions, which also make the actions in the issues module.
 */

export interface Minutes {
  id: string; code: string; title: string; mtype: string; held_on: string; starts_at: string | null; ends_at: string | null
  location: string | null; mode: string; chair_id: string | null; chair_name: string | null; secretary_id: string | null; secretary_name: string | null
  agenda: string | null; intro: string | null; closing: string | null; scope: 'project' | 'general'; status: string; version: number
  chair_note: string | null; sign_due: string | null; finalized_at: string | null; finalized_by: string | null; exception_note: string | null
  cancel_reason: string | null; office_meeting_id: string | null; source_minutes_id: string | null
  /** the stored PDF of the final paper (office/017): what the archive opens; set once */
  final_pdf_path?: string | null
  created_by: string | null; created_at: string; updated_at: string; deleted_at: string | null
}
export interface MPerson {
  id: string; minutes_id: string; user_id: string | null; name: string; position: string | null; org: string | null; phone: string | null
  role: string; attendance: string; absence_reason: string | null; must_sign: boolean; sign_state: string; sign_note: string | null
  signed_at: string | null; signed_version: number | null; sort: number; /** signed in the person's place (esign/008) */ signed_by?: string | null
}
export interface MTopic { id: string; minutes_id: string; sort: number; title: string; discussion: string | null; notes: string | null; project_id: string | null; attachments: Attach[] }
export interface Attach { path: string; name: string }
export interface MRes {
  id: string; minutes_id: string; topic_id: string | null; seq: number; code: string; title: string; body: string | null; rtype: string
  project_id: string | null; priority: string; needs_followup: boolean; owner_id: string | null; owner_name: string | null; collaborators: string[]
  follow_up_id: string | null; approver_id: string | null; org_unit: string | null; start_date: string | null; due_date: string | null
  notes: string | null; attachments: Attach[]; status: string; cancel_reason: string | null; issue_id: string | null; task_id: string | null
  sort: number; created_by: string | null; created_at: string; updated_at: string
}
export interface MSign { id: number; minutes_id: string; version: number; user_id: string; kind: string; result: string; note: string | null; ref_id: string | null; at: string }
export interface MAction { resolution_id: string; task_id: string; status: string; progress: number; due_date: string | null; issue_id: string; issue_code: string | null; completion_claimed_at: string | null; verified_at: string | null }
export interface DirPerson { user_id: string | null; name: string; job: string | null; org: string | null; phone: string | null }
export interface Proj { id: string; name: string; short_code: string }
export interface PaperText { company_fa: string; project_fa: string; company_en: string; project_en: string; office_en: string; address: string }
export interface MnSettings { number_pattern: string; finalize_policy: string; sign_days: number; reminder_days: number[]; org_title: string; logo_path: string | null; paper: PaperText; /** «دستیار جلسه» (office/020) */ voice_on?: boolean; /** 0 keeps the sound */ voice_keep_days?: number }

/** the editor's copy of one set of minutes */
export interface Draft { m: Partial<Minutes> & { id: string }; projects: string[]; people: MPerson[]; topics: MTopic[]; res: MRes[] }

interface State {
  loaded: boolean; loading: boolean; error: string | null
  me: string | null; office: boolean; boss: boolean; canCreate: boolean
  minutes: Minutes[]; mProjects: { minutes_id: string; project_id: string }[]; people: MPerson[]; res: MRes[]; actions: MAction[]
  projects: Proj[]; projectNames: Record<string, Proj>; directory: DirPerson[]; settings: MnSettings | null
  load: () => Promise<void>
  loadDetail: (id: string) => Promise<{ topics: MTopic[]; signs: MSign[]; versions: { version: number; created_at: string }[] }>
  /** saves the draft and returns what the database now holds (rows still being typed are left out) */
  saveDraft: (d: Draft, before: Draft | null) => Promise<Draft>
  rpc: <T = unknown>(fn: string, args: Record<string, unknown>) => Promise<T>
  saveSettings: (s: Partial<MnSettings>) => Promise<void>
}

/** the database's rules in words the user knows (raw constraint names never reach the screen) */
const FRIENDLY: [RegExp, string][] = [
  [/ofc_minutes_resolutions_title_check/, 'عنوان هر مصوبه دست‌کم سه حرف است'],
  [/ofc_minutes_topics_title_check/, 'عنوان هر دستور جلسه دست‌کم دو حرف است'],
  [/ofc_minutes_title_check/, 'عنوان صورت‌جلسه دست‌کم سه حرف است'],
  [/ofc_minutes_people_uq|duplicate key.*people/, 'این شخص پیش‌تر در فهرست شرکت‌کنندگان آمده است'],
  [/violates foreign key constraint/, 'یکی از موارد پیوندشده دیگر وجود ندارد؛ صفحه را دوباره باز کنید'],
  [/violates check constraint/, 'یکی از مقادیر واردشده مجاز نیست'],
  [/row-level security/, 'اجازهٔ این تغییر را ندارید'],
]
export const friendly = (msg: string) => FRIENDLY.find(([re]) => re.test(msg))?.[1] ?? msg.replace(/^.*ERROR:\s*/, '')
const fail = (e: { message: string } | null) => { if (e) throw new Error(friendly(e.message)) }
export const newId = () => (crypto as Crypto & { randomUUID?: () => string }).randomUUID?.() ?? 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => ((Math.random() * 16) | 0).toString(16))

export const useMinutesStore = create<State>()((set, get) => ({
  loaded: false, loading: false, error: null, me: null, office: false, boss: false, canCreate: false,
  minutes: [], mProjects: [], people: [], res: [], actions: [], projects: [], projectNames: {}, directory: [], settings: null,

  load: async () => {
    // one load at a time: a second call while reading would start the same requests again
    if (get().loading) return
    set({ loading: true, error: null })
    try {
      const [{ data: u }, office, boss, create, mn, mp, pp, rs, ac, pj, dir, st] = await Promise.all([
        supabase.auth.getUser(),
        supabase.rpc('ofc_mn_is_office'), supabase.rpc('ofc_mn_is_boss'), supabase.rpc('ofc_mn_can_create'),
        supabase.from('ofc_minutes').select('*').order('held_on', { ascending: false }).order('created_at', { ascending: false }).limit(2000),
        supabase.from('ofc_minutes_projects').select('minutes_id, project_id').limit(10000),
        supabase.from('ofc_minutes_people').select('*').order('sort').limit(20000),
        supabase.from('ofc_minutes_resolutions').select('*').order('seq').limit(20000),
        supabase.rpc('ofc_mn_actions', { p_minutes: null }),
        supabase.rpc('ofc_mn_projects'),
        supabase.rpc('ofc_mn_directory'),
        supabase.from('ofc_mn_settings').select('*').eq('id', 1).maybeSingle(),
      ])
      fail(mn.error); fail(rs.error)
      const mProjects = (mp.data ?? []) as State['mProjects']
      const projects = (pj.data ?? []) as Proj[]
      const names: Record<string, Proj> = Object.fromEntries(projects.map((p) => [p.id, p]))
      const res = (rs.data ?? []) as MRes[]
      const missing = [...new Set([...mProjects.map((x) => x.project_id), ...res.map((r) => r.project_id).filter(Boolean) as string[]])].filter((id) => !names[id])
      if (missing.length) {
        const { data } = await supabase.rpc('ofc_mn_project_names', { p_ids: missing })
        for (const p of (data ?? []) as Proj[]) names[p.id] = p
      }
      set({
        loaded: true, loading: false, me: u.user?.id ?? null, office: !!office.data, boss: !!boss.data, canCreate: !!create.data,
        minutes: (mn.data ?? []) as Minutes[], mProjects, people: (pp.data ?? []) as MPerson[], res,
        actions: (ac.data ?? []) as MAction[], projects, projectNames: names,
        directory: ((dir.data ?? []) as DirPerson[]).sort((a, b) => a.name.localeCompare(b.name, 'fa')),
        settings: (st.data ?? null) as MnSettings | null,
      })
    } catch (e) {
      set({ loading: false, error: (e as Error).message })
    }
  },

  loadDetail: async (id) => {
    const [tp, sg, vs] = await Promise.all([
      supabase.from('ofc_minutes_topics').select('*').eq('minutes_id', id).order('sort'),
      supabase.from('ofc_minutes_signs').select('*').eq('minutes_id', id).order('at'),
      supabase.from('ofc_minutes_versions').select('version, created_at').eq('minutes_id', id).order('version'),
    ])
    fail(tp.error)
    return { topics: (tp.data ?? []) as MTopic[], signs: (sg.data ?? []) as MSign[], versions: (vs.data ?? []) as { version: number; created_at: string }[] }
  },

  // the minutes row, then its projects, people, topics and resolutions: what changed is written, what was removed is deleted
  saveDraft: async (d, before) => {
    const topicReady = (t: MTopic) => t.title.trim().length >= 2
    const m = d.m
    const row = {
      title: (m.title ?? '').trim(), mtype: m.mtype ?? 'coordination', held_on: m.held_on, starts_at: m.starts_at || null, ends_at: m.ends_at || null,
      location: m.location?.trim() || null, mode: m.mode ?? 'in_person', chair_id: m.chair_id || null, chair_name: m.chair_name?.trim() || null,
      secretary_id: m.secretary_id || null, secretary_name: m.secretary_name?.trim() || null, agenda: m.agenda?.trim() || null,
      intro: m.intro?.trim() || null, closing: m.closing?.trim() || null, scope: m.scope ?? 'project', office_meeting_id: m.office_meeting_id ?? null,
    }
    // a first save that stopped half way already created the row: then this is an update
    const exists = !before && !!(await supabase.from('ofc_minutes').select('id').eq('id', m.id).maybeSingle()).data
    if (!before && !exists) {
      const { error } = await supabase.from('ofc_minutes').insert({ id: m.id, code: '-', ...row })
      fail(error)
    } else {
      const { error } = await supabase.from('ofc_minutes').update(row).eq('id', m.id)
      fail(error)
    }
    const id = m.id
    // projects
    const oldP = new Set(before?.projects ?? []), newP = new Set(d.projects)
    const addP = d.projects.filter((p) => !oldP.has(p)), delP = [...oldP].filter((p) => !newP.has(p))
    if (delP.length) fail((await supabase.from('ofc_minutes_projects').delete().eq('minutes_id', id).in('project_id', delP)).error)
    if (addP.length) fail((await supabase.from('ofc_minutes_projects').insert(addP.map((p) => ({ minutes_id: id, project_id: p })))).error)
    // children: upsert the present rows, delete the removed ones
    // a row still being typed (no title yet) waits on the screen: it is saved once it is complete, never half
    const sync = async <T extends { id: string }>(table: string, now: T[], was: T[], pick: (x: T, i: number) => Record<string, unknown>, ready: (x: T) => boolean = () => true) => {
      const keep = new Set(now.map((x) => x.id))
      const gone = was.filter((x) => !keep.has(x.id)).map((x) => x.id)
      if (gone.length) fail((await supabase.from(table).delete().in('id', gone)).error)
      const wasMap = new Map(was.map((x) => [x.id, JSON.stringify(pick(x, was.indexOf(x)))]))
      const changed = now.map((x, i) => (ready(x) ? { id: x.id, minutes_id: id, ...pick(x, i) } : null)).filter((x): x is { id: string; minutes_id: string } => !!x)
        .filter((x) => wasMap.get(x.id) !== JSON.stringify((({ id: _i, minutes_id: _m, ...r }) => r)(x)))
      if (changed.length) fail((await supabase.from(table).upsert(changed)).error)
    }
    await sync('ofc_minutes_people', d.people, before?.people ?? [], (p, i) => ({
      user_id: p.user_id, name: p.name.trim(), position: p.position?.trim() || null, org: p.org?.trim() || null, phone: p.phone?.trim() || null,
      role: p.role, attendance: p.attendance, absence_reason: p.absence_reason?.trim() || null, must_sign: p.must_sign, sort: i,
    }))
    await sync('ofc_minutes_topics', d.topics, before?.topics ?? [], (t, i) => ({
      sort: i + 1, title: t.title.trim(), discussion: t.discussion || null, notes: t.notes || null, project_id: t.project_id, attachments: t.attachments ?? [],
    }), topicReady)
    const readyTopics = new Set(d.topics.filter(topicReady).map((t) => t.id))
    await sync('ofc_minutes_resolutions', d.res, before?.res ?? [], (r, i) => ({
      topic_id: r.topic_id && readyTopics.has(r.topic_id) ? r.topic_id : null, title: r.title.trim(), body: r.body || null, rtype: r.rtype, project_id: r.project_id, priority: r.priority,
      needs_followup: r.needs_followup, owner_id: r.owner_id, owner_name: r.owner_name?.trim() || null, collaborators: r.collaborators,
      follow_up_id: r.follow_up_id, approver_id: r.approver_id, org_unit: r.org_unit?.trim() || null, start_date: r.start_date || null,
      due_date: r.due_date || null, notes: r.notes || null, attachments: r.attachments ?? [], issue_id: r.issue_id, sort: i + 1, seq: r.seq || 0, code: r.code || '-',
    }), (r) => r.title.trim().length >= 3)
    const copy = JSON.parse(JSON.stringify(d)) as Draft
    copy.topics = copy.topics.filter(topicReady)
    copy.res = copy.res.filter((r) => r.title.trim().length >= 3).map((r) => ({ ...r, topic_id: r.topic_id && readyTopics.has(r.topic_id) ? r.topic_id : null }))
    return copy
  },

  rpc: async (fn, args) => {
    const { data, error } = await supabase.rpc(fn, args)
    fail(error)
    return data as never
  },

  saveSettings: async (s) => {
    const { error } = await supabase.from('ofc_mn_settings').update({ ...s, updated_at: new Date().toISOString() }).eq('id', 1)
    fail(error)
    set({ settings: { ...get().settings!, ...s } })
  },
}))

/** the name of a user (from the directory) or the written name */
export function personName(dir: DirPerson[], id: string | null | undefined, fallback?: string | null): string {
  if (!id) return fallback || ''
  return dir.find((p) => p.user_id === id)?.name ?? fallback ?? '—'
}
