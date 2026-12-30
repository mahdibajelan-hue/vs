/// <reference lib="webworker" />
/** The heavy part, away from the page: a piece of sound → who spoke when, and the MP3 that is kept. */
import { diarize, type Engine, type Pieces } from './diarize'
import { openEngine } from './engine'
import { encodeMp3 } from '../../../missions/lib/mp3'

let engine: Promise<Engine> | null = null
const load = (base: string) => (engine ??= (async () => {
  const get = async (f: string) => { const r = await fetch(base + f); if (!r.ok) throw new Error('no_engine'); return r.arrayBuffer() }
  const [ort, wasm, speech, speaker] = await Promise.all([import(/* @vite-ignore */ `${base}face/ort.js`), get('face/ort.wasm'), get('voice/speech.onnx'), get('voice/speaker.onnx')])
  return await openEngine(ort, wasm, new Uint8Array(speech), new Uint8Array(speaker))
})().catch((e) => { engine = null; throw e }))
export interface Job { id: number; samples: Float32Array; base: string; keep: boolean }
export interface Done { id: number; mp3: Uint8Array | null; pieces: Pieces | null; error: string }
self.onmessage = async (e: MessageEvent<Job>) => {
  const { id, samples, base, keep } = e.data, out: Done = { id, mp3: null, pieces: null, error: '' }
  try { if (keep) out.mp3 = encodeMp3(samples, 16000) } catch (x) { out.error = x instanceof Error ? x.message : 'mp3' }
  // without the models the sound is still kept and written down, as one unknown voice
  try { out.pieces = await diarize(samples, await load(base)) } catch (x) { out.error = x instanceof Error ? x.message : 'engine' }
  self.postMessage(out, out.mp3 ? [out.mp3.buffer as ArrayBuffer] : [])
}
