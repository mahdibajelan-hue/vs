import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../../../lib/supabaseClient'
import { useSystemStore } from '../../../../store/useSystemStore'
import { openOnClick } from '../../../../lib/openOnClick'
import { explainItpError } from './errors'
import type { Dossier, DossierRow, EngLink, FileRef, Inspector, Template } from './model'

/** one call to the server; null when it refused (the reason is shown at the top of the page) */
export async function rpc<T = unknown>(fn: string, args: Record<string, unknown>, what: string): Promise<{ ok: true; data: T } | { ok: false }> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) { if (!error.message?.includes('step_up_cancelled')) useSystemStore.getState().setStorageError(`${what}: ${explainItpError(error)}`); return { ok: false } }
  useSystemStore.getState().setStorageError(null)
  return { ok: true, data: data as T }
}
/** true when it was done */
export const act = async (fn: string, args: Record<string, unknown>, what: string) => (await rpc(fn, args, what)).ok

/** a read that is repeated after each change; what is on the screen stays until the new answer comes */
function useRead<T>(fn: string, args: Record<string, unknown> | null, empty: T) {
  const [data, setData] = useState<T>(empty), [loading, setLoading] = useState(true), [error, setError] = useState('')
  const key = JSON.stringify(args), turn = useRef(0)
  const reload = useCallback(async () => {
    if (key === 'null') return
    const mine = ++turn.current
    const { data: d, error: e } = await supabase.rpc(fn, JSON.parse(key))
    if (mine !== turn.current) return
    if (e) setError(/could not find|does not exist|schema cache/i.test(e.message) ? 'این بخش هنوز روی پایگاه داده نصب نشده است (supabase/material/026_goods_dossier.sql).' : explainItpError(e))
    else { setData((d ?? empty) as T); setError('') }
    setLoading(false)
  }, [fn, key]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setLoading(true); void reload() }, [reload])
  return { data, loading, error, reload }
}
export const useDossiers = (projectId: string) => useRead<DossierRow[]>('mtl_dossier_list', { p_project: projectId }, [])
export const useDossier = (id: string | null) => useRead<Dossier | null>('mtl_dossier_get', id ? { p_id: id } : null, null)
/** what the project still lacks before its goods can be followed, and who holds each part */
/** who calls and pays the third-party inspector in this project */
export type Arranger = 'contractor' | 'consultant'
export interface TpiRule { arranger: Arranger; can: boolean; set: boolean; note?: string; by?: string; at?: string }
export const useTpiRule = (projectId: string) => useRead<TpiRule | null>('mtl_tpi_rule', { p_project: projectId }, null)
export interface Setup { tpi: Arranger; can_make: boolean; orders: number; templates: number; drafts: number; contractor: string[]; consultant: string[]; employer: string[]; manager: string[]; inspectors: number }
export const useSetup = (projectId: string) => useRead<Setup | null>('mtl_dossier_setup', { p_project: projectId }, null)
export const useTemplates = () => useRead<Template[]>('mtl_itp_templates_list', {}, [])
export const useInspectors = (projectId: string) => useRead<Inspector[]>('mtl_inspectors_list', { p_project: projectId }, [])
export const useDesk = () => useRead<Desk>('mtl_insp_desk', {}, { me: null, visits: [], goods: [] })

/** the inspector's own page: only what was given to this person */
export interface DeskVisit { id: string; dossier: string; no: string; status: 'assigned' | 'reported' | 'analysed' | 'closed'; mode: 'visit' | 'docs'; points: string[]; on: string | null; wanted_time: string; place: string; contact: string; note: string; call_note: string; files: FileRef[]; report_no: string; visited_on: string | null; report_note: string; advice: string; report_files: FileRef[]; results: import('./model').ResultRow[]; result: string | null; returned: string | null }
export interface DeskGoods { id: string; code: string; title: string; qty: number; unit: string; serial: string; heat_no: string; manufacturer: string; place: string; project_id: string; project: string | null; released: number; itp: import('./model').Itp | null; docs: { chapter: number; title: string; files: FileRef[]; link: EngLink | null }[]
  remarks: { kind: 'comment' | 'ncr'; code: string | null; point: string | null; text: string; action: string; status: 'open' | 'answered' | 'closed'; answer: string; files: FileRef[]; answer_files: FileRef[] }[]; gaps: { kind: string; label: string }[]; can_release: boolean; releases: { no: string; qty: number; status: 'issued' | 'confirmed' | 'returned'; at: string; note: string; files: FileRef[]; decide_note: string }[] }
export interface Desk { me: { name: string; agency: string; until: string | null } | null; visits: DeskVisit[]; goods: DeskGoods[] }

/** a file of the project, in the module's private bucket */
export async function uploadFile(projectId: string, file: File): Promise<string | null> {
  const path = `${projectId}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]+/g, '_').slice(-80) || 'file'}`
  const { error } = await supabase.storage.from('mtl-docs').upload(path, file, { contentType: file.type || 'application/octet-stream' })
  if (error) { useSystemStore.getState().setStorageError(`بارگذاری «${file.name}»: ${explainItpError(error)}`); return null }
  return path
}

/** the approved documents of the engineering module whose approved file is there; the newest file of each */
export async function engineeringDocs(projectId: string, q: string): Promise<EngLink[]> {
  const w = q.trim().replace(/[%,()]/g, ' ')
  let r = supabase.from('ex_eng_afd').select('id, doc_id, rev, file_path, file_name, created_at, ex_eng_docs!inner(doc_no, title, status)').eq('project_id', projectId).is('void_reason', null).eq('ex_eng_docs.status', 'approved')
  if (w) r = r.or(`doc_no.ilike.%${w}%,title.ilike.%${w}%`, { referencedTable: 'ex_eng_docs' })
  const { data, error } = await r.order('created_at', { ascending: false }).limit(60)
  if (error) { useSystemStore.getState().setStorageError(`مدارک مهندسی: ${explainItpError(error)}`); return [] }
  const out = new Map<string, EngLink>()
  for (const x of (data ?? []) as unknown as { doc_id: string; rev: string; file_path: string; file_name: string; ex_eng_docs: { doc_no: string; title: string } }[]) if (!out.has(x.doc_id)) out.set(x.doc_id, { kind: 'eng', id: x.doc_id, no: x.ex_eng_docs.doc_no, title: x.ex_eng_docs.title, rev: x.rev, path: x.file_path, name: x.file_name })
  return [...out.values()]
}
export async function openEng(link: EngLink): Promise<void> {
  const tab = openOnClick('در حال باز کردن فایل…')
  const { data, error } = await supabase.storage.from('eng-afd').createSignedUrl(link.path, 600)
  if (error || !data) { tab.cancel(); useSystemStore.getState().setStorageError('فایل مدرک مهندسی باز نشد؛ شاید به آن دسترسی ندارید.'); return }
  tab.go(data.signedUrl)
}
