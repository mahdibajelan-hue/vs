import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { QRCodeSVG } from 'qrcode.react'
// the app's own Persian font (fonts.googleapis.com is often unreachable from Iran)
import vazirArabic from '@fontsource-variable/vazirmatn/files/vazirmatn-arabic-wght-normal.woff2?url'
import vazirLatin from '@fontsource-variable/vazirmatn/files/vazirmatn-latin-wght-normal.woff2?url'
import nigcLogoUrl from '../assets/nigc-logo.png'
import nigcLogoInline from '../assets/nigc-logo.png?inline'

/**
 * The company letterhead of the office's papers (the formal invitation, the minutes), after the design «سربرگ نهایی» /
 * «فرم صورتجلسه»: the logo with the company and project lines, the number / date / attachment grid with a tracking QR
 * code, a navy hairline, a vertical navy band down the page edge with the company's English name, and a footer with a
 * short violet rule, the address and the page note. Colours: navy #262a60, violet #9184d9 / #5d5294, soft #f5f4ff.
 */

export const LOGO_URL = nigcLogoUrl
/** the logo as a data URL: drawn on a canvas without a network request (never taints it, never missing) */
export const LOGO_INLINE = nigcLogoInline

export const LH_ADDRESS = 'تهران، خیابان طالقانی، چهارراه مفتح، ساختمان شهید صادق‌زاده، شماره ۲۰۰ • تلفن ۸۱۳۱۰ • nigceng.ir'
export const LH_BAND = 'Iranian Gas Engineering & Development Co.'

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const abs = (u: string) => new URL(u, location.href).href

/** a tracking QR code as inline SVG markup */
export function qrSvg(text: string): string {
  return renderToStaticMarkup(createElement(QRCodeSVG, { value: text, size: 120, level: 'M', marginSize: 0, bgColor: '#ffffff', fgColor: '#1b1c2c' }))
}

/** for papers that are not on the letterhead (labels) */
export const FONT_CSS = `
  @font-face { font-family: 'Vazirmatn'; font-weight: 100 900; src: url(${abs(vazirArabic)}) format('woff2'); unicode-range: U+0600-06FF, U+0750-077F, U+200C-200E, U+FB50-FDFF, U+FE70-FEFC; }
  @font-face { font-family: 'Vazirmatn'; font-weight: 100 900; src: url(${abs(vazirLatin)}) format('woff2'); unicode-range: U+0000-00FF, U+2000-206F; }`
export const LH_CSS = `${FONT_CSS}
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
`

export interface HeadInput { logo?: string; company: string; project: string; meta: [string, string, boolean?][]; qr?: string; column?: boolean }

/** the top of a page: logo and names on one side, the number grid and the QR code on the other, then the hairline */
export function headHtml(h: HeadInput): string {
  return `<div class="lh-head">
      <div class="lh-brand${h.column ? ' is-col' : ''}"><img src="${esc(h.logo ?? abs(LOGO_URL))}" alt="نشان شرکت" />
        <div><div class="t1">${esc(h.company)}</div><div class="t2">${esc(h.project)}</div></div></div>
      <div class="lh-meta">
        <div class="lh-grid">${h.meta.map(([k, v, tag]) => `<span class="k">${esc(k)}</span><span class="${tag ? 'tag' : 'v'}">${esc(v)}</span>`).join('')}</div>
        ${h.qr ? `<div class="lh-qr"><div>${qrSvg(h.qr)}</div><small>رهگیری</small></div>` : ''}
      </div>
    </div>
    <div class="lh-rule"></div>`
}

export const footHtml = (address: string, note = '') => `<div class="lh-foot"><div><span>${esc(address)}</span><span>${esc(note)}</span></div></div>`
export const bandHtml = (text = LH_BAND) => `<div class="lh-band" aria-hidden="true"><span>${esc(text)}</span></div>`
