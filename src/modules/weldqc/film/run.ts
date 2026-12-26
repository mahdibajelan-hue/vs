import { turn } from './bead'
import { analyse, ENGINE, finish, type Found, type Plan, type Result } from './engine'
import type { Gray } from '../lib/detect'

/** the engine on several cores beside the page, so the film can be moved while it is being read */
export async function runEngine(film: Gray, o: { pxPerMm?: number | null; eager?: number; onStep?: (share: number, found: Found[]) => void; /** the weld and the scale are known, long before the finds */ onPlan?: (p: Plan) => void; /** stop there */ planOnly?: boolean } = {}): Promise<Result> {
  const alone = () => { const r = analyse(film, { pxPerMm: o.pxPerMm, eager: o.eager }); if (r.bead) o.onPlan?.({ bead: r.bead, ruler: r.ruler, pxPerMm: r.pxPerMm, scaleFrom: r.scaleFrom, pieces: [] }); return r }
  if (typeof Worker === 'undefined') return alone()
  const t0 = performance.now(), made: Worker[] = [], mk = () => { const w = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' }); made.push(w); return w }
  const ask = <T>(w: Worker, m: unknown) => new Promise<T>((res, rej) => { w.onmessage = (e: MessageEvent<T & { error?: string }>) => (e.data.error ? rej(new Error(e.data.error)) : res(e.data)); w.onerror = () => rej(new Error('worker')); w.postMessage(m) })
  try {
    const first = mk(), { plan } = await ask<{ plan: Plan | null }>(first, { do: 'plan', film, pxPerMm: o.pxPerMm ?? null })
    if (!plan) return { version: ENGINE, bead: null, ruler: null, pxPerMm: o.pxPerMm ?? 0, scaleFrom: 'given', items: [], ms: Math.round(performance.now() - t0) }
    o.onPlan?.(plan)
    if (o.planOnly) return { version: ENGINE, bead: plan.bead, ruler: plan.ruler, pxPerMm: plan.pxPerMm, scaleFrom: plan.scaleFrom, items: [], ms: Math.round(performance.now() - t0) }
    const n = plan.pieces.length, hands = Math.min(n, Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 1))), g = plan.bead.turned ? turn(film) : film, found: Found[] = []; let next = 0, done = 0
    await Promise.all(Array.from({ length: hands }, async (_, i) => { const w = i ? mk() : first; if (i) await ask(w, { do: 'film', film: g, plan }); while (next < n) { const r = await ask<{ items: Found[] }>(w, { do: 'piece', piece: next++, eager: o.eager }); found.push(...r.items); done++; o.onStep?.(done / n, o.onStep.length > 1 ? finish(found, plan.pxPerMm) : []) } }))
    return { version: ENGINE, bead: plan.bead, ruler: plan.ruler, pxPerMm: plan.pxPerMm, scaleFrom: plan.scaleFrom, items: finish(found, plan.pxPerMm), ms: Math.round(performance.now() - t0) }
  } catch (e) { if (e instanceof Error && e.message === 'worker') return alone(); throw e } finally { made.forEach((w) => w.terminate()) }
}
