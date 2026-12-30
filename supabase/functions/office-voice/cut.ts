/** A stretch of a constant-rate MP3 (MPEG-2 layer III, 16 kHz, one channel: what the app records) without decoding it: whole frames of 36 ms,
 * a few before the first because a frame leans on those before it. */
export function cutMp3(bytes: Uint8Array, from: number, to: number): Uint8Array {
  const RATES = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160], HZ = [22050, 24000, 16000]
  const at: number[] = []
  for (let i = 0; i + 4 <= bytes.length;) {
    const ok = bytes[i] === 0xff && (bytes[i + 1] & 0xfe) === 0xf2, kb = RATES[bytes[i + 2] >> 4], hz = HZ[(bytes[i + 2] >> 2) & 3]
    if (!ok || !kb || !hz) { i++; continue }
    at.push(i); i += Math.floor((72000 * kb) / hz) + ((bytes[i + 2] >> 1) & 1)
  }
  if (!at.length) throw new Error('not_mp3')
  const a = Math.max(0, Math.floor(from / 36) - 3), b = Math.min(at.length, Math.ceil(to / 36) + 2)
  return bytes.slice(at[Math.min(a, at.length - 1)], b < at.length ? at[b] : bytes.length)
}
export async function open(sealed: Uint8Array, key64: string): Promise<Uint8Array> {
  const raw = Uint8Array.from(atob(key64), (c) => c.charCodeAt(0)), key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt'])
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.slice(0, 12) }, key, sealed.slice(12)))
}
export function base64(b: Uint8Array): string { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s) }
