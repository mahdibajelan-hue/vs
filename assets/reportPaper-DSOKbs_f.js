window.CESIUM_BASE_URL=`cesium/`;import{n as e,r as t,t as n}from"./vazirmatn-latin-wght-normal-CyyuBdli.js";var r=`شرکت مهندسی و توسعهٔ گاز ایران`,i=`Iranian Gas Engineering & Development Co.`,a=e=>String(e??``).replace(/[&<>"]/g,e=>({"&":`&amp;`,"<":`&lt;`,">":`&gt;`,'"':`&quot;`})[e]),o=e=>new URL(e,location.href).href,s=`
@font-face { font-family: 'Vazirmatn'; font-weight: 100 900; font-display: block; src: url(${o(e)}) format('woff2'); unicode-range: U+0600-06FF, U+0750-077F, U+200C-200E, U+FB50-FDFF, U+FE70-FEFC; }
@font-face { font-family: 'Vazirmatn'; font-weight: 100 900; font-display: block; src: url(${o(n)}) format('woff2'); unicode-range: U+0000-00FF, U+2000-206F; }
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
`;function c(e){let n=(e.facts??[]).map(e=>e.startsWith(`!`)?`<span class="is-bad">${a(e.slice(1))}</span>`:`<span>${a(e)}</span>`).join(``);return`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>${a(e.title)}${e.project?` — ${a(e.project)}`:``}</title>
<style>${s}${e.landscape?`@page{size:A4 landscape}@media screen{.rp{max-width:297mm}}`:``}${e.css??``}</style></head><body>
<div class="rp">
  <header class="rp-head">
    <div class="rp-brand"><img src="${t}" alt=""><div><b>${r}</b><small>${i}</small></div></div>
    <div class="rp-title"><h1>${a(e.title)}</h1>${e.project?`<p>${a(e.project)}</p>`:``}</div>
    <div class="rp-meta">${(e.meta??[]).map(([e,t])=>`<span>${a(e)}</span><b>${a(t)}</b>`).join(``)}</div>
  </header>
  ${n?`<div class="rp-facts">${n}</div>`:``}
  ${e.body}
</div>
<footer class="rp-foot"><span>${r} · سامانهٔ فرین</span><span>${a(e.title)}</span></footer>
</body></html>`}export{c as n,r as t};