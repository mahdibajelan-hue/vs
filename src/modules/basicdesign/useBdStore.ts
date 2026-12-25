import { explainCor, isCorError } from '../correspondence/store/useCorStore'
import { create } from 'zustand'
import { supabase } from '../../lib/supabaseClient'
import { explainEsign } from '../../lib/esign'
import { DEFAULT_CREDITS, type BdContract, type BdLine, type BdPreview, type BdStatement, type BdStatus, type BdTerms, type BdTotals, type Credits } from './bdCore'
import type { BdComment, BdList, BdPlace, BdReviewer, BdTransmittal, LogEntry } from './bdFlow'
import type { BdSigns } from './signCore'
import { NO_ROUTING, type Routing } from './routeCore'
import { NO_VALIDITY, type Validity } from './validityCore'
import type { BdLetter } from './review/letterCore'
import type { EngStream } from '../execution/epcTypes'
import { demoFileUrl, useEpcStore } from '../execution/store/useEpcStore'
import { curStream, T, W } from './words'

type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
const n = (x: unknown) => Number(x ?? 0)
const creditsOf = (x: Row | null | undefined): Credits => ({ first: n(x?.first ?? DEFAULT_CREDITS.first), later: n(x?.later ?? DEFAULT_CREDITS.later), noted: n(x?.noted ?? DEFAULT_CREDITS.noted), approved: n(x?.approved ?? DEFAULT_CREDITS.approved) })
const termsOf = (r: Row): BdTerms => ({ contractNo: r.contract_no ?? '', title: r.title ?? '', consultant: r.consultant ?? '', amount: n(r.amount), credits: creditsOf(r.credits), advPct: n(r.adv_pct), retPct: n(r.ret_pct), insPct: n(r.ins_pct), taxPct: n(r.tax_pct), vatPct: n(r.vat_pct) })
const contractOf = (r: Row): BdContract => ({ ...termsOf(r), projectId: r.project_id, signedOn: r.signed_on, startOn: r.start_on, endOn: r.end_on, advanceAmount: n(r.advance_amount), locked: !!r.locked, note: r.note ?? '' })
const totalsOf = (t: Row): BdTotals => ({ cum: n(t.cum), prev: n(t.prev), this: n(t.this), advance: n(t.advance), retention: n(t.retention), insurance: n(t.insurance), tax: n(t.tax), vat: n(t.vat), payable: n(t.payable) })
const lineOf = (r: Row): BdLine => ({ docId: r.doc_id, pos: n(r.pos), docNo: r.doc_no ?? '', title: r.title ?? '', discipline: r.discipline ?? '', rev: r.rev ?? '', weight: n(r.weight), share: n(r.share), amount: n(r.amount), step: r.step, pct: n(r.pct), cumAmount: n(r.cum_amount), prevAmount: n(r.prev_amount) })
const statementOf = (r: Row): BdStatement => ({ id: r.id, projectId: r.project_id, no: n(r.no), cutoff: r.cutoff, prevCutoff: r.prev_cutoff, status: r.status, terms: termsOf(r.contract ?? {}), totals: totalsOf(r.totals ?? {}), note: r.note ?? '', rejectReason: r.reject_reason ?? '', createdAt: r.created_at, submittedAt: r.submitted_at, approvedAt: r.approved_at })
const logOf = (x: unknown): LogEntry[] => (Array.isArray(x) ? x as LogEntry[] : [])
const listOf = (r: Row): BdList => ({ id: r.id, rev: n(r.rev), status: r.status, items: ((r.items ?? []) as Row[]).map((x) => ({ docId: x.doc_id, docNo: x.doc_no ?? '', title: x.title ?? '', discipline: x.discipline ?? '', weight: n(x.weight) })), note: r.note ?? '', reason: r.reason ?? '', submittedAt: r.submitted_at, decidedAt: r.decided_at, log: logOf(r.log) })
const trOf = (r: Row): BdTransmittal => ({ id: r.id, no: n(r.no), code: r.code, subject: r.subject ?? '', note: r.note ?? '', mode: r.mode, status: r.status, issuedOn: r.issued_on, issuedBy: r.issued_by ?? null, receivedBy: r.received_by ?? null, receivedOn: r.received_on, reason: r.reason ?? '', log: logOf(r.log) })
const commentOf = (r: Row): BdComment => ({
  id: r.id, cycleId: r.cycle_id, docId: r.doc_id, parentId: r.parent_id, side: r.side, body: r.body ?? '', filePath: r.file_path, fileName: r.file_name, author: r.author, authorName: r.author_name ?? '', createdAt: r.created_at,
  no: r.no ?? null, status: r.status ?? (r.parent_id ? 'reply' : 'open'), sentAt: r.sent_at ?? null, page: r.page ?? null, shape: r.shape ?? null, geom: r.geom ?? null, quote: r.quote ?? '', topic: r.topic ?? '', discipline: r.discipline ?? '', kind: r.kind ?? 'other',
  mandatory: r.mandatory !== false, priority: r.priority ?? 'normal', lang: r.lang ?? 'fa', stdRef: r.std_ref ?? '', ownerName: r.owner_name ?? '', dueOn: r.due_on ?? null, mergedInto: r.merged_into ?? null, conflictsWith: r.conflicts_with ?? null,
  answerAct: r.answer_act ?? null, answeredAt: r.answered_at ?? null, closedAt: r.closed_at ?? null, closedByName: r.closed_by_name ?? '', waiveReason: r.waive_reason ?? '' })
const placeOf = (r: Row): BdPlace => ({ commentId: r.comment_id, cycleId: r.cycle_id, state: r.state, page: r.page ?? null, shape: r.shape ?? null, geom: r.geom ?? null, byName: r.by_name ?? '' })
const letterOf = (r: Row): BdLetter => ({ id: r.id, cycleId: r.cycle_id, docId: r.doc_id, lang: r.lang, letterNo: r.letter_no ?? '', letterDate: r.letter_date, recipient: r.recipient ?? '', subject: r.subject ?? '', body: r.body ?? '', signerName: r.signer_name ?? '', signerTitle: r.signer_title ?? '', replyBy: r.reply_by, commentIds: r.comment_ids ?? [], attachments: r.attachments ?? [], status: r.status, filePath: r.file_path, fileName: r.file_name, createdAt: r.created_at, issuedAt: r.issued_at, log: logOf(r.log) })
const signsOf = (x: unknown): BdSigns[] => (Array.isArray(x) ? x as Row[] : []).map((r) => ({ statementId: r.statement_id, code: r.code, status: r.status, sha256: r.sha256, versionId: r.version_id ?? null, version: r.version ?? 1, check: r.check ?? '', myTurn: !!r.my_turn, proxy: !!r.proxy, signers: r.signers ?? [] }))
/** what the review desk reads beside the comments */
const readDesk = (p: string) => Promise.all([supabase.from(T('ex_bd_reviewers')).select('*').eq('project_id', p).order('added_at'), supabase.from(T('ex_bd_comment_places')).select('*').eq('project_id', p), supabase.from(T('ex_bd_letters')).select('*').eq('project_id', p).order('created_at', { ascending: false })])
  .then(([v, q, l]) => ({ reviewers: ((v.data ?? []) as Row[]).map(reviewerOf), places: ((q.data ?? []) as Row[]).map(placeOf), letters: ((l.data ?? []) as Row[]).map(letterOf) }))
const reviewerOf = (r: Row): BdReviewer => ({ id: r.id, cycleId: r.cycle_id, userId: r.user_id, userName: r.user_name ?? '', discipline: r.discipline ?? '', dueOn: r.due_on, doneAt: r.done_at, note: r.note ?? '', lead: !!r.lead, advice: r.advice ?? null })
const readRouting = async (p: string): Promise<Routing> => {
  const { data } = await supabase.rpc(T('ex_bd_routing'), { p_project: p }), r = data as Row | null
  if (!r) return { ...NO_ROUTING, mayIssue: true, mayTransmit: true, mayReceive: true } // a server without 082: as before
  return { experts: (r.experts as Row[]).map((e) => ({ side: e.side, discipline: e.discipline, userId: e.user_id, name: e.name, lead: !!e.lead, ok: !!e.ok })), routes: r.routes, owners: new Map((r.owners as Row[]).map((o) => [o.doc_id, { userId: o.user_id, name: o.name }])),
    ready: new Map((r.ready as Row[]).map((y) => [y.doc_id, { docId: y.doc_id, rev: y.rev, purpose: y.purpose, filePath: y.file_path, fileName: y.file_name, nativePath: y.native_path, nativeName: y.native_name, note: y.note, byName: y.by_name, at: y.at }])), people: r.people, mayIssue: !!r.may_issue, mayTransmit: !!(r.may_transmit ?? r.may_issue), issuers: r.issuers ?? [], mayReceive: !!r.may_receive, hasSign: !!r.has_sign, myTitle: r.my_title ?? '' }
}
/** every comment of the project: the server hands out at most a thousand rows at a time */
async function readComments(projectId: string): Promise<{ data: Row[]; error: { message: string } | null }> {
  const out: Row[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from(T('ex_bd_comments')).select('*').eq('project_id', projectId).order('created_at').order('id').range(from, from + 999)
    if (error) return { data: [], error }
    out.push(...(data as Row[]))
    if ((data as Row[]).length < 1000) return { data: out, error: null }
  }
}
const why = (e: { message: string }) => (isCorError(e.message) ? explainCor(e.message) : /does not exist|schema cache|could not find/i.test(e.message) ? W('جدول‌های طراحی پایه هنوز روی این سرور ساخته نشده است؛ به‌روزرسانی پایگاه داده را اجرا کنید.') : /row-level security|not_allowed/i.test(e.message) ? 'برای این کار دسترسی ندارید.' : explainEsign(e.message))

const readBasket = (p: string): string[] => { try { const x: unknown = JSON.parse(localStorage.getItem(`${T('bd-basket')}:${p}`) ?? '[]'); return Array.isArray(x) ? x.filter((i): i is string => typeof i === 'string') : [] } catch { return [] } }

const readValidity = async (p: string): Promise<Validity> => {
  const { data } = await supabase.rpc(T('ex_bd_validity'), { p_project: p }), r = data as Row | null
  if (!r) return NO_VALIDITY
  return { sources: (r.sources as Row[]).map((s) => ({ id: s.id, title: s.title, kind: s.kind, rev: s.rev, ver: s.ver, changed: s.changed, at: s.at, byName: s.by_name })), links: (r.links as Row[]).map((l) => ({ id: l.id, docId: l.doc_id, sourceDoc: l.source_doc, sourceId: l.source_id, seq: l.seq, rev: l.rev, topic: l.topic })),
    basis: new Map((r.basis as Row[]).map((b) => [b.doc_id, { name: b.name, at: b.at, log: logOf(b.log) }])), stops: new Map((r.stops as Row[]).map((s) => [s.doc_id, { reason: s.reason, name: s.by_name, at: s.at }])), stopLog: (r.stop_log as Row[]).map((g) => ({ docId: g.doc_id, at: g.at, name: g.name, act: g.act, note: g.note })),
    revals: (r.revals as Row[]).map((x) => ({ id: x.id, docId: x.doc_id, sourceDoc: x.source_doc, sourceId: x.source_id, fromRev: x.from_rev, toRev: x.to_rev, toCycle: x.to_cycle, changed: x.changed, status: x.status, outcome: x.outcome, reason: x.reason, cause: x.cause, assessedName: x.assessed_name, assessedAt: x.assessed_at, confirmedName: x.confirmed_name, confirmedAt: x.confirmed_at, note: x.note, dueOn: x.due_on, openedAt: x.opened_at, mayConfirm: !!x.may_confirm, log: logOf(x.log) })) }
}
/** what a design freeze holds today (execution/084); nothing on a server without it */
const readFrozen = async (p: string): Promise<State['frozen']> => { const { data } = await supabase.rpc(T('ex_bd_frozen_docs'), { p_project: p }); return new Map(((data ?? []) as Row[]).map((r) => [r.doc_id, { code: r.code, signing: r.status === 'signing', cr: r.cr ?? null }])) }
const readBoth = async (p: string) => { const [routing, validity, frozen] = await Promise.all([readRouting(p), readValidity(p), readFrozen(p)]); return { routing, validity, frozen } }

interface State {
  /** the documents of the freeze certificate in force or under signature, with the change request that has opened them */
  frozen: Map<string, { code: string; signing: boolean; cr: string | null }>
  /** the register these data belong to */
  stream: EngStream
  /** the operator's own person: no contract and no statements */
  operatorOnly: boolean
  /** what each document stands on, and the cases a changed source has opened */
  validity: Validity
  /** the experts of both sides, the review matrix, and what this person may do */
  routing: Routing
  /** one step on the routing; returns the reason when refused */
  rstep: (fn: 'ex_bd_experts_save' | 'ex_bd_route_save' | 'ex_bd_owner_set' | 'ex_bd_ready_set' | 'ex_bd_basis_set' | 'ex_bd_source_save' | 'ex_bd_reval_act' | 'ex_bd_stop_set', args: Record<string, unknown>) => Promise<string | null>
  projectId: string | null; loaded: boolean; error: string
  contract: BdContract | null; statements: BdStatement[]
  /** the signatures of the statements that have been sent */
  signs: BdSigns[]
  /** revisions of the document list, latest first */
  lists: BdList[]
  transmittals: BdTransmittal[]; comments: BdComment[]
  reviewers: BdReviewer[]
  /** confirmed places of earlier comments in later revisions, and the cover letters */
  places: BdPlace[]; letters: BdLetter[]
  /** the submission open on the review desk (its PDF with the comments), and the comment to show first */
  review: { cycleId: string; commentId?: string; /** open it against the revision before */ compare?: boolean } | null
  openReview: (r: State['review']) => void
  /** one step on a comment or its review; only the comments are read again */
  cstep: (fn: 'ex_bd_comment_save' | 'ex_bd_comment_act' | 'ex_bd_reviewer_set' | 'ex_bd_route_again' | 'ex_bd_comment_place' | 'ex_bd_letter_save' | 'ex_bd_letter_act', args: Record<string, unknown>) => Promise<{ error: string } | { data: unknown }>
  /** may let a document pass over an open mandatory comment, with a written reason */
  canWaive: boolean
  /** the transmittal to show when its page opens (its id, 'new', or null for the list) */
  shown: string | null
  openTransmittal: (id: string | null) => void
  /** the documents set aside for the next transmittal (kept in this browser, per project) */
  basket: string[]
  setBasket: (ids: string[]) => void
  /** one step of the flow (a database function), then the register and this store are read again; returns the reason when refused */
  step: (fn: 'ex_bd_list_act' | 'ex_bd_transmittal_issue' | 'ex_bd_transmittal_act' | 'ex_bd_review' | 'ex_bd_review_undo' | 'ex_bd_cycle_native', args: Record<string, unknown>) => Promise<{ error: string } | { data: unknown }>
  /** a file of a transmittal or a comment; returns its path */
  upload: (projectId: string, file: File) => Promise<{ error: string } | { path: string }>
  fileUrl: (path: string) => Promise<string | null>
  /** may make and send statements / may change the contract and approve — as the database answers */
  canWrite: boolean; canApprove: boolean
  load: (projectId: string) => Promise<void>
  saveContract: (c: BdContract) => Promise<string | null>
  preview: (projectId: string, cutoff: string) => Promise<BdPreview | string>
  lines: (statementId: string) => Promise<BdLine[] | string>
  /** saves a draft and returns its id */
  save: (projectId: string, cutoff: string, note: string, id?: string) => Promise<{ id: string } | string>
  act: (id: string, status: BdStatus, reason?: string) => Promise<string | null>
  /** the viewer's own signature; the commitment and the one-time code are asked on the way (StepUpHost) */
  sign: (id: string, note: string) => Promise<{ error: string } | { result: string }>
  /** one statement's signatures with their pictures, for the paper */
  signImages: (projectId: string, id: string) => Promise<{ error: string } | { signs: BdSigns | null }>
}

const NOTHING = { data: null, error: null }
/** the design consultant's contract and payment statements of one project */
export const useBdStore = create<State>()((set, get) => ({
  stream: 'basic', routing: NO_ROUTING, validity: NO_VALIDITY, frozen: new Map(), operatorOnly: false, projectId: null, loaded: false, error: '', contract: null, statements: [], signs: [], lists: [], transmittals: [], comments: [], reviewers: [], places: [], letters: [], review: null, shown: null, basket: [], canWrite: false, canApprove: false, canWaive: false,
  load: async (projectId) => {
    const stream = curStream(), money = stream === 'basic' // the contract and the statements belong to basic design alone
    if (get().projectId !== projectId || get().stream !== stream) set({ stream, routing: NO_ROUTING, validity: NO_VALIDITY, frozen: new Map(), operatorOnly: false, projectId, loaded: false, error: '', contract: null, statements: [], signs: [], lists: [], transmittals: [], comments: [], reviewers: [], places: [], letters: [], review: null, shown: null, basket: readBasket(projectId), canWrite: false, canApprove: false, canWaive: false })
    const [c, s, w, a, l, t, k, v, z, g, both, op] = await Promise.all([
      money ? supabase.from('ex_bd_contracts').select('*').eq('project_id', projectId).maybeSingle() : NOTHING,
      money ? supabase.from('ex_bd_statements').select('*').eq('project_id', projectId).neq('status', 'void').order('no', { ascending: false }) : NOTHING,
      supabase.rpc(T('ex_bd_can_write'), { p: projectId }), supabase.rpc(T('ex_bd_can_approve'), { p: projectId }),
      supabase.from(T('ex_bd_lists')).select('*').eq('project_id', projectId).order('rev', { ascending: false }),
      supabase.from(T('ex_bd_transmittals')).select('*').eq('project_id', projectId).order('no', { ascending: false }),
      readComments(projectId), readDesk(projectId), supabase.rpc(T('ex_bd_can_waive'), { p: projectId }), money ? supabase.rpc('ex_bd_statement_signs', { p_project: projectId }) : NOTHING, readBoth(projectId), supabase.rpc(T('ex_bd_operator_only'), { p: projectId }),
    ])
    if (get().projectId !== projectId || get().stream !== stream) return // another project was opened meanwhile
    const e = c.error ?? s.error ?? l.error ?? t.error ?? k.error ?? g.error
    set({ ...both, operatorOnly: op.data === true, loaded: true, error: e ? why(e) : '', contract: c.data ? contractOf(c.data) : null, statements: ((s.data ?? []) as Row[]).map(statementOf), signs: signsOf(g.data), lists: ((l.data ?? []) as Row[]).map(listOf), transmittals: ((t.data ?? []) as Row[]).map(trOf), comments: k.data.map(commentOf), ...v, canWrite: !!w.data, canApprove: !!a.data, canWaive: !!z.data })
  },
  saveContract: async (c) => {
    const { error } = await supabase.from('ex_bd_contracts').upsert({ project_id: c.projectId, contract_no: c.contractNo, title: c.title, consultant: c.consultant, signed_on: c.signedOn || null, start_on: c.startOn || null, end_on: c.endOn || null, amount: c.amount, credits: c.credits, advance_amount: c.advanceAmount, adv_pct: c.advPct, ret_pct: c.retPct, ins_pct: c.insPct, tax_pct: c.taxPct, vat_pct: c.vatPct, locked: c.locked, note: c.note })
    if (error) return why(error)
    // the same percents everywhere the progress is shown (radar, lifecycle, dashboards)
    useEpcStore.setState((x) => ({ bdCredits: new Map(x.bdCredits).set(c.projectId, c.credits) }))
    await get().load(c.projectId); return null
  },
  openTransmittal: (id) => set({ shown: id }),
  setBasket: (ids) => { set({ basket: ids }); try { localStorage.setItem(`${T('bd-basket')}:${get().projectId}`, JSON.stringify(ids)) } catch { /* kept for this visit only */ } },
  openReview: (review) => set({ review }),
  cstep: async (fn, args) => {
    const stream = curStream()
    const { data, error } = await supabase.rpc(T(fn), args)
    if (error) return { error: why(error) }
    const p = get().projectId
    if (p && get().stream === stream) {
      const [k, v] = await Promise.all([readComments(p), readDesk(p)])
      if (get().projectId === p && get().stream === stream && !k.error) set({ comments: k.data.map(commentOf), ...v })
    }
    return { data }
  },
  rstep: async (fn, args) => {
    const stream = curStream()
    const { error } = await supabase.rpc(T(fn), args)
    if (error) return why(error)
    const p = get().projectId, both = p ? await readBoth(p) : null
    if (both && get().projectId === p && get().stream === stream) set(both)
    return null
  },
  step: async (fn, args) => {
    const { data, error } = await supabase.rpc(T(fn), args)
    if (error) return { error: why(error) }
    const p = get().projectId
    await Promise.all([p ? get().load(p) : null, useEpcStore.getState().fetchAll()])
    return { data }
  },
  upload: async (projectId, file) => {
    if (file.size > 100 * 1024 * 1024) return { error: `حجم فایل «${file.name}» بیش از ۱۰۰ مگابایت است.` }
    const path = `${projectId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${file.name.replace(/[^\w.-]+/g, '_').slice(-100) || 'file'}`
    const { error } = await supabase.storage.from('bd-files').upload(path, file, { upsert: false, contentType: file.type || 'application/octet-stream' })
    return error ? { error: `بارگذاری «${file.name}»: ${error.message}` } : { path }
  },
  fileUrl: async (path) => { if (path.startsWith('demo/')) return demoFileUrl(path); const { data, error } = await supabase.storage.from('bd-files').createSignedUrl(path, 14400); return error ? null : data.signedUrl },
  preview: async (projectId, cutoff) => {
    const { data, error } = await supabase.rpc('ex_bd_preview', { p_project: projectId, p_cutoff: cutoff })
    if (error) return why(error)
    const r = data as Row
    return { cutoff: r.cutoff, prevCutoff: r.prev_cutoff, prevNo: r.prev_no, terms: termsOf(r.contract), totals: totalsOf(r.totals), lines: (r.lines as Row[]).map(lineOf) }
  },
  lines: async (statementId) => {
    const { data, error } = await supabase.from('ex_bd_statement_lines').select('*').eq('statement_id', statementId).order('pos')
    return error ? why(error) : ((data ?? []) as Row[]).map(lineOf)
  },
  save: async (projectId, cutoff, note, id) => {
    const { data, error } = await supabase.rpc('ex_bd_statement_save', { p_project: projectId, p_cutoff: cutoff, p_note: note, p_id: id ?? null })
    if (error) return why(error)
    await get().load(projectId); return { id: data as string }
  },
  act: async (id, status, reason) => {
    const { error } = await supabase.rpc('ex_bd_statement_act', { p_id: id, p_status: status, p_reason: reason ?? '' })
    if (error) return why(error)
    const p = get().projectId; if (p) await get().load(p)
    return null
  },
  sign: async (id, note) => {
    const { data, error } = await supabase.rpc('ex_bd_statement_sign', { p_id: id, p_note: note })
    if (error) return { error: /step_up_cancelled/.test(error.message) ? 'امضا انجام نشد: تعهدنامه یا کد یک‌بارمصرف کامل نشد.' : why(error) }
    const p = get().projectId; if (p) await get().load(p)
    return { result: data as string }
  },
  signImages: async (projectId, id) => {
    const { data, error } = await supabase.rpc('ex_bd_statement_signs', { p_project: projectId, p_images: id })
    return error ? { error: why(error) } : { signs: signsOf(data)[0] ?? null }
  },
}))
