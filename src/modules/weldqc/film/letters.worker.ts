import type { Gray } from '../lib/detect'
import { planOf } from './engine'
import { WEIGHTS } from './letterWeights'
import { readLetters, type Known } from './letters'
import { unpack } from './net'
/** the lead letters, read beside the page */
self.onmessage = (e: MessageEvent<{ film: Gray; pxPerMm: number | null; known: Known[] }>) => {
  try { const { film, pxPerMm, known } = e.data, p = planOf(film, pxPerMm); if (!p) { self.postMessage({ reading: null, plan: null }); return } self.postMessage({ reading: readLetters(p.g, p.plan.bead, p.plan.ruler, p.plan.pxPerMm, unpack(WEIGHTS), known), plan: p.plan }) } catch (x) { self.postMessage({ error: x instanceof Error ? x.message : 'error' }) }
}
