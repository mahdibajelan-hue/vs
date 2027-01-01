/** What the preparing tools read: calendar, resolutions, own missions, the contract's text and the approved amounts. The database's rules decide what a
 * person sees; the project lists are narrowed first to those the assistant may open for them. Writes nothing. */
import { supabase } from '../../../lib/supabaseClient'
import { todayTehran } from '../../../lib/today'
import { useAuthStore } from '../../../store/useAuthStore'
import type { Clause, Extra, Meeting, Resolution } from './brief'
import type { MemberDomain, SheetDomain } from './metrics'
import type { Named, Plan } from './plan'

type Answered<T> = { data: T; error: { message: string } | null }
const must = <T,>(r: Answered<T>): T => { if (r.error) throw new Error(r.error.message); return r.data }
const plus = (day: string, n: number) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10)
const clock = (iso: string) => new Date(iso).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' })
/** letters written in two ways match either */
const like = (w: string) => `%${w.replace(/[%_\\,()]/g, ' ').trim().replace(/[0-9۰-۹٠-٩یيکكهۀةاآأإوؤ]/g, '_').replace(/[\s‌]+/g, '%')}%`
const ACTIVE = ['published', 'in_progress', 'returned', 'done_pending']

/** the office knows projects by the ids of the issues module */
export async function officeIds(): Promise<{ toMaster: Map<string, string>; toOffice: Map<string, string> }> {
  const rows = must(await supabase.from('im_projects').select('id, master_ref_id').not('master_ref_id', 'is', null).limit(1000)) as { id: string; master_ref_id: string }[]
  return { toMaster: new Map(rows.map((r) => [r.id, r.master_ref_id])), toOffice: new Map(rows.map((r) => [r.master_ref_id, r.id])) }
}
type ResRow = { id: string; minutes_id: string; code: string | null; title: string; body: string | null; owner_name: string | null; due_date: string | null; status: string; project_id: string | null; updated_at: string | null; ofc_minutes: { title: string; held_on: string | null; deleted_at: string | null } | null }
export async function resolutionsOf(o: { office?: string[]; words?: string; late?: boolean; /** also those finished since this day */ done?: string; today: string }, master: Map<string, string>): Promise<Resolution[]> {
  let extra: string[] = []
  // a resolution without a project of its own belongs to the projects of its minutes
  if (o.office) extra = [...new Set((must(await supabase.from('ofc_minutes_projects').select('minutes_id').in('project_id', o.office).limit(300)) as { minutes_id: string }[]).map((r) => r.minutes_id))]
  const base = () => {
    let q = supabase.from('ofc_minutes_resolutions').select('id, minutes_id, code, title, body, owner_name, due_date, status, project_id, updated_at, ofc_minutes!inner(title, held_on, deleted_at)').is('ofc_minutes.deleted_at', null)
    q = o.done ? q.not('due_date', 'is', null).or(`status.in.(${ACTIVE.join(',')}),and(status.eq.approved,updated_at.gte.${o.done})`) : o.words ? q.in('status', [...ACTIVE, 'approved']) : q.in('status', ACTIVE)
    if (o.late) q = q.lt('due_date', o.today)
    return q.order('due_date', { ascending: true, nullsFirst: false }).limit(o.done ? 1000 : 200)
  }
  const ask = o.office ? [base().in('project_id', o.office), ...(extra.length ? [base().is('project_id', null).in('minutes_id', extra.slice(0, 100))] : [])] : [base()]
  const p = o.words ? like(o.words) : '', runs = o.words ? [...ask.map((q) => q.ilike('title', p)), ...(o.office ? [base().in('project_id', o.office)] : [base()]).map((q) => q.ilike('body', p))] : ask
  const rows = (await Promise.all(runs)).flatMap((r) => must(r as unknown as Answered<ResRow[]>) ?? [])
  return [...new Map(rows.map((r) => [r.id, r])).values()].map((r): Resolution => ({
    id: r.id, minutesId: r.minutes_id, code: r.code ?? '', text: r.title || r.body || '', owner: r.owner_name ?? '', due: r.due_date, done: r.status === 'approved', doneOn: r.status === 'approved' ? (r.updated_at ?? '').slice(0, 10) || null : null, projectId: master.get(r.project_id ?? '') ?? null,
    late: r.due_date && r.status !== 'approved' ? Math.round((Date.parse(o.today) - Date.parse(r.due_date)) / 864e5) : null, minutes: r.ofc_minutes?.title ?? '', day: r.ofc_minutes?.held_on ?? null,
  })).sort((a, b) => Number(a.done) - Number(b.done) || (b.late ?? -9e3) - (a.late ?? -9e3))
}

type MeetRow = { id: string; title: string; starts_at: string; all_day: boolean; location: string | null; participants: string | null; agenda: string | null; confidential: boolean; project_id: string | null }
export async function meetings(plan: Plan, today: string): Promise<Extra & { project?: string }> {
  const { toMaster, toOffice } = await officeIds(), at = (d: string) => `${d}T00:00:00+03:30`
  const [from, to] = plan.when === 'today' ? [today, plus(today, 1)] : plan.when === 'tomorrow' ? [plus(today, 1), plus(today, 2)] : [today, plus(today, plan.when === 'week' ? 7 : 30)]
  // for the next ones, those that ended are left out
  let q = supabase.from('ofc_meetings').select('id, title, starts_at, all_day, location, participants, agenda, confidential, project_id').in('status', ['pending', 'confirmed']).gte('starts_at', at(from)).lt('starts_at', at(to)).order('starts_at').limit(60)
  if (plan.when === 'next' || !plan.when || plan.prep) q = q.gte('ends_at', new Date().toISOString())
  if (plan.projects.length) q = q.in('project_id', plan.projects.map((p) => toOffice.get(p) ?? '00000000-0000-0000-0000-000000000000'))
  const rows = must(await q) as MeetRow[], list = rows.map((r): Meeting => ({ id: r.id, title: r.title, day: todayTehran(new Date(r.starts_at)), time: r.all_day ? '' : clock(r.starts_at), place: r.location ?? '', people: r.participants ?? '', agenda: r.agenda ?? '', confidential: r.confidential, projectId: toMaster.get(r.project_id ?? '') ?? null, waiting: [], declined: [] }))
  const re = plan.words ? new RegExp(like(plan.words).slice(1, -1).replace(/[.*+?^${}()|[\]]/g, '\\$&').replace(/_/g, '.').replace(/%/g, '.*'), 'i') : null
  const hit = re ? list.filter((m) => re.test(`${m.title} ${m.people} ${m.agenda}`)) : list, meeting = plan.prep ? hit[0] ?? list[0] ?? null : null
  if (!meeting) return { meetings: re && hit.length ? hit : list, meeting }
  const office = meeting.projectId ? toOffice.get(meeting.projectId) : undefined
  const [inv, resolutions] = await Promise.all([supabase.from('ofc_invites').select('name, reply, state').eq('meeting_id', meeting.id).neq('state', 'removed').limit(60), office ? resolutionsOf({ office: [office], today }, toMaster) : Promise.resolve([])])
  for (const i of (inv.data ?? []) as { name: string; reply: string | null }[]) (i.reply === 'no' ? meeting.declined : i.reply ? [] : meeting.waiting).push(i.name)
  return { meetings: list, meeting, resolutions, project: meeting.projectId ?? undefined }
}

async function visit(plan: Plan, today: string): Promise<Extra & { project?: string }> {
  const me = useAuthStore.getState().session?.user.id; if (!me) return { visit: null }
  let q = supabase.from('ms_missions').select('id, code, destination, start_date, end_date, master_project_id, topics_of_interest').eq('requester_id', me).gte('end_date', today).not('status', 'in', '(cancelled,rejected)').order('start_date').limit(5)
  if (plan.projects.length) q = q.in('master_project_id', plan.projects)
  const v = (must(await q) as { id: string; code: string; destination: string; start_date: string; end_date: string; master_project_id: string | null; topics_of_interest: string | null }[])[0]
  if (!v) return { visit: null, project: plan.projects[0] }
  const [items, left] = await Promise.all([supabase.from('ms_plan_items').select('title, day, start_time').eq('mission_id', v.id).order('day').order('start_time').limit(40), supabase.rpc('ms_previsit', { p_mission: v.id })]), KIND: Record<string, string> = { issue: 'مسئلهٔ باز', finding: 'مشکل جدی', station: 'ایستگاه انجام‌نشده' }
  return {
    visit: { id: v.id, code: v.code, destination: v.destination, start: v.start_date, end: v.end_date, projectId: v.master_project_id, topics: v.topics_of_interest ?? '' }, project: v.master_project_id ?? undefined,
    stations: ((items.data ?? []) as { title: string; day: string | null; start_time: string | null }[]).map((s) => ({ title: s.title, day: s.day, time: (s.start_time ?? '').slice(0, 5).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]) })),
    left: ((left.data ?? []) as Record<string, string | null>[]).map((r) => ({ title: r.title ?? '', kind: KIND[r.kind ?? ''] ?? '', severity: r.severity ?? null, mission: r.mission ?? '', date: r.date ?? '' })),
  }
}

/** rows of the contract's tables that only name the parties */
const PARTY = /کد ?ملی|شناسه ملی|شماره (ثبت|تلفن|فکس)|کد (پستی|اقتصادی)|نشانی:|مهر و امضا|نام خانوادگی/
async function contract(id: string, words: string): Promise<Extra> {
  const docs = must(await supabase.from('fin_contract_docs').select('id, title').eq('master_project_id', id).limit(60)) as { id: string; title: string }[]; if (!docs.length) return { docs: 0, clauses: [] }
  type Row = { doc_id: string; ord: number; clause_no: string; heading: string; path: string; body: string; kind: 'clause' | 'row' }
  const page = (n: number) => supabase.from('fin_contract_chunks').select('doc_id, ord, clause_no, heading, path, body, kind', n ? {} : { count: 'exact' }).in('doc_id', docs.map((d) => d.id)).order('doc_id').order('ord').range(n * 1000, n * 1000 + 999)
  const first = await page(0), rows = [...(must(first) as Row[])], more = Math.min(12, Math.ceil((first.count ?? rows.length) / 1000)) - 1
  if (more > 0) for (const r of await Promise.all(Array.from({ length: more }, (_, i) => page(i + 1)))) rows.push(...(must(r) as Row[]))
  const [{ buildIndex, search }, { articleOf }] = await Promise.all([import('../../finance/lib/contractDocs/search'), import('../../finance/lib/contractDocs/chunk')])
  const useful = rows.filter((r) => !(r.kind === 'row' && PARTY.test(r.body)) && r.body.trim().length > 12), no = /(?:^| )ماده (\d+)/.exec(words)?.[1]
  // «ماده ۱۲» is a place in the text, not a word to look for
  const there = no ? useful.filter((r) => new RegExp(`(^|› )ماده ${no}(?!\\d)`).test(r.path || r.clause_no)) : []
  const hits = there.length ? there.slice(0, 5) : search(buildIndex(useful.map((r) => ({ docId: r.doc_id, chunk: { ord: r.ord, clauseNo: r.clause_no, heading: r.heading, path: r.path, text: r.body, kind: r.kind } }))), words, 6).hits.sort((a, b) => b.score - a.score).map((h) => useful.find((r) => r.doc_id === h.docId && r.ord === h.chunk.ord)).filter((r): r is Row => !!r)
  // a title of the list of contents says less than the clause itself
  const full = hits.filter((r) => r.body.trim().length > r.heading.length + 25), use = [...new Map([...full, ...hits].map((r) => [`${r.doc_id}/${r.ord}`, r])).values()].slice(0, 5)
  return { docs: docs.length, clauses: use.map((r): Clause => ({ docId: r.doc_id, doc: docs.find((d) => d.id === r.doc_id)?.title ?? '', no: r.clause_no, article: articleOf(r.path), heading: r.heading, text: r.body, projectId: id })) }
}

async function amounts(id: string): Promise<Extra> {
  const [{ ensureEpcStores }, { executionCore }, { useExecutionStore }, { useEpcStore }, { covers }] = await Promise.all([import('../../epc/epcProgressLoader'), import('../../execution/lib/executionCore'), import('../../execution/store/useExecutionStore'), import('../../execution/store/useEpcStore'), import('../../../lib/projectScope')])
  await ensureEpcStores(id, { only: true })
  // a reading that failed must not look like a project without work
  if (!covers(useExecutionStore.getState().coverage.core, id) || !covers(useEpcStore.getState().coverage, id)) throw new Error('execution')
  const c = executionCore(useExecutionStore.getState(), useEpcStore.getState(), id), all = new Map(c.registered.rows.map((r) => [r.activity.id, r.cum]))
  const day = (ok: (r: (typeof c.reports)[number]) => boolean) => c.reports.filter((r) => ok(r) && r.reportDate <= c.today).reduce<string | null>((m, r) => (!m || r.reportDate > m ? r.reportDate : m), null)
  return { rows: c.approved.rows.map((r) => ({ title: r.activity.title, unit: r.activity.unit, base: r.base.baseQty, weight: r.base.weight, done: r.cum, entered: all.get(r.activity.id) ?? r.cum })), approvedOn: day((r) => r.status === 'approved'), enteredOn: day((r) => r.status !== 'draft') }
}

/** everything but the project's own sheets; `project` is the one whose sheets belong to the answer */
export async function prepare(plan: Plan, names: Named[], domains: MemberDomain[], open: Map<string, SheetDomain[]>, today: string): Promise<Extra & { project?: string }> {
  if ((plan.tool === 'meeting' || plan.tool === 'resolutions') && !domains.includes('office')) return { shut: 'بخش دفتر و مصوبه‌ها' }
  if (plan.tool === 'meeting') return meetings(plan, today)
  if (plan.tool === 'resolutions') { const { toMaster, toOffice } = await officeIds(); return { resolutions: await resolutionsOf({ ...(plan.projects.length ? { office: plan.projects.map((p) => toOffice.get(p) ?? '00000000-0000-0000-0000-000000000000') } : {}), words: plan.words, late: plan.late, today }, toMaster) } }
  if (plan.tool === 'visit') return visit(plan, today)
  const need: SheetDomain = plan.tool === 'contract' ? 'finance' : 'execution', what = plan.tool === 'contract' ? 'بخش مالی و قرارداد' : 'بخش اجرا'
  let may = names.filter((n) => open.get(n.id)?.includes(need)); if (!may.length || (plan.projects.length && !may.some((n) => n.id === plan.projects[0]))) return { shut: what }
  if (plan.projects.length) return { ...(plan.tool === 'contract' ? await contract(plan.projects[0], plan.words ?? '') : ['actual', 'eng', 'proc', 'cons'].includes(plan.work ?? '') ? {} : await amounts(plan.projects[0])), project: plan.projects[0] }
  if (plan.tool === 'contract') { const has = new Set((must(await supabase.from('fin_contract_docs').select('master_project_id').in('master_project_id', may.map((n) => n.id)).limit(1000)) as { master_project_id: string }[]).map((r) => r.master_project_id)); may = may.filter((n) => has.has(n.id)) }
  return { ask: may }
}
