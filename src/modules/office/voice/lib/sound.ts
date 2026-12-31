/** Sound in and out: samples of a recording or of a file of any length, the sealed file for the store, and its opening for listening. */
import { RATE } from './fbank'
export async function samplesOf(blob: Blob): Promise<Float32Array> {
  const raw = await blob.arrayBuffer(), mix = (d: AudioBuffer) => { const m = new Float32Array(d.length); for (let c = 0; c < d.numberOfChannels; c++) { const x = d.getChannelData(c); for (let i = 0; i < m.length; i++) m[i] += x[i] / d.numberOfChannels } return m }
  try { return mix(await new OfflineAudioContext(1, 1, RATE).decodeAudioData(raw.slice(0))) } catch { /* older Safari refuses this rate */ }
  const ctx = new AudioContext()
  try { const d = await ctx.decodeAudioData(raw), off = new OfflineAudioContext(1, Math.ceil(d.duration * 44100), 44100), s = off.createBufferSource(); s.buffer = d; s.connect(off.destination); s.start(); return thin(mix(await off.startRendering()), 44100) } finally { void ctx.close() }
}
/** to 16 kHz: the mean over each new sample's stretch, which also keeps high tones from folding back */
export function thin(x: Float32Array, from: number): Float32Array {
  if (from === RATE) return x
  const k = from / RATE, out = new Float32Array(Math.floor(x.length / k))
  for (let i = 0; i < out.length; i++) { const a = i * k, b = a + Math.max(1, k); let s = 0, w = 0; for (let j = Math.floor(a); j < b && j < x.length; j++) { const p = Math.min(j + 1, b) - Math.max(j, a); s += x[j] * p; w += p } out[i] = w ? s / w : 0 }
  return out
}
/** a file of hours read piece by piece, so it never lies in the memory whole. Every piece is handed over before the next is read. */
export async function readFile(file: File, seconds: number, skip: number, each: (samples: Float32Array, n: number, fromMs: number, share: number) => Promise<void>, stop: () => boolean): Promise<number> {
  const size = seconds * RATE
  let buf = new Float32Array(size + RATE * 20), fill = 0, n = 0, at = 0
  // a piece ends in the quietest half second of its last fifteen seconds, so no word is cut
  const cut = () => { const from = Math.max(0, size - RATE * 15); let best = size, low = Infinity; for (let i = from; i + RATE / 2 <= Math.min(fill, size + RATE * 5); i += RATE / 10) { let e = 0; for (let j = i; j < i + RATE / 2; j += 4) e += buf[j] * buf[j]; if (e < low) { low = e; best = i + RATE / 4 } } return best }
  const give = async (end: number, share: number) => { const s = buf.slice(0, end), i = n++, ms = Math.round((at / RATE) * 1000); at += end; const next = new Float32Array(size + RATE * 20); next.set(buf.subarray(end, fill)); fill -= end; buf = next; if (i >= skip) await each(s, i, ms, share) }
  const push = async (x: Float32Array, share: number) => { for (let a = 0; a < x.length;) { const k = Math.min(x.length - a, buf.length - fill); buf.set(x.subarray(a, a + k), fill); fill += k; a += k; while (fill >= size + RATE * 5) { if (stop()) return; await give(cut(), share) } } }
  let whole = false
  try {
    const { ALL_FORMATS, AudioBufferSink, BlobSource, Input } = await import('mediabunny'), input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS }), track = await input.getPrimaryAudioTrack()
    if (!track || !(await track.canDecode())) throw new Error('undecodable')
    const total = (await track.computeDuration()) || 1
    for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers()) { if (stop()) return at; const m = new Float32Array(buffer.length); for (let c = 0; c < buffer.numberOfChannels; c++) { const d = buffer.getChannelData(c); for (let i = 0; i < m.length; i++) m[i] += d[i] / buffer.numberOfChannels } await push(thin(m, buffer.sampleRate), Math.min(1, timestamp / total)) }
    whole = true
  } catch (e) {
    // a browser without stream decoding, or a rare format: read at once if it is not too long
    if (whole || n > 0 || file.size > 80_000_000) throw e
    fill = 0; await push(await samplesOf(file), 0.5)
  }
  // a few seconds more than a piece stay with it: a tail of its own would hold too little of a voice to know it by
  while (fill > size + RATE * 5 && !stop()) await give(cut(), 1)
  if (fill > RATE / 2 && !stop()) await give(fill, 1)
  return Math.round((at / RATE) * 1000)
}
const keyOf = (k: string, use: KeyUsage) => crypto.subtle.importKey('raw', Uint8Array.from(atob(k), (c) => c.charCodeAt(0)), 'AES-GCM', false, [use])
export async function seal(data: Uint8Array, key: string): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyOf(key, 'encrypt'), data as BufferSource)), out = new Uint8Array(12 + c.length); out.set(iv); out.set(c, 12); return out
}
export async function unseal(data: Uint8Array, key: string): Promise<Uint8Array> { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, 12) }, await keyOf(key, 'decrypt'), data.slice(12))) }
export const sha = async (d: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', d as BufferSource))].map((x) => x.toString(16).padStart(2, '0')).join('')
