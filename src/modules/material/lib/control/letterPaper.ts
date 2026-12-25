import { LH_ADDRESS, LOGO_URL, footHtml, headHtml } from '../../../office/lib/letterhead'
import { paperShell, type PaperParts } from '../../../office/lib/paperShell'
import { jalaliText } from '../../../execution/lib/periods'
import type { LetterItem, MtlLetter } from '../../types'
import { TYPE_LABEL_FA } from './register'

export type LetterDraft = Pick<MtlLetter, 'kind' | 'status' | 'letterNo' | 'letterDate' | 'recipient' | 'cc' | 'subject' | 'body' | 'terms' | 'signerName' | 'signerTitle' | 'withPrices' | 'items' | 'attachments'>
const COMPANY = 'شرکت مهندسی و توسعه گاز ایران'
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const fa = (n: number, d = 2) => n.toLocaleString('fa-IR', { maximumFractionDigits: d })
const faNo = (s: string) => s.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const paras = (s: string) => s.split(/\n+/).filter((l) => l.trim())

/** the goods of a letter in the tables it is printed with */
export function letterGroups(l: Pick<LetterDraft, 'kind' | 'items'>): { title: string; items: LetterItem[]; type: LetterItem['type'] | 'employer' | 'ask' }[] {
  if (l.kind === 'price_request') return [{ title: 'اقلام نیازمند قیمت', items: l.items, type: 'ask' }]
  return [
    ...(['deduct', 'extra', 'new'] as const).map((t) => ({ title: TYPE_LABEL_FA[t], items: l.items.filter((i) => i.type === t && !i.byEmployer), type: t })),
    { title: 'تأمین با کارفرما', items: l.items.filter((i) => i.byEmployer), type: 'employer' as const },
  ].filter((g) => g.items.length > 0)
}

/** A letter to the contractor on the company letterhead: opening, the goods in tables, the conditions, the signature and the copy to the consultant. */
export function letterHtml(l: LetterDraft, x: { project: string; sign?: string | null; /** the address of its QR code, once numbered */ url?: string; mode?: PaperParts['mode'] }): string {
  const table = (g: ReturnType<typeof letterGroups>[number]) => {
    const change = g.type === 'deduct' || g.type === 'extra', money = l.withPrices && (change || g.type === 'new')
    const sum = g.items.reduce((s, i) => s + i.qty * i.price, 0)
    return `<div class="blk"><div class="sec">${esc(g.title)}</div><table class="mt"><thead><tr><th class="c" style="width:8mm">ردیف</th><th style="width:46mm">شرح و مشخصات کالا</th><th class="c">واحد</th>${change ? '<th class="c">مقدار پیمان</th><th class="c">مقدار جدید</th>' : ''}<th class="c">${g.type === 'deduct' ? 'مقدار کسر' : g.type === 'extra' ? 'مقدار اضافه' : 'مقدار'}</th>${money ? '<th class="c">قیمت واحد (ریال)</th><th class="c">مبلغ (ریال)</th>' : ''}</tr></thead><tbody>
      ${g.items.map((i, n) => `<tr><td class="c">${fa(n + 1)}</td><td><b>${esc(i.title)}</b><div class="muted spec" dir="ltr">${[i.code, i.specs, i.itemUid].filter(Boolean).map(esc).join(' | ')}</div></td><td class="c">${esc(i.unit)}</td>${change ? `<td class="c">${fa(i.from)}</td><td class="c">${fa(i.to)}</td>` : ''}<td class="c"><b>${fa(i.qty)}</b></td>${money ? `<td class="c">${i.price ? fa(i.price) : '—'}</td><td class="c">${i.price ? fa(i.qty * i.price, 0) : '—'}</td>` : ''}</tr>`).join('')}
      ${money && sum > 0 ? `<tr><td colspan="${change ? 7 : 5}"><b>جمع</b></td><td class="c"><b>${fa(sum, 0)}</b></td></tr>` : ''}</tbody></table></div>`
  }
  return letterSheet(l, x, letterGroups(l).map(table).join(''))
}

export type SheetLetter = Omit<LetterDraft, 'kind' | 'withPrices' | 'items' | 'status'> & { status: string }
/** Any letter of the module on the letterhead, around the tables it carries. */
export function letterSheet(l: SheetLetter, x: { project: string; sign?: string | null; /** the address of its QR code, once numbered */ url?: string; mode?: PaperParts['mode'] }, tables: string): string {
  const terms = paras(l.terms), term = (t: string, i: number) => `<div class="term"><span>${fa(i + 1)}.</span><div>${esc(t)}</div></div>`
  return paperShell({
    title: l.letterNo || 'پیش‌نویس نامه', mode: x.mode,
    header: headHtml({ logo: new URL(LOGO_URL, location.href).href, company: COMPANY, project: x.project, meta: [['شماره', faNo(l.letterNo) || '………'], ['تاریخ', l.letterDate ? jalaliText(l.letterDate) : '………'], ['پیوست', l.attachments.length ? 'دارد' : 'ندارد']], ...(x.url ? { qr: x.url } : {}) }),
    footer: footHtml(LH_ADDRESS, l.letterNo ? `نامهٔ ${faNo(l.letterNo)}` : ''),
    body: `${l.status === 'draft' && x.mode !== 'pdf' ? '<div class="draft">پیش‌نویس</div>' : ''}
      <div class="to">${paras(l.recipient).map((t) => `<div>${esc(t)}</div>`).join('')}</div>
      <div class="subj"><div class="s1">موضوع: ${esc(l.subject)}</div></div>
      <div class="blk txt">${paras(l.body).map((t) => `<p>${esc(t)}</p>`).join('')}</div>
      ${tables}
      ${terms.length ? `<div class="blk"><div class="sec">شرایط و الزامات</div>${terms.slice(0, -1).map((t, i) => term(t, i)).join('')}</div>` : ''}
      <div class="keep">${terms.length ? term(terms.at(-1)!, terms.length - 1) : ''}
      ${l.attachments.length ? `<div class="blk"><div class="sec">پیوست‌ها</div>${l.attachments.map((a, i) => term(a.name, i)).join('')}</div>` : ''}
      <div class="sg"><b>${esc(l.signerName || '………')}</b><span>${esc(l.signerTitle)}</span>${x.sign?.startsWith('data:image/') ? `<img src="${esc(x.sign)}" alt="امضا" />` : ''}</div></div>
      ${l.cc.trim() ? `<div class="note keep"><b>رونوشت:</b> ${paras(l.cc).map(esc).join('؛ ')}</div>` : ''}`,
    css: `
  .mt .spec { text-align: right; }
  .to { margin-top: 5mm; font-size: 11pt; font-weight: 700; color: var(--navy); line-height: 1.9; }
  .keep > .term { margin-top: 1.8mm; }
  .term { display: flex; gap: 2mm; font-size: 9.4pt; line-height: 1.95; text-align: justify; break-inside: avoid; } .term span { flex: none; color: var(--vio-ink); font-weight: 600; }
  .sg { margin-block: 9mm 4mm; margin-inline: auto 0; width: 62mm; text-align: center; display: grid; gap: 1mm; } .sg span { font-size: 8.8pt; color: var(--muted); } .sg img { height: 20mm; max-width: 55mm; object-fit: contain; margin: 0 auto; mix-blend-mode: multiply; }`,
  })
}

/** The inquiry to the employer's stores: the goods with empty columns the store can fill in on the paper itself. */
export function inquiryHtml(l: SheetLetter, goods: { title: string; code: string; specs: string; unit: string; qty: number }[], x: { project: string; sign?: string | null; /** the address of its QR code, once numbered */ url?: string; mode?: PaperParts['mode'] }): string {
  return letterSheet(l, x, `<div class="blk"><div class="sec">اقلام مورد استعلام</div><table class="mt"><thead><tr><th class="c" style="width:8mm">ردیف</th><th style="width:52mm">شرح و مشخصات کالا</th><th class="c">واحد</th><th class="c">مقدار مورد نیاز</th><th class="c">موجودی قابل واگذاری</th><th class="c" style="width:26mm">انبار</th><th class="c" style="width:30mm">وضعیت و توضیح</th></tr></thead><tbody>
    ${goods.map((i, n) => `<tr><td class="c">${fa(n + 1)}</td><td><b>${esc(i.title)}</b><div class="muted spec" dir="ltr">${[i.code, i.specs].filter(Boolean).map(esc).join(' | ')}</div></td><td class="c">${esc(i.unit)}</td><td class="c"><b>${fa(i.qty)}</b></td><td></td><td></td><td></td></tr>`).join('')}</tbody></table></div>`)
}
