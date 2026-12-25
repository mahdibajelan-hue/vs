import { LH_CSS, bandHtml } from './letterhead'

/**
 * A paper on the company letterhead (letterhead.ts): the letterhead and the footer repeat on every page, long tables
 * continue with their header and rows are never split. The same paper is printed, saved for Word, or made into a PDF
 * file. Used by the minutes and by the letters of material control.
 */
export interface PaperParts { title: string; header: string; body: string; footer: string; /** rules of this paper only */ css?: string; /** the words down the edge band, when not the company's own */ band?: string; /** a letterhead drawn over the whole sheet, repeated on every page: the address of its A4 image, the height its head and foot take (mm) and what is written over it at the foot */ art?: { src: string; head: number; foot: number; /** where the screen may part it, above any mark in its middle */ split: number; note?: string }; /** «pdf»: flat parts that paperPdfBlob lays out page by page */ mode?: 'print' | 'word' | 'pdf' }

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const fa = (s: unknown) => String(s ?? '').replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])

const PAPER_CSS = `
  @page { size: A4; margin: 0; }
  body { font-size: 9.6pt; line-height: 1.9; }
  table.page { width: 100%; border-collapse: collapse; }
  table.page > thead > tr > td, table.page > tfoot > tr > td, table.page > tbody > tr > td { padding: 0; border: 0; }
  /* the page box beside the band: 11mm top (repeated with the letterhead), 14mm by the band, 16mm on the far side */
  .wrap { margin-right: 13mm; padding: 0 14mm 0 16mm; }
  thead .hd { padding-top: 11mm; } tfoot .ft { padding-bottom: 8mm; }
  .title-row { margin-top: 4mm; display: flex; align-items: center; justify-content: space-between; gap: 6mm; }
  .ttl { font-size: 16pt; font-weight: 700; color: var(--navy); letter-spacing: normal; white-space: nowrap; }
  .facts { display: flex; flex-wrap: wrap; gap: 1mm 5mm; font-size: 8.6pt; color: var(--muted); } .facts b { color: #1b1c2c; font-weight: 500; }
  .subj { margin-top: 3mm; background: var(--soft); border-radius: 8px; padding: 3mm 4.5mm; }
  .subj .s1 { font-size: 10.4pt; font-weight: 600; line-height: 1.7; } .subj .s2 { font-size: 8.8pt; color: var(--vio-ink); line-height: 1.7; }
  .blk { margin-top: 4mm; display: flex; flex-direction: column; gap: 1.8mm; }
  .sec { font-size: 9.8pt; font-weight: 600; color: var(--navy); display: flex; align-items: center; gap: 2mm; break-after: avoid; }
  .sec::before { content: ""; width: 1.4mm; height: 4mm; border-radius: 1px; background: var(--vio); display: block; }
  .mt { width: 100%; border-collapse: collapse; font-size: 8.8pt; line-height: 1.7; }
  .mt thead { display: table-header-group; } .mt tr { break-inside: avoid; page-break-inside: avoid; }
  .mt th { background: var(--soft); color: var(--navy); font-weight: 600; font-size: 8.4pt; padding: 1.4mm 2mm; border: .7px solid var(--line); text-align: right; }
  .mt td { padding: 1.3mm 2mm; border: .7px solid var(--line-2); vertical-align: top; }
  .mt .c { text-align: center; }
  .mt.sign td { height: 11mm; vertical-align: middle; }
  .sig-img { display: block; max-height: 12mm; max-width: 34mm; margin: 0 auto .4mm; object-fit: contain; mix-blend-mode: multiply; }
  .esign { color: #15803d; font-weight: 700; font-size: 7.8pt; } .st { color: #374151; font-size: 8pt; }
  .topic { break-inside: avoid; margin-bottom: 1.5mm; } .topic h3 { margin: 0; font-size: 9.8pt; font-weight: 600; }
  .txt { font-size: 9.6pt; line-height: 1.95; text-align: justify; } .txt p, p { margin: 0; }
  .muted { color: var(--muted); font-size: 8.2pt; }
  .note { margin-top: 4mm; font-size: 8.4pt; color: var(--muted); line-height: 1.8; }
  .who { margin-top: 2mm; font-size: 8.6pt; color: var(--muted); line-height: 1.8; text-align: right; } .who > div { display: flex; gap: 2mm; justify-content: flex-start; } .who b { color: #1b1c2c; font-weight: 500; flex: none; }
  .keep { break-inside: avoid; page-break-inside: avoid; }
  .draft { position: fixed; inset: 42% 13mm auto 0; text-align: center; font-size: 64pt; color: rgba(220, 38, 38, .07); transform: rotate(-24deg); font-weight: 900; pointer-events: none; }
  @media screen { body { background: #e9ebf3; } table.page { max-width: 210mm; margin: 6mm auto; background: #fff; box-shadow: 0 8px 30px rgba(20, 24, 60, .18); } .lh-band { position: absolute; } body { position: relative; } }`

/** Rules of a paper on a full-sheet art. In print the art is one fixed picture that every page repeats; on the screen, where a long letter is one long sheet, its head stands at the top and its foot at the bottom. */
const artCss = (a: NonNullable<PaperParts['art']>) => `
  .lh-band { display: none; } .wrap { margin-right: 0; padding: 0 22mm; } .hd, .ft { position: relative; padding: 0 !important; } .hd { height: ${a.head}mm; } .ft { height: ${a.foot}mm; }
  .art-full, .art-top, .art-bot { position: absolute; left: 0; width: 210mm; z-index: -1; } .art-full { position: fixed; top: 0; height: 297mm; display: block; }
  .art-top { top: 0; height: ${a.split}mm; background: url("${a.src}") top / 210mm 297mm no-repeat; } .art-bot { bottom: 0; height: ${297 - a.split}mm; background: url("${a.src}") bottom / 210mm 297mm no-repeat; }
  .art-note { position: absolute; bottom: 1.6mm; left: 14mm; right: 14mm; text-align: center; font-size: 6.8pt; line-height: 1.5; color: #fff; }
  @media print { .art-top, .art-bot, .ft .art-note { display: none; } .art-fixed { position: fixed; } }
  @media screen { .art-full, .art-fixed { display: none; } body { background: #e9edf2; } table.page { position: relative; z-index: 0; width: 210mm; max-width: none; height: 297mm; } table.page > tbody > tr > td { vertical-align: top; } ${[800, 740, 680, 620, 560, 500, 440, 380, 340].map((w) => `@media (max-width: ${w + 20}px) { body { zoom: ${((w - 40) / 794).toFixed(2)}; } }`).join(' ')} }`

export function paperShell(p: PaperParts): string {
  const css = `${LH_CSS}${PAPER_CSS}${p.art ? artCss(p.art) : ''}${p.css ?? ''}`, note = p.art?.note ? `<div class="art-note">${esc(p.art.note)}</div>` : ''
  if (p.mode === 'word') {
    // Word has no repeating header/footer or fixed band for HTML: the letterhead at the top, the footer at the end
    return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="fa" dir="rtl"><head><meta charset="utf-8"><title>${esc(p.title)}</title>
<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->
<style>${css} .draft, .lh-band { display: none } .wrap { margin: 0; padding: 0 } .lh-head, .lh-meta { display: block } @page Section1 { size: 21cm 29.7cm; margin: 1.4cm 1.3cm; } div.Section1 { page: Section1; }</style></head>
<body><div class="Section1">${p.header}${p.body}${p.footer}</div></body></html>`
  }
  if (p.mode === 'pdf') {
    return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>${esc(p.title)}</title><style>${css}
  body { background: #fff !important; width: 794px; } .draft { display: none; }
  #pg-hd { padding-top: 11mm; } #pg-ft { padding-bottom: 8mm; } #pg-bd { padding-top: .5mm; padding-bottom: 1mm; }
  ${p.art ? '#pg-hd, #pg-ft { padding-top: 0; padding-bottom: 0; } body { zoom: 1 !important; }' : ''}
  #pg-band { position: relative; width: 794px; height: 1123px; } #pg-band .lh-band { position: absolute; }</style></head>
<body><div id="pg-hd" class="wrap${p.art ? ' hd' : ''}">${p.header}</div><div id="pg-bd" class="wrap">${p.body}</div><div id="pg-ft" class="wrap${p.art ? ' ft' : ''}">${p.footer}${note}</div>${p.art ? `<img id="pg-art" src="${esc(p.art.src)}" alt="" style="display:none">` : `<div id="pg-band">${bandHtml(p.band)}</div>`}</body></html>`
  }
  return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>${esc(p.title)}</title><style>${css}</style></head>
<body>${p.art ? `<img class="art-full" src="${esc(p.art.src)}" alt="">${note.replace('art-note', 'art-note art-fixed')}` : bandHtml(p.band)}<table class="page"><thead><tr><td><div class="wrap hd">${p.art ? '<div class="art-top"></div>' : ''}${p.header}</div></td></tr></thead><tfoot><tr><td><div class="wrap ft">${p.art ? '<div class="art-bot"></div>' : ''}${p.footer}${note}</div></td></tr></tfoot><tbody><tr><td><div class="wrap">${p.body}</div></td></tr></tbody></table></body></html>`
}

/** a .doc file that Word opens with the same layout */
export function downloadWord(html: string, name: string) {
  const blob = new Blob(['\ufeff', html], { type: 'application/msword' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `${name.replace(/[^\p{L}\p{N}-]+/gu, '-')}.doc`
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}

/**
 * A paper (paperShell with mode «pdf») as a PDF file (A4), laid out like the print: on every page the
 * letterhead at the top, the footer (with «صفحهٔ x از y») above a fixed bottom margin and the band down the edge. The
 * body is cut only between lines of text or between table rows — never through a row, never right under a heading — and
 * a table that runs on repeats its header row at the top of the next page.
 */
export async function paperPdfBlob(html: string, about: { title: string; subject: string }): Promise<Blob> {
  const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([import('html2canvas-pro'), import('jspdf')])
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;height:1123px;border:0;visibility:hidden'
  document.body.appendChild(frame)
  try {
    await new Promise<void>((done) => { frame.onload = () => done(); frame.srcdoc = html })
    const doc = frame.contentDocument!
    await doc.fonts?.ready
    // the text is drawn on a canvas of the app's own page: its font has to be there before the first line is drawn
    await Promise.all(['400', '700'].map((w) => document.fonts?.load(`${w} 12px Vazirmatn`, 'متن Aa1').catch(() => null)))
    await Promise.all(Array.from(doc.images).map((im) => (im.complete ? null : new Promise((r) => { im.onload = r; im.onerror = r }))))
    frame.style.height = `${Math.max(1123, doc.body.scrollHeight)}px`
    await new Promise((r) => setTimeout(r, 150))
    const hd = doc.getElementById('pg-hd')!, bd = doc.getElementById('pg-bd')!, ft = doc.getElementById('pg-ft')!, band = doc.getElementById('pg-band'), art = doc.getElementById('pg-art') as HTMLImageElement | null
    // a full-sheet art lies under everything, as one picture the file keeps once: what is written over it is drawn on nothing, not on white
    if (art && !art.naturalWidth) throw new Error('تصویر سربرگ بارگذاری نشد؛ دوباره تلاش کنید.')
    const over = art ? null : '#ffffff', form = art ? 'PNG' : 'JPEG', draw = (c: HTMLCanvasElement) => (art ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.92))
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
    const pw = pdf.internal.pageSize.getWidth(), ph = pdf.internal.pageSize.getHeight()
    const mm = pw / 794 // millimetres per CSS pixel of the 794px-wide frame
    const hdH = hd.offsetHeight * mm, ftH = ft.offsetHeight * mm
    const bodyTop = hdH + (art ? 0 : 1.5), bodyBottom = ph - ftH - (art ? 0 : 2)
    const availBase = (bodyBottom - bodyTop) / mm // body pixels a page can hold

    // a paper that runs over its first page by a line or two is drawn a little closer, down to 88%, so that it stays on one page (only papers whose rules use --fit)
    if (bd.offsetHeight > availBase && bd.offsetHeight < availBase * 1.16) {
      for (const f of ['0.96', '0.92', '0.88', '']) { doc.documentElement.style.setProperty('--fit', f); if (bd.offsetHeight <= availBase) break }
    }
    // where the body may be cut, and where it may not
    const base = bd.getBoundingClientRect().top
    const total = bd.offsetHeight
    const rel = (el: Element) => { const r = el.getBoundingClientRect(); return { t: r.top - base, b: r.bottom - base } }
    const cands: number[] = [total]
    const forbid: [number, number][] = []
    const walker = doc.createTreeWalker(bd, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent?.trim() || n.parentElement?.closest('tr')) continue
      const rg = doc.createRange(); rg.selectNodeContents(n)
      for (const r of Array.from(rg.getClientRects())) cands.push(r.bottom - base + 2)
    }
    bd.querySelectorAll('tbody tr, .blk, .subj, .title-row, .topic, .note, .who, table').forEach((el) => cands.push(rel(el).b + 1))
    bd.querySelectorAll('tr, img').forEach((el) => { const r = rel(el); forbid.push([r.t + 1, r.b - 1]) })
    bd.querySelectorAll('.sec, .topic h3').forEach((el) => { const r = rel(el); forbid.push([r.t + 1, r.b + 28]) })
    bd.querySelectorAll('.keep, .topic').forEach((el) => { const r = rel(el); if (r.b - r.t < availBase * 0.55) forbid.push([r.t + 1, r.b - 1]) })
    const tables = Array.from(bd.querySelectorAll('table.mt')).map((t) => {
      const head = t.querySelector('thead'), row1 = t.querySelector('tbody tr'), r = rel(t)
      const h = head ? rel(head) : { t: r.t, b: r.t }
      if (row1) forbid.push([r.t + 1, rel(row1).b - 1]) // never a header row alone at the foot of a page
      return { t: r.t, b: r.b, ht: h.t, hb: h.b }
    })
    const ok = (y: number) => !forbid.some(([a, b]) => y > a && y < b)
    const pages: { y0: number; y1: number; head: (typeof tables)[number] | null }[] = []
    for (let y0 = 0; y0 < total - 2 && pages.length < 60;) {
      const head = pages.length ? tables.find((t) => t.hb > t.ht && y0 > t.hb + 0.5 && y0 < t.b - 2) ?? null : null
      const avail = availBase - (head ? head.hb - head.ht : 0)
      let y1 = y0 + avail
      if (y1 >= total) y1 = total
      else {
        let best = -1
        for (const c of cands) if (c > y0 + avail * 0.45 && c <= y0 + avail && c > best && ok(c)) best = c
        if (best > 0) y1 = best
      }
      pages.push({ y0, y1, head })
      y0 = y1
    }

    const shot = (el: HTMLElement, bg: string | null) => html2canvas(el, { scale: 2, backgroundColor: bg, useCORS: true, windowWidth: 794 })
    const [hdC, bdC, bandC] = await Promise.all([shot(hd, over), shot(bd, over), band ? shot(band, null) : null])
    const k = bdC.width / bd.offsetWidth
    const slice = (y0: number, y1: number) => {
      const c = document.createElement('canvas')
      c.width = bdC.width; c.height = Math.max(1, Math.round((y1 - y0) * k))
      const g = c.getContext('2d')!
      if (!art) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height) }
      g.drawImage(bdC, 0, Math.round(y0 * k), c.width, c.height, 0, 0, c.width, c.height)
      return draw(c)
    }
    const hdImg = draw(hdC), bandImg = bandC?.toDataURL('image/png')
    const note = ft.querySelector<HTMLElement>('.lh-foot div > span:last-child')
    const noteText = note?.textContent ?? ''
    const bw = bd.offsetWidth * mm
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i]
      if (i) pdf.addPage()
      if (art) pdf.addImage(art, 'JPEG', 0, 0, pw, ph, 'letterhead')
      pdf.addImage(hdImg, form, 0, 0, hd.offsetWidth * mm, hdH)
      let y = bodyTop
      if (p.head) { const h = (p.head.hb - p.head.ht) * mm; pdf.addImage(slice(p.head.ht, p.head.hb), form, 0, y, bw, h); y += h }
      pdf.addImage(slice(p.y0, p.y1), form, 0, y, bw, (p.y1 - p.y0) * mm)
      if (note) note.textContent = [noteText, pages.length > 1 ? `صفحهٔ ${fa(i + 1)} از ${fa(pages.length)}` : ''].filter(Boolean).join(' • ')
      const ftC = await shot(ft, over)
      pdf.addImage(draw(ftC), form, 0, ph - ftH, ft.offsetWidth * mm, ftH)
      if (bandImg) pdf.addImage(bandImg, 'PNG', 0, 0, pw, ph)
    }
    pdf.setProperties({ ...about, creator: 'Farin' })
    return pdf.output('blob')
  } finally {
    frame.remove()
  }
}
