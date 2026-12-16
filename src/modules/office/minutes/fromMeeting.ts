import type { OfcInvite, OfcMeeting } from '../store/useOfficeStore'
import type { DirPerson, Draft, MPerson, MTopic, Proj } from './useMinutesStore'

const newId = () => crypto.randomUUID()

/** names compared as people write them: Arabic/Persian letters, spaces, half-spaces and titles set aside */
const TITLES = /^(جناب|سرکار|خانم|آقای|آقا|مهندس|دکتر|مهندس‌|استاد|حاج|سید)\s+/
export function normName(s: string | null | undefined): string {
  let t = (s ?? '').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[‌‏‎]/g, ' ').replace(/\s+/g, ' ').trim()
  for (let i = 0; i < 3; i++) t = t.replace(TITLES, '')
  return t
}
/** the system user a free-text name stands for (only when exactly one user matches) */
export function matchUser(dir: DirPerson[], name: string | null | undefined): DirPerson | null {
  const n = normName(name)
  if (n.length < 3) return null
  const exact = dir.filter((p) => p.user_id && normName(p.name) === n)
  if (exact.length === 1) return exact[0]
  // a part of the name (a surname) only when it is long enough to mean someone: «علی» alone matches nobody
  const part = n.length < 5 ? [] : dir.filter((p) => p.user_id && (normName(p.name).includes(n) || n.includes(normName(p.name))) && normName(p.name).length >= 3)
  return part.length === 1 ? part[0] : null
}

const hhmm = (iso: string) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
const day = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const MTYPE_OF: Record<string, string> = { project_review: 'supervisory', contractor: 'contractual', ceo_ministry: 'management', committee: 'management', crisis: 'executive', staff: 'coordination' }

/**
 * The minutes of an office meeting, prepared from what the meeting already holds: title, day and time, place, mode,
 * chair and secretary (matched with the system's users), the invitees (users sign electronically, the others on paper),
 * the agenda (each line a topic) and the project. The secretary only adds what was said and decided.
 */
export function draftFromMeeting(mt: OfcMeeting, invites: OfcInvite[], dir: DirPerson[], projects: Proj[], me: string | null,
  blank: (minutesId: string, p: Partial<MPerson>) => MPerson): Draft {
  const id = newId()
  // the users chosen on the meeting; for an older meeting (names only) the name is matched with the users
  const byId = (id: string | null | undefined) => (id ? dir.find((p) => p.user_id === id) ?? null : null)
  const chair = byId(mt.chair_id) ?? matchUser(dir, mt.chair), sec = byId(mt.secretary_id) ?? matchUser(dir, mt.secretary)
  const people: MPerson[] = []
  const seen = new Set<string>()
  const addUser = (u: DirPerson, role: string) => {
    if (!u.user_id || seen.has(u.user_id)) return
    seen.add(u.user_id)
    people.push(blank(id, { user_id: u.user_id, name: u.name, position: u.job, org: u.org, phone: u.phone, role, sort: people.length }))
  }
  if (chair) addUser(chair, 'chair')
  const secretary = sec ?? (me ? dir.find((p) => p.user_id === me) ?? null : null)
  if (secretary) addUser(secretary, 'secretary')
  for (const v of invites.filter((x) => x.meeting_id === mt.id && x.state !== 'removed')) {
    if (v.reply === 'no') {   // declined the invitation: listed as absent with the reason
      people.push(blank(id, { user_id: v.user_id && !seen.has(v.user_id) ? v.user_id : null, name: v.name, phone: v.phone, role: v.user_id ? 'member' : 'guest', attendance: 'excused', absence_reason: 'پاسخ منفی به دعوت‌نامه', must_sign: false, sort: people.length }))
      if (v.user_id) seen.add(v.user_id)
      continue
    }
    const u = v.user_id ? dir.find((p) => p.user_id === v.user_id) : matchUser(dir, v.name)
    if (u?.user_id) addUser(u, 'member')
    else if (!people.some((p) => !p.user_id && normName(p.name) === normName(v.name))) people.push(blank(id, { name: v.name, phone: v.phone, role: 'guest', must_sign: false, sort: people.length }))
  }
  const topics: MTopic[] = (mt.agenda ?? '').split(/\n+/).map((l) => l.replace(/^[\s\d۰-۹.\-–•)]+/, '').trim()).filter((l) => l.length >= 2)
    .map((title, i) => ({ id: newId(), minutes_id: id, sort: i + 1, title: title.slice(0, 300), discussion: '', notes: '', project_id: null, attachments: [] }))
  const proj = mt.project_id && projects.some((p) => p.id === mt.project_id) ? [mt.project_id] : []
  return {
    m: {
      id, code: '', title: mt.title, mtype: (mt.priority_class && MTYPE_OF[mt.priority_class]) || 'coordination', held_on: day(mt.starts_at),
      starts_at: mt.all_day ? null : hhmm(mt.starts_at), ends_at: mt.all_day ? null : hhmm(mt.ends_at),
      location: mt.location || (mt.online_link ? 'برخط' : null), mode: mt.kind === 'online' || (mt.online_link && !mt.location) ? 'online' : 'in_person',
      chair_id: chair?.user_id ?? null, chair_name: chair ? null : mt.chair, secretary_id: secretary?.user_id ?? null, secretary_name: secretary ? null : mt.secretary,
      agenda: mt.agenda, scope: proj.length ? 'project' : 'general', office_meeting_id: mt.id,
    },
    projects: proj, people, topics, res: [],
  }
}
