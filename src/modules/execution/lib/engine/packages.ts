/**
 * Work packages: groups of price-list rows that start together, and the documents they cannot start without. One start date
 * for a package (the schedule of its rows, or a date somebody wrote); the documents are due `lead` days before it. Pure.
 */
import { addDays, daysBetween } from '../periods'
import { linkState, type Doc, type DocForecast, type DocLink } from './engineering'

export interface PackageRow { id: string; projectId: string; key: string; title: string; sort: number; lead: number; startOn: string | null; active: boolean; reviewedAt: string | null }
export interface PackageActRow { id: string; projectId: string; packageId: string | null; byHand: boolean }
export type PackageDocState = 'suggested' | 'confirmed' | 'removed'
export interface PackageDocRow { id: string; projectId: string; packageId: string; docId: string; state: PackageDocState; source: 'rule' | 'learned' | 'link' | 'hand' }

export interface PackAct { id: string; title: string; parentActivityId: string | null; plannedStart: string | null; plannedEnd: string | null; weight: number; base: number; cum: number }
/** ok = usable now; noted = approved with notes; stamp = approved, its AFC copy is not in yet; open = not there */
export type NeedState = 'ok' | 'noted' | 'stamp' | 'open'
export interface PackNeed { docId: string; state: NeedState; mark: PackageDocState; /** the day it should be ready */ due: string | null; expected: string | null; /** days it is expected after the start; null = cannot be said */ late: number | null }
export type Light = 'red' | 'amber' | 'green' | 'nodocs' | 'nodate' | 'done'
export interface PackView {
  pack: PackageRow; rows: PackAct[]; start: string | null; /** the start the schedule gives, whatever was written by hand */ planned: string | null; end: string | null
  begun: boolean; pct: number; light: Light; why: string; needs: PackNeed[]; /** what is not ready, the latest first */ open: PackNeed[]; startDelay: number | null
}

/** a surcharge or a row under another one says nothing about when the work starts */
export const isSideRow = (a: { title: string; parentActivityId: string | null }) => !!a.parentActivityId || /^\s*اضافه[\s‌]?بها/.test(a.title)
/** a document issued for information is never approved: its issue is enough */
export const needStatus = (targetIssue: string): 'issued' | 'approved' => (targetIssue.toUpperCase() === 'IFI' ? 'issued' : 'approved')
const minOf = (x: (string | null)[]) => x.reduce<string | null>((m, d) => (d && (!m || d < m) ? d : m), null)

export interface PackInput {
  packs: PackageRow[]; acts: PackageActRow[]; docs: PackageDocRow[]; act: Map<string, PackAct>; doc: Map<string, Doc>; fc: Map<string, DocForecast>
  issueOf: (docId: string) => string; noStamp: (docId: string) => boolean; today: string
}
const FA = (n: number) => n.toLocaleString('fa-IR')
export function packViews(i: PackInput): PackView[] {
  const rowsOf = new Map<string, PackAct[]>(), docsOf = new Map<string, PackageDocRow[]>()
  for (const x of i.acts) { const a = x.packageId ? i.act.get(x.id) : undefined; if (a) rowsOf.set(x.packageId!, [...(rowsOf.get(x.packageId!) ?? []), a]) }
  for (const x of i.docs) if (x.state !== 'removed') docsOf.set(x.packageId, [...(docsOf.get(x.packageId) ?? []), x])
  return i.packs.filter((p) => p.active).sort((a, b) => a.sort - b.sort || a.title.localeCompare(b.title)).map((pack): PackView => {
    const rows = rowsOf.get(pack.id) ?? [], core = rows.filter((a) => !isSideRow(a)), planned = minOf(core.map((a) => a.plannedStart)), start = pack.startOn ?? planned
    const end = core.reduce<string | null>((m, a) => (a.plannedEnd && (!m || a.plannedEnd > m) ? a.plannedEnd : m), null)
    const w = rows.reduce((s, a) => s + (a.weight || 0), 0), part = (a: PackAct) => (a.base > 0 ? Math.min(1, a.cum / a.base) : 0)
    const pct = !rows.length ? 0 : w > 0 ? rows.reduce((s, a) => s + part(a) * (a.weight || 0), 0) / w : rows.reduce((s, a) => s + part(a), 0) / rows.length
    const begun = rows.some((a) => a.cum > 0), done = core.length > 0 && core.every((a) => a.base > 0 && a.cum >= a.base - 1e-9)
    const due = start ? addDays(start, -pack.lead) : null
    const needs = (docsOf.get(pack.id) ?? []).flatMap((x): PackNeed[] => {
      const d = i.doc.get(x.docId); if (!d || d.status === 'superseded') return []
      const s = linkState({ minStatus: needStatus(i.issueOf(d.id)), allowRestricted: true } as DocLink, d), state: NeedState = s === 'restricted' ? 'noted' : s !== 'ok' ? 'open' : i.noStamp(d.id) ? 'stamp' : 'ok'
      const e = state === 'open' ? i.fc.get(d.id)?.expectedApproval ?? null : null
      return [{ docId: d.id, state, mark: x.state, due, expected: e, late: state !== 'open' ? 0 : !start ? null : e ? Math.max(0, daysBetween(start, e)) : start < i.today ? daysBetween(start, i.today) : null }]
    })
    const open = needs.filter((n) => n.state === 'open').sort((a, b) => (b.late ?? -1) - (a.late ?? -1)), soft = needs.filter((n) => n.state === 'noted' || n.state === 'stamp')
    const startDelay = open.length ? open.reduce<number | null>((m, n) => (n.late == null ? m : Math.max(m ?? 0, n.late)), null) : 0
    const base = { pack, rows, start, planned, end, begun, pct, needs, open: [...open, ...soft], startDelay }
    if (done) return { ...base, light: 'done', why: 'کار این بسته تمام شده است' }
    if (!start) return { ...base, light: 'nodate', why: 'تاریخ شروع ندارد' }
    if (!needs.length) return { ...base, light: 'nodocs', why: 'مدرکی برای آن تعیین نشده است' }
    const n = `${FA(open.length)} مدرک`
    if (open.length && begun) return { ...base, light: 'red', why: `کار شروع شده ولی ${n} آماده نیست` }
    if (open.length && start <= i.today) return { ...base, light: 'red', why: `موعد شروع رسیده و ${n} آماده نیست` }
    if (open.length && startDelay) return { ...base, light: 'red', why: `با روند فعلی، مدارک ${FA(startDelay)} روز پس از شروع می‌رسند` }
    if (open.length && due! < i.today) return { ...base, light: 'red', why: `مهلت آماده‌شدن گذشته و ${n} باقی است` }
    if (open.length) return { ...base, light: 'amber', why: `${n} باقی است و هنوز فرصت دارد` }
    if (soft.length) return { ...base, light: 'amber', why: `${FA(soft.length)} مدرک منتظر نسخهٔ نهایی یا AFC است` }
    return { ...base, light: 'green', why: 'همهٔ مدارک آماده است' }
  })
}

/**
 * What the packages ask of each row, for the readiness and delay engine: only what a person has confirmed. In a project with
 * packages a link typed for a row that stands in a package no longer counts, or a removed document would still block.
 */
export function packLinks(views: PackView[], typed: DocLink[], issueOf: (docId: string) => string): DocLink[] {
  const inPack = new Set(views.flatMap((v) => v.rows.map((a) => a.id)))
  return [...typed.filter((l) => !inPack.has(l.activityId)), ...views.filter((v) => v.light !== 'done').flatMap((v) => {
    const sure = v.needs.filter((n) => n.mark === 'confirmed')
    return v.rows.filter((a) => !isSideRow(a)).flatMap((a) => sure.map((n): DocLink => ({ id: `${v.pack.id}:${n.docId}:${a.id}`, docId: n.docId, activityId: a.id, front: '', needKind: 'start', needDate: v.pack.startOn ?? a.plannedStart, minStatus: needStatus(issueOf(n.docId)), allowRestricted: true, altActivityId: null })))
  })]
}

export interface Block { packId: string; title: string; start: string; red: boolean }
/** the documents that hold work back: not ready, confirmed by a person, for work that has begun or starts within `days`; each with the work it stops first */
export function blockers(views: PackView[], today: string, days = 21): Map<string, Block> {
  const out = new Map<string, Block>(), lim = addDays(today, days)
  for (const v of views) if (v.start && (v.begun || v.start <= lim) && v.light !== 'done') for (const n of v.open) if (n.mark === 'confirmed' && n.state !== 'noted') { const had = out.get(n.docId); if (!had || v.start < had.start) out.set(n.docId, { packId: v.pack.id, title: v.pack.title, start: v.start, red: v.light === 'red' }) }
  return out
}
