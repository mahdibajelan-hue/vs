/// <reference lib="webworker" />
import { costOfLine, rasterize, route, type CostProfile, type GridSpec, type LcpResult, type ProfileKey, type SurfaceFeature } from './lcp.ts'

/** the least-cost path search off the main thread: the page stays responsive while the grid is solved */
export interface LcpJob { g: GridSpec; z: Float32Array; features: SurfaceFeature[]; noGo: number[][][][]; profiles: Partial<Record<ProfileKey, CostProfile>>; stops: [number, number][]; initial: [number, number][] | null }
export type LcpReply =
  | { type: 'progress'; text: string }
  | { type: 'done'; results: (LcpResult | { key: ProfileKey; error: string })[]; initialCost: Partial<Record<ProfileKey, number | null>>; cats: string[]; ms: number }
  | { type: 'error'; text: string }

self.onmessage = (e: MessageEvent<LcpJob>) => {
  const t0 = performance.now()
  const post = (m: LcpReply) => (self as unknown as Worker).postMessage(m)
  try {
    const j = e.data
    post({ type: 'progress', text: `ساخت شبکهٔ ${j.g.nx} × ${j.g.ny} و لایه‌ها…` })
    const r = rasterize(j.g, j.z, j.features, j.noGo)
    const results: (LcpResult | { key: ProfileKey; error: string })[] = []
    const initialCost: Partial<Record<ProfileKey, number | null>> = {}
    for (const k of Object.keys(j.profiles) as ProfileKey[]) {
      post({ type: 'progress', text: `جست‌وجوی کم‌هزینه‌ترین مسیر — ${j.profiles[k]!.label}…` })
      results.push(route(r, j.profiles[k]!, k, j.stops))
      if (j.initial) initialCost[k] = costOfLine(r, j.profiles[k]!, j.initial)
    }
    post({ type: 'done', results, initialCost, cats: r.cats, ms: Math.round(performance.now() - t0) })
  } catch (err) {
    post({ type: 'error', text: err instanceof Error ? err.message : String(err) })
  }
}
