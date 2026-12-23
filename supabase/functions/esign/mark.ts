// The authenticity mark: what the QR code carries, how it is signed, the seal of each page and the rosette of the document.
// Used by the server (makes them) and by the public verification page (reads and checks them, also without a connection).
//   QR address: <site>/?verify=FD-…&v=1&k=ABC123#s=<payload>, payload = base64url of
//     [1 format][1 key number][4 seconds since 1970][1 version][1 pages][10 code][6 check code][16 content hash][figures «k=v|k=v»][64 Ed25519 signature]
//   Nothing after «#» is sent to a server: the figures travel with the paper only.
export interface Mark { key: number; at: number; version: number; pages: number; code: string; check: string; hash: string; facts: { k: string; v: string }[] }
const enc = new TextEncoder(), dec = new TextDecoder()
const SHORT: Record<string, string> = { no: 'n', contract: 'c', cutoff: 'd', this: 't', payable: 'p', amount: 'a', days: 'y' }, LONG = Object.fromEntries(Object.entries(SHORT).map(([a, b]) => [b, a]))
export const toB64u = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
export const fromB64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').replace(/\s/g, '') + '='.repeat((4 - (s.replace(/\s/g, '').length % 4)) % 4)), (c) => c.charCodeAt(0))
const hexBytes = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16))
export const toHex = (u: Uint8Array) => Array.from(u).map((b) => b.toString(16).padStart(2, '0')).join('')

export function pack(m: Mark): Uint8Array {
  const f = enc.encode(m.facts.filter((x) => x.v != null && x.v !== '').map((x) => `${SHORT[x.k] ?? x.k}=${String(x.v).replace(/[|=]/g, ' ').slice(0, 40)}`).join('|')), u = new Uint8Array(40 + f.length), d = new DataView(u.buffer)
  u[0] = 1; u[1] = m.key; d.setUint32(2, m.at); u[6] = m.version; u[7] = m.pages
  u.set(enc.encode(m.code.replace(/^FD-/, '').padEnd(10).slice(0, 10)), 8); u.set(enc.encode(m.check.padEnd(6).slice(0, 6)), 18); u.set(hexBytes(m.hash).slice(0, 16), 24); u.set(f, 40)
  return u
}
export function unpack(payload: string): { mark: Mark; body: Uint8Array; sig: Uint8Array } | null {
  try {
    const all = fromB64(payload); if (all[0] !== 1 || all.length < 104) return null
    const body = all.slice(0, -64), d = new DataView(body.buffer)
    return { body, sig: all.slice(-64), mark: { key: body[1], at: d.getUint32(2), version: body[6], pages: body[7], code: `FD-${dec.decode(body.slice(8, 18)).trim()}`, check: dec.decode(body.slice(18, 24)).trim(), hash: toHex(body.slice(24, 40)),
      facts: dec.decode(body.slice(40)).split('|').filter(Boolean).map((x) => { const i = x.indexOf('='); return { k: LONG[x.slice(0, i)] ?? x.slice(0, i), v: x.slice(i + 1) } }) } }
  } catch { return null }
}
export async function signMark(m: Mark, key: CryptoKey): Promise<string> {
  const body = pack(m), sig = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, key, body as BufferSource)), all = new Uint8Array(body.length + 64)
  all.set(body); all.set(sig, body.length); return toB64u(all)
}
/** null: this browser cannot check Ed25519 */
export async function checkMark(payload: string, publicKey: string): Promise<{ ok: boolean | null; mark: Mark } | null> {
  const x = unpack(payload); if (!x) return null
  try {
    const k = await crypto.subtle.importKey('raw', fromB64(publicKey) as BufferSource, { name: 'Ed25519' }, false, ['verify'])
    return { ok: await crypto.subtle.verify({ name: 'Ed25519' }, k, x.sig as BufferSource, x.body as BufferSource), mark: x.mark }
  } catch { return { ok: null, mark: x.mark } }
}

const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
async function mac(secret: Uint8Array, text: string): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', secret as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(text) as BufferSource))
}
/** the seal of one page: it covers every word printed on it, and cannot be made without the server's key */
export async function pageSeal(secret: Uint8Array, code: string, version: number, page: number, words: string): Promise<string> {
  const h = await mac(secret, `page|${code}|${version}|${page}|${words}`), s = Array.from(h.slice(0, 8), (b) => A[b % 32]).join('')
  return `${s.slice(0, 4)}-${s.slice(4)}`
}
/** the numbers the rosette is drawn from (0…1): from the document's code and the server's key, so another document's differs */
export const rosetteSeed = async (secret: Uint8Array, code: string, version: number): Promise<number[]> => Array.from((await mac(secret, `rosette|${code}|${version}`)).slice(0, 8), (b) => b / 255)
/** a long stream of bytes only the server's key can make (the copy pattern) */
export async function keyStream(secret: Uint8Array, text: string, n: number): Promise<Uint8Array> { const u = new Uint8Array(n); for (let i = 0; i * 32 < n; i++) u.set((await mac(secret, `${text}|${i}`)).slice(0, Math.min(32, n - i * 32)), i * 32); return u }
/** the 24 bits of the weave */
export const tagBits = async (secret: Uint8Array, code: string, version: number): Promise<number[]> => { const h = await mac(secret, `weave|${code}|${version}`); return Array.from({ length: 24 }, (_, i) => (h[i >> 3] >> (i & 7)) & 1) }
/** the key's mark on the hidden record of the emblem */
export const tagMac = async (secret: Uint8Array, record: Uint8Array): Promise<Uint8Array> => (await mac(secret, `emblem|${toHex(record)}`)).slice(0, 8)
/** three woven curves round a centre: [colour index, closed polyline] */
export function rosette(r: number[], cx: number, cy: number, R: number): [number, [number, number][]][] {
  const out: [number, [number, number][]][] = []
  for (let l = 0; l < 3; l++) {
    const n = 7 + Math.floor(r[l] * 8.99), m = n + 3 + Math.floor(r[l + 3] * 4.99), a = 0.16 + 0.16 * r[(l + 4) % 8], b = 0.08 + 0.1 * r[(l + 5) % 8], k = 1 - l * 0.27
    for (let j = 0; j < 4; j++) {
      const turn = (j * 2 * Math.PI) / n / 4, line: [number, number][] = []
      for (let i = 0; i <= 420; i++) { const t = (i / 420) * 2 * Math.PI, q = R * k * (1 - a - b + a * Math.cos(n * t) + b * Math.sin(m * t + r[7] * 6)); line.push([cx + q * Math.cos(t + turn), cy + q * Math.sin(t + turn)]) }
      out.push([l, line])
    }
  }
  return out
}
