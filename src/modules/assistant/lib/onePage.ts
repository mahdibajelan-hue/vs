/** One project on one printed page: the recorded figures, each with its source and date, and the most pressing records. Written only from the sheets the person may see. */
import vazirArabic from '@fontsource-variable/vazirmatn/files/vazirmatn-arabic-wght-normal.woff2?url'
import vazirLatin from '@fontsource-variable/vazirmatn/files/vazirmatn-latin-wght-normal.woff2?url'
import { formatJalaliFa } from '../../../lib/jalali'
import { PARTY_ROW_CSS, partySlot } from '../../../lib/partyHead'
import { openPrintDocument } from '../../../lib/printWindow'
import { excerpt } from './brief'
import { METRICS } from './metrics'
import { fa, items, lateText, nice, proof, read, say, isoIn, type Page } from './read'
import type { ItemKind } from './sheets'

const abs = (u: string) => new URL(u, location.href).href
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string)
const PARTS: [string, string[]][] = [['وضعیت کلی', ['health', 'actual', 'planned', 'gap', 'spi', 'cpi']], ['کار', ['eng', 'proc', 'cons', 'report_compliance', 'weld_repair', 'late_shipments']], ['ریسک و تعهد', ['issues_open', 'issues_critical', 'issues_overdue', 'risks_open', 'risks_critical', 'act_overdue', 'dec_overdue']], ['قرارداد و تغییر', ['contract_value', 'changes_cost', 'changes_days', 'changes_open']]]
const LISTS: [string, 'issues' | 'risk' | 'project', ItemKind][] = [['مسائل مهم باز', 'issues', 'issue'], ['ریسک‌های مهم', 'risk', 'risk'], ['تصمیم‌ها و اقدام‌های معوق', 'project', 'decision']]
export function pageHtml(p: Page): string {
  let n = 0; const notes: string[] = [], mark = (t: string) => { const i = notes.indexOf(t); if (i >= 0) return i + 1; notes.push(t); return notes.length }
  const parts = PARTS.map(([title, ids]) => {
    const rows = ids.filter((id) => METRICS[id]).flatMap((id) => { const g = read(p, id); if (g.state !== 'ok') return []; n++; const e = proof(id, g.fact); return [`<tr><td>${esc(nice(id))}</td><td class="v"><span>${esc(say(id, g.value))}</span><sup>${fa(mark(`${e.source}${e.asOf ? `، ${formatJalaliFa(e.asOf.slice(0, 10))}` : ''}`))}</sup></td></tr>`] })
    return rows.length ? `<section><h2>${title}</h2><table>${rows.join('')}</table></section>` : ''
  }).join('')
  const lists = LISTS.map(([title, d, kind]) => {
    const rows = [...items(p, d, kind), ...(kind === 'decision' ? items(p, d, 'action') : [])].slice(0, 4)
    return rows.length ? `<section><h2>${title}</h2><ul>${rows.map((i) => `<li>${esc(excerpt(isoIn(i.text), 110))}<small>${esc([i.owner ? `مسئول: ${i.owner}` : '', lateText(i.late)].filter(Boolean).join('، '))}</small></li>`).join('')}</ul></section>` : ''
  }).join('')
  return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>گزارش یک‌برگی ${esc(p.name)}</title><style>
  @font-face { font-family: 'Vazirmatn'; font-weight: 100 900; src: url(${abs(vazirArabic)}) format('woff2'); unicode-range: U+0600-06FF, U+0750-077F, U+200C-200E, U+FB50-FDFF, U+FE70-FEFC; }
  @font-face { font-family: 'Vazirmatn'; font-weight: 100 900; src: url(${abs(vazirLatin)}) format('woff2'); unicode-range: U+0000-00FF, U+2000-206F; }
  @page { size: A4; margin: 12mm; } * { box-sizing: border-box; } body { margin: 0; font-family: Vazirmatn, Tahoma, sans-serif; color: #1b1c2c; font-size: 9pt; line-height: 1.5; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  @media screen { body { max-width: 190mm; margin: 10mm auto; } } ${PARTY_ROW_CSS}
  h1 { font-size: 15pt; margin: 3mm 0 .5mm; line-height: 1.5; } .at { color: #5b6074; margin: 0 0 3mm; font-size: 8.4pt; } .g { columns: 2; column-gap: 7mm; } .g section { margin-bottom: 3mm; }
  h2 { font-size: 10pt; margin: 0 0 1mm; padding-bottom: 1mm; border-bottom: 1px solid #b9bdd0; } section { break-inside: avoid; } table { width: 100%; border-collapse: collapse; } td { padding: .7mm 0; border-bottom: .5px solid #e4e5ee; } .v { text-align: left; font-weight: 650; white-space: nowrap; } sup { font-size: 6pt; color: #5b6074; font-weight: 400; margin-right: 1mm; unicode-bidi: isolate; } .v span { unicode-bidi: isolate; }
  ul { margin: 0; padding: 0; list-style: none; } li { padding: .9mm 0; border-bottom: .5px solid #e4e5ee; } small { display: block; color: #5b6074; font-size: 7.6pt; } ol { margin: 0; padding-right: 5mm; columns: 3; color: #5b6074; font-size: 7pt; list-style: persian; } .src { margin-top: 1mm; } .src li { padding: 0; }
  </style></head><body>${partySlot(p.id)}<h1>گزارش یک‌برگی ${esc(p.name)}</h1><p class="at">${p.live ? 'عددهای همین لحظه' : 'عددهای ثبت شبانهٔ'} ${esc(formatJalaliFa(p.day))}</p>
  ${n ? '' : '<p>عددی که برای شما باز باشد ثبت نشده است.</p>'}<div class="g">${parts}${lists}</div>${notes.length ? `<section class="src"><h2>منبع عددها</h2><ol>${notes.map((x) => `<li style="border:0">${esc(x)}</li>`).join('')}</ol></section>` : ''}</body></html>`
}
export const printPage = (p: Page): boolean => openPrintDocument(pageHtml(p), { print: true, delay: 700 })
