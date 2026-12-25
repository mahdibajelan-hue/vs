import { useEffect, useState } from 'react'
import { supabase } from '../../../lib/supabaseClient'

/** a letter another module may name; `no` is what stands on its paper */
export interface Known { id: string; no: string; own: string; date: string | null; subject: string; party: string; dir: 'out' | 'in' }
interface Shelf { at: number; list: Known[]; write: boolean; sign: boolean }
const shelves = new Map<string, Promise<Shelf>>()
const read = async (projectId: string): Promise<Shelf> => {
  const [l, w, g] = await Promise.all([
    supabase.from('cor_letters').select('id,no,their_no,letter_date,their_date,subject,to_name,to_org,from_org,from_name,dir').eq('project_id', projectId).in('status', ['issued', 'registered']).order('created_at', { ascending: false }).limit(1000),
    supabase.rpc('cor_can', { p_project: projectId, p_what: 'write' }), supabase.rpc('cor_can', { p_project: projectId, p_what: 'sign' }),
  ])
  const list = ((l.data ?? []) as Record<string, string | null>[]).map((r): Known => ({ id: r.id!, no: (r.dir === 'in' && r.their_no) || r.no || '', own: r.no ?? '', date: (r.dir === 'in' && r.their_date) || r.letter_date, subject: r.subject ?? '', party: (r.dir === 'in' ? r.from_org || r.from_name : r.to_org || r.to_name) ?? '', dir: r.dir as Known['dir'] })).filter((x) => x.no)
  return { at: Date.now(), list, write: w.data === true, sign: g.data === true }
}
const shelf = async (projectId: string, fresh = false): Promise<Shelf> => {
  const had = shelves.get(projectId)
  if (had && !fresh && Date.now() - (await had).at < 120_000) return had
  const p = read(projectId); shelves.set(projectId, p); return p
}
const NONE: Shelf = { at: 0, list: [], write: false, sign: false }
/** the issued and registered letters of a project as far as this person may read them: empty for everybody else, and the fields stay plain fields */
export function useKnownLetters(projectId: string | null | undefined): Shelf & { reload: () => Promise<Known[]> } {
  const [x, setX] = useState(NONE)
  useEffect(() => { let on = true; setX(NONE); if (projectId) void shelf(projectId).then((r) => { if (on) setX(r) }, () => undefined); return () => { on = false } }, [projectId])
  return { ...x, reload: async () => { if (!projectId) return []; const r = await shelf(projectId, true); setX(r); return r.list } }
}
export const findLetter = (list: Known[], no: string): Known | undefined => { const t = no.trim(); return t ? list.find((l) => l.no === t || l.own === t) : undefined }
