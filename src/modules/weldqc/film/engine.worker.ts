import { planOf, search, type Plan } from './engine'
import type { Gray } from '../lib/detect'
/** one of the engine's hands: the first finds the weld and the scale, all of them search their pieces of the film */
type Ask = { do: 'plan'; film: Gray; pxPerMm: number | null } | { do: 'film'; film: Gray; plan: Plan } | { do: 'piece'; piece: number; eager?: number }
let g: Gray | null = null, plan: Plan | null = null
self.onmessage = (e: MessageEvent<Ask>) => {
  const m = e.data
  try {
    if (m.do === 'plan') { const p = planOf(m.film, m.pxPerMm); if (p) { g = p.g; plan = p.plan } self.postMessage({ plan: p?.plan ?? null }) }
    else if (m.do === 'film') { g = m.film; plan = m.plan; self.postMessage({ ready: true }) }
    else self.postMessage({ piece: m.piece, items: g && plan ? search(g, plan, m.piece, m.eager) : [] })
  } catch (x) { self.postMessage({ error: x instanceof Error ? x.message : 'error' }) }
}
