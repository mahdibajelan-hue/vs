import * as repo from '../repo'
import { train, type Model, type Sample } from './learn'
import { judgeOf, type Judge, type Taught } from '../film/judge'

/** the learning record, read once per visit and refreshed after each new decision */
let cache: Promise<repo.AiSample[]> | null = null
export const aiSamples = (fresh = false): Promise<repo.AiSample[]> => { if (!cache || fresh) cache = repo.loadAiSamples().catch(() => []); return cache }
let taught: Promise<repo.TrainFilm[]> | null = null
/** the films taught with their paper reports; a server without that table simply has none */
export const trainFilms = (fresh = false): Promise<repo.TrainFilm[]> => { if (!taught || fresh) taught = repo.loadTrainFilms().catch(() => []); return taught }
/** everything a network can be taught with: the taught films, and what was decided at the light table */
export const taughtRows = (films: repo.TrainFilm[], rows: repo.AiSample[]): Taught[] => [...films.filter((f) => f.status === 'ready').flatMap((f) => f.samples), ...rows.filter((r) => r.feats && r.patch && r.action !== 'missed' && r.detector.startsWith('inner')).map((r) => ({ film: r.filmId, patch: r.patch!, f: r.feats!, real: r.action !== 'dismissed', code: r.action === 'dismissed' ? null : r.finalCode, shown: true }))]
let judge: Promise<Judge | null> | null = null
/** the network in use, if there is one */
export const currentJudge = (fresh = false): Promise<Judge | null> => { if (!judge || fresh) judge = repo.activeModel().then((m) => (m?.weights ? judgeOf(m.weights) : null)).catch(() => null); return judge }
export async function recordAi(row: Record<string, unknown>) { await repo.addAiSample(row); cache = null }
// measures of the earlier detector were in other units; only this engine's decisions teach it
export const toSamples = (rows: repo.AiSample[]): Sample[] => rows.filter((r) => r.feats && r.action !== 'missed' && r.detector.startsWith('inner')).map((r) => ({ f: r.feats!, real: r.action !== 'dismissed', code: r.action === 'dismissed' ? null : r.finalCode }))
export async function currentModel(): Promise<{ model: Model | null; decisions: number }> { const [rows, films] = await Promise.all([aiSamples(), trainFilms()]), s = [...toSamples(rows), ...films.filter((f) => f.status === 'ready').flatMap((f) => f.samples.map((x) => ({ f: x.f, real: x.real, code: x.code })))]; return { model: train(s), decisions: s.length } }
export const iou = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => {
  const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)), y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)), i = x * y
  return i / Math.max(1e-9, a.w * a.h + b.w * b.h - i)
}
