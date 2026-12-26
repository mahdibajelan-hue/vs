window.CESIUM_BASE_URL=`cesium/`;import{i as e}from"./rolldown-runtime-CoNBjzGB.js";import{t}from"./react-DFcHvYE6.js";import{t as n}from"./server.browser-Czmjyocv.js";import{F as r}from"./index-CAfAQi4z.js";import{n as i,t as a}from"./vazirmatn-latin-wght-normal-DHvXSnaz.js";import{t as o}from"./nigc-logo-nuixwvfE.js";var s=e(t(),1),c=n(),l=new URL(`nigc-logo-BCdw4PHn.png`,import.meta.url).href,u=o,d=`تهران، خیابان طالقانی، چهارراه مفتح، ساختمان شهید صادق‌زاده، شماره ۲۰۰ • تلفن ۸۱۳۱۰ • nigceng.ir`,f=`Iranian Gas Engineering & Development Co.`,p=e=>String(e??``).replace(/[&<>"]/g,e=>({"&":`&amp;`,"<":`&lt;`,">":`&gt;`,'"':`&quot;`})[e]),m=e=>new URL(e,location.href).href;function h(e){return(0,c.renderToStaticMarkup)((0,s.createElement)(r,{value:e,size:120,level:`M`,marginSize:0,bgColor:`#ffffff`,fgColor:`#1b1c2c`}))}var g=`
  @font-face { font-family: 'Vazirmatn'; font-weight: 100 900; src: url(${m(i)}) format('woff2'); unicode-range: U+0600-06FF, U+0750-077F, U+200C-200E, U+FB50-FDFF, U+FE70-FEFC; }
  @font-face { font-family: 'Vazirmatn'; font-weight: 100 900; src: url(${m(a)}) format('woff2'); unicode-range: U+0000-00FF, U+2000-206F; }`,_=`${g}
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html { direction: rtl; }
  body { margin: 0; font-family: Vazirmatn, Tahoma, sans-serif; color: #1b1c2c; background: #fff; }
  :root { --navy: #262a60; --navy-2: #2b2741; --vio: #9184d9; --vio-ink: #5d5294; --soft: #f5f4ff; --muted: #595d6c; --line: #cfd3e5; --line-2: #e4e7f5; }
  /* the vertical band down the page edge, on every printed page */
  .lh-band { position: fixed; top: 0; bottom: 0; right: 0; width: 13mm; background: linear-gradient(180deg, var(--navy) 0%, var(--navy-2) 100%);
    display: flex; align-items: center; justify-content: center; }
  .lh-band span { writing-mode: vertical-rl; direction: ltr; font-family: Inter, 'Segoe UI', system-ui, sans-serif; font-size: 11.5pt; font-weight: 700;
    letter-spacing: .14em; text-transform: uppercase; color: #fff; white-space: nowrap; }
  .lh-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8mm; }
  .lh-brand { display: flex; align-items: center; gap: 3.5mm; }
  .lh-brand.is-col { flex-direction: column; gap: 2.6mm; text-align: center; }
  .lh-brand img { height: 15mm; width: auto; display: block; mix-blend-mode: multiply; }
  .lh-brand.is-col img { height: 17mm; }
  .lh-brand .t1 { font-size: 12pt; font-weight: 600; color: var(--navy); line-height: 1.35; white-space: nowrap; }
  .lh-brand.is-col .t1 { font-size: 13pt; letter-spacing: normal; }
  .lh-brand .t2 { font-size: 8.4pt; color: var(--muted); margin-top: 1mm; }
  .lh-meta { display: flex; flex-direction: row-reverse; align-items: flex-start; gap: 4mm; }
  .lh-grid { display: grid; grid-template-columns: auto auto; gap: 1.6mm 3mm; align-items: baseline; }
  .lh-grid .k { font-size: 8.2pt; color: var(--muted); } .lh-grid .v { font-size: 9.2pt; font-weight: 500; }
  .lh-grid .tag { font-size: 8.4pt; font-weight: 500; color: var(--vio-ink); border: .7px solid #b5abfc; border-radius: 6px; padding: .4mm 2.2mm; justify-self: start; }
  .lh-qr { display: flex; flex-direction: column; align-items: center; gap: 1mm; }
  .lh-qr div { width: 15mm; height: 15mm; border: .7px solid var(--line); border-radius: 4px; overflow: hidden; padding: .8mm; }
  .lh-qr svg { width: 100%; height: 100%; display: block; }
  .lh-qr small { font-size: 7.2pt; color: var(--muted); }
  .lh-rule { margin-top: 4mm; height: .7px; background: linear-gradient(90deg, transparent 0%, var(--navy) 6%, var(--navy) 94%, transparent 100%); }
  .lh-foot { padding-top: 4mm; }
  .lh-foot::before { content: ""; display: block; height: 2px; width: 20mm; background: var(--vio); margin-bottom: 2.6mm; }
  .lh-foot div { display: flex; justify-content: space-between; align-items: flex-end; gap: 8mm; font-size: 7.9pt; color: var(--muted); line-height: 1.8; }
  .lh-foot div > span:last-child { flex: none; }
`;function v(e){return`<div class="lh-head">
      <div class="lh-brand${e.column?` is-col`:``}"><img src="${p(e.logo??m(l))}" alt="نشان شرکت" />
        <div><div class="t1">${p(e.company)}</div><div class="t2">${p(e.project)}</div></div></div>
      <div class="lh-meta">
        <div class="lh-grid">${e.meta.map(([e,t,n])=>`<span class="k">${p(e)}</span><span class="${n?`tag`:`v`}">${p(t)}</span>`).join(``)}</div>
        ${e.qr?`<div class="lh-qr"><div>${h(e.qr)}</div><small>رهگیری</small></div>`:``}
      </div>
    </div>
    <div class="lh-rule"></div>`}var y=(e,t=``)=>`<div class="lh-foot"><div><span>${p(e)}</span><span>${p(t)}</span></div></div>`,b=(e=f)=>`<div class="lh-band" aria-hidden="true"><span>${p(e)}</span></div>`;export{l as a,v as c,u as i,h as l,d as n,b as o,_ as r,y as s,g as t};