import { qrSvg } from '../office/lib/letterhead'
import { AUTH_FA, shortHash, verifyUrl } from '../../lib/esign'
import { tehranDateTime } from '../../lib/today'
import { fullySigned, type BdSigns, type SignerRow } from './signCore'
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
.st-id{display:flex;align-items:center;gap:4mm;margin:4mm 0 0;padding:2mm 3mm;border:1px solid #b9bfd6;border-radius:6px;break-inside:avoid}.st-id svg{width:24mm;height:24mm;display:block;flex:none}.st-id p{margin:0;font-size:8.8pt;line-height:1.9}.st-id b{font-size:10.5pt}.st-id bdi{direction:ltr;unicode-bidi:isolate}.st-id .h{font-family:monospace;font-size:7.6pt;word-break:break-all}
.st-draft{margin:4mm 0 0;padding:1.6mm 3mm;border:1.5px dashed #c2261d;color:#c2261d;border-radius:6px;font-weight:800;font-size:9.6pt}
.st-sign{display:grid;grid-template-columns:repeat(4,1fr);gap:4mm;margin-top:8mm;break-inside:avoid}.st-sign>div{border:1px solid #b9bfd6;border-radius:6px;min-height:40mm;padding:2mm 2.5mm;display:flex;flex-direction:column;gap:.6mm;font-size:8pt;break-inside:avoid}.st-sign h3{margin:0;font-size:8.8pt;color:#1e2a5a;line-height:1.6}.st-sign b{font-size:9.6pt}.st-sign .pic{flex:1;min-height:16mm;display:grid;place-items:center}.st-sign img{max-width:100%;max-height:18mm;mix-blend-mode:multiply}.st-sign .ok{font-weight:700}.st-sign bdi{direction:ltr;unicode-bidi:isolate}`

const DEFAULT_TITLES = ['تهیه‌کننده', 'بررسی‌کنندهٔ اول', 'بررسی‌کنندهٔ دوم', 'بررسی‌کنندهٔ سوم']
const box = (g: SignerRow) => `<div><h3>${esc(g.title)}</h3><b>${esc(g.name)}</b><div class="pic">${g.state === 'signed' && g.image?.startsWith('data:image/') ? `<img src="${esc(g.image)}" alt="">` : ''}</div>${
  g.state === 'signed' ? `<span class="ok">امضای الکترونیک شد</span><span>${g.at ? tehranDateTime(g.at) : ''}</span>${g.auth ? `<span>${esc(AUTH_FA[g.auth] ?? g.auth)}</span>` : ''}${g.seal ? `<span>مهر: <bdi>${esc(shortHash(g.seal))}</bdi></span>` : ''}` : g.state === 'rejected' ? '<span>برگشت داده شد</span>' : '<span>امضا نشده</span>'}</div>`
/** the bar under the head: the QR code of the public verification page, the code and the hash of what is signed */
const idBar = (g: BdSigns) => { const url = verifyUrl(g.code, g.check ? g : null); return `<div class="st-id">${qrSvg(url)}<p><b>بررسی اصالت این صورت‌وضعیت</b><br>کد سند: <bdi>${esc(g.code)}</bdi>، نسخهٔ ${fa(g.version)}${g.check ? `، کد کنترل <bdi>${esc(g.check)}</bdi>` : ''} — QR را با دوربین گوشی بخوانید و شماره، قرارداد، تاریخ و مبالغ برگه را با صفحهٔ بازشده مقایسه کنید.<br><bdi>${esc(url)}</bdi><br><span class="h"><bdi>SHA-256: ${esc(g.sha256)}</bdi></span></p></div>` }

/** the paper statement: the three parties, the summary with deductions, the documents by discipline, and the signatures */
export function printBdStatement(s: BdStatement, lines: BdLine[], project: string, signs: BdSigns | null): boolean {
  const c = s.terms
  const summary = totalRows(s.totals, c).map((r) => `<tr class="${r.kind ?? ''}"><td>${esc(r.label)}</td><td class="num">${r.rate != null ? `${fa(r.rate, 2)}٪` : ''}</td><td class="num">${rial(r.value)}</td></tr>`).join('')
  const body = groupBy(lines, (l) => canonDiscipline(l.discipline, l.docNo)).map(([g, ls]) => {
    const sum = (f: (l: BdLine) => number) => rial(ls.reduce((a, l) => a + f(l), 0))
    return `<tr class="g"><td colspan="4">${esc(g)}</td><td class="num">${sum((l) => l.amount)}</td><td></td><td></td><td class="num">${sum((l) => l.cumAmount)}</td><td class="num">${sum((l) => l.prevAmount)}</td><td class="num">${sum((l) => l.cumAmount - l.prevAmount)}</td></tr>` +
      ls.map((l, i) => `<tr><td class="num">${fa(i + 1)}</td><td class="code">${esc(l.docNo)}</td><td>${esc(l.title)}</td><td class="num">${fa(l.share, 2)}٪</td><td class="num">${rial(l.amount)}</td><td>${STEP_FA[l.step]}</td><td class="num">${fa(l.pct, 1)}٪</td><td class="num">${rial(l.cumAmount)}</td><td class="num">${rial(l.prevAmount)}</td><td class="num"><b>${rial(l.cumAmount - l.prevAmount)}</b></td></tr>`).join('')
  }).join('')
  const html = reportPaperHtml({
    title: `صورت‌وضعیت شمارهٔ ${fa(s.no)} — خدمات طراحی پایه`, project, projectId: s.projectId, landscape: true, css: CSS,
    meta: [['تاریخ مبنا', jalaliText(s.cutoff)], ['شمارهٔ قرارداد', c.contractNo || '—'], ['وضعیت', BD_STATUS_FA[s.status]]],
    facts: [`مشاور: ${c.consultant || '—'}`, `مبلغ قرارداد: ${rial(c.amount)} ریال`, `پیشرفت تجمعی: ${c.amount ? fa((s.totals.cum / c.amount) * 100, 2) : '—'}٪`, s.prevCutoff ? `صورت‌وضعیت قبلی تا ${jalaliText(s.prevCutoff)}` : 'نخستین صورت‌وضعیت'],
    body: `${signs ? idBar(signs) : ''}${fullySigned(signs) || (s.status === 'approved' && !signs) ? '' : `<p class="st-draft">${s.status === 'submitted' ? 'در گردش امضا؛ تا ثبت آخرین امضا معتبر نیست.' : s.status === 'rejected' ? 'برگشت‌شده برای اصلاح؛ معتبر نیست.' : 'پیش‌نویس بدون امضا؛ معتبر نیست.'}</p>`}<h2>خلاصهٔ مبالغ (ریال)</h2><table class="st-sum"><thead><tr><th>شرح</th><th class="num">نرخ</th><th class="num">مبلغ</th></tr></thead><tbody>${summary}</tbody></table>
<h2>ریز مدارک تا پایان ${jalaliText(s.cutoff)}</h2><table><thead><tr><th>ردیف</th><th>شماره مدرک</th><th>عنوان</th><th class="num">سهم</th><th class="num">مبلغ مدرک</th><th>مرحله</th><th class="num">پیشرفت</th><th class="num">تجمعی</th><th class="num">قبلی</th><th class="num">این صورت‌وضعیت</th></tr></thead><tbody>${body}</tbody></table>
<div class="st-sign">${signs ? signs.signers.map(box).join('') : DEFAULT_TITLES.map((t) => `<div><h3>${t}</h3></div>`).join('')}</div>`,
  })
  return openPrintDocument(html, { print: true })
}
