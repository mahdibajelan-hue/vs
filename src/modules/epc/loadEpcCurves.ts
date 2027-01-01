import { ensureEpcStores, epcProgressOf, epcWindowOf } from './epcProgressLoader'
import { weightsFromReport, type EpcProgress } from './epcProgress'
import { curveTicks, epcCurves, type Curves } from './epcCurves'
import { loadLifecycleInputs } from '../projectMetrics/lifecycleInputs'
import { useExecutionStore } from '../execution/store/useExecutionStore'
import { useEpcStore } from '../execution/store/useEpcStore'
import { useMaterialStore } from '../material/store/useMaterialStore'
import { useMaterialControlStore } from '../material/store/useMaterialControlStore'
import { covers } from '../../lib/projectScope'
import { todayTehran } from '../../lib/today'

export interface EpcPicture { today: string; now: EpcProgress; curves: Curves }

/** enough for a smooth curve; every further date costs the whole project's progress once more */
const POINTS = 30, KEEP = 5 * 60_000
const kept = new Map<string, { at: number; picture: Promise<EpcPicture | null> }>()

/**
 * One project's E / P / C / total S-curves, read once: the same progress, window and weights as useEpcLive (the project dashboard). Only that project is
 * read, also outside a project, and the dates are counted in small portions, so whatever moves on the page keeps moving. null: no planned dates or no data.
 * Kept for five minutes, so it can be started with the question and shown with the answer.
 */
export function loadEpcCurves(projectId: string): Promise<EpcPicture | null> {
  const old = kept.get(projectId); if (old && Date.now() - old.at < KEEP) return old.picture
  const picture = read(projectId); kept.set(projectId, { at: Date.now(), picture }); picture.catch(() => { if (kept.get(projectId)?.picture === picture) kept.delete(projectId) }); return picture
}
async function read(projectId: string): Promise<EpcPicture | null> {
  const [lc] = await Promise.all([loadLifecycleInputs(projectId).catch(() => null), ensureEpcStores(projectId, { only: true })])
  // ensureEpcStores swallows a failed reading; an empty project must not be shown in its place
  if (![useExecutionStore.getState().coverage.core, useEpcStore.getState().coverage, useMaterialStore.getState().coverage, useMaterialControlStore.getState().coverage].every((c) => covers(c, projectId))) throw new Error('epc')
  const w = weightsFromReport(lc?.clientReport), today = todayTehran(), window_ = epcWindowOf(projectId); if (!window_) return null
  const known = new Map<string, EpcProgress>(), at = (d: string) => { let p = known.get(d); if (!p) known.set(d, (p = epcProgressOf(projectId, w, d))); return p }
  let began = performance.now()
  for (const d of curveTicks(window_.start < today ? window_.start : today, window_.finish > today ? window_.finish : today, today, POINTS)) { at(d); if (performance.now() - began > 16) { await new Promise((r) => window.setTimeout(r, 0)); began = performance.now() } }
  const curves = epcCurves(at, window_, today, POINTS)
  return curves && (curves.total || curves.eng || curves.proc || curves.cons) ? { today, now: at(today), curves } : null
}
