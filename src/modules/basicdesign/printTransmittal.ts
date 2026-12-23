import { openPrintDocument } from '../../lib/printWindow'
import { reportPaperHtml } from '../../lib/reportPaper'
import { jalaliText } from '../execution/lib/periods'
import { PURPOSE_FA, RESULT_FA } from '../execution/epcTypes'
import { TR_STATE_FA, trState, type BdTransmittal, type TrRow } from './bdFlow'

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const fa = (n: number) => n.toLocaleString('fa-IR')
const CSS = `h2{font-size:11.5pt;margin:6mm 0 1mm;color:#1e2a5a}.tr-note{margin:3mm 0;line-height:2}
.st-sign{display:grid;grid-template-columns:repeat(2,1fr);gap:6mm;margin-top:10mm;break-inside:avoid}.st-sign div{border:1px solid #b9bfd6;border-radius:6px;min-height:28mm;padding:2mm 3mm;font-weight:700}.st-sign small{display:block;font-weight:400;margin-top:1mm}`

/** the transmittal sheet: letterhead, its documents with revision and purpose, the employer's answers so far, and the two signatures */
export function printTransmittal(t: BdTransmittal, rows: TrRow[], project: string, consultant: string): boolean {
  const body = rows.map(({ doc, cycle: c }, i) => `<tr><td class="num">${fa(i + 1)}</td><td class="code">${esc(doc.docNo)}</td><td>${esc(doc.title)}</td><td class="num" dir="ltr">${esc(c.rev)}</td><td>${PURPOSE_FA[c.purpose]}</td><td>${c.result === 'pending' ? '' : esc(RESULT_FA[c.result])}</td><td class="num">${c.resultOn && c.result !== 'withdrawn' ? jalaliText(c.resultOn) : ''}</td></tr>`).join('')
  return openPrintDocument(reportPaperHtml({
    title: 'ترانسمیتال مدارک طراحی پایه', project, css: CSS,
    meta: [['شماره', t.code], ['تاریخ صدور', jalaliText(t.issuedOn)], ['وضعیت', TR_STATE_FA[trState(t, rows)]]],
    facts: [`از: ${consultant || 'مشاور طراح'}`, 'به: کارفرما', `${fa(rows.length)} مدرک`, ...(t.receivedOn ? [`دریافت: ${jalaliText(t.receivedOn)}`] : [])],
    body: `${t.subject ? `<h2>موضوع: ${esc(t.subject)}</h2>` : ''}${t.note ? `<p class="tr-note">${esc(t.note)}</p>` : ''}
<table><thead><tr><th>ردیف</th><th>شماره مدرک</th><th>عنوان</th><th class="num">Rev</th><th>هدف صدور</th><th>وضعیت</th><th class="num">تاریخ پاسخ</th></tr></thead><tbody>${body}</tbody></table>
<div class="st-sign"><div>صادرکننده (مشاور طراح)<small>${esc(t.log.find((x) => x.act === 'issue')?.name ?? '')}</small></div><div>دریافت‌کننده (کارفرما)<small>${esc(t.log.find((x) => x.act === 'receive')?.name ?? '')}</small></div></div>`,
  }), { print: true })
}
