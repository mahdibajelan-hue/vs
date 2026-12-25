import { LOGO_INLINE, LOGO_URL, qrSvg } from '../../office/lib/letterhead'
import { paperShell, type PaperParts } from '../../office/lib/paperShell'
import { jalaliText } from '../../execution/lib/periods'
import { siteUrl } from '../../../lib/esign'
import type { CorFile, Layout, LetterStatus } from '../types'
import { recipientLines } from './model'

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const fa = (s: unknown) => String(s ?? '').replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const lines = (s: string) => s.split(/\n/).filter((l) => l.trim())

/** the address behind the letter's QR code */
export const letterUrl = (code: string, check: string) => `${siteUrl()}?verify=${encodeURIComponent(code)}&k=${encodeURIComponent(check)}`

export interface PaperLetter { status: LetterStatus; no: string; letterDate: string | null; toHonor: string; toName: string; toTitle: string; toOrg: string; fromName: string; fromTitle: string; subject: string; body: string; cc: string; attachNote: string; attachments: CorFile[]; urgent: boolean; secret: boolean; followNo?: string; replyNo?: string; docs?: { no: string; title: string; rev: string }[] }

/** The text of a letter: a line is a paragraph; «- » begins a bullet and «1. » a numbered line, both hung on their mark. */
function bodyHtml(text: string): string {
  return lines(text).map((t) => {
    const m = /^\s*(?:([-•])|([0-9۰-۹]{1,2})[.)-])\s+(.*)$/.exec(t)
    return m ? `<div class="li"><span>${m[1] ? '•' : `${fa(m[2])}.`}</span><div>${esc(m[3])}</div></div>` : `<p>${esc(t)}</p>`
  }).join('')
}

/** A letter on the letterhead of its template: number, date and attachment beside the QR code, the recipient with their courtesy title, subject, text, signature and copies. */
export function corLetterHtml(l: PaperLetter, k: Layout, x: { project: string; url?: string; sign?: string | null; mode?: PaperParts['mode']; /** a remark above the text, e.g. that this is not the signed file */ note?: string }): string {
  const attach = l.attachNote || (l.attachments.length ? 'دارد' : 'ندارد')
  const meta = [['شماره', l.no || '………'], ['تاریخ', l.letterDate ? jalaliText(l.letterDate) : '………'], ['پیوست', attach]]
  const grid = `<div class="lh-grid">${meta.map(([a, b]) => `<span class="k">${a}</span><span class="v">${a === 'شماره' ? `<bdi>${esc(fa(b))}</bdi>` : esc(b)}</span>`).join('')}${l.urgent ? '<span class="k">فوریت</span><span class="tag">فوری</span>' : ''}${l.secret ? '<span class="k">طبقه</span><span class="tag">محرمانه</span>' : ''}</div>`
  const qr = k.qr ? `<div class="lh-qr"><div>${x.url ? qrSvg(x.url) : '<em>پس از صدور</em>'}</div><small>اصالت نامه</small></div>` : ''
  const logo = `<img src="${esc(k.logo || (x.mode === 'word' ? new URL(LOGO_URL, location.href).href : LOGO_INLINE))}" alt="" />`
  const brand = `<div><div class="t1">${esc(k.company)}</div><div class="t2">${esc(k.unit || x.project)}</div></div>`
  const header = k.style === 'classic'
    ? `<div class="cl-head"><div class="cl-side">${qr}</div><div class="cl-mid">${k.basmala ? `<div class="bsm">${esc(k.basmala)}</div>` : ''}<div class="lh-brand is-col">${logo}${brand}</div></div><div class="cl-side is-meta">${grid}</div></div><div class="cl-rule"></div>`
    : `${k.basmala ? `<div class="bsm">${esc(k.basmala)}</div>` : ''}<div class="lh-head"><div class="lh-brand">${logo}${brand}</div><div class="lh-meta">${grid}${qr}</div></div><div class="lh-rule"></div>`
  const refs = [l.replyNo && `بازگشت به نامهٔ شمارهٔ ${fa(l.replyNo)}`, l.followNo && `پیرو نامهٔ شمارهٔ ${fa(l.followNo)}`].filter(Boolean).join(' و ')
  return paperShell({
    title: l.no || 'پیش‌نویس نامه', mode: x.mode, header,
    footer: `<div class="lh-foot"><div><span>${esc(k.address)}</span><span><bdi>${esc(fa(l.no))}</bdi></span></div></div>`,
    band: k.style === 'classic' || !k.band ? '' : k.bandText,
    body: `${(l.status === 'draft' || l.status === 'to_sign') && x.mode !== 'pdf' ? '<div class="draft">پیش‌نویس</div>' : ''}${l.status === 'void' ? '<div class="draft">باطل</div>' : ''}
      ${x.note ? `<div class="note keep">${esc(x.note)}</div>` : ''}<div class="to">${recipientLines(l).map((t) => `<div>${esc(t)}</div>`).join('') || '<div>………</div>'}</div>
      <div class="sj"><b>موضوع:</b> ${esc(l.subject || '………')}</div>
      <div class="blk txt bd">${k.opening ? `<p>${esc(k.opening)}${refs ? '؛' : ''}</p>` : ''}${refs ? `<p>${esc(refs)}</p>` : ''}${bodyHtml(l.body)}</div>${l.docs?.length ? `<table class="dt"><thead><tr><th>ردیف</th><th>شمارهٔ مدرک</th><th>عنوان</th><th>ویرایش</th></tr></thead><tbody>${l.docs.map((d, i) => `<tr><td>${fa(i + 1)}</td><td><bdi dir="ltr">${esc(d.no)}</bdi></td><td class="w"><bdi>${esc(d.title)}</bdi></td><td><bdi dir="ltr">${esc(d.rev)}</bdi></td></tr>`).join('')}</tbody></table>` : ''}
      <div class="keep"><div class="sg">${k.closing ? `<span class="cl">${esc(k.closing)}</span>` : ''}<b>${esc(l.fromName || '………')}</b>${l.fromTitle ? `<span>${esc(l.fromTitle)}</span>` : ''}${x.sign?.startsWith('data:image/') ? `<img src="${esc(x.sign)}" alt="امضا" />` : '<i></i>'}</div></div>
      ${l.attachments.length ? `<div class="note keep"><b>پیوست‌ها:</b> ${l.attachments.map((a) => esc(a.name)).join('؛ ')}</div>` : ''}
      ${l.cc.trim() ? `<div class="note keep cc"><b>رونوشت:</b>${lines(l.cc).map((t) => `<div>- ${esc(t.replace(/^\s*[-•]\s*/, ''))}</div>`).join('')}</div>` : ''}`,
    css: `
  :root { --navy: ${k.accent}; --navy-2: ${k.accent}; --vio-ink: ${k.accent}; }
  .bsm { text-align: center; font-size: 9.4pt; color: #1b1c2c; margin-bottom: 2mm; }
  .cl-head { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 4mm; } .cl-side { display: flex; } .cl-side.is-meta { justify-content: flex-end; } .cl-head .lh-brand.is-col .t1 { white-space: normal; }
  .lh-grid .v { white-space: nowrap; } .lh-qr em { display: grid; place-items: center; height: 100%; text-align: center; font-style: normal; font-size: 6.4pt; line-height: 1.5; color: var(--muted); }
  .cl-rule { margin-top: 3mm; height: 1.1mm; border-top: .5mm solid var(--navy); border-bottom: .2mm solid var(--navy); }
  ${k.style === 'classic' || !k.band ? '.lh-band { display: none; } .wrap { margin-right: 0; padding: 0 18mm; }' : ''}
  .to { margin-top: 6mm; font-size: ${k.fontSize + 1}pt; font-weight: 700; line-height: 1.9; } .to div + div { font-weight: 600; font-size: ${k.fontSize}pt; }
  .sj { margin-top: 3mm; font-size: ${k.fontSize}pt; font-weight: 600; line-height: 1.9; } .sj b { color: var(--navy); }
  .bd { font-size: ${k.fontSize}pt; line-height: 2.15; margin-top: 5mm; } .li { display: flex; gap: 2.5mm; } .li span { flex: none; min-width: 5mm; color: var(--navy); font-weight: 600; }
  .sg { margin-block: 9mm 4mm; margin-inline: auto 0; width: 66mm; text-align: center; display: grid; gap: .8mm; font-size: ${k.fontSize}pt; } .sg span { font-size: ${k.fontSize - 1}pt; color: #374151; } .sg .cl { margin-bottom: 2mm; } .sg img { height: 21mm; max-width: 58mm; object-fit: contain; margin: 0 auto; mix-blend-mode: multiply; } .sg i { height: 18mm; }
  .dt { width: 100%; border-collapse: collapse; margin-top: 4mm; font-size: ${k.fontSize - 2.2}pt; line-height: 1.7; } .dt th, .dt td { border: .2mm solid #c9cde0; padding: 1mm 2mm; text-align: center; } .dt th { background: #f1f2f8; color: var(--navy); font-weight: 600; } .dt td.w { text-align: start; } .dt tr { break-inside: avoid; }
  .cc > div { padding-inline-start: 4mm; }`,
  })
}
