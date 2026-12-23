import { create } from 'zustand'
import { supabase } from '../../lib/supabaseClient'
import { explainEsign } from '../../lib/esign'
import { DEFAULT_CREDITS, type BdContract, type BdLine, type BdPreview, type BdStatement, type BdStatus, type BdTerms, type BdTotals, type Credits } from './bdCore'
import type { BdComment, BdList, BdTransmittal, LogEntry } from './bdFlow'
import { demoFileUrl, useEpcStore } from '../execution/store/useEpcStore'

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
const trOf = (r: Row): BdTransmittal => ({ id: r.id, no: n(r.no), code: r.code, subject: r.subject ?? '', note: r.note ?? '', mode: r.mode, status: r.status, issuedOn: r.issued_on, receivedOn: r.received_on, reason: r.reason ?? '', log: logOf(r.log) })
const commentOf = (r: Row): BdComment => ({ id: r.id, cycleId: r.cycle_id, parentId: r.parent_id, side: r.side, body: r.body ?? '', filePath: r.file_path, fileName: r.file_name, author: r.author, authorName: r.author_name ?? '', createdAt: r.created_at })
const why = (e: { message: string }) => (/does not exist|schema cache|could not find/i.test(e.message) ? 'جدول‌های طراحی پایه هنوز روی این سرور ساخته نشده است؛ به‌روزرسانی پایگاه داده را اجرا کنید.' : /row-level security|not_allowed/i.test(e.message) ? 'برای این کار دسترسی ندارید.' : explainEsign(e.message))

interface State {
  projectId: string | null; loaded: boolean; error: string
  contract: BdContract | null; statements: BdStatement[]
  /** revisions of the document list, latest first */
  lists: BdList[]
  transmittals: BdTransmittal[]; comments: BdComment[]
  /** the transmittal to show when its page opens (its id, 'new', or null for the list) */
  shown: string | null
  openTransmittal: (id: string | null) => void
  /** one step of the flow (a database function), then the register and this store are read again; returns the reason when refused */
  step: (fn: 'ex_bd_list_act' | 'ex_bd_transmittal_issue' | 'ex_bd_transmittal_act' | 'ex_bd_review' | 'ex_bd_review_undo' | 'ex_bd_comment_add' | 'ex_bd_comment_del', args: Record<string, unknown>) => Promise<{ error: string } | { data: unknown }>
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
}

/** the design consultant's contract and payment statements of one project */
export const useBdStore = create<State>()((set, get) => ({
  projectId: null, loaded: false, error: '', contract: null, statements: [], lists: [], transmittals: [], comments: [], shown: null, canWrite: false, canApprove: false,
  load: async (projectId) => {
    if (get().projectId !== projectId) set({ projectId, loaded: false, error: '', contract: null, statements: [], lists: [], transmittals: [], comments: [], shown: null, canWrite: false, canApprove: false })
    const [c, s, w, a, l, t, k] = await Promise.all([
      supabase.from('ex_bd_contracts').select('*').eq('project_id', projectId).maybeSingle(),
      supabase.from('ex_bd_statements').select('*').eq('project_id', projectId).neq('status', 'void').order('no', { ascending: false }),
      supabase.rpc('ex_bd_can_write', { p: projectId }), supabase.rpc('ex_bd_can_approve', { p: projectId }),
      supabase.from('ex_bd_lists').select('*').eq('project_id', projectId).order('rev', { ascending: false }),
      supabase.from('ex_bd_transmittals').select('*').eq('project_id', projectId).order('no', { ascending: false }),
      supabase.from('ex_bd_comments').select('*').eq('project_id', projectId).order('created_at'),
    ])
    if (get().projectId !== projectId) return // another project was opened meanwhile
    const e = c.error ?? s.error ?? l.error ?? t.error ?? k.error
    set({ loaded: true, error: e ? why(e) : '', contract: c.data ? contractOf(c.data) : null, statements: ((s.data ?? []) as Row[]).map(statementOf), lists: ((l.data ?? []) as Row[]).map(listOf), transmittals: ((t.data ?? []) as Row[]).map(trOf), comments: ((k.data ?? []) as Row[]).map(commentOf), canWrite: !!w.data, canApprove: !!a.data })
  },
  saveContract: async (c) => {
    const { error } = await supabase.from('ex_bd_contracts').upsert({ project_id: c.projectId, contract_no: c.contractNo, title: c.title, consultant: c.consultant, signed_on: c.signedOn || null, start_on: c.startOn || null, end_on: c.endOn || null, amount: c.amount, credits: c.credits, advance_amount: c.advanceAmount, adv_pct: c.advPct, ret_pct: c.retPct, ins_pct: c.insPct, tax_pct: c.taxPct, vat_pct: c.vatPct, locked: c.locked, note: c.note })
    if (error) return why(error)
    // the same percents everywhere the progress is shown (radar, lifecycle, dashboards)
    useEpcStore.setState((x) => ({ bdCredits: new Map(x.bdCredits).set(c.projectId, c.credits) }))
    await get().load(c.projectId); return null
  },
  openTransmittal: (id) => set({ shown: id }),
  step: async (fn, args) => {
    const { data, error } = await supabase.rpc(fn, args)
    if (error) return { error: why(error) }
    const p = get().projectId
    await Promise.all([p ? get().load(p) : null, fn.startsWith('ex_bd_comment') ? null : useEpcStore.getState().fetchAll()])
    return { data }
  },
  upload: async (projectId, file) => {
    if (file.size > 100 * 1024 * 1024) return { error: `حجم فایل «${file.name}» بیش از ۱۰۰ مگابایت است.` }
    const path = `${projectId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${file.name.replace(/[^\w.-]+/g, '_').slice(-100) || 'file'}`
    const { error } = await supabase.storage.from('bd-files').upload(path, file, { upsert: false, contentType: file.type || 'application/octet-stream' })
    return error ? { error: `بارگذاری «${file.name}»: ${error.message}` } : { path }
  },
  fileUrl: async (path) => { if (path.startsWith('demo/')) return demoFileUrl(path); const { data, error } = await supabase.storage.from('bd-files').createSignedUrl(path, 600); return error ? null : data.signedUrl },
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
}))
