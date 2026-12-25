import { openPrintDocument } from '../../../lib/printWindow'
import { reportPaperHtml } from '../../../lib/reportPaper'
import { supabase } from '../../../lib/supabaseClient'
import { tehranDateTime } from '../../../lib/today'
import type { EngDocRow } from '../../execution/epcTypes'
import { jalaliText } from '../../execution/lib/periods'
import type { PaperSign } from '../printTransmittal'
import { ANSWER_FA, dueOf, type Pack } from './freezeCore'
import { T, W } from '../words'
import { corMarkHtml } from '../../correspondence/lib/corMark'

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!)), fa = (n: number) => n.toLocaleString('fa-IR')
const CSS = `.pk{line-height:2.1;margin:4mm 0;white-space:pre-line}.sg{margin:8mm 0 0 auto;width:62mm;text-align:center;break-inside:avoid;font-weight:700}.sg img{display:block;max-width:80%;height:20mm;object-fit:contain;margin:1mm auto;mix-blend-mode:multiply}.sg small{display:block;font-weight:400}`
/** the official package: the letter with its list of documents, and the answers received so far */
export async function printPack(k: Pack, byId: Map<string, EngDocRow>, project: string, projectId: string): Promise<void> {
  const { data } = await supabase.rpc(T('ex_bd_paper_signs'), { p_ref: k.id }), s = ((data ?? []) as PaperSign[]).find((x) => x.kind === 'pack'), any = k.items.some((i) => i.answer !== 'none')
  const rows = k.items.map((i, n) => { const d = byId.get(i.doc_id); return `<tr><td class="num">${fa(n + 1)}</td><td class="code">${esc(d?.docNo ?? '')}</td><td>${esc(d?.title ?? '')}</td><td class="num" dir="ltr">${esc(i.rev)}</td>${any ? `<td>${i.answer === 'none' ? '' : ANSWER_FA[i.answer]}</td><td class="num">${i.answer_on ? jalaliText(i.answer_on) : ''}</td>` : ''}</tr>` }).join('')
  openPrintDocument(reportPaperHtml({
    title: W('نظرخواهی از بهره‌بردار — طراحی پایه'), project, projectId, css: CSS, meta: [['شماره', k.letter_no], ['تاریخ', jalaliText(k.letter_date)], ['بسته', k.code]], facts: [`گیرنده: ${k.recipient}`, `${fa(k.items.length)} مدرک`, `مهلت پاسخ: ${fa(k.days)} روز کاری، تا ${jalaliText(dueOf(k))}`],
    body: `<h2>موضوع: ${esc(k.subject)}</h2><p class="pk">${esc(k.body)}</p><table><thead><tr><th>ردیف</th><th>شماره مدرک</th><th>عنوان</th><th class="num">Rev</th>${any ? '<th>پاسخ</th><th class="num">تاریخ پاسخ</th>' : ''}</tr></thead><tbody>${rows}</tbody></table>
<div class="sg">${esc(s?.name || k.sent_name)}<small>${esc(s?.title ?? '')}</small>${s?.image?.startsWith('data:image/') ? `<img src="${esc(s.image)}" alt="">` : ''}<small>${tehranDateTime(k.sent_at)}</small></div>`,
  }), { print: true, mark: corMarkHtml(T('ex_bd_packs') === 'ex_bd_packs' ? 'bd_pack' : 'dd_pack', k.id) })
}
