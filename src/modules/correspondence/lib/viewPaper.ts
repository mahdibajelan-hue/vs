import { supabase } from '../../../lib/supabaseClient'
import { openPrintDocument } from '../../../lib/printWindow'
import { reportPaperHtml } from '../../../lib/reportPaper'
import { PURPOSE_FA } from '../../execution/epcTypes'
import type { EngPurpose } from '../../execution/epcTypes'
import { faDigits, fmtD } from '../../finance/components/fn'
import type { CorLetter, Layout, LetterText } from '../types'
import { corLetterHtml, letterUrl } from './letterPaper'
import { corMarkHtml } from './corMark'
import { isTransmittal } from './model'
import { signBox, SIGN_CSS, type PaperSign } from './signBoxes'

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

/** the documents a transmittal carries */
async function transmittalDocs(id: string): Promise<string> {
  const { data, error } = await supabase.from('ex_eng_doc_cycles').select('rev,purpose,doc:ex_eng_docs!doc_id(doc_no,title)').eq('transmittal_id', id)
  if (error) return '<p>فهرست مدارک خوانده نشد.</p>'
  const rows = (data as unknown as { rev: string | null; purpose: EngPurpose; doc: { doc_no: string; title: string } | null }[]).sort((a, b) => (a.doc?.doc_no ?? '').localeCompare(b.doc?.doc_no ?? ''))
  if (!rows.length) return '<p>فهرست مدارک در ماژول طراحی است و برای شما نمایش داده نمی‌شود.</p>'
  return `<table><thead><tr><th>ردیف</th><th>شماره مدرک</th><th>عنوان</th><th class="num">Rev</th><th>هدف صدور</th></tr></thead><tbody>${rows.map((r, i) => `<tr><td class="num">${faDigits(String(i + 1))}</td><td class="code">${esc(r.doc?.doc_no)}</td><td>${esc(r.doc?.title)}</td><td class="num" dir="ltr">${esc(r.rev)}</td><td>${esc(PURPOSE_FA[r.purpose] ?? '')}</td></tr>`).join('')}</tbody></table>`
}

/** who issued it and who received it, with their signatures */
async function transmittalSigns(l: CorLetter): Promise<string> {
  const { data } = await supabase.rpc('cor_letter_signs', { p_id: l.id }), signs = (Array.isArray(data) ? data : []) as PaperSign[]
  return `<div class="st-sign">${signBox('صادرکننده', signs.find((x) => x.kind === 'tr_issue'), l.fromName)}${signBox('دریافت‌کننده', signs.find((x) => x.kind === 'tr_receive'), '')}</div>`
}

/** A letter that has no stored file, set from what the register holds. Returns false when the browser blocked the window. The window opens inside the click; what needs the server comes into it after. */
export function viewPaper(l: CorLetter, t: LetterText, k: Layout, project: string, projectId: string | undefined): boolean {
  if (isTransmittal(l.sourceModule) && l.sourceId) {
    return openPrintDocument(reportPaperHtml({
      title: 'ترانسمیتال', project, projectId, meta: [['شماره', l.theirNo], ['تاریخ', fmtD(l.letterDate)], ['شمارهٔ ثبت', faDigits(l.no)]],
      facts: [`از: ${[l.fromOrg, l.fromName].filter(Boolean).join('، ')}`, ...(l.status === 'void' ? [`!باطل: ${l.voidReason}`] : [])],
      body: `<p><b>موضوع:</b> ${esc(l.subject)}</p>${t.body.trim() ? `<p>${esc(t.body)}</p>` : ''}`, css: `.docs{padding:0 12mm;background:#fff}@media screen{.docs{max-width:210mm;margin:0 auto}}${SIGN_CSS}`,
    }), { print: true, mark: Promise.all([transmittalDocs(l.sourceId), transmittalSigns(l), corMarkHtml(l.sourceModule!, l.sourceId)]).then(([docs, signs, mark]) => `<div class="docs">${docs}${signs}${mark}</div>`) })
  }
  return openPrintDocument(corLetterHtml({
    ...l, letterDate: l.letterDate, body: t.body.replace(/^\s*با سلام و احترام[؛،.:\s]*/, ''), cc: t.cc, attachNote: t.attachNote, attachments: t.attachments,
  }, k, { project, url: letterUrl(t.code, t.checkCode), note: 'این نسخه از متن ثبت‌شده در دفتر مکاتبات ساخته شده است؛ فایل امضاشدهٔ نامه در سامانه نیست.' }), { print: true, delay: 700 })
}
