import { create } from 'zustand'
import { supabase } from '../../../lib/supabaseClient'
import type { DayBlock, MissionLite, OfficeHours, Recurrence } from '../lib/schedule'
import { expandRecurrence } from '../lib/schedule'

export type OfficeRole = 'executive' | 'manager' | 'admin'

export interface OfcSettings extends OfficeHours {
  executive_id: string | null
  manager_ids: string[]
  reminder_min: number[]
  manager_can_confirm: boolean
  contact_retention_days: number
  bale_enabled: boolean
  google_state: string
  updated_at: string
  /** the directive's base daily plan, the projects whose monthly review is tracked, documents due hours before a meeting, Bale brief */
  day_blocks: DayBlock[]
  review_projects: string[]
  review_per_month: number
  brief_hours: number
  bale_brief: boolean
}

export type RequestStatus = 'new' | 'awaiting_decision' | 'approved' | 'rejected' | 'referred' | 'closed'
export interface OfcRequest {
  id: string; code: string; received_at: string
  channel: 'phone' | 'in_person' | 'bale' | 'letter' | 'email' | 'other'
  requester_name: string; requester_org: string | null; requester_role: string | null; requester_phone: string | null
  subject: string; details: string | null
  urgency: 'normal' | 'high' | 'urgent'
  kind: 'meeting' | 'session' | 'call_back' | 'message'
  meeting_mode: 'in_person' | 'online' | 'phone'
  proposed_at: string | null; duration_min: number
  status: RequestStatus; decision_note: string | null; referred_to: string | null
  meeting_id: string | null; closed_at: string | null; contact_archived_at: string | null
  /** directive fields: who asks, what kind of topic, which project, why urgent, the pre-approval checklist */
  requester_type: string | null; topic_kind: string | null; project_id: string | null
  urgent_reasons: string[]; checklist: Record<string, boolean>; brief_received: boolean
  created_by: string | null; created_at: string; updated_at: string
}

export type MeetingStatus = 'pending' | 'confirmed' | 'cancelled' | 'done'
export interface PendingChange { action: 'move' | 'cancel'; starts_at: string | null; ends_at: string | null; reason: string; by: string; at: string }
export interface OfcMeeting {
  id: string; code: string; title: string
  /** 'office': the executive's office calendar; 'personal': «جلسات من», a meeting someone set up himself (no office confirmation) */
  scope: 'office' | 'personal'
  kind: 'internal' | 'external' | 'site_visit' | 'online' | 'commitment' | 'personal'
  location: string | null; online_link: string | null
  starts_at: string; ends_at: string; all_day: boolean
  original_starts_at: string | null; original_ends_at: string | null; change_reason: string | null
  status: MeetingStatus; confidential: boolean; free_in_mission: boolean
  /** chair and secretary of the meeting (set by the office, mostly for session requests); participants is the old free-text note */
  chair: string | null; secretary: string | null
  /** the chair and the secretary as users of the system (the names above are kept beside them) */
  chair_id: string | null; secretary_id: string | null
  participants: string | null; agenda: string | null; notes: string | null; outcome: string | null
  request_id: string | null; series_id: string | null; recurrence: Recurrence | null
  attachment_path: string | null; pending_change: PendingChange | null
  /** directive fields: priority class, organiser of an invitation, attendance, project, committee, documents */
  priority_class: string | null; organizer: string | null; attendance_need: string | null
  project_id: string | null; committee_id: string | null; brief_needed: boolean; brief_received: boolean
  created_by: string | null; created_at: string; updated_at: string
}

/** a committee or working group the executive belongs to (a standing commitment) */
export interface OfcCommittee {
  id: string; code: string; title: string; organizer: string | null; exec_role: string | null
  frequency: 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'irregular'
  weekday: number | null; usual_time: string | null; duration_min: number; location: string | null
  attendance_need: 'required' | 'recommended' | 'optional' | 'delegate'
  start_date: string | null; end_date: string | null; active: boolean; notes: string | null
  created_at: string; updated_at: string
}
export interface OfcProject { id: string; name: string; short_code: string | null }

export type ItemStatus = 'open' | 'in_progress' | 'waiting' | 'done' | 'cancelled'
export interface OfcItem {
  id: string; code: string; title: string; details: string | null
  category: 'followup' | 'letter' | 'decision' | 'commitment' | 'report' | 'other'
  priority: 'low' | 'normal' | 'high' | 'critical'
  owner_name: string | null; owner_id: string | null; due_date: string | null
  status: ItemStatus; result: string | null
  request_id: string | null; meeting_id: string | null; attachment_path: string | null
  closed_at: string | null; created_by: string | null; created_at: string; updated_at: string
}

export interface OfcLog { id: number; tbl: string; record_id: string; action: string; changed: Record<string, unknown>; by_user: string | null; at: string }
export interface Person { id: string; full_name: string }
/** someone asked to attend a meeting; the office's Bale bot sends them the invitation */
export interface OfcInvite {
  id: string; meeting_id: string; name: string; phone: string | null; user_id: string | null; token: string
  state: 'waiting' | 'no_bale' | 'sent' | 'removed'; via: 'bale' | 'request' | null; sent_at: string | null; reply: 'yes' | 'no' | null; replied_at: string | null
  /** «جناب آقای» …, position and organisation; `formal`: a printed letter is made for him (outside CEOs and project managers) */
  honorific: string | null; position: string | null; org: string | null; formal: boolean; card_path: string | null
}
export interface InviteeInput { name: string; phone: string | null; user_id: string | null; honorific?: string | null; position?: string | null; org?: string | null; formal?: boolean }
/** a user of the system as the pickers show him */
export interface DirUser { user_id: string; name: string; job: string | null; org: string | null; phone: string | null }

/** read errors and the database's own messages (Persian, raised by the office rules) come through as they are */
const msg = (e: { message?: string } | null | undefined) => (e?.message ?? 'خطای ناشناخته').replace(/^.*?ERROR:\s*/, '')

interface OfficeState {
  loaded: boolean
  loading: boolean
  error: string | null
  role: OfficeRole | null
  settings: OfcSettings | null
  requests: OfcRequest[]
  meetings: OfcMeeting[]
  /** «جلسات من»: personal meetings I set up, chair or am invited to */
  mine: OfcMeeting[]
  /** may set up his own meetings (the office, system admins and the unit heads the executive named) */
  canOwn: boolean
  items: OfcItem[]
  missions: MissionLite[]
  people: Person[]
  committees: OfcCommittee[]
  /** users of the system with their position (chair, secretary and invitee pickers) */
  directory: DirUser[]
  projects: OfcProject[]
  /** invitees of meetings (not the removed ones) */
  invites: OfcInvite[]
  /** the bot's @name, for invitation links */
  botName: string
  /** the executive's Google Calendar is connected: changes are sent right after they are saved */
  gcal: boolean
  load: () => Promise<void>
  loadMine: () => Promise<void>
  /** save a personal meeting and its invitees; a confirmed one has its invitations sent at once */
  saveMine: (m: Partial<OfcMeeting> & { id?: string }, invitees?: InviteeInput[]) => Promise<OfcMeeting>
  /** re-read meetings and requests (Google's changes, other people's work) without the loading screen */
  refresh: () => Promise<void>
  /** ask for a Google sync shortly (several saves in a row make one call), then refresh */
  syncSoon: () => void
  saveRequest: (r: Partial<OfcRequest> & { id?: string }) => Promise<OfcRequest>
  saveMeeting: (m: Partial<OfcMeeting> & { id?: string }) => Promise<OfcMeeting>
  addMeetingSeries: (m: Partial<OfcMeeting>, rule: Recurrence) => Promise<OfcMeeting[]>
  /** set the invitee list of one or more meetings, then ask the bot to send what is due now */
  /** `cards` runs after the list is saved and before the bot is asked to send: it makes each invitee's card */
  saveInvites: (meetingIds: string[], list: InviteeInput[], cards?: (meetingIds: string[]) => Promise<void>) => Promise<void>
  loadInvites: () => Promise<void>
  saveCommittee: (c: Partial<OfcCommittee> & { id?: string }) => Promise<OfcCommittee>
  deleteCommittee: (id: string) => Promise<void>
  saveItem: (i: Partial<OfcItem> & { id?: string }) => Promise<OfcItem>
  /** confirm every occurrence of a recurring meeting that still waits (executive) */
  confirmSeries: (seriesId: string) => Promise<number>
  /** `confirm` false: the meeting waits for the executive's confirmation (the office refers it to him) */
  requestToMeeting: (requestId: string, startsAt: string, endsAt: string, title?: string, location?: string, link?: string, confirm?: boolean) => Promise<string>
  proposeChange: (meetingId: string, action: 'move' | 'cancel', startsAt: string | null, endsAt: string | null, reason: string) => Promise<void>
  decideChange: (meetingId: string, approve: boolean, note?: string) => Promise<void>
  saveSettings: (patch: Partial<OfcSettings>) => Promise<void>
  history: (recordId: string) => Promise<OfcLog[]>
  upload: (file: File) => Promise<string>
  fileUrl: (path: string) => Promise<string | null>
}

const MEETING_WINDOW_DAYS = 400
let syncTimer: ReturnType<typeof setTimeout> | null = null

export const useOfficeStore = create<OfficeState>()((set, get) => ({
  loaded: false, loading: false, error: null, role: null, settings: null,
  requests: [], meetings: [], mine: [], canOwn: false, items: [], missions: [], people: [], committees: [], projects: [], directory: [], invites: [], botName: '', gcal: false,

  load: async () => {
    set({ loading: true, error: null })
    try {
      const role = await supabase.rpc('ofc_role')
      if (role.error) throw role.error
      const r = (role.data as OfficeRole | null) ?? null
      void supabase.rpc('ofc_can_own_meetings').then(({ data }) => set({ canOwn: !!data }))
      if (!r) {
        // outside the office: only «جلسات من» (and the minutes, which read their own store)
        void supabase.functions.invoke('office-bot', { body: { action: 'status' } }).then(({ data }) => set({ botName: String((data as { bot?: string } | null)?.bot ?? '') })).catch(() => undefined)
        const dr = await supabase.rpc('ofc_mn_directory')
        await Promise.all([get().loadMine(), get().loadInvites()])
        set({ role: null, directory: dr.error ? [] : ((dr.data ?? []) as (DirUser & { user_id: string | null })[]).filter((d): d is DirUser => !!d.user_id), loaded: true, loading: false })
        return
      }
      void get().loadMine()
      void supabase.rpc('ofc_housekeep')
      void get().loadInvites()
      void supabase.functions.invoke('office-bot', { body: { action: 'status' } }).then(({ data }) => set({ botName: String((data as { bot?: string } | null)?.bot ?? '') })).catch(() => undefined)
      void supabase.rpc('ofc_google_status').then(({ data }) => set({ gcal: !!(data as { connected?: boolean } | null)?.connected }))
      const from = new Date(Date.now() - MEETING_WINDOW_DAYS * 86400000).toISOString()
      const fromDay = from.slice(0, 10), toDay = new Date(Date.now() + MEETING_WINDOW_DAYS * 86400000).toISOString().slice(0, 10)
      const [st, rq, mt, it, mi, pp, cm, pj, dr] = await Promise.all([
        supabase.from('ofc_settings').select('*').eq('id', 1).maybeSingle(),
        supabase.from('ofc_requests').select('*').order('received_at', { ascending: false }).limit(2000),
        supabase.from('ofc_meetings').select('*').eq('scope', 'office').gte('ends_at', from).order('starts_at').limit(5000),
        supabase.from('ofc_items').select('*').order('created_at', { ascending: false }).limit(2000),
        supabase.rpc('ofc_missions', { p_from: fromDay, p_to: toDay }),
        supabase.rpc('ofc_people'),
        supabase.from('ofc_committees').select('*').order('active', { ascending: false }).order('title'),
        supabase.rpc('ofc_projects'),
        supabase.rpc('ofc_mn_directory'),
      ])
      for (const x of [st, rq, mt, it]) if (x.error) throw x.error
      set({
        role: r, settings: st.data as OfcSettings,
        requests: (rq.data ?? []) as OfcRequest[], meetings: (mt.data ?? []) as OfcMeeting[], items: (it.data ?? []) as OfcItem[],
        missions: mi.error ? [] : (mi.data ?? []) as MissionLite[], people: pp.error ? [] : (pp.data ?? []) as Person[],
        // before migration 009 these two are missing: the screens then simply show nothing for them
        committees: cm.error ? [] : (cm.data ?? []) as OfcCommittee[], projects: pj.error ? [] : (pj.data ?? []) as OfcProject[],
        directory: dr.error ? ((pp.data ?? []) as Person[]).map((p) => ({ user_id: p.id, name: p.full_name, job: null, org: null, phone: null }))
          : ((dr.data ?? []) as (DirUser & { user_id: string | null })[]).filter((d): d is DirUser => !!d.user_id),
        loaded: true,
      })
    } catch (e) {
      set({ error: msg(e as { message?: string }), loaded: true })
    } finally {
      set({ loading: false })
    }
  },

  refresh: async () => {
    if (!get().role) { if (get().loaded) { void get().loadMine(); void get().loadInvites() } return }
    void get().loadMine()
    const from = new Date(Date.now() - MEETING_WINDOW_DAYS * 86400000).toISOString()
    const [rq, mt, it] = await Promise.all([
      supabase.from('ofc_requests').select('*').order('received_at', { ascending: false }).limit(2000),
      supabase.from('ofc_meetings').select('*').eq('scope', 'office').gte('ends_at', from).order('starts_at').limit(5000),
      supabase.from('ofc_items').select('*').order('created_at', { ascending: false }).limit(2000),
    ])
    if (rq.error || mt.error || it.error) return
    set({ requests: (rq.data ?? []) as OfcRequest[], meetings: (mt.data ?? []) as OfcMeeting[], items: (it.data ?? []) as OfcItem[] })
    void get().loadInvites()
  },

  loadMine: async () => {
    const from = new Date(Date.now() - MEETING_WINDOW_DAYS * 86400000).toISOString()
    const { data, error } = await supabase.from('ofc_meetings').select('*').eq('scope', 'personal').gte('ends_at', from).order('starts_at').limit(2000)
    if (!error) set({ mine: (data ?? []) as OfcMeeting[] })
  },

  saveMine: async (m, invitees) => {
    const { id, code: _c, created_at: _a, updated_at: _u, created_by: _b, original_starts_at: _o1, original_ends_at: _o2, pending_change: _p, scope: _s, ...row } = m
    const q = id ? supabase.from('ofc_meetings').update(row).eq('id', id).select().single()
      : supabase.from('ofc_meetings').insert({ ...row, scope: 'personal' }).select().single()
    const { data, error } = await q
    if (error) throw new Error(msg(error))
    const saved = data as OfcMeeting
    set({ mine: (id ? get().mine.map((x) => (x.id === id ? saved : x)) : [...get().mine, saved]).sort((a, b) => a.starts_at.localeCompare(b.starts_at)) })
    if (invitees) {
      const { error: e2 } = await supabase.rpc('ofc_invites_set', { p_meetings: [saved.id], p_list: invitees })
      if (e2) throw new Error(msg(e2))
    }
    // a confirmed meeting: the bot sends the invitations (and their changes) now rather than at the server's next minute
    if (saved.status === 'confirmed') await supabase.functions.invoke('office-bot', { body: { action: 'invites' } }).catch(() => undefined)
    await get().loadInvites()
    return saved
  },

  loadInvites: async () => {
    const { data, error } = await supabase.from('ofc_invites').select('*')
      .neq('state', 'removed').order('created_at').limit(5000)
    if (!error) set({ invites: (data ?? []) as OfcInvite[] })
  },

  saveInvites: async (meetingIds, list, cards) => {
    if (!meetingIds.length) return
    const { error } = await supabase.rpc('ofc_invites_set', { p_meetings: meetingIds, p_list: list })
    if (error) throw new Error(msg(error))
    if (cards) { await get().loadInvites(); await cards(meetingIds).catch(() => undefined) }   // a card that fails leaves the text invitation
    // the bot sends right away; if it cannot be reached now, the server's next minute does
    await supabase.functions.invoke('office-bot', { body: { action: 'invites' } }).catch(() => undefined)
    await get().loadInvites()
  },

  syncSoon: () => {
    if (!get().gcal) return
    if (syncTimer) clearTimeout(syncTimer)
    syncTimer = setTimeout(() => {
      syncTimer = null
      void supabase.functions.invoke('office-gcal', { body: { action: 'sync' } })
        .then(() => get().refresh())
        // busy (the server is syncing) or offline: the server's next run carries the change
        .catch(() => undefined)
    }, 1500)
  },

  saveRequest: async (r) => {
    const { id, code: _c, created_at: _a, updated_at: _u, created_by: _b, ...row } = r
    const q = id ? supabase.from('ofc_requests').update(row).eq('id', id).select().single() : supabase.from('ofc_requests').insert(row).select().single()
    const { data, error } = await q
    if (error) throw new Error(msg(error))
    const saved = data as OfcRequest
    set({ requests: id ? get().requests.map((x) => (x.id === id ? saved : x)) : [saved, ...get().requests] })
    return saved
  },

  saveMeeting: async (m) => {
    const { id, code: _c, created_at: _a, updated_at: _u, created_by: _b, original_starts_at: _o1, original_ends_at: _o2, pending_change: _p, ...row } = m
    const q = id ? supabase.from('ofc_meetings').update(row).eq('id', id).select().single() : supabase.from('ofc_meetings').insert(row).select().single()
    const { data, error } = await q
    if (error) throw new Error(msg(error))
    const saved = data as OfcMeeting
    set({ meetings: id ? get().meetings.map((x) => (x.id === id ? saved : x)) : [...get().meetings, saved].sort((a, b) => a.starts_at.localeCompare(b.starts_at)) })
    get().syncSoon()
    // a meeting just confirmed: its invitations go out now rather than at the server's next minute
    if (id && row.status === 'confirmed' && get().invites.some((v) => v.meeting_id === id && v.state !== 'sent')) {
      void supabase.functions.invoke('office-bot', { body: { action: 'invites' } }).then(() => get().loadInvites()).catch(() => undefined)
    }
    return saved
  },

  addMeetingSeries: async (m, rule) => {
    const occ = expandRecurrence(m.starts_at!, m.ends_at!, rule)
    const series_id = occ.length > 1 ? crypto.randomUUID() : null
    const { id: _i, code: _c, ...base } = m
    const rows = occ.map((o) => ({ ...base, starts_at: o.starts_at, ends_at: o.ends_at, series_id, recurrence: occ.length > 1 ? rule : null }))
    const { data, error } = await supabase.from('ofc_meetings').insert(rows).select()
    if (error) throw new Error(msg(error))
    set({ meetings: [...get().meetings, ...((data ?? []) as OfcMeeting[])].sort((a, b) => a.starts_at.localeCompare(b.starts_at)) })
    get().syncSoon()
    return (data ?? []) as OfcMeeting[]
  },

  saveCommittee: async (c) => {
    const { id, code: _c, created_at: _a, updated_at: _u, ...row } = c
    const q = id ? supabase.from('ofc_committees').update(row).eq('id', id).select().single() : supabase.from('ofc_committees').insert(row).select().single()
    const { data, error } = await q
    if (error) throw new Error(msg(error))
    const saved = data as OfcCommittee
    set({ committees: id ? get().committees.map((x) => (x.id === id ? saved : x)) : [...get().committees, saved] })
    return saved
  },

  deleteCommittee: async (id) => {
    const { data, error } = await supabase.from('ofc_committees').delete().eq('id', id).select('id')
    if (error) throw new Error(msg(error))
    if (!data?.length) throw new Error('این کارگروه جلسهٔ ثبت‌شده دارد؛ به جای حذف، آن را غیرفعال کنید')
    set({ committees: get().committees.filter((x) => x.id !== id) })
  },

  saveItem: async (i) => {
    const { id, code: _c, created_at: _a, updated_at: _u, created_by: _b, closed_at: _x, ...row } = i
    const q = id ? supabase.from('ofc_items').update(row).eq('id', id).select().single() : supabase.from('ofc_items').insert(row).select().single()
    const { data, error } = await q
    if (error) throw new Error(msg(error))
    const saved = data as OfcItem
    set({ items: id ? get().items.map((x) => (x.id === id ? saved : x)) : [saved, ...get().items] })
    return saved
  },

  confirmSeries: async (seriesId) => {
    const { data, error } = await supabase.from('ofc_meetings').update({ status: 'confirmed' }).eq('series_id', seriesId).eq('status', 'pending').select()
    if (error) throw new Error(msg(error))
    const got = new Map(((data ?? []) as OfcMeeting[]).map((m) => [m.id, m]))
    set({ meetings: get().meetings.map((m) => got.get(m.id) ?? m) })
    get().syncSoon()
    return got.size
  },

  requestToMeeting: async (requestId, startsAt, endsAt, title, location, link, confirm = true) => {
    const { data, error } = await supabase.rpc('ofc_request_to_meeting', { p_request: requestId, p_starts: startsAt, p_ends: endsAt, p_title: title ?? null, p_location: location ?? null, p_link: link ?? null, p_confirm: confirm })
    if (error) throw new Error(msg(error))
    await get().load()
    get().syncSoon()
    return data as string
  },

  proposeChange: async (meetingId, action, startsAt, endsAt, reason) => {
    const { error } = await supabase.rpc('ofc_propose_change', { p_meeting: meetingId, p_action: action, p_starts: startsAt, p_ends: endsAt, p_reason: reason })
    if (error) throw new Error(msg(error))
    const { data } = await supabase.from('ofc_meetings').select('*').eq('id', meetingId).single()
    if (data) set({ meetings: get().meetings.map((x) => (x.id === meetingId ? data as OfcMeeting : x)) })
  },

  decideChange: async (meetingId, approve, note) => {
    const { error } = await supabase.rpc('ofc_decide_change', { p_meeting: meetingId, p_approve: approve, p_note: note ?? null })
    if (error) throw new Error(msg(error))
    get().syncSoon()
    const { data } = await supabase.from('ofc_meetings').select('*').eq('id', meetingId).single()
    if (data) set({ meetings: get().meetings.map((x) => (x.id === meetingId ? data as OfcMeeting : x)) })
  },

  saveSettings: async (patch) => {
    const { updated_at: _u, ...row } = patch
    const { data, error } = await supabase.from('ofc_settings').update(row).eq('id', 1).select().single()
    if (error) throw new Error(msg(error))
    set({ settings: data as OfcSettings })
    // naming the executive or the managers changes who is who
    if ('executive_id' in patch || 'manager_ids' in patch) await get().load()
  },

  history: async (recordId) => {
    const { data, error } = await supabase.from('ofc_log').select('*').eq('record_id', recordId).order('at', { ascending: false }).limit(100)
    if (error) throw new Error(msg(error))
    return (data ?? []) as OfcLog[]
  },

  upload: async (file) => {
    const safe = file.name.replace(/[^\w.\-]+/g, '_').slice(-80)
    const path = `${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}-${safe}`
    const { error } = await supabase.storage.from('office').upload(path, file, { upsert: false })
    if (error) throw new Error(msg(error))
    return path
  },

  fileUrl: async (path) => {
    const { data } = await supabase.storage.from('office').createSignedUrl(path, 300)
    return data?.signedUrl ?? null
  },
}))
