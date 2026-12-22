// the app's own Persian font, served with the app (fonts.googleapis.com is often unreachable from Iran)
import vazirArabic from '@fontsource-variable/vazirmatn/files/vazirmatn-arabic-wght-normal.woff2?url'
import vazirLatin from '@fontsource-variable/vazirmatn/files/vazirmatn-latin-wght-normal.woff2?url'
import logoInline from '../modules/office/assets/nigc-logo.png?inline'

/**
 * The printed report of a table or a dashboard: the company's logo and name, the report's title and its project in a
 * header band, the facts line (date, counts, filters), then the body, then a footer — set in the app's own Vazirmatn
 * (the print window loads it from the app, so the printout no longer falls back to Tahoma). Every printed page repeats
 * the table header; tiles, charts and sections do not split across pages.
 */
export const COMPANY_FA = 'شرکت مهندسی و توسعهٔ گاز ایران'
export const COMPANY_EN = 'Iranian Gas Engineering & Development Co.'

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const abs = (u: string) => new URL(u, location.href).href

/** the app's Vazirmatn for a separate print window (absolute URLs, so the new window can load them) */
export const paperFontFaces = () => `
@font-face { font-family: 'Vazirmatn'; font-weight: 100 900; font-display: block; src: url(${abs(vazirArabic)}) format('woff2'); unicode-range: U+0600-06FF, U+0750-077F, U+200C-200E, U+FB50-FDFF, U+FE70-FEFC; }
@font-face { font-family: 'Vazirmatn'; font-weight: 100 900; font-display: block; src: url(${abs(vazirLatin)}) format('woff2'); unicode-range: U+0000-00FF, U+2000-206F; }
`

export const PAPER_CSS = `${paperFontFaces()}
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
:root{--navy:#1e2a5a;--ink:#16182a;--muted:#5b6074;--line:#d9dceb;--soft:#f4f5fb;--accent:#4f46e5;--bad:#c2261d;--good:#047857}
html{direction:rtl}body{margin:0;font-family:Vazirmatn,Tahoma,sans-serif;color:var(--ink);background:#fff;font-size:11.5px;line-height:1.75;font-feature-settings:'tnum'}
.rp{padding:4mm 12mm 4mm}
.rp-head{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:6mm;padding-bottom:4mm;border-bottom:2px solid var(--navy);position:relative}
.rp-head::after{content:'';position:absolute;inset-inline:0;bottom:-5px;height:1px;background:linear-gradient(90deg,transparent,#9184d9 30%,#9184d9 70%,transparent)}
.rp-brand{display:flex;align-items:center;gap:3mm}.rp-brand img{height:15mm;width:auto;mix-blend-mode:multiply}
.rp-brand b{display:block;font-size:11pt;font-weight:800;color:var(--navy);white-space:nowrap}.rp-brand small{display:block;font-size:7.4pt;color:var(--muted);direction:ltr;text-align:right;letter-spacing:.02em}
.rp-title{text-align:center}.rp-title h1{margin:0;font-size:16pt;font-weight:900;color:var(--navy);letter-spacing:-.01em}
.rp-title p{margin:1mm 0 0;font-size:10.5pt;font-weight:700;color:var(--accent)}
.rp-meta{display:grid;grid-template-columns:auto auto;gap:1mm 3mm;font-size:8.6pt;align-items:baseline}.rp-meta span{color:var(--muted)}.rp-meta b{font-weight:700}
.rp-facts{display:flex;flex-wrap:wrap;gap:2mm;margin:5mm 0 3mm}.rp-facts span{background:var(--soft);border:1px solid var(--line);border-radius:99px;padding:.6mm 3.2mm;font-size:8.8pt}
.rp-facts span.is-bad{color:var(--bad);border-color:#f3c3bf;background:#fff4f3;font-weight:700}
table{width:100%;border-collapse:separate;border-spacing:0;font-size:9.4pt;margin-top:2mm}
th{background:var(--navy);color:#fff;font-weight:700;text-align:right;padding:2.2mm 2.4mm;white-space:nowrap}
th:first-child{border-start-start-radius:6px}th:last-child{border-start-end-radius:6px}
td{padding:2mm 2.4mm;border-bottom:1px solid var(--line);vertical-align:top}tr:nth-child(even) td{background:var(--soft)}
td.num,th.num{text-align:center;white-space:nowrap}td.code{font-weight:700;color:var(--navy);white-space:nowrap;direction:ltr;text-align:right}
.late{color:var(--bad);font-weight:800}.ok{color:var(--good);font-weight:700}
.chip{display:inline-block;border-radius:99px;padding:0 2.4mm;font-size:8.4pt;font-weight:700;border:1px solid currentColor;white-space:nowrap}
/* at the end of the report (a fixed footer would sit over the last rows of a full page) */
.rp-foot{display:flex;justify-content:space-between;margin:6mm 12mm 0;padding:2mm 0;font-size:7.6pt;color:var(--muted);border-top:1px solid var(--line);background:#fff}
@page{size:A4;margin:8mm 0 10mm}
@media print{thead{display:table-header-group}tr,.rp-card,.rp-tiles{break-inside:avoid}}
@media screen{body{background:#e9ebf3}.rp{max-width:210mm;margin:10px auto 0;background:#fff;box-shadow:0 4px 30px rgba(15,23,42,.15)}.rp-foot{max-width:210mm;margin:0 auto 16px;padding:2mm 12mm;background:#fff}}
`

export interface PaperOpts {
  title: string
  /** the project (or projects) the report is about: shown under the title */
  project?: string
  /** small facts on the left of the header: label → value */
  meta?: [string, string][]
  /** chips under the header (counts, filters); a leading «!» marks one as bad */
  facts?: string[]
  body: string
  css?: string
  landscape?: boolean
}

export function reportPaperHtml(o: PaperOpts): string {
  const facts = (o.facts ?? []).map((f) => f.startsWith('!') ? `<span class="is-bad">${esc(f.slice(1))}</span>` : `<span>${esc(f)}</span>`).join('')
  return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>${esc(o.title)}${o.project ? ` — ${esc(o.project)}` : ''}</title>
<style>${PAPER_CSS}${o.landscape ? '@page{size:A4 landscape}@media screen{.rp{max-width:297mm}}' : ''}${o.css ?? ''}</style></head><body>
<div class="rp">
  <header class="rp-head">
    <div class="rp-brand"><img src="${logoInline}" alt=""><div><b>${COMPANY_FA}</b><small>${COMPANY_EN}</small></div></div>
    <div class="rp-title"><h1>${esc(o.title)}</h1>${o.project ? `<p>${esc(o.project)}</p>` : ''}</div>
    <div class="rp-meta">${(o.meta ?? []).map(([k, v]) => `<span>${esc(k)}</span><b>${esc(v)}</b>`).join('')}</div>
  </header>
  ${facts ? `<div class="rp-facts">${facts}</div>` : ''}
  ${o.body}
</div>
<footer class="rp-foot"><span>${COMPANY_FA} · سامانهٔ فرین</span><span>${esc(o.title)}</span></footer>
</body></html>`
}
