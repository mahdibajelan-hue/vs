/** What the tools read, with the person's own rights: the nightly sheets, a live count of one project, the inbox and a search. Writes nothing. */
import { supabase } from '../../../lib/supabaseClient'
import { todayTehran } from '../../../lib/today'
import { useMasterDataStore } from '../../masterdata/store/useMasterDataStore'
import { selectVisible, useInboxStore } from '../../inbox/store/useInboxStore'
import type { Found, Material, Page } from './answer'
import { OPENED_BY, type MemberDomain, type SheetDomain } from './metrics'
import type { Named, Plan } from './plan'
import type { SheetFacts } from './sheets'
import { SPECIAL } from './brief'
import { meetings, prepare } from './sources'
import { reportedOn, myWatches, promisesOf, QUICK, searchLibrary, topicRows, topicShut } from './records'
import { TOPICS } from './asks'

export async function projectNames(): Promise<Named[]> {
  const md = useMasterDataStore.getState(); if (!md.loaded) await md.fetchAll()
  return useMasterDataStore.getState().projects.map((p) => ({ id: p.id, name: p.officialName, short: p.shortName || null }))
}
const back = (day: string, n: number) => new Date(Date.parse(day) - n * 864e5).toISOString().slice(0, 10)
const must = <T,>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw new Error(r.error.message); return r.data }

/** which domains of which project may be read, narrowed to the member's own domains */
async function openTo(domains: MemberDomain[]): Promise<Map<string, SheetDomain[]>> {
  const rows = must(await supabase.rpc('asst_open')) as { project_id: string; domain: SheetDomain }[], m = new Map<string, SheetDomain[]>()
  for (const r of rows ?? []) if (domains.includes(OPENED_BY[r.domain])) m.set(r.project_id, [...(m.get(r.project_id) ?? []), r.domain])
  return m
}
/** the sheets of each project on its chosen day */
async function sheetsOn(days: Map<string, string>, open: Map<string, SheetDomain[]>, names: Named[]): Promise<Page[]> {
  if (!days.size) return []
  const rows = must(await supabase.from('asst_sheets').select('project_id, day, domain, facts').in('project_id', [...days.keys()]).in('day', [...new Set(days.values())])) as { project_id: string; day: string; domain: SheetDomain; facts: SheetFacts }[]
  const pages = new Map<string, Page>()
  for (const r of rows ?? []) {
    if (days.get(r.project_id) !== r.day || !open.get(r.project_id)?.includes(r.domain)) continue
    const p = pages.get(r.project_id) ?? { id: r.project_id, name: names.find((n) => n.id === r.project_id)?.name ?? r.facts.name, day: r.day, sheets: {} }
    p.sheets[r.domain] = r.facts; pages.set(r.project_id, p)
  }
  return [...pages.values()]
}
async function live(id: string, name: string, open: SheetDomain[]): Promise<Page> {
  const [{ loadSettings, loadHistory, measureProject }, { sheetsOf }] = await Promise.all([import('../../healthcenter/lib/healthLoader'), import('./sheets')])
  const [{ settings }, history] = await Promise.all([loadSettings(id), loadHistory(id)]), { result, facts } = await measureProject(id, settings, history, false)
  return { id, name, day: todayTehran(), live: true, sheets: Object.fromEntries(sheetsOf(facts, result).filter((s) => open.includes(s.domain)).map((s) => [s.domain, s.facts])) }
}

const TOLD = 10
export async function gather(plan: Plan, names: Named[], domains: MemberDomain[], fresh = false): Promise<Material> {
  const today = todayTehran(), out: Material = { today, names, pages: [] }
  if (plan.choices?.length || ['help', 'cannot', 'chat', 'draft'].includes(plan.tool)) return out
  const inbox = async () => {
    await useInboxStore.getState().refreshIfStale()
    for (let i = 0; useInboxStore.getState().loading && i < 80; i++) await new Promise((r) => setTimeout(r, 150))
    const s = useInboxStore.getState(); if (s.error || !s.loadedOnce) throw new Error(s.error ?? 'inbox')
    return selectVisible(s).map((x) => ({ title: x.title, project: x.projectName, due: x.due, urgent: x.urgent, key: x.key }))
  }
  const ids0 = names.map((n) => n.id)
  if (plan.tool === 'inbox') { out.work = await inbox(); return out }
  if (plan.tool === 'find' || plan.tool === 'unknown') {
    if (!plan.words) return out
    const [found, lib] = await Promise.all([plan.tool === 'find' && !plan.projects.length ? find(plan.words, names, domains) : Promise.resolve([]), searchLibrary(plan.words, { projects: plan.projects, kinds: plan.deep ? undefined : QUICK, deep: plan.deep })])
    return Object.assign(out, { found }, lib)
  }
  if (plan.tool === 'topic' && plan.topic) {
    const shut = topicShut(plan.topic, domains); if (shut) return { ...out, shut }
    const [topicData, lib] = await Promise.all([topicRows(plan.topic, plan.projects, ids0, today), plan.words && TOPICS[plan.topic].kinds.length ? searchLibrary(plan.words, { projects: plan.projects, kinds: TOPICS[plan.topic].kinds }) : Promise.resolve({})])
    return Object.assign(out, { topicData }, lib)
  }
  if (plan.tool === 'promises') { out.promises = await promisesOf(plan, ids0, domains, today); return out }
  // each part of the morning stands by itself: one that cannot be read must not take the others with it, but it is said
  const some = async <T,>(p: Promise<T>, what: string, lost: string[]): Promise<T | undefined> => p.catch(() => { lost.push(what); return undefined }), lost: string[] = []
  const aside = plan.tool === 'morning' ? Promise.all([some(inbox(), 'کارتابل', lost), domains.includes('office') ? some(meetings({ ...plan, when: 'today' }, today), 'تقویم', lost) : undefined, some(promisesOf(plan, ids0, domains, today), 'قول‌ها', lost), myWatches()]) : plan.tool === 'watch' ? myWatches().then((w) => [undefined, undefined, undefined, w] as const) : null
  const open = await openTo(domains), special = SPECIAL.includes(plan.tool)
  let of = plan.projects
  if (special) {
    const { project, ...extra } = await prepare(plan, names, domains, open, today); Object.assign(out, extra)
    // the sheets stand beside a meeting, a visit and a claim about a whole discipline; the rest is answered from its own records
    if (!project || extra.shut || extra.ask || plan.tool === 'contract' || plan.tool === 'resolutions') return out
    of = [project]
  }
  const ids = (of.length ? of : names.map((n) => n.id)).filter((id) => open.has(id))
  const finish = async () => { if (aside) { const [work, meet, promises, watches] = await aside, quiet = [...(watches ?? []).filter((w) => w.op === 'silent').map((w) => w.project_id), ...(plan.watch?.op === 'silent' ? [plan.projects[0] ?? null] : [])]; Object.assign(out, { work, meetings: meet?.meetings, promises, watches }); if (quiet.length && domains.includes('project')) out.reported = await reportedOn(quiet.includes(null) ? out.pages.map((p) => p.id) : quiet as string[]); if (lost.length) out.lost = lost } return out }
  if (!ids.length) return finish()
  // the light list first: which day is the newest of each project
  const pick = async (from: string, to: string, up = false) => {
    const rows = must(await supabase.from('asst_sheets').select('project_id, day').in('project_id', ids).eq('domain', 'project').gte('day', from).lte('day', to).order('day', { ascending: up }).limit(1000)) as { project_id: string; day: string }[]
    const m = new Map<string, string>(); for (const r of rows ?? []) if (!m.has(r.project_id)) m.set(r.project_id, r.day); return m
  }
  const last = await pick(back(today, TOLD), today), count = of.length === 1 && (fresh || !last.has(ids[0]) || (last.get(ids[0]) as string) < back(today, 1))
  if (count) out.pages = [await live(ids[0], names.find((n) => n.id === ids[0])?.name ?? '', open.get(ids[0]) ?? [])]
  else out.pages = await sheetsOn(last, open, names)
  if (plan.tool === 'change' || plan.tool === 'morning') {
    const target = back(today, plan.tool === 'morning' ? 2 : plan.days ?? 7), near = await pick(back(target, TOLD), target)
    if (near.size < ids.length) for (const [id, day] of await pick(target, back(today, 1), true)) if (!near.has(id)) near.set(id, day)
    out.before = await sheetsOn(near, open, names)
  }
  return finish()
}

/** letters and digits that are written in two ways match either; a space matches anything between two words */
const like = (w: string) => `%${w.replace(/[%_\\]/g, ' ').trim().replace(/[0-9۰-۹٠-٩یيکكهۀةاآأإوؤ]/g, '_').replace(/\s+/g, '%')}%`
async function find(w: string, names: Named[], domains: MemberDomain[]): Promise<Found[]> {
  const t = w.trim(); if (t.replace(/\s/g, '').length < 2) return []
  const p = like(t), row = (table: string, cols: string, by: string) => supabase.from(table).select(cols).ilike(by, p).limit(8)
  const none = Promise.resolve({ data: [] }), risk = domains.includes('risk'), money = domains.includes('finance')
  const r = await Promise.all([risk ? row('im_issues', 'id, code, title', 'title') : none, risk ? row('im_issues', 'id, code, title', 'code') : none, risk ? row('rm_risks', 'id, code, title', 'title') : none, risk ? row('rm_risks', 'id, code, title', 'code') : none,
    money ? row('chg_change_requests', 'id, cr_number, title, master_project_id', 'title') : none, money ? row('chg_change_requests', 'id, cr_number, title, master_project_id', 'cr_number') : none])
  type R = { id: string; code?: string; cr_number?: string; title: string; master_project_id?: string }
  const rows = (i: number) => [...new Map([...((r[i].data ?? []) as unknown as R[]), ...((r[i + 1].data ?? []) as unknown as R[])].map((x) => [x.id, x])).values()]
  const re = new RegExp(like(t).slice(1, -1).replace(/[.*+?^${}()|[\]]/g, '\\$&').replace(/_/g, '.').replace(/%/g, '.*'), 'i')
  return [
    ...names.filter((n) => re.test(`${n.name} ${n.short ?? ''}`)).map((n): Found => ({ kind: 'پروژه', title: n.name, go: { module: 'projectdashboard', projectId: n.id } })),
    ...rows(0).map((x): Found => ({ kind: 'مسئله', title: `${x.code ? `${x.code}: ` : ''}${x.title}`, go: { module: 'issues', record: x.id, deep: 'issues' } })),
    ...rows(2).map((x): Found => ({ kind: 'ریسک', title: `${x.code ? `${x.code}: ` : ''}${x.title}`, go: { module: 'risk', record: x.id, deep: 'risk' } })),
    ...rows(4).map((x): Found => ({ kind: 'درخواست تغییر', title: `${x.cr_number ? `${x.cr_number}: ` : ''}${x.title}`, project: names.find((n) => n.id === x.master_project_id)?.name, go: { module: 'change', record: x.id, deep: 'change', projectId: x.master_project_id } })),
  ]
}
