import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../../../lib/supabaseClient'
import type { DesignRow, Link } from './mto'

export interface DesignRevision { id: string; part: string; rev: string; fileName: string; coversAll: boolean; status: 'draft' | 'current' | 'superseded'; createdAt: string; activatedAt: string | null }
export interface DesignLine extends DesignRow { revisionId: string; rowNo: number; sig: string; state: 'open' | 'linked' | 'outside'; how: 'auto' | 'memory' | 'manual' | null; area: string; isometricNo: string; pidNumber: string; front: string; links: Link[] }
export const REV_STATUS_FA: Record<DesignRevision['status'], string> = { draft: 'پیش‌نویس', current: 'جاری', superseded: 'جایگزین‌شده' }
export const partLabel = (part: string) => part || 'کل طراحی'
type R = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
const LINE = 'id, revision_id, row_no, sig, state, how, material_code, description, size, rating, spec, unit, qty, facility, area, pipeline_no, isometric_no, pid_number, tag_number, front, usage_location'
const lineOf = (l: R): DesignLine => {
  const links: Link[] = (l.mtl_design_links ?? []).map((k: R) => ({ materialId: k.material_id, qty: Number(k.qty), factor: Number(k.factor) }))
  return { id: l.id, revisionId: l.revision_id, rowNo: l.row_no, sig: l.sig, state: l.state === 'linked' && !links.length ? 'open' : l.state, how: l.how, materialCode: l.material_code, description: l.description, size: l.size, rating: l.rating, spec: l.spec, unit: l.unit, qty: Number(l.qty), facility: l.facility, area: l.area, pipelineNo: l.pipeline_no, isometricNo: l.isometric_no, pidNumber: l.pid_number, tagNumber: l.tag_number, front: l.front, usageLocation: l.usage_location, links }
}
export const designPlace = (l: Pick<DesignLine, 'facility' | 'area' | 'front' | 'pipelineNo' | 'tagNumber' | 'usageLocation'>) => [l.facility, l.area, l.front, l.pipelineNo, l.tagNumber, l.usageLocation].filter(Boolean).join(' · ')

export async function fetchRevisions(projectId: string): Promise<DesignRevision[]> {
  const { data, error } = await supabase.from('mtl_design_revisions').select('id, part, rev, file_name, covers_all, status, created_at, activated_at').eq('master_project_id', projectId).order('created_at', { ascending: false })
  if (error) throw error
  return ((data ?? []) as R[]).map((r) => ({ id: r.id, part: r.part, rev: r.rev, fileName: r.file_name, coversAll: r.covers_all, status: r.status, createdAt: r.created_at, activatedAt: r.activated_at }))
}
export async function fetchLines(revisionIds: string[]): Promise<DesignLine[]> {
  if (!revisionIds.length) return []
  const { data, error } = await supabase.from('mtl_design_lines').select(`${LINE}, mtl_design_links(material_id, qty, factor)`).in('revision_id', revisionIds).order('row_no')
  if (error) throw error
  return ((data ?? []) as R[]).map(lineOf)
}

export interface DesignUse { line: DesignLine; rev: string; /** in the unit of the item */ qty: number }
/** the rows of the current design that are joined to one item */
export async function fetchUses(materialId: string): Promise<DesignUse[]> {
  const { data, error } = await supabase.from('mtl_design_links').select(`qty, factor, mtl_design_lines!inner(${LINE}, mtl_design_revisions!inner(rev, status))`).eq('material_id', materialId).eq('mtl_design_lines.mtl_design_revisions.status', 'current')
  if (error) throw error
  return ((data ?? []) as R[]).map((k) => ({ line: lineOf(k.mtl_design_lines), rev: k.mtl_design_lines.mtl_design_revisions.rev, qty: Number(k.qty) * Number(k.factor) }))
}

/** The design rows of a project: the given revision, or (null) every current one. */
export function useDesign(projectId: string, revisionId: string | null) {
  const [revisions, setRevisions] = useState<DesignRevision[]>([])
  const [lines, setLines] = useState<DesignLine[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const reload = useCallback(async () => {
    try {
      const rv = await fetchRevisions(projectId)
      const ls = await fetchLines(revisionId ? rv.filter((r) => r.id === revisionId).map((r) => r.id) : rv.filter((r) => r.status === 'current').map((r) => r.id))
      setRevisions(rv); setLines(ls); setError('')
    } catch (e) {
      const m = (e as { message?: string }).message ?? ''
      setError(/does not exist|schema cache/.test(m) ? 'جدول‌های تطبیق طراحی هنوز روی پایگاه داده نصب نشده است (supabase/material/015_design_mto_matching.sql).' : `ردیف‌های طراحی خوانده نشد: ${m}`)
    } finally { setLoading(false) }
  }, [projectId, revisionId])
  useEffect(() => { setLoading(true); void reload() }, [reload])
  return { revisions, lines, loading, error, reload }
}
