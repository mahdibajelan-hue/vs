/** The two small models behind lib/diarize.ts, run by the ONNX engine the app already carries (public/face/ort.*). */
import type { Engine } from './diarize.ts'

// deno-lint-ignore no-explicit-any
type Ort = any // eslint-disable-line @typescript-eslint/no-explicit-any
const FRAME = 512, CONTEXT = 64
export async function openEngine(ort: Ort, wasm: ArrayBuffer | null, speech: Uint8Array, speaker: Uint8Array): Promise<Engine> {
  if (wasm) ort.env.wasm.wasmBinary = wasm
  ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false; ort.env.logLevel = 'error'
  const open = (m: Uint8Array) => ort.InferenceSession.create(m, { executionProviders: ['wasm'], logSeverityLevel: 3 }), vad = await open(speech), who = await open(speaker)
  return {
    speech: async (samples) => {
      const n = Math.ceil(samples.length / FRAME), out = new Float32Array(n), x = new Float32Array(CONTEXT + FRAME), sr = new ort.Tensor('int64', BigInt64Array.from([16000n]), [])
      let state = new ort.Tensor('float32', new Float32Array(256), [2, 1, 128])
      for (let i = 0; i < n; i++) {
        x.copyWithin(0, FRAME); x.fill(0, CONTEXT); x.set(samples.subarray(i * FRAME, Math.min(samples.length, (i + 1) * FRAME)), CONTEXT)
        const r = await vad.run({ input: new ort.Tensor('float32', x.slice(), [1, CONTEXT + FRAME]), state, sr }); out[i] = r.output.data[0]; state = r.stateN
      }
      return out
    },
    voice: async (window, frames) => (await who.run({ feats: new ort.Tensor('float32', window, [1, frames, 80]) })).embedding.data as Float32Array,
  }
}
