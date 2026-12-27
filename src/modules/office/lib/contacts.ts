import type { OfcInvite, OfcRequest } from '../store/useOfficeStore'

/** who can be asked to a meeting, in the groups the office thinks in */
export type ContactGroup = 'staff' | 'contractor' | 'consultant' | 'other'
export const CONTACT_GROUP: Record<ContactGroup, string> = { staff: 'همکاران', contractor: 'پیمانکار', consultant: 'مشاور', other: 'سایر' }
export interface Contact { key: string; name: string; phone: string | null; user_id: string | null; job: string | null; org: string | null; group: ContactGroup }
export interface DirLite { user_id: string | null; name: string; phone: string | null; job?: string | null; org?: string | null }

const flat = (s: string | null | undefined) => (s ?? '').replace(/[ي]/g, 'ی').replace(/[ك]/g, 'ک').replace(/[\u200c\s]+/g, ' ').trim()
/** two company names are the same company when one holds the other («پتروپارس» and «شرکت پتروپارس») */
const same = (a: string, b: string) => { const x = flat(a).replace(/^شرکت /, ''), y = flat(b).replace(/^شرکت /, ''); return x.length > 2 && y.length > 2 && (x.includes(y) || y.includes(x)) }

/** the group of a person, from the project's own parties first, then from what is written about him */
export function groupOf(c: { user_id: string | null; job?: string | null; org?: string | null; type?: string | null }, parties: { role: string; name: string }[] = []): ContactGroup {
  const party = c.org ? parties.find((p) => same(p.name, c.org!)) : undefined
  if (party) return party.role === 'مشاور' ? 'consultant' : party.role === 'پیمانکار' ? 'contractor' : 'staff'
  if (c.type === 'contractor' || c.type === 'vendor') return 'contractor'
  if (c.type === 'consultant') return 'consultant'
  if (c.type === 'staff') return 'staff'
  const t = flat(`${c.org ?? ''} ${c.job ?? ''}`)
  if (/مشاور/.test(t)) return 'consultant'
  if (/پیمانکار/.test(t)) return 'contractor'
  return c.user_id ? 'staff' : 'other'
}

/**
 * One list out of everyone the office already knows: users of the system, the bot's contacts, people who asked for a
 * visit before, and people invited before. The same person (user, else phone number) appears once.
 */
export function buildContacts(dir: DirLite[], requests: Pick<OfcRequest, 'requester_name' | 'requester_phone' | 'requester_role' | 'requester_org' | 'requester_type'>[], invites: Pick<OfcInvite, 'name' | 'phone' | 'user_id' | 'position' | 'org'>[],
  parties: { role: string; name: string }[], norm: (p: string | null | undefined) => string | null): Contact[] {
  const out = new Map<string, Contact>(), phones = new Set<string>()
  const add = (c: DirLite & { type?: string | null }) => {
    const phone = norm(c.phone), name = c.name.trim()
    if (name.length < 2 || (!c.user_id && !phone)) return
    const key = c.user_id ?? `p:${phone}`
    if (out.has(key) || (phone && phones.has(phone))) return
    if (phone) phones.add(phone)
    out.set(key, { key, name, phone, user_id: c.user_id, job: c.job || null, org: c.org || null, group: groupOf(c, parties) })
  }
  dir.filter((d) => d.user_id).forEach(add)
  requests.forEach((r) => add({ user_id: null, name: r.requester_name, phone: r.requester_phone, job: r.requester_role, org: r.requester_org, type: r.requester_type }))
  dir.filter((d) => !d.user_id).forEach(add)
  invites.filter((i) => !i.user_id).forEach((i) => add({ user_id: null, name: i.name, phone: i.phone, job: i.position, org: i.org }))
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name, 'fa'))
}
