/** Opening a PDF in the browser (pdf.js, loaded with the review desk only). The worker is bundled as a plain .js file: some web servers do not know .mjs. */
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import PdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker'
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import { cleanFa } from './faText'
import type { Box } from './reviewCore'

export type Pdf = PDFDocumentProxy
export type PdfPage = PDFPageProxy
export const TextLayer = pdfjs.TextLayer
let worker: InstanceType<typeof pdfjs.PDFWorker> | null = null
const assets = (d: string) => new URL(`${import.meta.env.BASE_URL}pdfjs/${d}/`, location.href).href

export function openPdf(url: string, onProgress?: (part: number) => void): { ready: Promise<Pdf>; close: () => void } {
  worker ??= new pdfjs.PDFWorker({ port: new PdfWorker() as unknown as null })
  const task = pdfjs.getDocument({ url, worker, cMapUrl: assets('cmaps'), cMapPacked: true, standardFontDataUrl: assets('standard_fonts'), wasmUrl: assets('wasm'), iccUrl: assets('iccs'), isEvalSupported: false, maxImageSize: 268_435_456 })
  task.onProgress = (p: { loaded: number; total: number }) => { if (p.total) onProgress?.(Math.min(1, p.loaded / p.total)) }
  return { ready: task.promise, close: () => void task.destroy() }
}
export const isLocked = (e: unknown) => (e as { name?: string })?.name === 'PasswordException'
export const isCancel = (e: unknown) => /cancel/i.test((e as { name?: string })?.name ?? '')

// ── text: search and the words under a marked area
interface Bit { s: string; raw: string; at: number; box: Box }
export interface PageText { text: string; bits: Bit[] }
const cache = new WeakMap<Pdf, Map<number, Promise<PageText>>>()
const plain = (t: string) => cleanFa(t.normalize('NFKC')).replace(/\u200c/g, '').toLowerCase()
const FA = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/
/**
 * The items of a line in reading order. Many programs write a Persian line letter by letter from left to right as it
 * looks on paper; it is read from the right, while numbers and English words inside it keep their own order.
 */
export function readingOrder<T extends { raw: string; box: Box }>(items: T[]): (T | null)[] {
  const lines: T[][] = []
  for (const b of items) { const mid = b.box.y + b.box.h / 2, l = lines[lines.length - 1], k = l?.[0].box; if (k && Math.abs(k.y + k.h / 2 - mid) < Math.max(k.h, b.box.h) * 0.45) l.push(b); else lines.push([b]) }
  return lines.flatMap((l) => {
    if (!l.some((x) => FA.test(x.raw))) return [...l, null]
    const v = [...l].sort((a, b) => a.box.x - b.box.x), out: T[] = []
    for (let i = v.length - 1; i >= 0;) {
      if (FA.test(v[i].raw) || !v[i].raw.trim()) { out.push(v[i--]); continue }
      let j = i; while (j > 0 && !FA.test(v[j - 1].raw)) j--
      while (j < i && !v[j].raw.trim()) j++ // spaces at the end of a left-to-right run belong between the runs
      out.push(...v.slice(j, i + 1)); i = j - 1
    }
    return [...out, null]
  })
}
export function pageText(pdf: Pdf, n: number): Promise<PageText> {
  let m = cache.get(pdf); if (!m) cache.set(pdf, m = new Map())
  let p = m.get(n)
  if (!p) {
    p = (async () => {
      const page = await pdf.getPage(n), vp = page.getViewport({ scale: 1 }), { items } = await page.getTextContent()
      const raw: { raw: string; box: Box }[] = []
      for (const it of items) {
        if (!('str' in it) || !it.str) continue
        const t = pdfjs.Util.transform(vp.transform, it.transform) as number[]
        const h = Math.hypot(t[2], t[3]) || it.height, a = Math.atan2(t[1], t[0]), ux = Math.cos(a), uy = Math.sin(a)
        const xs = [t[4], t[4] + it.width * ux, t[4] + h * uy, t[4] + it.width * ux + h * uy], ys = [t[5], t[5] + it.width * uy, t[5] - h * ux, t[5] + it.width * uy - h * ux]
        const x = Math.min(...xs), y = Math.min(...ys)
        raw.push({ raw: it.str, box: { x: x / vp.width, y: y / vp.height, w: (Math.max(...xs) - x) / vp.width, h: (Math.max(...ys) - y) / vp.height } })
      }
      let text = ''; const bits: Bit[] = []; let before: Box | null = null
      for (const b of readingOrder(raw)) {
        if (!b) { text += ' '; before = null; continue }
        // words set apart on the paper without a space between them
        if (before && Math.max(b.box.x - (before.x + before.w), before.x - (b.box.x + b.box.w)) * vp.width > b.box.h * vp.height * 0.22) text += ' '
        const s = plain(b.raw); bits.push({ s, raw: b.raw, at: text.length, box: b.box }); text += s; before = b.box
      }
      return { text, bits }
    })()
    m.set(n, p); p.catch(() => m.delete(n))
  }
  return p
}
export interface Hit { page: number; boxes: Box[]; context: string }
export function hitsIn(t: PageText, page: number, query: string): Hit[] {
  const q = plain(query).trim(); if (!q) return []
  const out: Hit[] = []
  for (let i = t.text.indexOf(q); i >= 0 && out.length < 200; i = t.text.indexOf(q, i + q.length)) {
    const end = i + q.length
    const boxes = t.bits.filter((b) => b.at < end && b.at + b.s.length > i).map((b) => {
      // the part of a left-to-right item that matches; a Persian item is marked whole
      if (/[\u0600-\u06ff]/.test(b.s) || b.box.h > b.box.w * 2) return b.box
      const a = Math.max(0, i - b.at) / b.s.length, z = Math.min(b.s.length, end - b.at) / b.s.length
      return { ...b.box, x: b.box.x + b.box.w * a, w: b.box.w * (z - a) }
    })
    out.push({ page, boxes, context: t.text.slice(Math.max(0, i - 30), end + 40).trim() })
  }
  return out
}
/** where the words of an earlier place are now: the nearest hit, the same page first; how far the marking has to move */
export async function findPlace(pdf: Pdf, words: string, page: number, old: Box): Promise<{ page: number; dx: number; dy: number } | null> {
  const whole = words.replace(/\s+/g, ' ').trim(), tries = [whole, ...whole.split(' ').filter((w) => w.length > 3 && /\d/.test(w)).sort((a, b) => b.length - a.length).slice(0, 3)].filter((t, i, a) => t.length > 2 && a.indexOf(t) === i)
  const near = [...new Set([page, page + 1, page - 1, page + 2, page - 2, page + 3, page - 3])].filter((n) => n >= 1 && n <= pdf.numPages), cx = old.x + old.w / 2, cy = old.y + old.h / 2
  for (const t of tries) for (const n of near) {
    const hits = hitsIn(await pageText(pdf, n), n, t).filter((h) => h.boxes.length); if (!hits.length) continue
    const at = hits.map((h) => { const x = Math.min(...h.boxes.map((b) => b.x)), y = Math.min(...h.boxes.map((b) => b.y)), X = Math.max(...h.boxes.map((b) => b.x + b.w)), Y = Math.max(...h.boxes.map((b) => b.y + b.h)); return { dx: (x + X) / 2 - cx, dy: (y + Y) / 2 - cy } }).sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy))[0]
    // the same words far away are most likely another place (a title block, a list): not proposed
    if (n === page && Math.hypot(at.dx, at.dy) > 0.22) continue
    // words that hardly moved: the marking keeps its exact place
    return Math.hypot(at.dx, at.dy) < 0.07 && n === page ? { page: n, dx: 0, dy: 0 } : { page: n, ...at }
  }
  return null
}
/** the words inside an area of a page (kept with a comment, and used to find its place in the next revision) */
export function wordsIn(t: PageText, b: Box): string {
  let out = '', end = -1
  for (const x of t.bits) { const k = x.box, cx = k.x + k.w / 2, cy = k.y + k.h / 2; if (cx < b.x || cx > b.x + b.w || cy < b.y || cy > b.y + b.h) continue; out += (end >= 0 && x.at !== end ? ' ' : '') + x.raw.normalize('NFKC'); end = x.at + x.s.length }
  return cleanFa(out).replace(/\s+/g, ' ').trim().slice(0, 400)
}
