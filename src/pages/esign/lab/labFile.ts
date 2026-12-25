/** Opening a paper for the laboratory: a PDF (its pages as pictures, and what only a file carries) or a scan. Loaded when needed. */
import { PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream } from 'pdf-lib'
import { EMBLEM, RECORD, readRecord, unhide } from '../../../../supabase/functions/esign/hidden.ts'
import { openPdf, pageText } from '../../../modules/basicdesign/review/pdf'
import type { Pixels } from './labCore'

export interface Paper { pages: number; pdf: boolean; /** a page as a picture, `dpi` dots per inch (a scan keeps its own) */ page: (n: number, dpi: number) => Promise<Pixels>; text: (n: number) => Promise<string>; close: () => void }
const pixels = (c: HTMLCanvasElement): Pixels => { const d = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height); return { data: d.data, width: c.width, height: c.height } }
export async function openPaper(f: Blob): Promise<Paper> {
  if (/pdf/.test(f.type) || new TextDecoder('latin1').decode(await f.slice(0, 5).arrayBuffer()) === '%PDF-') {
    const url = URL.createObjectURL(f), { ready, close } = openPdf(url), pdf = await ready
    return { pages: pdf.numPages, pdf: true, close: () => { close(); URL.revokeObjectURL(url) }, text: async (n) => (await pageText(pdf, n)).text.replace(/farin fd-\S+ v\d+ p\d+ c\d+ \S+/g, ' ').replace(/\s+/g, ' ').trim(),
      page: async (n, dpi) => { const p = await pdf.getPage(n), vp = p.getViewport({ scale: dpi / 72 }), c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height); await p.render({ canvas: c, viewport: vp }).promise; return pixels(c) } }
  }
  const img = await createImageBitmap(f)
  return { pages: 1, pdf: false, close: () => img.close(), text: async () => '', page: async (_n, dpi) => { const long = Math.max(img.width, img.height), k = Math.min(1, (dpi * 11.69) / long), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); return pixels(c) } }
}
/** the record hidden in the emblem of a sealed file: hex of the record with its key's mark, for the server to check */
export async function emblemOf(bytes: Uint8Array): Promise<{ hex: string; record: NonNullable<ReturnType<typeof readRecord>> } | null> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: false }).catch(() => null)
  for (const [, o] of doc?.context.enumerateIndirectObjects() ?? []) {
    if (!(o instanceof PDFRawStream) || !(o.dict instanceof PDFDict) || o.dict.get(PDFName.of('Subtype')) !== PDFName.of('Image')) continue
    const w = o.dict.get(PDFName.of('Width')), h = o.dict.get(PDFName.of('Height'))
    if (!(w instanceof PDFNumber) || w.asNumber() !== EMBLEM || !(h instanceof PDFNumber) || h.asNumber() !== EMBLEM) continue
    const raw = o.dict.get(PDFName.of('Filter')) === PDFName.of('FlateDecode') ? new Uint8Array(await new Response(new Blob([o.contents as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()) : o.contents
    const u = raw.length >= EMBLEM * EMBLEM * 3 ? unhide(raw.subarray(0, EMBLEM * EMBLEM * 3), RECORD) : null, r = u && readRecord(u)
    if (u && r) return { hex: Array.from(u, (b) => b.toString(16).padStart(2, '0')).join(''), record: r }
  }
  return null
}
/** which of these figures a PDF's text does not hold (a figure drawn as a picture is not judged: the text may still say the old one) */
export async function figuresMissing(f: Blob, values: string[]): Promise<string[]> {
  const digits = (t: string) => t.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[,٬\s]/g, '')
  const url = URL.createObjectURL(f), { ready, close } = openPdf(url)
  try {
    const pdf = await ready; let all = ''; for (let n = 1; n <= Math.min(pdf.numPages, 3); n++) all += `|${digits((await pageText(pdf, n)).text)}`
    return all.length < 40 ? [] : values.filter((v) => { const d = digits(v).replace(/\D/g, ''); return d.length > 4 && !all.includes(d) })
  } catch { return [] } finally { close(); URL.revokeObjectURL(url) }
}
/** the document a PDF says it is, read from its first page (a file saved again by another program hides it from a plain search) */
export async function codeInPdf(f: Blob): Promise<string | null> {
  const url = URL.createObjectURL(f), { ready, close } = openPdf(url)
  try { return /FD-[A-Z2-9]{10}/.exec((await pageText(await ready, 1)).text.toUpperCase())?.[0] ?? null } catch { return null } finally { close(); URL.revokeObjectURL(url) }
}
