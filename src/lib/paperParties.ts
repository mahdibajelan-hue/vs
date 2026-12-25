import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabaseClient'
import { useMasterDataStore } from '../modules/masterdata/store/useMasterDataStore'
import { projectParties } from '../modules/execution/lib/projectParties'
import { epcSettings } from '../modules/execution/lib/epcSettings'
import { LOGO_INLINE } from '../modules/office/lib/letterhead'
import { PARTY_ROW_CSS, partyRow, partyRowHtml, type PaperParty } from './partyHead'

/** the logos uploaded for each project (execution settings «سربرگ و لوگوی طرف‌های پیمان»); read once, kept until they are changed */
const kept = new Map<string, Promise<unknown>>()
const load = (projectId: string) => {
  let p = kept.get(projectId)
  if (!p) {
    p = (async () => { const { data, error } = await supabase.from('ex_settings').select('parties:values_json->parties').eq('project_id', projectId).maybeSingle(); if (error) throw error; return (data as { parties?: unknown } | null)?.parties ?? null })()
    p.catch(() => kept.delete(projectId)); kept.set(projectId, p)
  }
  return p
}
/** after a logo was changed */
export const forgetParties = (projectId: string) => { kept.delete(projectId) }

const rowOf = (projectId: string, stored: unknown): PaperParty[] => {
  const { projects, organizations } = useMasterDataStore.getState()
  return partyRow(projectParties(projects.find((p) => p.id === projectId), organizations), epcSettings({ parties: stored }).parties, LOGO_INLINE)
}
/** The three parties for the head of a form they share: names from the base data, logos from the execution settings (the same as the site reports). A logo that cannot be read leaves its party's name. */
export const partiesOf = async (projectId: string): Promise<PaperParty[]> => rowOf(projectId, await load(projectId).catch(() => null))

export function usePaperParties(projectId: string): PaperParty[] {
  const projects = useMasterDataStore((s) => s.projects), orgs = useMasterDataStore((s) => s.organizations)
  const [got, setGot] = useState<{ id: string; parties: unknown } | null>(null)
  useEffect(() => { if (!projectId) return; let on = true; load(projectId).then((parties) => { if (on) setGot({ id: projectId, parties }) }).catch(() => undefined); return () => { on = false } }, [projectId])
  return useMemo(() => rowOf(projectId, got?.id === projectId ? got.parties : null), [projects, orgs, got, projectId]) // eslint-disable-line react-hooks/exhaustive-deps
}

/** fills the places `partySlot` left in a print window */
export async function fillParties(doc: Document): Promise<void> {
  const slots = [...doc.querySelectorAll<HTMLElement>('[data-parties]')]; if (!slots.length) return
  const style = doc.createElement('style'); style.textContent = PARTY_ROW_CSS; doc.head.append(style)
  await Promise.all(slots.map(async (x) => { x.innerHTML = partyRowHtml(await partiesOf(x.dataset.parties!)) }))
  await Promise.all([...doc.querySelectorAll<HTMLImageElement>('.pt img')].map((i) => i.decode().catch(() => undefined)))
}
