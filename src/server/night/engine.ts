/**
 * The server's nightly record, run by the edge function «farin-night»: every project is counted with the very code of the health centre and the
 * report pages, and the day's figures are kept (ph_snapshots, asst_sheets). The function sets globalThis.__FARIN_CONFIG__ (address and key)
 * BEFORE this file is loaded; vite.night.config.ts packs it with everything it needs.
 */
import { supabase } from '../../lib/supabaseClient'
import { useMasterDataStore } from '../../modules/masterdata/store/useMasterDataStore'
import { loadHistory, loadSettings, measureProject, saveSnapshot as saveIndex } from '../../modules/healthcenter/lib/healthLoader'
import { disagreements, sheetsOf } from '../../modules/assistant/lib/sheets'

export { supabase }
export { readFiles, textOf } from './files'
export interface Night { state: 'done' | 'partial' | 'failed'; note: string | null; index: number | null; ms: number }

/** reads that did not come back: a figure without them would look like «nothing is recorded», so the night is marked partial and tried again */
const lost: string[] = []
const send = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const u = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const name = /\/rest\/v1\/([a-z0-9_/]+)/.exec(u)?.[1]
  try {
    const r = await send(input, init)
    // a table this installation does not have (404) is no loss: the pages do without it as well
    if (name && !r.ok && r.status !== 404 && r.status !== 416) lost.push(`${name} ${r.status}`)
    return r
  } catch (e) { if (name) lost.push(`${name} ×`); throw e }
}

export async function record(projectId: string, store = true): Promise<Night & { sheets?: ReturnType<typeof sheetsOf> }> {
  const t = Date.now()
  lost.length = 0
  try {
    if (!useMasterDataStore.getState().loaded) await useMasterDataStore.getState().fetchAll()
    const [{ settings }, history] = await Promise.all([loadSettings(projectId), loadHistory(projectId)])
    // counted first and kept after: a count with a missing read is not written over the day's good one
    const { result, facts, whole } = await measureProject(projectId, settings, history, false)
    const sheets = sheetsOf(facts, result), odd = disagreements(facts, result)
    const missing = [...new Set(lost)]
    if (store) {
      const rows = sheets.map((s) => ({ project_id: projectId, day: result.asOf, domain: s.domain, facts: s.facts, made_at: new Date().toISOString() }))
      const { error } = await supabase.from('asst_sheets').upsert(rows, { onConflict: 'project_id,day,domain' })
      if (error) throw new Error(`asst_sheets: ${error.message}`)
      if (whole && !missing.length) await saveIndex(result)
    }
    const note = [...missing.map((x) => `نرسید: ${x}`), ...odd.map((x) => `دو عدد: ${x}`), ...(whole ? [] : ['گزارش‌های کارگاه خوانده نشد'])].join('؛ ').slice(0, 900)
    return { state: whole && !missing.length ? 'done' : 'partial', note: note || null, index: result.index, ms: Date.now() - t, ...(store ? {} : { sheets }) }
  } catch (e) { return { state: 'failed', note: String((e as Error)?.message ?? e).slice(0, 900), index: null, ms: Date.now() - t } }
}
