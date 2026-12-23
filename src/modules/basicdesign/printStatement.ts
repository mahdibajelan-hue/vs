import { openPrintDocument } from '../../lib/printWindow'
import { reportPaperHtml } from '../../lib/reportPaper'
import { jalaliText } from '../execution/lib/periods'
import { canonDiscipline } from '../engineering/lib/disciplines'
import { BD_STATUS_FA, groupBy, STEP_FA, totalRows, type BdLine, type BdStatement } from './bdCore'

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const fa = (n: number, d = 0) => n.toLocaleString('fa-IR', { maximumFractionDigits: d })
const rial = (n: number) => (n < 0 ? `(${fa(-Math.round(n))})` : fa(Math.round(n)))
const CSS = `.st-sum td{font-size:10pt}.st-sum tr.sum td{font-weight:800;background:#e8eaf6}.st-sum tr.key td{font-weight:900;background:#1e2a5a;color:#fff}
tr.g td{font-weight:800;background:#e8eaf6!important}td.num{direction:ltr}h2{font-size:11.5pt;margin:6mm 0 1mm;color:#1e2a5a}
.st-sign{display:grid;grid-template-columns:repeat(3,1fr);gap:5mm;margin-top:9mm;break-inside:avoid}.st-sign div{border:1px solid #b9bfd6;border-radius:6px;min-height:26mm;padding:2mm 3mm;font-weight:700}`

/** the paper statement: letterhead, the summary with deductions, the documents by discipline, and the signature boxes */
export function printBdStatement(s: BdStatement, lines: BdLine[], project: string): boolean {
  const c = s.terms
  const summary = totalRows(s.totals, c).map((r) => `<tr class="${r.kind ?? ''}"><td>${esc(r.label)}</td><td class="num">${r.rate != null ? `${fa(r.rate, 2)}٪` : ''}</td><td class="num">${rial(r.value)}</td></tr>`).join('')
  const body = groupBy(lines, (l) => canonDiscipline(l.discipline, l.docNo)).map(([g, ls]) => {
    const sum = (f: (l: BdLine) => number) => rial(ls.reduce((a, l) => a + f(l), 0))
    return `<tr class="g"><td colspan="4">${esc(g)}</td><td class="num">${sum((l) => l.amount)}</td><td></td><td></td><td class="num">${sum((l) => l.cumAmount)}</td><td class="num">${sum((l) => l.prevAmount)}</td><td class="num">${sum((l) => l.cumAmount - l.prevAmount)}</td></tr>` +
      ls.map((l, i) => `<tr><td class="num">${fa(i + 1)}</td><td class="code">${esc(l.docNo)}</td><td>${esc(l.title)}</td><td class="num">${fa(l.share, 2)}٪</td><td class="num">${rial(l.amount)}</td><td>${STEP_FA[l.step]}</td><td class="num">${fa(l.pct, 1)}٪</td><td class="num">${rial(l.cumAmount)}</td><td class="num">${rial(l.prevAmount)}</td><td class="num"><b>${rial(l.cumAmount - l.prevAmount)}</b></td></tr>`).join('')
  }).join('')
  const html = reportPaperHtml({
    title: `صورت‌وضعیت شمارهٔ ${fa(s.no)} — خدمات طراحی پایه`, project, landscape: true, css: CSS,
    meta: [['تاریخ مبنا', jalaliText(s.cutoff)], ['شمارهٔ قرارداد', c.contractNo || '—'], ['وضعیت', BD_STATUS_FA[s.status]]],
    facts: [`مشاور: ${c.consultant || '—'}`, `مبلغ قرارداد: ${rial(c.amount)} ریال`, `پیشرفت تجمعی: ${c.amount ? fa((s.totals.cum / c.amount) * 100, 2) : '—'}٪`, s.prevCutoff ? `صورت‌وضعیت قبلی تا ${jalaliText(s.prevCutoff)}` : 'نخستین صورت‌وضعیت'],
    body: `<h2>خلاصهٔ مبالغ (ریال)</h2><table class="st-sum"><thead><tr><th>شرح</th><th class="num">نرخ</th><th class="num">مبلغ</th></tr></thead><tbody>${summary}</tbody></table>
<h2>ریز مدارک تا پایان ${jalaliText(s.cutoff)}</h2><table><thead><tr><th>ردیف</th><th>شماره مدرک</th><th>عنوان</th><th class="num">سهم</th><th class="num">مبلغ مدرک</th><th>مرحله</th><th class="num">پیشرفت</th><th class="num">تجمعی</th><th class="num">قبلی</th><th class="num">این صورت‌وضعیت</th></tr></thead><tbody>${body}</tbody></table>
<div class="st-sign"><div>تهیه‌کننده (مشاور طراحی پایه)</div><div>بررسی‌کننده</div><div>تأییدکننده (کارفرما)</div></div>`,
  })
  return openPrintDocument(html, { print: true })
}
