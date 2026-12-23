// A plain ZIP file (stored, not compressed): the dispute dossier holds PDF and JSON files a court's expert opens anywhere.
const enc = new TextEncoder()
let T: number[] | null = null
export function crc32(u: Uint8Array): number { T ??= Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 }); let c = 0xffffffff; for (const b of u) c = T[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
export function zip(files: { name: string; data: Uint8Array }[], at: Date): Uint8Array {
  const time = (at.getUTCHours() << 11) | (at.getUTCMinutes() << 5) | (at.getUTCSeconds() >> 1), day = ((at.getUTCFullYear() - 1980) << 9) | ((at.getUTCMonth() + 1) << 5) | at.getUTCDate(), parts: Uint8Array[] = [], list: Uint8Array[] = []
  let off = 0
  for (const f of files) {
    const n = enc.encode(f.name), crc = crc32(f.data), h = new Uint8Array(30 + n.length), v = new DataView(h.buffer)
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x800, true); v.setUint16(10, time, true); v.setUint16(12, day, true); v.setUint32(14, crc, true); v.setUint32(18, f.data.length, true); v.setUint32(22, f.data.length, true); v.setUint16(26, n.length, true); h.set(n, 30)
    const c = new Uint8Array(46 + n.length), w = new DataView(c.buffer)
    w.setUint32(0, 0x02014b50, true); w.setUint16(4, 20, true); w.setUint16(6, 20, true); w.setUint16(8, 0x800, true); w.setUint16(12, time, true); w.setUint16(14, day, true); w.setUint32(16, crc, true); w.setUint32(20, f.data.length, true); w.setUint32(24, f.data.length, true); w.setUint16(28, n.length, true); w.setUint32(42, off, true); c.set(n, 46)
    parts.push(h, f.data); list.push(c); off += h.length + f.data.length
  }
  const size = list.reduce((s, x) => s + x.length, 0), e = new Uint8Array(22), v = new DataView(e.buffer)
  v.setUint32(0, 0x06054b50, true); v.setUint16(8, files.length, true); v.setUint16(10, files.length, true); v.setUint32(12, size, true); v.setUint32(16, off, true)
  const all = [...parts, ...list, e], out = new Uint8Array(off + size + 22); let i = 0; for (const x of all) { out.set(x, i); i += x.length } return out
}
