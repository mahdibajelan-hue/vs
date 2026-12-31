/// <reference lib="webworker" />
/** The heavy part, away from the page: a piece of sound → who spoke when, and the MP3 that is kept. */
import { diarize, type Engine, type Pieces } from './diarize'
import { openEngine } from './engine'
import { encodeMp3 } from '../../../missions/lib/mp3'

let engine: Promise<Engine> | null = null
/** 26 MB of models: kept in the browser by themselves, or every new version of the app would fetch them again. Another file of these → another number. */
export const MODELS = 'farin-voice-1'
async function modelFile(url: string): Promise<ArrayBuffer> {
  const box = await self.caches?.open(MODELS).catch(() => null), had = await box?.match(url).catch(() => undefined); if (had) return had.arrayBuffer()
  const r = await fetch(url); if (!r.ok || /text\/html/.test(r.headers.get('content-type') ?? '')) throw new Error('no_engine')
  await box?.put(url, r.clone()).catch(() => undefined); return r.arrayBuffer()
}
const load = (base: string) => (engine ??= (async () => {
  const get = (f: string) => modelFile(base + f)
  const [ort, wasm, speech, speaker] = await Promise.all([import(/* @vite-ignore */ `${base}face/ort.js`), get('face/ort.wasm'), get('voice/speech.onnx'), get('voice/speaker.onnx')])
  return await openEngine(ort, wasm, new Uint8Array(speech), new Uint8Array(speaker))
})().catch((e) => { engine = null; throw e }))
export interface Job { id: number; /** empty: only have the models ready */ samples: Float32Array; base: string; keep: boolean }
export interface Done { id: number; mp3: Uint8Array | null; pieces: Pieces | null; error: string }
self.onmessage = async (e: MessageEvent<Job>) => {
  const { id, samples, base, keep } = e.data, out: Done = { id, mp3: null, pieces: null, error: '' }
  if (!samples.length) { await load(base).catch(() => undefined); self.postMessage(out); return }
  try { if (keep) out.mp3 = encodeMp3(samples, 16000) } catch (x) { out.error = x instanceof Error ? x.message : 'mp3' }
  // without the models the sound is still kept and written down, as one unknown voice
  try { out.pieces = await diarize(samples, await load(base)) } catch (x) { out.error = x instanceof Error ? x.message : 'engine' }
  self.postMessage(out, out.mp3 ? [out.mp3.buffer as ArrayBuffer] : [])
}
