/// <reference lib="webworker" />
/** The heavy part, away from the page: a piece of sound → who spoke when, and the MP3 that is kept. */
import { diarize, type Engine, type Pieces } from './diarize'
import { openEngine } from './engine'
import { encodeMp3 } from '../../../missions/lib/mp3'

let engine: Promise<Engine> | null = null
/** 26 MB of models: kept in the browser by themselves, or every new version of the app would fetch them again. Another file of these → another number. */
export const MODELS = 'farin-voice-1'
/** bytes to fetch in all, for the page to say how far it is */
const TOTAL = 26_663_875; let got = 0
const QUIET = 30_000
/** one download; when nothing comes for half a minute it is given up, a hanging line must not hold the sound for ever */
async function fetched(url: string): Promise<ArrayBuffer> {
  const off = new AbortController(); let t = setTimeout(() => off.abort(), QUIET), mine = 0
  try {
    const r = await fetch(url, { signal: off.signal }); if (!r.ok || !r.body || /text\/html/.test(r.headers.get('content-type') ?? '')) throw new Error('no_engine')
    const parts: Uint8Array[] = [], reader = r.body.getReader()
    for (;;) { const { done, value } = await reader.read(); clearTimeout(t); if (done) break; t = setTimeout(() => off.abort(), QUIET); parts.push(value); mine += value.length; got += value.length; self.postMessage({ share: Math.min(1, got / TOTAL) } satisfies Share) }
    const all = new Uint8Array(mine); let i = 0; for (const p of parts) { all.set(p, i); i += p.length } return all.buffer
  } catch (e) { got -= mine; throw e } finally { clearTimeout(t) }
}
/** one worker fetches, the others wait for what it puts in the box: side by side they would each load all of it over the same line */
async function modelFile(url: string): Promise<ArrayBuffer> {
  const one = async () => {
    const box = await self.caches?.open(MODELS).catch(() => null), had = await box?.match(url).catch(() => undefined); if (had) return had.arrayBuffer()
    let file: ArrayBuffer | null = null; for (let i = 0; !file; i++) try { file = await fetched(url) } catch (e) { if (i >= 2) throw e }
    await box?.put(url, new Response(file.slice(0))).catch(() => undefined); return file
  }
  return navigator.locks ? await navigator.locks.request(`${MODELS} ${url}`, one) as ArrayBuffer : one()
}
const load = (base: string) => (engine ??= (async () => {
  const get = (f: string) => modelFile(base + f)
  const [ort, wasm, speech, speaker] = await Promise.all([import(/* @vite-ignore */ `${base}face/ort.js`), get('face/ort.wasm'), get('voice/speech.onnx'), get('voice/speaker.onnx')])
  return await openEngine(ort, wasm, new Uint8Array(speech), new Uint8Array(speaker))
})().catch((e) => { engine = null; throw e }))
export interface Job { id: number; /** empty: only have the models ready */ samples: Float32Array; base: string; keep: boolean }
/** how much of the models has come, 0…1; sent only while they are being fetched */
export interface Share { share: number }
export interface Done { id: number; mp3: Uint8Array | null; pieces: Pieces | null; error: string }
self.onmessage = async (e: MessageEvent<Job>) => {
  const { id, samples, base, keep } = e.data, out: Done = { id, mp3: null, pieces: null, error: '' }
  if (!samples.length) { await load(base).catch(() => { out.error = 'engine' }); self.postMessage(out); return }
  try { if (keep) out.mp3 = encodeMp3(samples, 16000) } catch (x) { out.error = x instanceof Error ? x.message : 'mp3' }
  // without the models the sound is still kept and written down, as one unknown voice
  try { out.pieces = await diarize(samples, await load(base)) } catch (x) { out.error = x instanceof Error ? x.message : 'engine' }
  self.postMessage(out, out.mp3 ? [out.mp3.buffer as ArrayBuffer] : [])
}
