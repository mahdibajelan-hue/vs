/** The cover letter of a review round: its suggested text and the facts under it, in Persian, English or both. No browser parts, so it can be tested. */
import type { EngCycleResult } from '../../execution/epcTypes'
import type { BdComment } from '../bdFlow'
import type { OutLang } from './sheet'
import { W } from '../words'

export type AttachKind = 'marked' | 'clean' | 'sheet' | 'native' | 'file'
export interface LetterFile { kind: AttachKind; path?: string; name?: string }
export interface BdLetter { id: string; cycleId: string; docId: string; lang: OutLang; letterNo: string; letterDate: string | null; recipient: string; subject: string; body: string; signerName: string; signerTitle: string; replyBy: string | null; commentIds: string[]; attachments: LetterFile[]; status: 'draft' | 'issued' | 'void'; filePath: string | null; fileName: string | null; createdAt: string; issuedAt: string | null; log: { at: string; name: string; act: string; note: string }[] }
export const ATTACH: Record<AttachKind, { fa: string; en: string }> = {
  marked: { fa: 'PDF مدرک با کامنت‌ها و نشانه‌گذاری‌ها', en: 'Marked-up document (PDF)' }, clean: { fa: 'PDF تمیز مدرک', en: 'Clean document (PDF)' }, sheet: { fa: 'فهرست کامنت‌ها و پاسخ‌ها (Reply Sheet)', en: 'Comment reply sheet' },
  native: { fa: 'فایل Native مدرک', en: 'Native file' }, file: { fa: 'مستندات تکمیلی', en: 'Supporting document' },
}
export const RESULT2: Record<Exclude<EngCycleResult, 'withdrawn'>, { fa: string; en: string }> = {
  pending: { fa: 'در حال بررسی', en: 'Under review' }, commented: { fa: 'کامنت‌دار', en: 'Commented' }, rejected: { fa: 'ردشده', en: 'Rejected' }, approved_as_noted: { fa: 'تأیید با ملاحظات', en: 'Approved as Noted' }, approved: { fa: 'تأییدشده', en: 'Approved' },
}
export interface LetterFacts { docNo: string; title: string; rev: string; tr: string; trDate: string; result: Exclude<EngCycleResult, 'withdrawn'>; total: number; mandatory: number; replyBy: string }
export const countsOf = (cs: Pick<BdComment, 'mandatory'>[]) => ({ total: cs.length, mandatory: cs.filter((c) => c.mandatory).length })
export const faDigits = (t: string | number) => String(t).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])

export function suggestSubject(l: OutLang, f: LetterFacts): string {
  const p = `نتیجهٔ بازبینی مدرک ${f.docNo} ویرایش ${f.rev}`, e = `Review result of document ${f.docNo}, Rev ${f.rev}`
  return l === 'fa' ? p : l === 'en' ? e : `${p} / ${e}`
}
/** the standard text, with the document and the numbers in it; dates come ready in their own calendar */
export function suggestBody(l: OutLang, f: LetterFacts & { trDateEn: string; replyByEn: string }): string {
  const adv = f.total - f.mandatory, n = faDigits, done = f.result === 'approved'
  const fa = [
    'با سلام و احترام،',
    `پیرو ارسال مدرک «${f.title}» به شمارهٔ ${f.docNo} ویرایش ${f.rev} طی ترانسمیتال ${f.tr} مورخ ${f.trDate}، به آگاهی می‌رساند این مدرک توسط کارشناسان بررسی و نتیجهٔ بازبینی آن «${RESULT2[f.result].fa}» تعیین شد.`,
    f.total ? `نظرات و ملاحظات فنی کارشناسان شامل ${n(f.total)} مورد (${n(f.mandatory)} مورد الزامی و ${n(adv)} مورد توصیه‌ای) در فایل پیوست و به‌صورت نشانه‌گذاری‌شده روی مدرک درج گردیده است.` : '',
    done ? W('خواهشمند است نسخهٔ نهایی مدرک با مهر AFD را همراه فایل Native ارسال فرمایید.')
      : `خواهشمند است ضمن بررسی موارد مذکور، نسبت به اعمال اصلاحات لازم یا ارائهٔ پاسخ فنی مستدل به هر یک از موارد اقدام و نسخهٔ اصلاح‌شدهٔ مدرک را${f.replyBy ? ` حداکثر تا تاریخ ${f.replyBy}` : ''} جهت بررسی مجدد ارسال فرمایید.`,
  ].filter(Boolean).join('\n')
  const en = [
    'Dear Sir or Madam,',
    `With reference to document "${f.docNo}", Rev ${f.rev}, submitted under transmittal ${f.tr} dated ${f.trDateEn}, please be informed that the document has been reviewed and its status is "${RESULT2[f.result].en}".`,
    f.total ? `The technical comments, ${f.total} in total (${f.mandatory} mandatory and ${adv} advisory), are given in the attached files and marked on the document.` : '',
    done ? W('Kindly submit the final document bearing the AFD stamp, together with its native file.')
      : `You are kindly requested to incorporate the necessary corrections or provide a justified technical reply to each comment, and to resubmit the revised document for review${f.replyByEn ? ` no later than ${f.replyByEn}` : ''}.`,
  ].filter(Boolean).join('\n')
  return l === 'fa' ? fa : l === 'en' ? en : `${fa}\n\n${en}`
}

// ── Word
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!)).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
const FA = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/
export interface RunOpts { size?: number; bold?: boolean; color?: string }
/** the runs of a text for Word: Persian parts marked right-to-left, English words and numbers between them not */
export function docxRuns(text: string, rtl: boolean, o: RunOpts = {}): string {
  const sz = Math.round((o.size ?? 11.5) * 2), parts = rtl ? text.match(/[A-Za-z0-9][^\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc«»؛،()]*[A-Za-z0-9"'%]|[A-Za-z0-9]|[^A-Za-z0-9]+/g) ?? [] : [text]
  return parts.map((t) => `<w:r><w:rPr><w:rFonts w:ascii="Vazirmatn" w:hAnsi="Vazirmatn" w:cs="Vazirmatn"/>${o.bold ? '<w:b/><w:bCs/>' : ''}${o.color ? `<w:color w:val="${o.color}"/>` : ''}<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>${rtl && (FA.test(t) || !/[A-Za-z0-9]/.test(t)) ? '<w:rtl/>' : ''}</w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`).join('')
}
export const docxPara = (text: string, rtl: boolean, o: RunOpts & { align?: 'start' | 'center' | 'end' | 'both'; after?: number; line?: number } = {}) =>
  `<w:p><w:pPr><w:bidi${rtl ? '' : ' w:val="0"'}/><w:spacing w:after="${o.after ?? 120}" w:line="${o.line ?? 340}" w:lineRule="auto"/><w:jc w:val="${o.align ?? 'start'}"/></w:pPr>${docxRuns(text, rtl, o)}</w:p>`
export interface LetterModel { rtl: boolean; company: string; meta: [string, string][]; recipient: string; subject: string; body: { t: string; rtl: boolean }[]; facts: [string, string][]; attachTitle: string; attachments: string[]; signer: string; signerTitle: string; /** the signer's own picture (data URL), put when the letter is issued */ url?: string; sign?: string | null; foot: string }
/** the main part of the letter's .docx */
export function letterXml(m: LetterModel): string {
  const cell = (t: string, w: number, bold: boolean) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${bold ? '<w:shd w:val="clear" w:color="auto" w:fill="F1F3FA"/>' : ''}</w:tcPr>${docxPara(t, m.rtl, { size: 10, bold, after: 40, line: 300 })}</w:tc>`
  const edge = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((k) => `<w:${k} w:val="single" w:sz="4" w:color="C9CEDF"/>`).join('')
  const table = `<w:tbl><w:tblPr>${m.rtl ? '<w:bidiVisual/>' : ''}<w:tblW w:w="9360" w:type="dxa"/><w:tblBorders>${edge}</w:tblBorders><w:tblCellMar><w:left w:w="110" w:type="dxa"/><w:right w:w="110" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="2700"/><w:gridCol w:w="6660"/></w:tblGrid>${m.facts.map(([k, v]) => `<w:tr>${cell(k, 2700, true)}${cell(v, 6660, false)}</w:tr>`).join('')}</w:tbl>`
  const body = [
    ...m.meta.map(([k, v]) => docxPara(`${k}: ${v}`, m.rtl, { size: 10, align: 'end', after: 20, line: 280 })),
    docxPara(m.recipient, m.rtl, { bold: true, size: 12.5, after: 60 }), docxPara(m.subject, m.rtl, { bold: true, after: 200 }),
    ...m.body.map((p) => docxPara(p.t, p.rtl, { align: 'both', after: 140, line: 400 })), table, docxPara('', m.rtl, { after: 60 }),
    ...(m.attachments.length ? [docxPara(m.attachTitle, m.rtl, { bold: true, size: 10.5, after: 40 }), ...m.attachments.map((a, i) => docxPara(`${m.rtl ? faDigits(i + 1) : i + 1}. ${a}`, m.rtl, { size: 10.5, after: 20, line: 300 }))] : []),
    docxPara(m.signer, m.rtl, { bold: true, align: 'end', after: 20 }).replace('<w:spacing ', '<w:spacing w:before="700" '), docxPara(m.signerTitle, m.rtl, { size: 10.5, align: 'end' }),
  ].join('')
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${body}<w:sectPr><w:headerReference w:type="default" r:id="rId1"/><w:footerReference w:type="default" r:id="rId2"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1900" w:right="1270" w:bottom="1100" w:left="1270" w:header="560" w:footer="500" w:gutter="0"/>${m.rtl ? '<w:bidi/>' : ''}</w:sectPr></w:body></w:document>`
}
/** Word keeps an embedded font with its first 32 bytes mixed with a key (ECMA-376 part 4, 2.8.1) */
export function hideFont(font: Uint8Array, guid: string): Uint8Array {
  const key = guid.replace(/[{}-]/g, '').match(/../g)!.map((h) => parseInt(h, 16)).reverse(), out = Uint8Array.from(font)
  for (let i = 0; i < 32; i++) out[i] ^= key[i % 16]
  return out
}
