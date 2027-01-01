/** Reading for own.ts: the library's search, the records of one part of the app, the promises and the person's watches. Everything is read with his own rights. */
import { supabase } from '../../../lib/supabaseClient'
import { TOPICS, type TopicId } from './asks'
import type { MemberDomain } from './metrics'
import type { Cover, Hit, Promise_, WatchRow } from './own'
import type { Plan } from './plan'
import type { Row, TopicData } from './topics'
import { officeIds, resolutionsOf } from './sources'

const back = (day: string, n: number) => new Date(Date.parse(day) - n * 864e5).toISOString().slice(0, 10)
type Q = { data: unknown; error: { message: string; code?: string } | null }
/** a part of the app that is not on this server or not open to the person has no rows; any other failure is told */
const rowsOf = (r: Q, shut?: () => void): Row[] => { if (r.error) { if (['42P01', 'PGRST205', 'PGRST200', '42501', '42703'].includes(r.error.code ?? '')) { shut?.(); return [] } throw new Error(r.error.message) } return (r.data ?? []) as Row[] }
const MAX = 1000

export async function searchLibrary(words: string, o: { projects?: string[]; kinds?: string[]; deep?: boolean }): Promise<{ hits: Hit[]; cover?: Cover | null; nolib?: boolean }> {
  const w = words.split(/\s+/).map((x) => x.replace(/\u0654/g, '')).filter((x) => x.length > 1).slice(0, 12); if (!w.length) return { hits: [] }
  const [r, c] = await Promise.all([supabase.rpc('asst_search', { p_words: w, p_projects: o.projects?.length ? o.projects : null, p_kinds: o.kinds ?? null, p_limit: 15 }), o.deep ? supabase.rpc('asst_library_look') : Promise.resolve({ data: null, error: null })])
  if (r.error) { if (r.error.code === 'PGRST202' || r.error.code === '42883') return { hits: [], nolib: true }; throw new Error(r.error.message) }
  // a single common word of a long question is no find
  return { hits: ((r.data ?? []) as Hit[]).filter((h) => h.share >= (w.length > 2 ? 0.5 : 0.34)), cover: c.data as Cover | null }
}
/** the kinds of the quick search: records only */
export const QUICK = ['issue', 'lesson', 'risk', 'change', 'letter', 'resolution', 'topic', 'report', 'doc', 'ncr', 'capa', 'parcel', 'crossing', 'order', 'shipment', 'concern', 'talk', 'finding', 'action', 'decision', 'punch']

const firm = (r: Row, f: string): Row => ({ ...r, firm: (r[f] as { name?: string; short_name?: string } | null)?.name ?? '' })
export async function topicRows(topic: TopicId, projects: string[], all: string[], today: string): Promise<TopicData> {
  const ids = projects.length ? projects : all, out: TopicData = { rows: {} }
  const ask = (table: string, cols: string, by: 'project_id' | 'master_project_id') => supabase.from(table).select(cols).in(by, ids).limit(MAX)
  const put = (o: Record<string, Row[]>) => { out.rows = o; if (Object.values(o).some((r) => r.length >= MAX)) out.cut = true; return out }
  const get = async <K extends string>(o: Record<K, PromiseLike<unknown>>) => Object.fromEntries(await Promise.all(Object.entries(o).map(async ([k, q]) => [k, rowsOf((await (q as PromiseLike<unknown>)) as Q, () => { out.shut = true })]))) as Record<K, Row[]>
  const contracts = () => ask('fin_contracts', 'id, master_project_id, title, contract_role, start_date, planned_completion_date, status, organizations!contractor_org_id(name)', 'master_project_id')
  switch (topic) {
    case 'people': return put(await get({ team: ask('master_project_team', 'project_id, person_name, position_title, phone, end_date', 'project_id').order('sort') }))
    case 'firms': { const r = await get({ contracts: contracts() }); return put({ contracts: r.contracts.map((x) => firm(x, 'organizations')) }) }
    case 'guarantees': { const r = await get({ g: supabase.from('fin_guarantees').select('number, guarantee_type, amount, currency, expiry_date, status, fin_contracts!inner(master_project_id)').in('fin_contracts.master_project_id', ids).limit(MAX) }); return put({ guarantees: r.g.map((x) => ({ ...x, master_project_id: (x.fin_contracts as Row | null)?.master_project_id })) }) }
    case 'letters': { const q = supabase.from('cor_letters').select('id, project_id, dir, no, their_no, letter_date, subject, from_name, from_org, to_name, to_org, reply_by, reply_to').eq('secret', false).in('status', ['issued', 'registered']).order('letter_date', { ascending: false }).limit(MAX); return put(await get({ letters: projects.length ? q.in('project_id', projects) : q })) }
    case 'statements': return put(await get({ statements: ask('pst_statements', 'master_project_id, no, part, period_to, status, this_amount, payable, voided_at', 'master_project_id').order('period_to', { ascending: false }) }))
    case 'land': {
      const r = await get({ parcels: ask('la_parcels', 'id, master_project_id, code, title, next_deadline, next_deadline_label', 'master_project_id'), crossings: ask('la_crossings', 'master_project_id, code, name, custodian, permit_status, next_deadline', 'master_project_id'),
        stages: supabase.from('la_stages').select('stage_key, status, la_parcels!inner(master_project_id)').in('la_parcels.master_project_id', ids).in('stage_key', ['payment', 'case_file']).eq('status', 'done').limit(MAX) })
      return put(r)
    }
    case 'daily': {
      const reports = rowsOf(await ask('ex_reports', 'id, project_id, report_no, report_date, front, station, status, notes', 'project_id').eq('form_key', 'work').in('status', ['approved', 'submitted', 'partially_approved']).lte('report_date', today).order('report_date', { ascending: false }).limit(40)), near = reports.map((r) => String(r.id)); if (!near.length) return put({ reports })
      const r = await get({ resources: supabase.from('ex_report_resources').select('report_id, kind, name, active_qty, idle_qty').in('report_id', near).limit(MAX), stoppages: supabase.from('ex_report_stoppages').select('report_id, category, hours, description').in('report_id', near).limit(100) })
      out.rows = { reports, ...r }; return out
    }
    case 'orders': { const r = await get({ orders: ask('mtl_purchase_orders', 'master_project_id, po_number, po_date, status, organizations!supplier_org_id(name)', 'master_project_id').order('po_date', { ascending: false }), shipments: ask('mtl_shipments', 'master_project_id, shipment_number, carrier, origin, destination, status, eta', 'master_project_id').order('eta') }); return put({ orders: r.orders.map((x) => firm(x, 'organizations')), shipments: r.shipments }) }
    case 'docs': {
      const page = (n: number) => supabase.from('ex_eng_docs').select('project_id, doc_no, title, discipline, status, due_date, critical').in('project_id', ids).order('id').range(n * MAX, n * MAX + MAX - 1), first = rowsOf(await page(0)), docs = [...first]
      if (first.length === MAX) for (const r of await Promise.all([1, 2, 3, 4].map(page))) docs.push(...rowsOf(r)); out.rows = { docs }; if (docs.length >= 5 * MAX) out.cut = true; return out
    }
    case 'tests': return put(await get({ sections: ask('ht_sections', 'master_project_id, code, stage, failed, failed_note, planned_date, note', 'master_project_id').order('seq'), packs: ask('ht_packs', 'master_project_id, code, title, stage, failed, failed_note, planned_date, note', 'master_project_id') }))
    case 'locals': return put(await get({ concerns: ask('sh_concerns', 'master_project_id, title, status, owner, due_date', 'master_project_id').order('due_date'), talks: ask('sh_engagements', 'master_project_id, next_action, next_due, next_owner, next_done', 'master_project_id').neq('next_action', '') }))
    case 'milestones': return put(await get({ milestones: ask('sch_milestones', 'project_id, title, contract_date', 'project_id').order('contract_date'), contracts: contracts() }))
    case 'ncr': return put(await get({ ncr: ask('ex_ncr', 'project_id, code, description, severity, status, due_date', 'project_id'), capa: ask('wq_capa', 'project_id, code, title, problem, status, owner_name', 'project_id') }))
  }
}
export const topicShut = (topic: TopicId, domains: MemberDomain[]): string | null => (domains.includes(TOPICS[topic].domain) || (topic === 'docs' && domains.includes('project')) ? null : `بخش «${TOPICS[topic].label}»`)

/** every dated undertaking of the last ninety days and every open one */
export async function promisesOf(plan: Pick<Plan, 'projects' | 'words'>, all: string[], domains: MemberDomain[], today: string): Promise<Promise_[]> {
  const ids = plan.projects.length ? plan.projects : all, since = back(today, 90), has = (d: MemberDomain) => domains.includes(d), { toMaster, toOffice } = await officeIds(), office = ids.map((p) => toOffice.get(p)).filter((x): x is string => !!x)
  const none = Promise.resolve([] as Row[]), many = async (q: PromiseLike<unknown>) => rowsOf((await q) as Q), d = (v: unknown) => (v ? String(v).slice(0, 10) : null)
  const [res, acts, tasks, talks] = await Promise.all([
    has('office') ? resolutionsOf({ ...(plan.projects.length ? { office: office.length ? office : ['00000000-0000-0000-0000-000000000000'] } : {}), done: since, today }, toMaster).catch(() => []) : Promise.resolve([]),
    has('project') ? many(supabase.from('rasta_actions').select('id, master_project_id, title, owner_id, due_date, status, closed_date').in('master_project_id', ids).neq('status', 'cancelled').not('due_date', 'is', null).limit(MAX)) : none,
    has('risk') && office.length ? many(supabase.from('im_issue_tasks').select('id, issue_id, title, accountable_id, due_date, original_due_date, status, verified_at, completion_claimed_at, im_issues!inner(project_id)').in('im_issues.project_id', office).not('due_date', 'is', null).limit(MAX)) : none,
    has('project') ? many(supabase.from('sh_engagements').select('id, master_project_id, next_action, next_owner, next_due, next_done, next_done_at').in('master_project_id', ids).neq('next_action', '').not('next_due', 'is', null).limit(MAX)) : none,
  ])
  const who = [...new Set([...acts.map((r) => r.owner_id), ...tasks.map((r) => r.accountable_id)].filter(Boolean).map(String))], names = new Map(who.length ? (await many(supabase.from('profiles').select('id, full_name').in('id', who.slice(0, 300)))).map((r) => [String(r.id), String(r.full_name ?? '')]) : [])
  const rows: Promise_[] = [
    ...res.filter((r) => r.due).map((r): Promise_ => ({ what: r.text, who: r.owner, project: r.projectId, due: r.due as string, first: null, done: r.doneOn ?? null, open: !r.done, kind: 'مصوبه', go: { module: 'office', record: r.minutesId, deep: 'office' } })),
    ...acts.map((r): Promise_ => ({ what: String(r.title), who: names.get(String(r.owner_id)) ?? '', project: String(r.master_project_id), due: d(r.due_date) as string, first: null, done: d(r.closed_date), open: r.status !== 'completed', kind: 'اقدام', go: { module: 'reporting', projectId: String(r.master_project_id), record: String(r.id) } })),
    ...tasks.filter((r) => r.status !== 'cancelled').map((r): Promise_ => ({ what: String(r.title), who: names.get(String(r.accountable_id)) ?? '', project: toMaster.get(String((r.im_issues as Row | null)?.project_id)) ?? null, due: d(r.due_date) as string, first: d(r.original_due_date), done: d(r.verified_at ?? r.completion_claimed_at), open: r.status !== 'done', kind: 'اقدام مسئله', go: { module: 'issues', record: String(r.issue_id), deep: 'issues' } })),
    ...talks.map((r): Promise_ => ({ what: String(r.next_action), who: String(r.next_owner ?? ''), project: String(r.master_project_id), due: d(r.next_due) as string, first: null, done: d(r.next_done_at), open: !r.next_done, kind: 'پیگیری ذی‌نفعان', go: { module: 'stakeholders', projectId: String(r.master_project_id) } })),
  ]
  const plain = (t: string) => t.replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[أإآ]/g, 'ا').replace(/[\u200c\s]+/g, ' '), w = plain(plan.words ?? '').split(' ').filter((x) => x.length > 1)
  return rows.filter((r) => (r.open || (r.done && r.done >= since)) && (!w.length || w.every((x) => plain(r.who).includes(x))))
}
/** the newest sent site report of each project */
export async function reportedOn(ids: string[]): Promise<Record<string, string>> {
  const r = await Promise.all(ids.slice(0, 30).map((id) => supabase.from('ex_reports').select('project_id, report_date').eq('project_id', id).eq('form_key', 'work').in('status', ['approved', 'submitted', 'partially_approved']).order('report_date', { ascending: false }).limit(1)))
  return Object.fromEntries(r.flatMap((x) => (x.data ?? []) as { project_id: string; report_date: string }[]).map((x) => [x.project_id, x.report_date.slice(0, 10)]))
}
export async function myWatches(): Promise<WatchRow[]> { const { data, error } = await supabase.from('asst_watches').select('id, project_id, metric, op, value, said, useful, useless').order('created_at').limit(40); return error ? [] : ((data ?? []) as WatchRow[]).map((w) => ({ ...w, value: Number(w.value) })) }
