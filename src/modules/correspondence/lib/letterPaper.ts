import { LOGO_INLINE, LOGO_URL, qrSvg } from '../../office/lib/letterhead'
import { paperShell, type PaperParts } from '../../office/lib/paperShell'
import { jalaliText } from '../../execution/lib/periods'
import { siteUrl } from '../../../lib/esign'
import type { CorFile, Layout, LetterStatus } from '../types'
import { DEFAULT_LAYOUT, GENERAL_FA, isDrawn, recipientLines } from './model'
import iranUrl from '../assets/letterhead-iran.jpg?url'
import industrialUrl from '../assets/letterhead-industrial.jpg?url'
import titr from '../assets/name-titr.png?url'
import sahel from '../assets/name-sahel.png?url'
import vazir from '../assets/name-vazir.png?url'
import kufi from '../assets/name-kufi.png?url'

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const fa = (s: unknown) => String(s ?? '').replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const same = (s: string) => s.replace(/[\u200c\s]+/g, ' ').replace(/ي/g, 'ی').replace(/ك/g, 'ک').trim()
const lines = (s: string) => s.split(/\n/).filter((l) => l.trim())

/** the address behind the letter's QR code */
export const letterUrl = (code: string, check: string) => `${siteUrl()}?verify=${encodeURIComponent(code)}&k=${encodeURIComponent(check)}`

export interface PaperLetter { status: LetterStatus; no: string; letterDate: string | null; toHonor: string; toName: string; toTitle: string; toOrg: string; fromName: string; fromTitle: string; subject: string; body: string; cc: string; attachNote: string; attachments: CorFile[]; urgent: boolean; secret: boolean; followNo?: string; replyNo?: string; docs?: { no: string; title: string; rev: string }[] }

/** figures of the text in Persian; a code with Latin letters (DEMO-42, API 5L) keeps its own */
export const faText = (s: string) => s.replace(/(?<![A-Za-z\d][-_/. ]?)(?<![A-Za-z\d])\d[\d.,/:]*(?![-_/. ]?[A-Za-z])/g, fa)
/** A paragraph whose both edges stand in line. The last line of a paragraph is stretched as well when it is nearly full: the empty mark at its end takes 15% of the line, and where it finds no room it moves to a line of its own, which has no height — so the line of text before it is not the last one any more. */
const full = (t: string, flat: boolean) => (flat ? t : `<span class="ln">${t}</span> <i class="end"></i>`)
/** each word with its own rule under it, so that every line of a long subject is underlined and nothing beyond its words */
const ruled = (t: string) => t.trim().split(/\s+/).map((w, i, all) => `<u>${esc(w)}${i < all.length - 1 ? ' ' : ''}</u>`).join('')
/** The text of a letter: a line is a paragraph; «- » begins a bullet and «1. » a numbered line, both hung on their mark. */
function bodyHtml(text: string, flat: boolean): string[] {
  return lines(text).map((t) => {
    const m = /^\s*(?:([-•])|([0-9۰-۹]{1,2})[.)-])\s+(.*)$/.exec(t)
    return m ? `<div class="li"><span>${m[1] ? '•' : `${fa(m[2])}.`}</span><div class="jl">${full(esc(faText(m[3])), flat)}</div></div>` : `<p class="jl">${full(esc(faText(t)), flat)}</p>`
  })
}

/** the company's name as a picture, so that it looks the same in every browser, in print and in the PDF */
export const NAMES = { titr, sahel, vazir, kufi } as const
/** The company's drawn letterheads, by their own measures (mm): the height their head and foot take, the baselines and the place of the three dotted lines, the QR code beside the gold rule, the opening line and what may be written under the slogan. */
const ART = {
  iran: { src: iranUrl, head: 74, foot: 35, split: 128, lines: [25, 32.2, 39.3], css: '.hd .nm { right: 41mm; top: 9.5mm; height: 27mm; width: 84mm; } .hd .dv { left: 12.4mm; width: 34mm; } .hd .lh-qr { left: 65.5mm; top: 26mm; } .hd .bsm { top: 67.4mm; } .hd .tags { top: 66.7mm; }' },
  industrial: { src: industrialUrl, head: 57, foot: 37, split: 86, lines: [21.1, 29, 36.9], css: '.hd .nm { right: 45mm; top: 13mm; height: 27mm; width: 74mm; } .hd .dv { left: 16mm; width: 29.5mm; } .hd .lh-qr { left: 68.5mm; top: 22.6mm; } .hd .bsm, .hd .tags { top: 49.4mm; } .art-note { left: 3mm; right: auto; width: 106mm; }' },
} as const
const DRAWN_CSS = `
  body { color: var(--navy); } .hd .dv { position: absolute; height: 5.4mm; line-height: 5.4mm; text-align: center; font-size: 9.6pt; font-weight: 600; white-space: nowrap; overflow: hidden; }
  .hd .lh-qr { position: absolute; gap: .6mm; } .hd .lh-qr div { width: 17mm; height: 17mm; background: #fff; border: 0; border-radius: 1.4mm; padding: 1.1mm; } .hd .lh-qr small { font-size: 6.6pt; color: var(--navy); }
  .hd .bsm { position: absolute; left: 0; right: 0; margin: 0; font-size: 10.5pt; line-height: 1.5; color: var(--navy); }
  /* beside the logo, in the middle of the gold line's height */ .hd .nm { position: absolute; display: flex; align-items: center; } .hd .nm img { width: 100%; height: auto; }
  .hd .tags { position: absolute; left: 20mm; display: flex; gap: 2.5mm; } .hd .tags b { font-size: 13pt; line-height: 1.25; font-weight: 800; color: #b91c1c; border: .6mm solid #b91c1c; border-radius: 1.4mm; padding: 0 4.5mm; background: #fff; }
 
  .to { margin-top: 1.5mm; } .sj { margin-top: 3mm; } .sg { margin-block: 4mm 1mm; } .note { margin-top: 2mm; } .bd { margin-top: 3mm; } .note { color: #44546f; } .draft { inset: 45% 0 auto 0; }
  .lh-foot { position: absolute; left: 0; right: 0; bottom: 21mm; padding: 0; } .lh-foot::before { display: none; } .lh-foot div { justify-content: center; font-size: 8pt; color: #44546f; }`

/** A letter on the letterhead of its template: number, date and attachment beside the QR code, the recipient with their courtesy title, subject, text, signature and copies. */
export function corLetterHtml(l: PaperLetter, look: Layout, x: { project: string; url?: string; sign?: string | null; mode?: PaperParts['mode']; /** a remark above the text, e.g. that this is not the signed file */ note?: string }): string {
  // a sheet of Word cannot carry a picture under its text on every page: there the drawn letterhead gives way to the plain one
  const drawn = isDrawn(look.style) && x.mode !== 'word' ? ART[look.style] : null, k: Layout = isDrawn(look.style) && !drawn ? { ...look, style: 'modern', address: look.address || DEFAULT_LAYOUT.address } : look
  const attach = l.attachNote || (l.attachments.length ? 'دارد' : 'ندارد')
  const meta = [['شماره', l.no || '………'], ['تاریخ', l.letterDate ? jalaliText(l.letterDate) : '………'], ['پیوست', attach]]
  const grid = `<div class="lh-grid">${meta.map(([a, b]) => `<span class="k">${a}</span><span class="v">${a === 'شماره' ? `<bdi>${esc(fa(b))}</bdi>` : esc(b)}</span>`).join('')}${l.urgent ? '<span class="k">فوریت</span><span class="tag">فوری</span>' : ''}${l.secret ? '<span class="k">طبقه</span><span class="tag">محرمانه</span>' : ''}</div>`
  const qr = k.qr ? `<div class="lh-qr"><div>${x.url ? qrSvg(x.url) : '<em>پس از صدور</em>'}</div><small>اصالت نامه</small></div>` : ''
  const logo = `<img src="${esc(k.logo || (x.mode === 'word' ? new URL(LOGO_URL, location.href).href : LOGO_INLINE))}" alt="" />`
  const brand = `<div><div class="t1">${esc(k.company)}</div><div class="t2">${esc(k.unit || x.project)}</div></div>`
  const tags = [l.urgent && 'فوری', l.secret && 'محرمانه'].filter(Boolean).map((t) => `<b>${t}</b>`).join('')
  const header = drawn
    ? `<div class="nm"><img src="${new URL(NAMES[k.nameFont], location.href).href}" alt="${esc(k.company)}" /></div>${meta.map(([, v], i) => `<div class="dv" style="top:${drawn.lines[i]}mm${v.length > 20 ? ';font-size:7pt' : ''}"><bdi>${esc(fa(v))}</bdi></div>`).join('')}${qr}${k.basmala ? `<div class="bsm">${esc(k.basmala)}</div>` : ''}${tags && `<div class="tags">${tags}</div>`}`
    : k.style === 'classic'
    ? `<div class="cl-head"><div class="cl-side">${qr}</div><div class="cl-mid">${k.basmala ? `<div class="bsm">${esc(k.basmala)}</div>` : ''}<div class="lh-brand is-col">${logo}${brand}</div></div><div class="cl-side is-meta">${grid}</div></div><div class="cl-rule"></div>`
    : `${k.basmala ? `<div class="bsm">${esc(k.basmala)}</div>` : ''}<div class="lh-head"><div class="lh-brand">${logo}${brand}</div><div class="lh-meta">${grid}${qr}</div></div><div class="lh-rule"></div>`
  const refs = [l.replyNo && `بازگشت به نامهٔ شمارهٔ ${fa(l.replyNo)}`, l.followNo && `پیرو نامهٔ شمارهٔ ${fa(l.followNo)}`].filter(Boolean).join(' و ')
  // Word sets its own lines: there the text stands plain
  const flat = x.mode === 'word', lead = flat ? k.lead : `calc(${k.lead} * var(--fit, 1))`, first = lines(l.body)[0] ?? '', join = !!refs && !!first && !/^\s*(?:[-•]|[0-9۰-۹]{1,2}[.)-])\s/.test(first), text = refs ? (join ? `${refs}، ${l.body.trimStart()}` : `${refs}\n${l.body}`) : l.body
  // the signature lies under the name, not below it: it takes no room of its own and the name stays readable
  const who = `<b>${esc(l.fromName || '………')}</b>${l.fromTitle ? `<span>${esc(l.fromTitle)}</span>` : ''}`, ink = x.sign?.startsWith('data:image/') ? `<img src="${esc(x.sign)}" alt="امضا" />` : ''
  // the last paragraph goes with the signature: a page that holds nothing but a signature is no page of a letter
  const parts = bodyHtml(text, flat), last = !l.docs?.length && parts.length > 1 ? parts.pop()! : ''
  const about = x.project && x.project !== GENERAL_FA && !same(l.subject).includes(same(x.project)) ? x.project : ''
  return paperShell({
    title: l.no || 'پیش‌نویس نامه', mode: x.mode, header,
    footer: drawn ? '<div class="lh-foot"><div><span></span><span></span></div></div>' : `<div class="lh-foot"><div><span>${esc(k.address)}</span><span><bdi>${esc(fa(l.no))}</bdi></span></div></div>`,
    art: drawn ? { src: new URL(drawn.src, location.href).href, head: drawn.head, foot: drawn.foot, split: drawn.split, note: k.address } : undefined,
    band: k.style === 'classic' || !k.band ? '' : k.bandText,
    body: `${(l.status === 'draft' || l.status === 'to_sign') && x.mode !== 'pdf' ? '<div class="draft">پیش‌نویس</div>' : ''}${l.status === 'void' ? '<div class="draft">باطل</div>' : ''}
      ${x.note ? `<div class="note keep">${esc(x.note)}</div>` : ''}<div class="to">${recipientLines(l).map((t) => `<div>${esc(t)}</div>`).join('') || '<div>………</div>'}</div>
      <div class="sj"><b>موضوع:</b> ${ruled(l.subject || '………')}</div>${about ? `<div class="pj">${esc(about)}</div>` : ''}
      <div class="blk txt bd">${k.opening ? `<p>${esc(k.opening)}${refs ? '؛' : ''}</p>` : ''}${parts.join('')}</div>${l.docs?.length ? `<table class="dt"><thead><tr><th>ردیف</th><th>شمارهٔ مدرک</th><th>عنوان</th><th>ویرایش</th></tr></thead><tbody>${l.docs.map((d, i) => `<tr><td>${fa(i + 1)}</td><td><bdi dir="ltr">${esc(d.no)}</bdi></td><td class="w"><bdi>${esc(d.title)}</bdi></td><td><bdi dir="ltr">${esc(d.rev)}</bdi></td></tr>`).join('')}</tbody></table>` : ''}
      <div class="keep">${last && `<div class="txt bd is-last">${last}</div>`}<div class="sg">${k.closing ? `<span class="cl">${esc(k.closing)}</span>` : ''}${flat ? `${who}${ink || '<i></i>'}` : `<div class="sgn">${ink}<div>${who}</div></div>`}</div></div>
      ${l.attachments.length ? `<div class="note keep"><b>پیوست‌ها:</b> ${l.attachments.map((a) => esc(a.name)).join('؛ ')}</div>` : ''}
      ${l.cc.trim() ? `<div class="note keep cc"><b>رونوشت:</b>${lines(l.cc).map((t) => `<div>- ${esc(t.replace(/^\s*[-•]\s*/, ''))}</div>`).join('')}</div>` : ''}`,
    css: `
  :root { --navy: ${k.accent}; --navy-2: ${k.accent}; --vio-ink: ${k.accent}; }
  .bsm { text-align: center; font-size: 9.4pt; color: #1b1c2c; margin-bottom: 2mm; }
  .cl-head { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 4mm; } .cl-side { display: flex; } .cl-side.is-meta { justify-content: flex-end; } .cl-head .lh-brand.is-col .t1 { white-space: normal; }
  .lh-grid .v { white-space: nowrap; } .lh-qr em { display: grid; place-items: center; height: 100%; text-align: center; font-style: normal; font-size: 6.4pt; line-height: 1.5; color: var(--muted); }
  .cl-rule { margin-top: 3mm; height: 1.1mm; border-top: .5mm solid var(--navy); border-bottom: .2mm solid var(--navy); }
  ${k.style === 'classic' || !k.band ? '.lh-band { display: none; } .wrap { margin-right: 0; padding: 0 18mm; }' : ''}
  /* the text in one size and one distance; the recipient, the subject and the project's name each in a size of its own */
  .to { margin-top: 6mm; font-size: ${k.toSize}pt; font-weight: 700; line-height: ${lead}; } .to div + div { font-weight: 600; }
  .sj { margin: 4mm auto 0; max-width: 94%; font-size: ${k.subjectSize}pt; font-weight: 700; line-height: ${Math.max(1.9, Math.min(k.lead, 2.1))}; text-align: center; text-wrap: balance; } .sj b { color: var(--navy); } .sj u { ${flat ? '' : 'text-decoration: none; border-bottom: .3mm solid var(--navy);'} }
  .pj { margin: 1mm auto 0; max-width: 94%; font-size: ${k.projectSize}pt; font-weight: 700; line-height: 1.8; text-align: center; text-wrap: balance; color: var(--navy); }
  .blk.bd { gap: 0; } .bd { font-size: ${k.fontSize}pt; line-height: ${lead}; margin-top: 5mm; } ${flat ? '' : `.bd.is-last { margin-top: 0; } .jl { line-height: 0; } .ln { line-height: ${lead}; } .end { display: inline-block; width: 15%; height: 0; vertical-align: top; }`} .li > div { flex: 1; min-width: 0; } .li { display: flex; gap: 2.5mm; } .li > span { flex: none; min-width: 5mm; color: var(--navy); font-weight: 600; }
  .sg { margin-block: 5mm 2mm; margin-inline: auto 0; width: 66mm; text-align: center; display: grid; gap: .8mm; font-size: ${k.fontSize}pt; } .sg span { font-size: ${k.fontSize - 1}pt; color: #374151; } .sg .cl { margin-bottom: 1mm; } .sg img { height: 21mm; max-width: 58mm; object-fit: contain; margin: 0 auto; mix-blend-mode: multiply; } .sg i { height: 18mm; } .sgn { position: relative; display: grid; place-items: center; min-height: 16mm; } .sgn > div { position: relative; display: grid; gap: .8mm; } .sgn img { position: absolute; inset: 0; margin: auto; }
  .lh-grid .tag { font-size: 11.5pt; font-weight: 800; line-height: 1.5; color: #b91c1c; border: .5mm solid #b91c1c; border-radius: 1.2mm; padding: 0 3.5mm; }
  .dt { width: 100%; border-collapse: collapse; margin-top: 4mm; font-size: ${k.fontSize - 2.2}pt; line-height: 1.7; } .dt th, .dt td { border: .2mm solid #c9cde0; padding: 1mm 2mm; text-align: center; } .dt th { background: #f1f2f8; color: var(--navy); font-weight: 600; } .dt td.w { text-align: start; } .dt tr { break-inside: avoid; }
  .cc > div { padding-inline-start: 4mm; }${drawn ? DRAWN_CSS + drawn.css : ''}`,
  })
}

/** The English translation of a letter, to go with it: the sheet reads from left to right and says that the Persian letter is the valid one. */
export function englishHtml(l: { subject: string; to: string; text: string }, look: Layout, mode?: PaperParts['mode']): string {
  const logo = `<img src="${esc(look.logo || (mode === 'word' ? new URL(LOGO_URL, location.href).href : LOGO_INLINE))}" alt="" />`
  const body = lines(l.text).map((t) => { const m = /^\s*(?:([-•])|(\d{1,2})[.)])\s+(.*)$/.exec(t); return m ? `<div class="li"><span>${m[1] ? '•' : `${m[2]}.`}</span><div>${esc(m[3])}</div></div>` : `<p>${esc(t)}</p>` }).join('')
  return paperShell({
    title: 'English translation', mode, band: '',
    header: `<div class="en"><div class="en-head">${logo}<div><b>${esc(look.bandText || DEFAULT_LAYOUT.bandText)}</b><span>English translation of the letter</span></div></div><div class="en-rule"></div></div>`,
    footer: '<div class="en en-foot">This translation is provided for convenience. The signed Persian letter prevails.</div>',
    body: `<div class="en"><div class="to">${lines(l.to).map((t) => `<div>${esc(t)}</div>`).join('')}</div><div class="sj"><b>Subject:</b> ${esc(l.subject)}</div><div class="bd">${body}</div></div>`,
    css: `
  :root { --navy: ${look.accent}; } .lh-band { display: none; } .wrap { margin-right: 0; padding: 0 18mm; } .en { direction: ltr; text-align: left; }
  .en-head { display: flex; align-items: center; gap: 4mm; } .en-head img { height: 17mm; } .en-head div { display: grid; } .en-head b { font-size: 12pt; color: var(--navy); } .en-head span { font-size: 9pt; color: #55586e; } .en-rule { margin-top: 3mm; border-top: .5mm solid var(--navy); }
  .to { margin-top: 7mm; font-weight: 600; font-size: ${look.fontSize}pt; line-height: 1.7; } .sj { margin-top: 4mm; font-size: ${look.fontSize}pt; font-weight: 600; } .sj b { color: var(--navy); }
  .bd { margin-top: 5mm; font-size: ${look.fontSize}pt; line-height: 1.8; } .bd p + p, .bd .li { margin-top: 2mm; } .li { display: flex; gap: 2.5mm; } .li span { flex: none; min-width: 5mm; } .en-foot { font-size: 8pt; color: #55586e; border-top: .2mm solid #c9cde0; padding-top: 2mm; }`,
  })
}
