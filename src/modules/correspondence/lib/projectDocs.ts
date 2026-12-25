import { createContext, useEffect, useState } from 'react'
import { supabase } from '../../../lib/supabaseClient'
import { deepLink, goPlace, goRow } from '../../../lib/openRecord'
import { navStorage } from '../../../lib/navMemory'
import { openWithReturn } from '../../../store/useReturnStore'
import { JALALI_MONTHS } from '../../../lib/jalali'
import { useExecutionStore } from '../../execution/store/useExecutionStore'
import { FORMS } from '../../execution/lib/formCatalog'
import { GENERAL } from './model'
import type { DocDay, ProjectDoc } from './shelves'

type Row = { kind: string; id: string; no: string | null; title: string | null; on_date: string | null; status: string | null }
const formName = (k: string) => (k === 'work' ? 'گزارش وضعیت کارگاه' : FORMS.find((f) => f.key === k)?.title ?? k)
const docOf = (r: Row): ProjectDoc => {
  const title = r.title ?? '', at = title.indexOf(' · ')
  // a site report comes with the key of its form first; a month of the supervision as «1405-07»
  const [jy, jm] = (r.no ?? '').split('-')
  if (r.kind === 'sv_month' && JALALI_MONTHS[Number(jm) - 1]) return { kind: r.kind, id: r.id, no: `${jy}/${jm}`, on: r.on_date, status: '', title: `${JALALI_MONTHS[Number(jm) - 1]} ${jy.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)])}` }
  return { kind: r.kind, id: r.id, no: r.no ?? '', on: r.on_date, status: r.status ?? '', title: r.kind === 'ex_report' ? (at < 0 ? formName(title) : formName(title.slice(0, at)) + title.slice(at)) : r.kind === 'statement' && title ? `قرارداد ${title}` : title }
}
const dbId = (projectId: string) => (projectId === GENERAL ? null : projectId)

/** the documents the modules have issued for a project. A server that has no such list, or a refused reading, is a project without documents */
export function useProjectDocs(projectId: string | null): { docs: ProjectDoc[]; days: DocDay[]; ready: boolean } {
  const [x, setX] = useState<{ docs: ProjectDoc[]; days: DocDay[]; ready: boolean }>({ docs: [], days: [], ready: false })
  useEffect(() => {
    if (!projectId) { setX({ docs: [], days: [], ready: true }); return }
    let on = true
    setX({ docs: [], days: [], ready: false })
    void Promise.all([supabase.rpc('cor_docs', { p_project: dbId(projectId) }), projectId === GENERAL ? { data: [] } : supabase.rpc('cor_doc_days', { p_project: projectId })]).then(([a, b]) => { if (on) setX({ docs: (Array.isArray(a.data) ? a.data as Row[] : []).map(docOf), days: Array.isArray(b.data) ? b.data as DocDay[] : [], ready: true }) })
    return () => { on = false }
  }, [projectId])
  return x
}
export async function docsOfMonth(projectId: string, kind: string, from: string, to: string): Promise<ProjectDoc[] | null> {
  const { data, error } = await supabase.rpc('cor_docs', { p_project: projectId, p_kind: kind, p_from: from, p_to: to })
  return error ? null : (data as Row[]).map(docOf)
}
/** every kind of document whose number or title holds the words; asked a moment after the last letter was typed */
export function useDocSearch(projectId: string | null, q: string): ProjectDoc[] {
  const [found, setFound] = useState<ProjectDoc[]>([])
  useEffect(() => {
    const text = q.trim()
    if (!projectId || text.length < 2) { setFound([]); return }
    let on = true
    const t = setTimeout(() => void supabase.rpc('cor_docs', { p_project: dbId(projectId), p_q: text }).then(({ data }) => { if (on) setFound((Array.isArray(data) ? data as Row[] : []).map(docOf)) }), 300)
    return () => { on = false; clearTimeout(t) }
  }, [projectId, q])
  return found
}

/** where the person was in the letters when he opened a document: he comes back to the same place, on the same row */
export interface LastPlace { p: string; shelf: string | null; pane: 'letters' | 'docs'; q: string; id: string; kind: string; on: string | null }
const LAST = 'correspondence:last'
export function lastPlace(projectId: string): LastPlace | null {
  try { const x = JSON.parse(navStorage.get(LAST) ?? 'null') as LastPlace | null; return x?.p === projectId ? x : null } catch { return null }
}
export const forgetPlace = () => navStorage.set(LAST, null)
export const BackCtx = createContext<{ keep: (d: ProjectDoc) => LastPlace | null; last: LastPlace | null }>({ keep: () => null, last: null })

/** the original, in its own module, with a way back */
export function openDoc(d: ProjectDoc, projectId: string, at: LastPlace | null): void {
  openWithReturn('بازگشت به مکاتبات', { 'correspondence:projectId': JSON.stringify(projectId), ...(at && { [LAST]: JSON.stringify(at) }) }, () => enter(d, projectId))
}
function enter(d: ProjectDoc, projectId: string): void {
  const pid = projectId === GENERAL ? null : projectId
  switch (d.kind) {
    case 'minutes': return deepLink({ module: 'office', recordId: d.id })
    case 'change': return deepLink({ module: 'change', recordId: d.id, masterProjectId: pid ?? undefined })
    case 'ex_report': useExecutionStore.getState().setFocus(d.id, 'daily'); return goPlace('execution', undefined, undefined, pid)
    // the page shows one type of report at a time: it turns to the type of this one by itself
    case 'ex_issued': goRow('execution', 'reports', 'builder', d.id, pid); return navStorage.set('execution:issued', d.id)
    case 'sv_month': return goPlace('supervision', 'report', undefined, pid)
    case 'wq_joint': goPlace('weldqc', 'joints', undefined, pid); return navStorage.set('weldqc:weld', JSON.stringify(d.id))
    case 'wq_capa': goPlace('weldqc', 'capa', undefined, pid); return navStorage.set('weldqc:capa', JSON.stringify(d.id))
    case 'bd_freeze': case 'bd_release': return goPlace('basicdesign', 'freeze', undefined, pid)
    case 'dd_freeze': case 'dd_release': return goPlace('engineering', 'freeze', undefined, pid)
    case 'bd_statement': return goRow('basicdesign', 'statements', undefined, d.id, pid)
    case 'statement': return goRow('statements', 'list', undefined, d.id, pid)
    case 'claim': return goRow('finance', 'contracts', 'claims', d.id, pid)
    case 'voucher': return goRow('material', 'stock', 'vouchers', d.id, pid)
    case 'inspection': return goRow('material', 'track', 'inspections', d.id, pid)
  }
}
