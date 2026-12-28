import { Mp3Encoder } from '@breezystack/lamejs'

/** 16 kHz speech → MP3 at 32 kbit/s: an eighth of the plain recording, which on the internet of a site is most of the waiting. Loaded only when somebody dictates. */
export function encodeMp3(samples: Float32Array, rate: number): Uint8Array {
  const enc = new Mp3Encoder(1, rate, 32), pcm = new Int16Array(samples.length), parts: Uint8Array[] = []
  for (let i = 0; i < samples.length; i++) { const s = Math.max(-1, Math.min(1, samples[i])); pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff }
  for (let i = 0; i < pcm.length; i += 1152) { const b = enc.encodeBuffer(pcm.subarray(i, i + 1152)); if (b.length) parts.push(new Uint8Array(b)) }
  const tail = enc.flush(); if (tail.length) parts.push(new Uint8Array(tail))
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}
