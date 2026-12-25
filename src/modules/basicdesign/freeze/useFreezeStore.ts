import { explainCor, isCorError } from '../../correspondence/store/useCorStore'
import { create } from 'zustand'
import { supabase } from '../../../lib/supabaseClient'
import { explainEsign, sha256Hex } from '../../../lib/esign'
import { demoFileUrl, useEpcStore } from '../../execution/store/useEpcStore'
import { useBdStore } from '../useBdStore'
import type { Freeze, FreezeData, Gate, ImpactRow } from './freezeCore'
import type { EngStream } from '../../execution/epcTypes'
import { curStream, T } from '../words'
import { useStamps } from '../stamp/stampStore'

type Fn = 'ex_bd_pack_send' | 'ex_bd_pack_act' | 'ex_bd_pack_answer' | 'ex_bd_review_plan' | 'ex_bd_review_link' | 'ex_bd_point_save' | 'ex_bd_point_act' | 'ex_bd_freeze_open' | 'ex_bd_freeze_send' | 'ex_bd_freeze_sign' | 'ex_bd_freeze_act' | 'ex_bd_change_open' | 'ex_bd_change_release' | 'ex_bd_change_unlink' | 'ex_bd_hash_put' | 'ex_bd_release_open' | 'ex_bd_release_void'
const say = (m: string) => (isCorError(m) ? explainCor(m) : /does not exist|schema cache|could not find/i.test(m) ? 'بخش تثبیت طراحی هنوز روی این سرور ساخته نشده است؛ به‌روزرسانی پایگاه داده را اجرا کنید.' : /row-level security|not_allowed/i.test(m) ? 'برای این کار دسترسی ندارید.' : explainEsign(m))
/** what these also change in the register and the technical validity */
const wide = (fn: Fn, a: Record<string, unknown>) => fn === 'ex_bd_change_release' || (fn === 'ex_bd_point_act' && (a.p as { outcome?: string } | undefined)?.outcome === 'apply')

interface State {
  /** of which register */ stream: EngStream; projectId: string | null; data: FreezeData | null; error: string
  load: (projectId: string) => Promise<void>
  /** one step (a database function), then everything is read again */
  run: (fn: Fn, args: Record<string, unknown>) => Promise<{ error: string } | { data: unknown }>
  gates: (projectId: string, docs: string[]) => Promise<Gate[] | string>
  impact: (projectId: string, docs: string[]) => Promise<ImpactRow[] | string>
  /** the fingerprints of a certificate's files, taken by the server from the stored files; `tell` hears how many are left */
  fingerprint: (f: Freeze, tell: (left: number) => void) => Promise<string | null>
  /** reads the files again and compares them with what was signed */
  verify: (f: Freeze, tell: (done: number, total: number) => void) => Promise<{ error: string } | { total: number; bad: { no: string; kind: string; why: string }[] }>
}
async function server(body: Record<string, unknown>): Promise<{ done: number; total: number; left: number; bad: { no: string; kind: string; why: string }[] }> {
  const { data, error } = await supabase.functions.invoke('esign', { body })
  if (!error) return data
  let m = error.message; try { m = ((await (error as { context?: Response }).context?.json()) as { error?: string })?.error ?? m } catch { /* keep */ }
  throw new Error(say(m))
}

export const useFreezeStore = create<State>()((set, get) => ({
  stream: 'basic', projectId: null, data: null, error: '',
  load: async (projectId) => {
    const stream = curStream()
    if (get().projectId !== projectId || get().stream !== stream) set({ stream, projectId, data: null, error: '' })
    const { data, error } = await supabase.rpc(T('ex_bd_freeze_data'), { p_project: projectId })
    if (get().projectId !== projectId || get().stream !== stream) return
    set(error ? { error: say(error.message) } : { data: data as FreezeData, error: '' })
  },
  run: async (fn, args) => {
    const { data, error } = await supabase.rpc(T(fn), args)
    if (error) return { error: say(error.message) }
    const p = get().projectId
    if (p && (fn === 'ex_bd_pack_answer' || fn === 'ex_bd_pack_act')) void useStamps.getState().load(p) // the operator's stamp follows his answer by itself
    if (p) await Promise.all([get().load(p), ...(wide(fn, args) ? [useBdStore.getState().load(p), useEpcStore.getState().fetchAll()] : [])])
    return { data }
  },
  gates: async (p, docs) => { const { data, error } = await supabase.rpc(T('ex_bd_freeze_check'), { p_project: p, p_docs: docs }); return error ? say(error.message) : data as Gate[] },
  impact: async (p, docs) => { const { data, error } = await supabase.rpc(T('ex_bd_change_impact'), { p_project: p, p_docs: docs }); return error ? say(error.message) : data as ImpactRow[] },
  fingerprint: async (f, tell) => {
    try {
      // the sample files of the demo project are shipped with the application, not kept in the storage
      const demo = f.docs.flatMap((d) => [...(d.file && !d.file_sha256 ? [{ doc: d.doc_id, kind: 'file', path: d.file }] : []), ...(d.afd && !d.afd_sha256 ? [{ doc: d.doc_id, kind: 'afd', path: d.afd }] : [])])
      if (demo.length) {
        const known = new Map<string, string>(), out: { doc: string; kind: string; sha: string }[] = []
        for (const x of demo) { const u = demoFileUrl(x.path); if (!known.has(u)) { const r = await fetch(u); if (!r.ok) throw new Error('فایل نمونه خوانده نشد.'); known.set(u, await sha256Hex(await r.arrayBuffer())) } out.push({ doc: x.doc, kind: x.kind, sha: known.get(u)! }) }
        const { error } = await supabase.rpc(T('ex_bd_hash_put'), { p_freeze: f.id, p: out }); if (error) return say(error.message)
      }
      if (f.docs.some((d) => (d.has_file && !d.file && !d.file_sha256) || (d.has_afd && !d.afd && !d.afd_sha256))) for (;;) { const r = await server({ action: 'bd_hash', stream: curStream(), freezeId: f.id }); tell(r.left); if (!r.left) break }
      await get().load(get().projectId!); return null
    } catch (e) { return e instanceof Error ? e.message : String(e) }
  },
  verify: async (f, tell) => {
    try {
      let from = 0, bad: { no: string; kind: string; why: string }[] = []
      for (;;) { const r = await server({ action: 'bd_verify', stream: curStream(), freezeId: f.id, from, bad }); bad = r.bad; from = r.done; tell(r.done, r.total); if (!r.left) { await get().load(get().projectId!); return { total: r.total, bad } } }
    } catch (e) { return { error: e instanceof Error ? e.message : String(e) } }
  },
}))
