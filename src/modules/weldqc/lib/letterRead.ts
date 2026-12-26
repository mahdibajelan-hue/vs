import * as repo from '../repo'
import type { Gray } from './detect'
import type { Plan } from '../film/engine'
import { SIDE, type Known, type Reading, type Turned } from '../film/letters'
import { lettersOf, type Letters } from '../film/fields'

const toCell = (t: string): Float32Array => { const s = atob(t), o = new Float32Array(SIDE * SIDE); for (let i = 0; i < o.length; i++) o[i] = (s.charCodeAt(i) || 0) / 255; return o }
const cellText = (c: Float32Array) => btoa(String.fromCharCode(...Array.from(c, (v) => Math.max(0, Math.min(255, Math.round(v * 255))))))
let known: Promise<Known[]> | null = null
const knownLetters = () => (known ??= repo.loadLetterSamples().then((l) => l.map((x) => ({ ch: x.ch, cell: toCell(x.cell) }))).catch(() => []))

/** the lead letters and the weld of a film, read beside the page */
export async function readFilmLetters(film: Gray, pxPerMm: number | null): Promise<{ reading: Reading | null; plan: Plan | null }> {
  const k = await knownLetters(), w = new Worker(new URL('../film/letters.worker.ts', import.meta.url), { type: 'module' })
  try { return await new Promise((res, rej) => { w.onmessage = (e: MessageEvent<{ reading: Reading | null; plan: Plan | null; error?: string }>) => (e.data.error ? rej(new Error(e.data.error)) : res(e.data)); w.onerror = () => rej(new Error('worker')); w.postMessage({ film, pxPerMm, known: k }) }) } finally { w.terminate() }
}
/** the film the right way round again */
export function setRight(g: Gray, t: Turned): Gray {
  if (!t) return g
  const { w, h, d } = g, o = new Uint8Array(d.length); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[y * w + x] = d[(t === 'mirror' ? y : h - 1 - y) * w + (t === 'upside' ? x : w - 1 - x)]; return { w, h, d: o }
}
/** a person's corrected line teaches the reader: where the number of letters is the same, each picture gets its right name */
export async function learnLetters(pid: string, reading: Reading | null, before: Letters, after: { side: 'top' | 'bottom'; text: string }[]): Promise<void> {
  if (!reading) return; const out: { ch: string; cell: string }[] = []
  after.forEach((l, i) => { if (l.text === before.lines[i]?.text) return; const a = [...l.text.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/I/g, '1').replace(/O/g, '0')], g = reading.lines[i]?.words.flatMap((w) => w.glyphs) ?? []; if (a.length === g.length) a.forEach((ch, j) => { if (ch !== g[j].ch) out.push({ ch, cell: cellText(g[j].cell) }) }) })
  await repo.addLetterSamples(pid, out.slice(0, 40)); if (out.length) known = null
}
export { lettersOf }
