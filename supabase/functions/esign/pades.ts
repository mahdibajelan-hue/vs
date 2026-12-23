// The organisation's digital seal inside a PDF (PAdES baseline B-B; B-T when a time-stamping authority is set): one
// certification signature with «no changes allowed», so Acrobat and any PAdES tool can tell whether a byte has changed.
//   ESIGN_PDF_KEY   RSA private key, PKCS#8 DER in base64 · ESIGN_PDF_CERT  its certificate, DER in base64 (the server makes a
//                   self-signed pair on its first run; a certificate from an accredited authority replaces it later)
//   ESIGN_TSA_URL   optional: the address of an RFC 3161 time-stamping authority
import { PDFDocument, PDFHexString, PDFName, PDFNumber, PDFString } from 'npm:pdf-lib@1.17.1'
import { fromB64, toHex } from './mark.ts'

// ── a little DER
const cat = (...p: Uint8Array[]) => { const u = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { u.set(x, i); i += x.length } return u }
export function tlv(tag: number, ...p: Uint8Array[]): Uint8Array {
  const v = cat(...p), n = v.length, len = n < 128 ? [n] : n < 256 ? [0x81, n] : n < 65536 ? [0x82, n >> 8, n & 255] : [0x83, n >> 16, (n >> 8) & 255, n & 255]
  return cat(Uint8Array.from([tag, ...len]), v)
}
const seq = (...p: Uint8Array[]) => tlv(0x30, ...p), set = (...p: Uint8Array[]) => tlv(0x31, ...p), octet = (v: Uint8Array) => tlv(4, v), int = (n: number) => tlv(2, Uint8Array.of(n)), NUL = Uint8Array.of(5, 0)
function oid(s: string): Uint8Array {
  const [a, b, ...r] = s.split('.').map(Number), o = [a * 40 + b]
  for (const n of r) { const x = [n & 127]; let v = Math.floor(n / 128); while (v) { x.unshift((v & 127) | 128); v = Math.floor(v / 128) } o.push(...x) }
  return tlv(6, Uint8Array.from(o))
}
/** the element at `at`: where its content starts and where it ends */
export function read(u: Uint8Array, at: number): { tag: number; from: number; to: number } {
  let n = u[at + 1], from = at + 2
  if (n & 128) { const k = n & 127; n = 0; for (let i = 0; i < k; i++) n = n * 256 + u[from++] }
  return { tag: u[at], from, to: from + n }
}
export const children = (u: Uint8Array, at = 0) => { const p = read(u, at), out: Uint8Array[] = []; for (let i = p.from; i < p.to;) { const c = read(u, i); out.push(u.slice(i, c.to)); i = c.to } return out }
const SHA256 = seq(oid('2.16.840.1.101.3.4.2.1'), NUL), DATA = '1.2.840.113549.1.7.1'
const sha = async (u: Uint8Array) => new Uint8Array(await crypto.subtle.digest('SHA-256', u as BufferSource))

async function timestamp(url: string, sig: Uint8Array): Promise<Uint8Array | null> {
  const q = seq(int(1), seq(SHA256, octet(await sha(sig))), tlv(2, Uint8Array.of(1, ...crypto.getRandomValues(new Uint8Array(7)))), tlv(1, Uint8Array.of(255)))
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/timestamp-query' }, body: q as BodyInit, signal: AbortSignal.timeout(12_000) })
  if (!r.ok) throw new Error(`tsa ${r.status}`)
  const [status, token] = children(new Uint8Array(await r.arrayBuffer())), s = children(status)[0]
  return s[s.length - 1] <= 1 && token ? token : null
}
export interface SealKeys { key: string; cert: string; tsa?: string }
async function cms(content: Uint8Array, k: SealKeys): Promise<{ der: Uint8Array; tsa: boolean }> {
  const cert = fromB64(k.cert), key = await crypto.subtle.importKey('pkcs8', fromB64(k.key) as BufferSource, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  // tbsCertificate: [0] version, serial, algorithm, issuer …
  const tbs = children(children(cert)[0]), base = tbs[0][0] === 0xa0 ? 1 : 0, serial = tbs[base], issuer = tbs[base + 2]
  const attrs = [
    seq(oid('1.2.840.113549.1.9.3'), set(oid(DATA))),
    seq(oid('1.2.840.113549.1.9.4'), set(octet(await sha(content)))),
    seq(oid('1.2.840.113549.1.9.16.2.47'), set(seq(seq(seq(octet(await sha(cert)), seq(seq(tlv(0xa4, issuer)), serial)))))),
  ].sort((a, b) => { for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i]; return a.length - b.length })
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, set(...attrs) as BufferSource))
  let token: Uint8Array | null = null
  if (k.tsa) try { token = await timestamp(k.tsa, sig) } catch (e) { console.error('esign tsa', e instanceof Error ? e.message : e) } // the seal itself does not wait for the authority
  const info = seq(int(1), seq(issuer, serial), SHA256, tlv(0xa0, ...attrs), seq(oid('1.2.840.113549.1.1.1'), NUL), octet(sig), ...(token ? [tlv(0xa1, seq(oid('1.2.840.113549.1.9.16.2.14'), set(token)))] : []))
  return { der: seq(oid('1.2.840.113549.1.7.2'), tlv(0xa0, seq(int(1), set(SHA256), seq(oid(DATA)), tlv(0xa0, cert), set(info)))), tsa: !!token }
}
/** saves the document with the seal in it */
export async function sealPdf(doc: PDFDocument, k: SealKeys, o: { name: string; reason: string; at: Date }): Promise<{ bytes: Uint8Array; tsa: boolean }> {
  const c = doc.context, page = doc.getPages()[0], SIZE = 16384, far = 9999999999
  const value = c.register(c.obj({ Type: 'Sig', Filter: 'Adobe.PPKLite', SubFilter: 'ETSI.CAdES.detached', ByteRange: [PDFNumber.of(0), PDFNumber.of(far), PDFNumber.of(far), PDFNumber.of(far)], Contents: PDFHexString.of('0'.repeat(SIZE * 2)),
    Name: PDFHexString.fromText(o.name), Reason: PDFHexString.fromText(o.reason), M: PDFString.fromDate(o.at), Reference: [{ Type: 'SigRef', TransformMethod: 'DocMDP', TransformParams: { Type: 'TransformParams', P: 1, V: PDFName.of('1.2') } }] }))
  const field = c.register(c.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Sig', T: PDFString.of('Farin'), V: value, F: 132, Rect: [0, 0, 0, 0], P: page.ref }))
  page.node.addAnnot(field)
  doc.catalog.set(PDFName.of('AcroForm'), c.obj({ SigFlags: 3, Fields: [field] })); doc.catalog.set(PDFName.of('Perms'), c.obj({ DocMDP: value }))
  const u = await doc.save({ useObjectStreams: false, addDefaultPage: false, updateFieldAppearances: false })
  const find = (t: string, from = 0) => { const b = new TextEncoder().encode(t); outer: for (let i = from; i <= u.length - b.length; i++) { for (let j = 0; j < b.length; j++) if (u[i + j] !== b[j]) continue outer; return i } return -1 }
  const range = `[ 0 ${far} ${far} ${far} ]`, rAt = find(range), start = find(`<${'0'.repeat(64)}`), end = start + SIZE * 2 + 2
  if (rAt < 0 || start < 0) throw new Error('seal place not found')
  u.set(new TextEncoder().encode(`[ 0 ${start} ${end} ${u.length - end} ]`.padEnd(range.length)), rAt)
  const { der, tsa } = await cms(cat(u.slice(0, start), u.slice(end)), k)
  if (der.length > SIZE) throw new Error('seal too large')
  u.set(new TextEncoder().encode(toHex(der)), start + 1)
  return { bytes: u, tsa }
}
