import { supabase } from '../../../lib/supabaseClient'
import { allPages } from '../../../lib/pages'
import { readHydro } from './hydro'
import { projectReadiness, type SystemStatus } from './pssrCore'
import { systemsOf } from './systems'

type Row = Record<string, any>
export interface PssrSummary {
  systems: { id: string; code: string; name: string; kind: string; kmFrom: number | null; kmTo: number | null; status: SystemStatus }[]
  totals: ReturnType<typeof projectReadiness>
  openA: { system: string; title: string; due: string | null }[]
}

/** One project's PSSR picture (systems, stages, open A punches) for the radar and the lifecycle G7 page — the same rules
 * as the module (pssrCore). null when the module has no data; a part that cannot be read is an error, never «nothing open». */
export async function loadPssrSummary(masterProjectId: string): Promise<PssrSummary | null> {
  const sys = await supabase.from('pssr_systems').select('id, code, name, kind, km_from, km_to, summary').eq('master_project_id', masterProjectId).order('code')
  if (sys.error) throw sys.error
  if (!sys.data?.length) return null
  const ids = sys.data.map((r: Row) => r.id)
  const read = (table: string, cols: string) => allPages<Row>((a, b) => supabase.from(table).select(cols).in('system_id', ids).order('id').range(a, b))
  const [ch, me, pu, sg, so, pm, hydro] = await Promise.all([
    read('pssr_checks', 'id, system_id, mandatory, status, title, priority'), read('pssr_meetings', 'id, system_id'), read('pssr_punches', 'id, system_id, category, status, title, due_date'),
    allPages<Row>((a, b) => supabase.from('pssr_signers').select('id, seq, role_label, person_label, signer_email, step_rule, is_manual').eq('master_project_id', masterProjectId).order('seq').order('id').range(a, b)),
    read('pssr_signoffs', 'id, system_id, seq, person_label, decision, comment, signed_by, signed_at'), read('pssr_gasin_permits', 'id, system_id, status, checks'), readHydro(masterProjectId),
  ])
  const systems = systemsOf({ sys: sys.data as Row[], ch, me, pu, sg, so, pm, hydro })
  const openA = pu.filter((p) => p.category === 'A' && p.status !== 'verified').map((p) => ({ system: (sys.data as Row[]).find((s) => s.id === p.system_id)?.code ?? '', title: p.title, due: p.due_date }))
  return { systems, totals: projectReadiness(systems.map((s) => s.status)), openA }
}
