/**
 * The words of one stored file, for the assistant's library: PDF (its own text, page by page) and Word. Nothing is guessed from a picture: a scan
 * has no text of its own and is marked so. Words only; no file leaves the server.
 */
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import * as worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs'
import JSZip from 'jszip'
import { cleanFa } from '../../modules/basicdesign/review/faText'
import { readingOrder, type Box } from '../../lib/pdfWords'
import { supabase } from '../../lib/supabaseClient'

// the reader runs in this thread: the server's function has no workers
;(globalThis as Record<string, unknown>).pdfjsWorker = worker
export interface FileText { state: 'text' | 'none' | 'big' | 'locked' | 'failed' | 'later'; pages: string[] }
const MAX_BYTES = 15 * 1024 * 1024, MAX_PAGES = 200, MAX_PAGE = 20_000
const tidy = (t: string) => cleanFa(t.normalize('NFKC')).replace(/\0/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_PAGE)
const some = (pages: string[]): FileText => (pages.reduce((n, p) => n + (p.match(/\p{L}/gu)?.length ?? 0), 0) >= 30 ? { state: 'text', pages } : { state: 'none', pages: [] })

async function pdf(data: Uint8Array, until: number): Promise<FileText> {
  const task = pdfjs.getDocument({ data, isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 })
  try {
    const doc = await task.promise; if (doc.numPages > MAX_PAGES) return { state: 'big', pages: [] }
    const pages: string[] = []
    for (let n = 1; n <= doc.numPages; n++) {
      // a file that takes longer than the time left is tried again on a later run, not kept in part
      if (Date.now() > until) return { state: 'later', pages: [] }
      const page = await doc.getPage(n), vp = page.getViewport({ scale: 1 }), { items } = await page.getTextContent(), bits: { raw: string; box: Box }[] = []
      for (const it of items) {
        if (!('str' in it) || !it.str) continue
        const t = pdfjs.Util.transform(vp.transform, it.transform) as number[], h = Math.hypot(t[2], t[3]) || it.height
        bits.push({ raw: it.str, box: { x: t[4] / vp.width, y: (t[5] - h) / vp.height, w: it.width / vp.width, h: h / vp.height } })
      }
      let text = '', before: Box | null = null
      for (const b of readingOrder(bits)) {
        if (!b) { text += ' '; before = null; continue }
        if (before && Math.max(b.box.x - (before.x + before.w), before.x - (b.box.x + b.box.w)) * vp.width > b.box.h * vp.height * 0.22) text += ' '
        text += b.raw; before = b.box
      }
      pages.push(tidy(text)); page.cleanup()
    }
    return some(pages)
  } catch (e) { return { state: (e as { name?: string })?.name === 'PasswordException' ? 'locked' : 'failed', pages: [] } } finally { await task.destroy().catch(() => undefined) }
}
const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
async function docx(data: Uint8Array): Promise<FileText> {
  const entry = (await JSZip.loadAsync(data)).file('word/document.xml'); if (!entry) return { state: 'failed', pages: [] }
  // a packed file may be far larger than it looks
  if (((entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0) > 40 * 1024 * 1024) return { state: 'big', pages: [] }
  const xml = await entry.async('string')
  const text = tidy(xml.slice(0, 8_000_000).replace(/<w:(?:tab|br|cr)\b[^>]*>|<\/w:p>|<\/w:tc>/g, ' ').replace(/<w:(?:delText|instrText)\b[^>]*>[^<]*<\/w:(?:delText|instrText)>/g, '').replace(/<[^>]+>/g, '').replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (_, d, x, n) => (d ? String.fromCodePoint(Number(d)) : x ? String.fromCodePoint(parseInt(x, 16)) : ENTITY[n] ?? ' ')))
  return some([text])
}
export async function textOf(data: Uint8Array, name: string, until = Date.now() + 30_000): Promise<FileText> {
  if (data.length > MAX_BYTES) return { state: 'big', pages: [] }
  const head = String.fromCharCode(...data.slice(0, 1024))
  if (head.includes('%PDF-')) return pdf(data, until)
  if (head.startsWith('PK') && /\.docx$/i.test(name)) return docx(data).catch((): FileText => ({ state: 'failed', pages: [] }))
  return { state: 'none', pages: [] }
}

/** the next files in the queue, until the time is over: how many were read */
export async function readFiles(until: number): Promise<Record<string, number>> {
  const did: Record<string, number> = {}
  while (Date.now() < until - 4000) {
    const { data, error } = await supabase.rpc('asst_file_next'), f = (data as { kind: string; ref: string; bucket: string; path: string }[] | null)?.[0]
    if (error || !f) break
    const got = await supabase.storage.from(f.bucket).download(f.path)
    const r = got.error || !got.data ? { state: 'failed' as const, pages: [] } : got.data.size > MAX_BYTES ? { state: 'big' as const, pages: [] } : await textOf(new Uint8Array(await got.data.arrayBuffer()), f.path, until)
    if (r.state === 'later') { did.later = 1; break }
    const { error: bad } = await supabase.rpc('asst_file_put', { p_kind: f.kind, p_ref: f.ref, p_path: f.path, p_state: r.state, p_pages: r.pages }); if (bad) break
    did[r.state] = (did[r.state] ?? 0) + 1
  }
  return did
}
