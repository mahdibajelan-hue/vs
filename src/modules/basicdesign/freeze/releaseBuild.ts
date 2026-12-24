/** Makes the files of a package in the browser: a .zip with the very files the server stamped, or one PDF to bind to a contract. */
import { PDFDocument, PDFHexString, PDFName, PDFNumber, PDFString, rgb, type PDFRef } from 'pdf-lib'
import { markOf, sealedPdf, sha256Hex, verifyUrl } from '../../../lib/esign'
import { COMPANY_FA } from '../../../lib/reportPaper'
import { supabase } from '../../../lib/supabaseClient'
import { jalaliText } from '../../execution/lib/periods'
import { demoFileUrl } from '../../execution/store/useEpcStore'
import { qrSvg } from '../../office/lib/letterhead'
import { drawLine, Paper, saveFile } from '../review/paper'
import { T, W } from '../words'
import { KIND_FA, namesOf, partsOf, sizeFa, tehranDay, type Release, type ReleaseFile } from './releaseCore'

const LIMIT = 250 * 1048576, ONE = 300 * 1048576, fa = (n: number) => n.toLocaleString('fa-IR', { useGrouping: false })
interface Pack { docs: ReleaseFile[]; check_code: string; freeze: { id: string; code: string; frozen_on: string | null; docs: number }; project: string }
export type Tell = (done: number, total: number) => void

async function read(d: ReleaseFile): Promise<{ bytes: Uint8Array; sha: string }> {
  let url = d.path.startsWith('demo/') ? demoFileUrl(d.path) : ''
  if (!url) { const { data } = await supabase.storage.from('eng-afd').createSignedUrl(d.path, 600); if (!data) throw new Error(`فایل ${d.no} در دسترس نیست.`); url = data.signedUrl }
  let r = await fetch(url).catch(() => null); if (!r?.ok) r = await fetch(url).catch(() => null)
  if (!r?.ok) throw new Error(`فایل ${d.no} دریافت نشد؛ دوباره تلاش کنید.`)
  const b = await r.arrayBuffer(), sha = await sha256Hex(b)
  if (d.sha && d.sha !== sha) throw new Error(`فایل ${d.no} با اثر انگشت ثبت‌شده یکی نیست. خروج بسته متوقف شد؛ موضوع را به مدیر سامانه اطلاع دهید.`)
  return { bytes: new Uint8Array(b), sha }
}
/** a few at a time, in order */
async function readAll(docs: ReleaseFile[], tell: () => void) {
  const out = new Array<{ bytes: Uint8Array; sha: string }>(docs.length); let i = 0, stop = false
  await Promise.all(Array.from({ length: Math.min(4, docs.length) }, async () => { try { while (!stop && i < docs.length) { const k = i++; out[k] = await read(docs[k]); tell() } } catch (e) { stop = true; throw e } }))
  return out
}
/** the signed freeze certificate, as the server sealed it */
async function certificate(id: string): Promise<Uint8Array | null> {
  try { const m = await markOf(T('ex_bd_freezes'), id); if (!m?.document_id) return null; const r = await fetch(await sealedPdf(m.document_id)); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null } catch { return null }
}
/** the list that goes on top: what was given to whom, and how it is checked */
async function listPdf(r: Release, p: Pack, pages?: number[]): Promise<Uint8Array> {
  const all = p.docs.length >= p.freeze.docs, o = await Paper.create({ dir: 'rtl', title: '', company: COMPANY_FA, meta: [['شماره', r.code], ['تاریخ', jalaliText(tehranDay(r.created_at))], ...(r.letter_no ? [['نامه', r.letter_no] as [string, string]] : [])], foot: `${r.code} · ${p.check_code}`, digits: fa, pageWord: (n, t) => `صفحهٔ ${n} از ${t}` })
  o.text(W('فهرست مدارک مهرشدهٔ طراحی پایه'), { size: 14, bold: true, color: '#1e2a5a', align: 'center', lead: 22 }); o.text(p.project, { size: 9.5, color: '#5b6074', align: 'center', lead: 16, after: 8 })
  // the QR code of the package, at the side of the facts
  const url = verifyUrl(p.check_code), svg = qrSvg(url), n = Number(/viewBox="0 0 (\d+)/.exec(svg)?.[1] ?? 1), size = 74, top = o.y, c = size / n
  // the dark runs of each row; the first path of the picture is its white ground
  for (const m of (svg.split(' d="').pop() ?? '').matchAll(/M(\d+)[ ,](\d+) ?h(\d+)v1/g)) o.page.drawRectangle({ x: o.M + Number(m[1]) * c, y: top - (Number(m[2]) + 1) * c, width: Number(m[3]) * c, height: c * 1.02, color: rgb(0.07, 0.09, 0.15) })
  drawLine(o.page, p.check_code, { x: o.M - 8, y: top - size - 10, width: size + 16, size: 7.5, font: o.f.b, dir: 'ltr', align: 'center' })
  const line = (k: string, v: string) => { if (!v) return; drawLine(o.page, `${k}: ${v}`, { x: o.M + size + 16, y: o.y - 10, width: o.inner - size - 16, size: 9.5, font: o.f.r, dir: 'rtl' }); o.y -= 17 }
  line('گیرنده', r.recipient); line('بابت', `${KIND_FA[r.kind].name}${r.subject ? `، ${r.subject}` : ''}`); line('گواهی تثبیت', `${p.freeze.code}${p.freeze.frozen_on ? ` مورخ ${jalaliText(p.freeze.frozen_on)}` : ''}`)
  line('تعداد', all ? `${fa(p.docs.length)} مدرک، همهٔ مدارک گواهی` : `${fa(p.docs.length)} مدرک از ${fa(p.freeze.docs)} مدرک گواهی`); line('تحویل‌دهنده', r.created_name)
  o.y = Math.min(o.y, top - size - 16) - 6
  if (r.note) o.text(r.note, { size: 9.2, after: 2 })
  o.text(pages ? 'اعتبار هر مدرک با اسکن رمزینهٔ مهر روی همان مدرک بررسی می‌شود. رمزینهٔ بالا نشان می‌دهد کدام مدارک این بسته هنوز جاری هستند.' : 'فایل‌ها همان نسخه‌های مهرشدهٔ سامانه با مهر دیجیتال سازمان هستند. رمزینهٔ بالا نشان می‌دهد کدام مدارک این بسته هنوز جاری هستند.', { size: 8.6, color: '#5b6074', after: 4 })
  o.table([{ title: 'ردیف', w: 6, align: 'center' }, { title: 'شماره مدرک', w: 26, dir: 'ltr' }, { title: 'عنوان', w: 34 }, { title: 'Rev', w: 6, align: 'center', dir: 'ltr' }, { title: 'تاریخ تأیید', w: 12, align: 'center' }, { title: 'کد مهر', w: 17, align: 'center', dir: 'ltr' }, ...(pages ? [{ title: 'صفحه', w: 7, align: 'center' as const }] : [])],
    p.docs.map((x, i) => [fa(i + 1), x.no, x.title, x.rev, x.approved_on ? jalaliText(x.approved_on) : '—', x.stamp ?? '—', ...(pages ? [fa(pages[i])] : [])]), 8)
  o.finish(); return o.doc.save()
}
async function listXlsx(r: Release, p: Pack, names: string[], sums: Map<string, string>): Promise<ArrayBuffer> {
  const { default: ExcelJS } = await import('exceljs'), wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('List', { views: [{ rightToLeft: true, state: 'frozen', ySplit: 3 }] })
  ws.columns = [6, 28, 46, 8, 16, 14, 18, 52, 68].map((width) => ({ width }))
  ws.addRow([`${r.code} — ${r.recipient}`]).font = { bold: true, size: 12 }; ws.addRow([`${p.project} — ${p.freeze.code}`])
  const h = ws.addRow(['ردیف', 'شماره مدرک', 'عنوان', 'Rev', 'رشته', 'تاریخ تأیید', 'کد مهر', 'فایل', 'SHA-256']); h.font = { bold: true, color: { argb: 'FFFFFFFF' } }; h.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E2A5A' } } })
  p.docs.forEach((x, i) => ws.addRow([i + 1, x.no, x.title, x.rev, x.disc, x.approved_on ? jalaliText(x.approved_on) : '', x.stamp ?? '', names[i], sums.get(x.doc) ?? x.sha]))
  return await wb.xlsx.writeBuffer() as ArrayBuffer
}
async function open(r: Release): Promise<Pack> {
  const { data, error } = await supabase.rpc(T('ex_bd_release_files'), { p_id: r.id }); if (error) throw new Error(/not_allowed/.test(error.message) ? 'برای این کار دسترسی ندارید.' : error.message)
  return data as Pack
}
const NOTE = 'گواهی تثبیت امضاشده خوانده نشد و در این خروجی نیست؛ آن را از مرحلهٔ «تثبیت» جداگانه دریافت کنید.'

/** the .zip: list, signed certificate, the stamped files by discipline and their fingerprints. Returns a remark, if any */
export async function packageZip(r: Release, tell: Tell): Promise<string | null> {
  const p = await open(r), { default: JSZip } = await import('jszip'), mark = W('AFD'), names = namesOf(p.docs, mark), at = new Map(p.docs.map((d, i) => [d.doc, i])), parts = partsOf(p.docs, LIMIT), sums = new Map<string, string>(); let done = 0
  const cert = await certificate(p.freeze.id); let first: { part: ReleaseFile[]; files: { bytes: Uint8Array; sha: string }[] } | null = null
  const write = async (part: ReleaseFile[], files: { bytes: Uint8Array; sha: string }[], k: number) => {
    const z = new JSZip(), own: string[] = [], put = async (n: string, b: Uint8Array) => { z.file(n, b); own.push(`${await sha256Hex(b.slice().buffer)}  ${n}`) }
    if (!k) { await put(`00_List_${r.code}.pdf`, await listPdf(r, p)); await put(`00_List_${r.code}.xlsx`, new Uint8Array(await listXlsx(r, p, names, sums))); if (cert) await put(`01_Freeze_Certificate_${p.freeze.code}.pdf`, cert) }
    part.forEach((d, i) => { const n = names[at.get(d.doc)!]; z.file(n, files[i].bytes); own.push(`${files[i].sha}  ${n}`) })
    z.file('SHA256SUMS.txt', `${own.join('\n')}\n`)
    // the PDFs are compressed already; stored as they are, this is quick
    saveFile(await z.generateAsync({ type: 'blob', compression: 'STORE' }), `${r.code}${parts.length > 1 ? `_part${k + 1}of${parts.length}` : ''}.zip`, 'application/zip')
  }
  // the first part carries the list with every fingerprint, so it is written last
  for (const [k, part] of parts.entries()) { const files = await readAll(part, () => tell(++done, p.docs.length)); part.forEach((d, i) => sums.set(d.doc, files[i].sha)); if (!k && parts.length > 1) first = { part, files }; else await write(part, files, k) }
  if (first) await write(first.part, first.files, 0)
  return cert ? null : NOTE
}

/** one PDF with everything in it, to print and bind: certificate, list with page numbers, documents, and a bookmark for each */
export async function packageOne(r: Release, tell: Tell): Promise<string | null> {
  if (r.size > ONE) throw new Error(`حجم این بسته ${sizeFa(r.size)} است و در یک PDF جا نمی‌گیرد؛ خروجی ZIP را بگیرید.`)
  const p = await open(r); let done = 0; const files = await readAll(p.docs, () => tell(++done, p.docs.length)), cert = await certificate(p.freeze.id), out = await PDFDocument.create(), marks: { t: string; ref: PDFRef }[] = []
  const load = async (b: Uint8Array, no: string) => { try { return await PDFDocument.load(b, { ignoreEncryption: false, updateMetadata: false }) } catch { throw new Error(`فایل ${no} رمزدار است یا ساختار آن با ادغام سازگار نیست؛ خروجی ZIP را بگیرید.`) } }
  const cd = cert ? await load(cert, p.freeze.code) : null, count: number[] = []
  for (const [i, f] of files.entries()) count.push((await load(f.bytes, p.docs[i].no)).getPageCount())
  // the list has the same length whatever its page numbers are
  const len = (await PDFDocument.load(await listPdf(r, p, count))).getPageCount(); let at = (cd?.getPageCount() ?? 0) + len + 1; const start = count.map((n) => { const s = at; at += n; return s })
  const add = async (d: PDFDocument, t: string) => { const pp = await out.copyPages(d, d.getPageIndices()); pp.forEach((x, i) => { const g = out.addPage(x); if (!i) marks.push({ t, ref: g.ref }) }) }
  if (cd) await add(cd, `گواهی تثبیت ${p.freeze.code}`)
  await add(await PDFDocument.load(await listPdf(r, p, start)), 'فهرست مدارک')
  for (const [i, f] of files.entries()) await add(await load(f.bytes, p.docs[i].no), `${p.docs[i].no} Rev ${p.docs[i].rev}`)
  const c = out.context, root = c.nextRef(), refs = marks.map(() => c.nextRef())
  marks.forEach((m, i) => c.assign(refs[i], c.obj({ Title: PDFHexString.fromText(m.t), Parent: root, Dest: [m.ref, PDFName.of('Fit')], ...(i ? { Prev: refs[i - 1] } : {}), ...(i < refs.length - 1 ? { Next: refs[i + 1] } : {}) })))
  c.assign(root, c.obj({ Type: 'Outlines', First: refs[0], Last: refs[refs.length - 1], Count: PDFNumber.of(refs.length) })); out.catalog.set(PDFName.of('Outlines'), root); out.catalog.set(PDFName.of('Lang'), PDFString.of('fa'))
  out.setTitle(r.code); saveFile(await out.save() as BlobPart, `${r.code}.pdf`, 'application/pdf')
  return cert ? null : NOTE
}
