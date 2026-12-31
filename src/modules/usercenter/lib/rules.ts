import { create } from 'zustand'
import { useTruth } from './truth'
import { supabase } from '../../../lib/supabaseClient'

/** Which modules already follow the table of positions, project by project (usermgmt/018), and who gains or loses by turning one on. */
/** the modules that can follow the table; those of one group share their roles and are switched together */
export const RULE_GROUPS: string[][] = [['risk'], ['issues'], ['execution', 'scheduling', 'engineering', 'basicdesign'], ['statements'], ['change'], ['material'], ['landacq'], ['stagegate'], ['stakeholders'], ['pipelinedigitaltwin'], ['pssr'], ['testing'], ['stationpiping']]
export const RULE_MODULES = RULE_GROUPS.flat()
/** not by project: here a person works on what is his own (his missions, his estimates, the assessment or the line he is a member of), and there is no switch */
export const BY_OWN = new Set(['missions', 'reporting', 'competency', 'estimator', 'pipepulse'])
export const groupOf = (module: string) => RULE_GROUPS.find((g) => g.includes(module)) ?? [module]
interface Rules { on: Record<string, boolean>; loaded: boolean; load: () => Promise<void> }
export const useModuleRules = create<Rules>()((set) => ({
  on: {}, loaded: false,
  load: async () => {
    const { data } = await supabase.from('um_config').select('key, value').in('key', ['module_rules', 'position_access'])
    const by = Object.fromEntries(((data ?? []) as { key: string; value: Record<string, boolean> }[]).map((r) => [r.key, r.value]))
    const set_ = by.position_access?.enforce ? by.module_rules ?? {} : {}
    set({ on: Object.fromEntries(RULE_GROUPS.flatMap((g) => g.map((m) => [m, !!set_[g[0]]]))), loaded: true })
  },
}))

export interface ImpactItem { /** set when several modules are listed together */ module?: string; project: string; before: string; after: string; positions: string[]; named: boolean; /** the whole module will be closed to him, not only this project */ closed?: boolean }
export interface ImpactPerson { id: string; name: string; items: ImpactItem[] }
export interface RuleImpact { on: boolean; base: boolean; people: ImpactPerson[]; compared: number }
export async function ruleImpact(module: string): Promise<RuleImpact | null> {
  const { data, error } = await supabase.rpc('um_module_rule_impact', { p_module: module })
  return error ? null : (data as RuleImpact)
}
/** the modules of one group in one list: a person once, each change with its module */
export async function groupImpact(module: string): Promise<RuleImpact | null> {
  const group = groupOf(module), all: RuleImpact[] = []
  for (const m of group) { const r = await ruleImpact(m); if (!r) return null; all.push(r) }
  if (group.length === 1) return all[0]
  const people = new Map<string, ImpactPerson>()
  all.forEach((r, i) => r.people.forEach((p) => { const e = people.get(p.id) ?? { ...p, items: [] }; e.items.push(...p.items.map((x) => ({ ...x, module: group[i] }))); people.set(p.id, e) }))
  return { ...all[0], people: [...people.values()].sort((a, b) => a.name.localeCompare(b.name, 'fa')) }
}
export async function setModuleRule(module: string, on: boolean): Promise<string> {
  const { error } = await supabase.rpc('um_set_module_rule', { p_module: module, p_on: on })
  if (!error) { useTruth.setState({ by: {} }); await useModuleRules.getState().load(); return '' }
  return error.message.includes('position_rule_off') ? 'اول قاعدهٔ سمت باید روشن باشد.' : 'انجام نشد؛ دسترسی مدیر سیستم لازم است.'
}
