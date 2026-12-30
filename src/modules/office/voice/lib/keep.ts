/**
 * What is recorded lies in the browser's own store from its first seconds until the server has it: a closed page, an empty battery or a dead
 * line loses at most the last two seconds. One row per slice of sound; a finished piece is uploaded and only then taken out.
 */
export interface Slice { /** record / piece / number */ key: string; minutes: string; record: string; piece: number; from: number; n: number; mime: string; blob: Blob; at: number; /** ms of the piece, once it is closed */ ms?: number }
const open = () => new Promise<IDBDatabase>((ok, no) => {
  const q = indexedDB.open('farin-voice', 1); q.onupgradeneeded = () => { const s = q.result.createObjectStore('slices', { keyPath: 'key' }); s.createIndex('minutes', 'minutes') }
  q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error ?? new Error('no_storage'))
})
async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open()
  try { return await new Promise<T | undefined>((ok, no) => { const t = db.transaction('slices', mode), r = f(t.objectStore('slices')); t.oncomplete = () => ok(r ? r.result : undefined); t.onerror = t.onabort = () => no(t.error ?? new Error('no_storage')) }) } finally { db.close() }
}
export const name = (record: string, piece: number, n: number) => `${record}/${String(piece).padStart(5, '0')}/${String(n).padStart(5, '0')}`
export const put = (s: Slice) => run('readwrite', (o) => { o.put(s) })
export const ofMinutes = async (minutes: string) => ((await run<Slice[]>('readonly', (o) => o.index('minutes').getAll(minutes))) ?? [])
export const drop = (record: string, piece: number) => run('readwrite', (o) => { o.delete(IDBKeyRange.bound(name(record, piece, 0), name(record, piece, 99999))) })
export const dropRecord = (record: string) => run('readwrite', (o) => { o.delete(IDBKeyRange.bound(`${record}/`, `${record}/~`)) })
/** the slices of a store as whole pieces, in order */
export function piecesOf(all: Slice[]): { record: string; piece: number; from: number; mime: string; blob: Blob; at: number }[] {
  const by = new Map<string, Slice[]>(); for (const s of all) { const k = name(s.record, s.piece, 0); by.set(k, [...(by.get(k) ?? []), s]) }
  return [...by.values()].map((l) => { l.sort((a, b) => a.n - b.n); return { record: l[0].record, piece: l[0].piece, from: l[0].from, mime: l[0].mime, at: l[0].at, blob: new Blob(l.map((x) => x.blob), { type: l[0].mime }) } }).sort((a, b) => (a.record === b.record ? a.piece - b.piece : a.at - b.at))
}
