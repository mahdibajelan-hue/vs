/** Everything a review round gives out: the reply sheet (Excel, PDF), the marked-up PDF, the cover letter (Word, PDF) and the package of a letter with its attachments. */
import type { PaperParty } from '../../../lib/partyHead'
import { partiesOf } from '../../../lib/paperParties'
import { COMPANY_EN, COMPANY_FA } from '../../../lib/reportPaper'
import type { EngCycleRow, EngDocRow } from '../../execution/epcTypes'
import { jalaliText } from '../../execution/lib/periods'
import type { BdComment } from '../bdFlow'
import regular from 'vazirmatn/fonts/ttf/Vazirmatn-Regular.ttf?url'
import bold from 'vazirmatn/fonts/ttf/Vazirmatn-Bold.ttf?url'
import logoUrl from '../../office/assets/nigc-logo.png?url'
import { dirOf } from './faText'
import { ATTACH, faDigits, hideFont, letterXml, docxRuns, RESULT2, type BdLetter, type LetterModel } from './letterCore'
import { markedPdf } from './markedPdf'
import { Paper, saveFile } from './paper'
import type { Geom, Shape } from './reviewCore'
import { HEAD, say, sheetLines, type OutLang, type SheetLine } from './sheet'

export interface OutCtx { projectId: string; doc: EngDocRow; cycle: EngCycleRow; replies: Map<string, BdComment[]>; project: string; today: string; tr: { code: string; issuedOn: string } | undefined; placeOf: (c: BdComment) => { page: number; shape: Shape; geom: Geom } | null; fileUrl: (path: string) => Promise<string | null> }
export const dateIn = (l: OutLang, iso: string) => (l === 'en' ? iso : jalaliText(iso))
const digitsIn = (l: OutLang) => (t: string) => (l === 'en' ? t : faDigits(t))
const linesFor = (x: { doc: EngDocRow; replies: Map<string, BdComment[]> }, roots: BdComment[], l: OutLang) => sheetLines(roots, x.replies, x.doc, l, (d) => dateIn(l, d), digitsIn(l))
const get = async (u: string) => { const r = await fetch(u); if (!r.ok) throw new Error('فایل از سرور دریافت نشد.'); return new Uint8Array(await r.arrayBuffer()) }
export const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', PDF = 'application/pdf'

// ── the marked-up document
export async function markedOf(x: OutCtx, roots: BdComment[], lang: OutLang, withTable = true): Promise<Uint8Array> {
  const url = x.cycle.filePath ? await x.fileUrl(x.cycle.filePath) : null; if (!url) throw new Error('فایل PDF این ارسال در دسترس نیست.')
  const src = await get(url)
  return markedPdf(src.buffer as ArrayBuffer, { lang, roots, lines: linesFor(x, roots, lang), placeOf: x.placeOf, docNo: x.doc.docNo, title: `${x.doc.title} — ${x.project}`, rev: x.cycle.rev, date: dateIn(lang, x.today), digits: digitsIn(lang), withTable, parties: withTable ? await partiesOf(x.projectId) : undefined })
}

// ── the reply sheet
const COLS: { k: keyof typeof HEAD; f: keyof SheetLine; w: number; xl: number; mid?: boolean }[] = [
  { k: 'no', f: 'no', w: 5.4, xl: 7, mid: true }, { k: 'docNo', f: 'docNo', w: 11, xl: 21 }, { k: 'title', f: 'title', w: 12, xl: 24 }, { k: 'rev', f: 'rev', w: 6, xl: 7, mid: true }, { k: 'page', f: 'page', w: 6.6, xl: 9, mid: true }, { k: 'disc', f: 'disc', w: 9.4, xl: 14 }, { k: 'kind', f: 'kind', w: 12, xl: 18 }, { k: 'level', f: 'level', w: 9, xl: 12 },
  { k: 'body', f: 'body', w: 26, xl: 46 }, { k: 'answer', f: 'answer', w: 23, xl: 42 }, { k: 'state', f: 'state', w: 9.6, xl: 15 }, { k: 'result', f: 'result', w: 12, xl: 24 }, { k: 'owner', f: 'owner', w: 8.6, xl: 15 }, { k: 'due', f: 'due', w: 8.6, xl: 13, mid: true },
]
export interface SheetSet { doc: EngDocRow; roots: BdComment[]; replies: Map<string, BdComment[]> }
const TITLE = { fa: 'فهرست کامنت‌ها و پاسخ‌ها', en: 'Comment Reply Sheet' }
export async function sheetXlsx(sets: SheetSet[], o: { lang: OutLang; project: string; today: string }): Promise<ArrayBuffer> {
  const { default: ExcelJS } = await import('exceljs'), wb = new ExcelJS.Workbook(), rtl = o.lang !== 'en', lines = sets.flatMap((s) => linesFor(s, s.roots, o.lang))
  const ws = wb.addWorksheet('Reply Sheet', { views: [{ rightToLeft: rtl, state: 'frozen', ySplit: 4 }], pageSetup: { orientation: 'landscape', paperSize: 8 as never, // A3
      fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '4:4', margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.5, header: 0.2, footer: 0.2 } }, headerFooter: { oddFooter: '&C&P / &N' } })
  ws.columns = COLS.map((c) => ({ width: c.xl }))
  const last = ws.getColumn(COLS.length).letter
  for (const [i, t] of [o.project, say(o.lang, TITLE), dateIn(o.lang, o.today)].entries()) { ws.mergeCells(`A${i + 1}:${last}${i + 1}`); const c = ws.getCell(`A${i + 1}`); c.value = t; c.font = { name: 'Tahoma', size: i === 1 ? 14 : 10, bold: i < 2, color: { argb: 'FF1E2A5A' } }; c.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: rtl ? 'rtl' : 'ltr' } }
  ws.getRow(2).height = 26
  const h = ws.getRow(4); h.values = COLS.map((c) => say(o.lang, HEAD[c.k], '\n')); h.height = o.lang === 'both' ? 32 : 22
  h.eachCell((c) => { c.font = { name: 'Tahoma', size: 9, bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E2A5A' } }; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true } })
  const edge = { style: 'thin' as const, color: { argb: 'FFD3D7E6' } }
  for (const l of lines) {
    // a text that begins with = + - @ stays a text
    const r = ws.addRow(COLS.map((c) => String(l[c.f])))
    r.eachCell({ includeEmpty: true }, (c, i) => { const col = COLS[i - 1], t = String(c.value ?? ''); c.font = { name: 'Tahoma', size: 9, bold: col.f === 'no' || (col.f === 'level' && l.mandatory), color: { argb: col.f === 'state' ? `FF${l.color.slice(1)}` : 'FF16182A' } }; c.border = { top: edge, left: edge, bottom: edge, right: edge }; const rt = t ? dirOf(t) === 'rtl' : rtl; c.alignment = { vertical: 'top', wrapText: true, horizontal: col.mid ? 'center' : rt ? 'right' : 'left', readingOrder: rt ? 'rtl' : 'ltr' } })
  }
  ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4 + lines.length, column: COLS.length } }
  return await wb.xlsx.writeBuffer() as ArrayBuffer
}
export async function sheetPdf(sets: SheetSet[], o: { lang: OutLang; project: string; today: string; sub: string; parties?: PaperParty[] }): Promise<Uint8Array> {
  const en = o.lang === 'en', d = digitsIn(o.lang), lines = sets.flatMap((s) => linesFor(s, s.roots, o.lang)), one = sets.length === 1
  // the document's number and title stand once in the heading when the sheet is about a single document
  const cols = COLS.filter((c) => !(one && (c.k === 'docNo' || c.k === 'title')))
  const p = await Paper.create({ dir: en ? 'ltr' : 'rtl', landscape: true, title: say(o.lang, TITLE), sub: o.sub, parties: o.parties, company: en ? COMPANY_EN : COMPANY_FA, meta: [[en ? 'Date' : 'تاریخ', dateIn(o.lang, o.today)], [en ? 'Comments' : 'تعداد کامنت', d(String(lines.length))]], foot: `${one ? `${sets[0].doc.title} — ` : ''}${o.project}`, digits: (n) => d(String(n)), pageWord: (n, all) => (en ? `Page ${n} of ${all}` : `صفحهٔ ${n} از ${all}`) })
  p.table(cols.map((c) => ({ title: say(o.lang, HEAD[c.k], '\n'), w: c.w, align: c.mid ? 'center' as const : undefined })), lines.map((l) => cols.map((c) => (c.f === 'state' ? { t: l.state, color: l.color, bold: true } : c.f === 'no' ? { t: l.no, bold: true } : c.f === 'level' ? { t: l.level, bold: l.mandatory } : String(l[c.f])))), 7.8)
  p.finish()
  return p.doc.save()
}

// ── the cover letter
export function letterModel(l: BdLetter, x: OutCtx, comments: BdComment[]): LetterModel {
  const L = l.lang, en = L === 'en', d = digitsIn(L), T = (fa: string, e: string) => say(L, { fa, en: e }), mand = comments.filter((c) => c.mandatory).length, res = x.cycle.result === 'withdrawn' ? 'pending' : x.cycle.result
  return {
    rtl: !en, company: en ? COMPANY_EN : COMPANY_FA, meta: [[T('شماره', 'No.'), l.letterNo || '………'], [T('تاریخ', 'Date'), l.letterDate ? dateIn(L, l.letterDate) : '………'], [T('پیوست', 'Attachments'), l.attachments.length ? d(String(l.attachments.length)) : en ? 'None' : 'ندارد']],
    recipient: l.recipient, subject: `${T('موضوع', 'Subject')}: ${l.subject}`, body: l.body.split('\n').map((t) => ({ t, rtl: t.trim() ? dirOf(t) === 'rtl' : !en })),
    facts: [[T('شماره و عنوان مدرک', 'Document'), `${x.doc.docNo} — ${x.doc.title}`], [T('ویرایش مورد بررسی', 'Reviewed revision'), `Rev ${x.cycle.rev}`], ...(x.tr ? [[T('مرجع ارسال', 'Reference'), `${x.tr.code} · ${dateIn(L, x.tr.issuedOn)}`] as [string, string]] : []), [T('نتیجهٔ بازبینی', 'Review result'), say(L, RESULT2[res])],
      [T('تعداد کامنت', 'Comments'), en ? `${comments.length} (${mand} mandatory)` : d(`${comments.length} مورد (${mand} الزامی)`)], ...(l.replyBy ? [[T('مهلت پاسخ یا ارسال مجدد', 'Reply due'), dateIn(L, l.replyBy)] as [string, string]] : [])],
    attachTitle: `${T('پیوست‌ها', 'Attachments')}:`, attachments: l.attachments.map((a) => (a.kind === 'file' ? a.name ?? '' : `${say(L, ATTACH[a.kind])}`)), signer: l.signerName, signerTitle: l.signerTitle, foot: `${x.doc.docNo} · ${x.project}`,
  }
}
export async function letterPdf(m: LetterModel): Promise<Uint8Array> {
  const dir = m.rtl ? 'rtl' as const : 'ltr' as const, d = (n: number) => (m.rtl ? faDigits(n) : String(n))
  const p = await Paper.create({ dir, title: '', company: m.company, meta: m.meta, foot: m.foot, digits: d, pageWord: (n, all) => (m.rtl ? `صفحهٔ ${n} از ${all}` : `Page ${n} of ${all}`) })
  p.gap(8); p.text(m.recipient, { size: 12, bold: true, dir, after: 2 }); p.text(m.subject, { size: 10.8, bold: true, dir, after: 8 })
  for (const x of m.body) p.text(x.t, { size: 10.8, dir: x.rtl ? 'rtl' : 'ltr', after: 4 })
  p.gap(6); p.table([{ title: '', w: 28 }, { title: '', w: 72 }], m.facts.map(([k, v]) => [{ t: k, bold: true, dir }, { t: v, dir }]), 9.2, false)
  if (m.attachments.length) { p.text(m.attachTitle, { size: 9.8, bold: true, dir }); m.attachments.forEach((a, i) => p.text(`${d(i + 1)}. ${a}`, { size: 9.8, dir, lead: 17 })) }
  p.room(110); if (m.url) p.qr(m.url, m.rtl ? p.W - p.M - 62 : p.M, p.y - 14, 62)
  if (m.sign) await p.picture(m.sign, 62); else p.gap(34); p.text(m.signer, { size: 11, bold: true, dir, align: 'end' }); if (m.signerTitle) p.text(m.signerTitle, { size: 10, dir, align: 'end' })
  p.finish()
  return p.doc.save()
}
const GUIDS = ['{6F1D2C3A-8B4E-4F57-9A60-1C2D3E4F5A6B}', '{7A2E3D4B-9C5F-4068-AB71-2D3E4F5A6B7C}']
export async function letterDocx(m: LetterModel): Promise<Uint8Array> {
  const { default: JSZip } = await import('jszip'), z = new JSZip(), W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"', X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const [r, b, logo] = await Promise.all([get(regular), get(bold), get(logoUrl)]), rels = (a: [string, string, string][]) => `${X}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${a.map(([id, t, to]) => `<Relationship Id="${id}" Type="${REL}/${t}" Target="${to}"/>`).join('')}</Relationships>`
  const img = await createImageBitmap(new Blob([logo as BlobPart])), hE = 540000, wE = Math.round((img.width / img.height) * hE)
  z.file('[Content_Types].xml', `${X}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="odttf" ContentType="application/vnd.openxmlformats-officedocument.obfuscatedFont"/>${[['document', 'document.main'], ['header1', 'header'], ['footer1', 'footer'], ['fontTable', 'fontTable'], ['settings', 'settings']].map(([f, t]) => `<Override PartName="/word/${f}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${t}+xml"/>`).join('')}</Types>`)
  z.file('_rels/.rels', rels([['rId1', 'officeDocument', 'word/document.xml']]))
  z.file('word/document.xml', letterXml(m)); z.file('word/_rels/document.xml.rels', rels([['rId1', 'header', 'header1.xml'], ['rId2', 'footer', 'footer1.xml'], ['rId3', 'fontTable', 'fontTable.xml'], ['rId4', 'settings', 'settings.xml']]))
  z.file('word/settings.xml', `${X}<w:settings ${W}><w:embedTrueTypeFonts/></w:settings>`)
  z.file('word/header1.xml', `${X}<w:hdr ${W} xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:p><w:pPr>${m.rtl ? '<w:bidi/>' : ''}<w:pBdr><w:bottom w:val="single" w:sz="10" w:space="6" w:color="1E2A5A"/></w:pBdr></w:pPr><w:r><w:drawing><wp:inline><wp:extent cx="${wE}" cy="${hE}"/><wp:docPr id="1" name="logo"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="logo"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${wE}" cy="${hE}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>${docxRuns(`   ${m.company}`, m.rtl, { bold: true, size: 11, color: '1E2A5A' })}</w:p></w:hdr>`)
  z.file('word/_rels/header1.xml.rels', rels([['rId1', 'image', 'media/logo.png']])); z.file('word/media/logo.png', logo)
  z.file('word/footer1.xml', `${X}<w:ftr ${W}><w:p><w:pPr>${m.rtl ? '<w:bidi/>' : ''}<w:jc w:val="center"/></w:pPr>${docxRuns(`${m.foot}   `, m.rtl, { size: 8, color: '5B6074' })}<w:r><w:rPr><w:sz w:val="16"/><w:szCs w:val="16"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`)
  z.file('word/fontTable.xml', `${X}<w:fonts ${W}><w:font w:name="Vazirmatn"><w:altName w:val="Tahoma"/><w:charset w:val="B2"/><w:family w:val="swiss"/><w:pitch w:val="variable"/><w:embedRegular r:id="rId1" w:fontKey="${GUIDS[0]}"/><w:embedBold r:id="rId2" w:fontKey="${GUIDS[1]}"/></w:font></w:fonts>`)
  z.file('word/_rels/fontTable.xml.rels', rels([['rId1', 'font', 'fonts/font1.odttf'], ['rId2', 'font', 'fonts/font2.odttf']]))
  z.file('word/fonts/font1.odttf', hideFont(r, GUIDS[0])); z.file('word/fonts/font2.odttf', hideFont(b, GUIDS[1]))
  return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}
/** the letter and the files named in it, as one .zip */
export async function letterPackage(l: BdLetter, x: OutCtx, comments: BdComment[]): Promise<Uint8Array> {
  const { default: JSZip } = await import('jszip'), z = new JSZip(), m = letterModel(l, x, comments), base = `${x.doc.docNo}_Rev${x.cycle.rev}`, safe = (t: string) => t.replace(/[\\/:*?"<>|]+/g, '-')
  // an issued letter goes out as the very file that was issued
  const own = l.filePath ? await x.fileUrl(l.filePath) : null
  z.file('01_Letter.pdf', own ? await get(own) : await letterPdf(m)); if (l.status === 'draft') z.file('01_Letter.docx', await letterDocx(m))
  let n = 2; const put = (name: string, b: Uint8Array | ArrayBuffer) => z.file(`${String(n++).padStart(2, '0')}_${safe(name)}`, b)
  const from = async (path: string) => { const u = await x.fileUrl(path); if (!u) throw new Error('یکی از پیوست‌ها در دسترس نیست.'); return get(u) }
  for (const a of l.attachments) {
    if (a.kind === 'marked') put(`${base}_marked.pdf`, await markedOf(x, comments, l.lang))
    else if (a.kind === 'clean' && x.cycle.filePath) put(`${base}.pdf`, await from(x.cycle.filePath))
    else if (a.kind === 'native' && x.cycle.nativePath) put(x.cycle.nativeName ?? `${base}_native`, await from(x.cycle.nativePath))
    else if (a.kind === 'file' && a.path) put(a.name ?? 'attachment', await from(a.path))
    else if (a.kind === 'sheet') { const s = [{ doc: x.doc, roots: comments, replies: x.replies }], o = { lang: l.lang, project: x.project, today: x.today, sub: `${x.doc.docNo} · Rev ${x.cycle.rev}`, parties: await partiesOf(x.projectId) }; put(`${base}_ReplySheet.xlsx`, await sheetXlsx(s, o)); put(`${base}_ReplySheet.pdf`, await sheetPdf(s, o)) }
  }
  return z.generateAsync({ type: 'uint8array' })
}
export { saveFile }
