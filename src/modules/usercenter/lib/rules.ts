import { create } from 'zustand'
import { supabase } from '../../../lib/supabaseClient'

/** Which modules already follow the table of positions, project by project (usermgmt/018), and who gains or loses by turning one on. */
export const RULE_MODULES = ['risk', 'issues']
interface Rules { on: Record<string, boolean>; loaded: boolean; load: () => Promise<void> }
export const useModuleRules = create<Rules>()((set) => ({
  on: {}, loaded: false,
  load: async () => {
    const { data } = await supabase.from('um_config').select('key, value').in('key', ['module_rules', 'position_access'])
    const by = Object.fromEntries(((data ?? []) as { key: string; value: Record<string, boolean> }[]).map((r) => [r.key, r.value]))
    set({ on: by.position_access?.enforce ? by.module_rules ?? {} : {}, loaded: true })
  },
}))

export interface ImpactItem { project: string; before: string; after: string; positions: string[]; named: boolean; /** the whole module will be closed to him, not only this project */ closed?: boolean }
export interface ImpactPerson { id: string; name: string; items: ImpactItem[] }
export interface RuleImpact { on: boolean; base: boolean; people: ImpactPerson[]; compared: number }
export async function ruleImpact(module: string): Promise<RuleImpact | null> {
  const { data, error } = await supabase.rpc('um_module_rule_impact', { p_module: module })
  return error ? null : (data as RuleImpact)
}
export async function setModuleRule(module: string, on: boolean): Promise<string> {
  const { error } = await supabase.rpc('um_set_module_rule', { p_module: module, p_on: on })
  if (!error) { await useModuleRules.getState().load(); return '' }
  return error.message.includes('position_rule_off') ? 'اول قاعدهٔ سمت باید روشن باشد.' : 'انجام نشد؛ دسترسی مدیر سیستم لازم است.'
}
