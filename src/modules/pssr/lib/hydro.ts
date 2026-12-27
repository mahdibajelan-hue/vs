import { supabase } from '../../../lib/supabaseClient'

/** system id → codes of its hydrotests not yet accepted. A server without the rule yet (before supabase/pssr/008) holds nothing back; any other failure is an error. */
export async function readHydro(projectId: string): Promise<Map<string, string[]>> {
  const r = await supabase.rpc('pssr_hydro', { p_project: projectId }), out = new Map<string, string[]>()
  if (r.error) { if (r.error.code === 'PGRST202' || r.error.code === '42883') return out; throw r.error }
  for (const x of (r.data ?? []) as { system_id: string; code: string; failed: boolean }[]) out.set(x.system_id, [...(out.get(x.system_id) ?? []), x.failed ? `${x.code} (مردود)` : x.code])
  return out
}
