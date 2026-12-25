import { openPrintDocument } from '../../lib/printWindow'
import { reportPaperHtml } from '../../lib/reportPaper'
import { jalaliText } from '../execution/lib/periods'
import { PURPOSE_FA, RESULT_FA } from '../execution/epcTypes'
import { TR_STATE_FA, trState, type BdTransmittal, type TrRow } from './bdFlow'
import { T, W } from './words'
import { corMarkHtml } from '../correspondence/lib/corMark'
import { signBox, SIGN_CSS, type PaperSign } from '../correspondence/lib/signBoxes'

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const fa = (n: number) => n.toLocaleString('fa-IR')
const CSS = `h2{font-size:11.5pt;margin:6mm 0 1mm;color:#1e2a5a}.tr-note{margin:3mm 0;line-height:2}
${SIGN_CSS}`

export type { PaperSign }
/** the transmittal sheet: the three parties, its documents with revision and purpose, the employer's answers so far, and the two signatures */
export function printTransmittal(t: BdTransmittal, rows: TrRow[], project: string, projectId: string, consultant: string, signs: PaperSign[] = []): boolean {
  const body = rows.map(({ doc, cycle: c }, i) => `<tr><td class="num">${fa(i + 1)}</td><td class="code">${esc(doc.docNo)}</td><td>${esc(doc.title)}</td><td class="num" dir="ltr">${esc(c.rev)}</td><td>${PURPOSE_FA[c.purpose]}</td><td>${c.result === 'pending' ? '' : esc(RESULT_FA[c.result])}</td><td class="num">${c.resultOn && c.result !== 'withdrawn' ? jalaliText(c.resultOn) : ''}</td></tr>`).join('')
  return openPrintDocument(reportPaperHtml({
    title: W('ترانسمیتال مدارک طراحی پایه'), project, projectId, css: CSS,
    meta: [['شماره', t.code], ['تاریخ صدور', jalaliText(t.issuedOn)], ['وضعیت', TR_STATE_FA[trState(t, rows)]]],
    facts: [`از: ${consultant || W('مشاور طراح')}`, W('به: کارفرما'), `${fa(rows.length)} مدرک`, ...(t.receivedOn ? [`دریافت: ${jalaliText(t.receivedOn)}`] : [])],
    body: `${t.subject ? `<h2>موضوع: ${esc(t.subject)}</h2>` : ''}${t.note ? `<p class="tr-note">${esc(t.note)}</p>` : ''}
<table><thead><tr><th>ردیف</th><th>شماره مدرک</th><th>عنوان</th><th class="num">Rev</th><th>هدف صدور</th><th>وضعیت</th><th class="num">تاریخ پاسخ</th></tr></thead><tbody>${body}</tbody></table>
<div class="st-sign">${signBox(W('صادرکننده (مشاور طراح)'), signs.find((x) => x.kind === 'tr_issue'), t.log.find((x) => x.act === 'issue')?.name ?? '')}${signBox(W('دریافت‌کننده (کارفرما)'), signs.find((x) => x.kind === 'tr_receive'), t.log.find((x) => x.act === 'receive')?.name ?? '')}</div>`,
  }), { print: true, mark: corMarkHtml(T('ex_bd_transmittals') === 'ex_bd_transmittals' ? 'bd_transmittal' : 'dd_transmittal', t.id) })
}
