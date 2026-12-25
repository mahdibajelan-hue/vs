import { siteUrl } from '../../../../lib/esign'
import { openPrintDocument } from '../../../../lib/printWindow'
import { tehranDateTime } from '../../../../lib/today'
import { usesPaths } from '../../../../lib/urlState'
import { FONT_CSS, qrSvg } from '../../../office/lib/letterhead'
import { code128Widths } from '../../../missions/lib/barcode'
import { block, esc, fa, facts, paper } from './formPapers'
import { MRS_ROLES, MRS_ROLE_LABEL_FA, soundLine, type MrsSignature } from './mrs'
import { COUNT_PARTY_FA, COUNT_SCOPE_FA, COUNT_STATUS_FA, diffOf, type CountLine, type StoreCount } from './counts'
import type { PaperParty } from '../../../../lib/partyHead'
import { labelCode, type KitRow } from './storage'
import { INSPECTION_STATUS_LABEL_FA, REQUISITION_STATUS_LABEL_FA, SIGNER_ROLES, SIGNER_ROLE_LABEL_FA, VOUCHER_OP_TITLE_FA, WAREHOUSE_LINE_CONDITION_LABEL_FA, type Material, type Requisition, type RequisitionLine, type RequisitionSigner, type WarehouseLine, type WarehouseReceipt } from '../../types'

/** The papers of the store with the three parties at the top (partyHead.ts); working sheets carry only the project: receipt and MRS, vouchers, the gathering list, the count, and the labels of the goods. */
type Mats = Map<string, Material>
const stamp = (iso: string | null | undefined) => (iso ? tehranDateTime(iso) : '')
const fmt = (iso: string) => stamp(iso).split('،')[0]
const CSS = `
  .sg { display: flex; gap: 2.4mm; margin-top: 5mm; } .sg > div { flex: 1; min-width: 0; border: .7px solid var(--line); border-radius: 6px; padding: 1.6mm 1.6mm; text-align: center; font-size: 7.8pt; line-height: 1.6; }
  .sg b { display: block; color: var(--navy); font-weight: 600; font-size: 8pt; } .sg .m { height: 14mm; display: grid; place-items: center; } .sg .m img { max-height: 13mm; max-width: 100%; object-fit: contain; mix-blend-mode: multiply; }
  .sg .e { color: #15803d; font-weight: 700; } .sg .w { color: var(--muted); } .sg .x { color: #b91c1c; font-weight: 700; } .sg .n { color: #1b1c2c; } .sg .d { color: var(--muted); font-size: 7.2pt; }
  .mt td .sub { color: var(--muted); font-size: 7.8pt; display: block; } .mt td[dir=ltr] { white-space: nowrap; font-size: 8pt; } .mt td.id { white-space: nowrap; font-size: 8pt; } .bad { color: #b91c1c; font-weight: 600; }`
interface Sig { title: string; name?: string; at?: string | null; image?: string | null; rejected?: boolean; /** signed by hand on the paper */ hand?: boolean }
const signs = (xs: Sig[]) => `<div class="sg keep">${xs.map((s, i) => `<div><b>${s.hand ? '' : `${fa(i + 1)}. `}${esc(s.title)}</b><div class="m">${s.rejected ? '<span class="x">رد شد</span>' : s.image ? `<img src="${esc(s.image)}" alt="">` : s.at ? '<span class="e">امضای الکترونیکی</span>' : `<span class="w">${s.hand ? '' : 'امضا نشده'}</span>`}</div><div class="n">${esc(s.name || '………')}</div><div class="d">${s.hand ? 'امضا هنگام تحویل' : s.at ? stamp(s.at) : '—'}</div></div>`).join('')}</div>`
const goods = (x: Material | undefined, more = '') => `<td class="id" dir="ltr">${esc(x?.itemUid)}</td><td><b>${esc(x?.description || x?.materialCode)}</b><span class="sub" dir="ltr" style="text-align:right">${esc([x?.materialCode, x?.spec, x?.size, x?.rating].filter(Boolean).join(' · '))}</span>${more}</td>`
const table = (head: string[], rows: string[]) => `<table class="mt"><thead><tr><th class="c" style="width:7mm">ردیف</th><th style="width:19mm">کد یکتا</th><th>شرح و مشخصات</th>${head.map((h) => `<th class="c">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r, i) => `<tr><td class="c">${fa(i + 1)}</td>${r}</tr>`).join('')}</tbody></table>`
/** «footer»: the light mark is put just before it (openPrintDocument) */
const note = (t: string) => `<footer class="note">${esc(t)}</footer>`
const draft = (on: boolean, t: string) => (on ? `<div class="draft">${esc(t)}</div>` : '')

/** the mark arrives a moment after the paper opens */
export const printPaper = (html: string, mark?: Promise<string>) => openPrintDocument(html, { print: true, delay: 700, mark })

export function voucherHtml(a: { r: Requisition; lines: RequisitionLine[]; signers: RequisitionSigner[]; byId: Mats; people: Map<string, string>; project: string; parties: PaperParty[]; contractor: string }): string {
  const { r } = a, issued = r.status === 'issued', takes = r.operation === 'issue' || r.operation === 'consume'
  const info: [string, string][] = ([
    ...(r.operation === 'transfer' ? [['از انبار', r.fromLoc], ['به انبار', r.toLoc]] : r.operation === 'return' ? [['برگشت از', r.facility], ['به انبار', r.toLoc]] : [['از انبار', r.fromLoc], ['محل مصرف', r.facility]]),
    ['جبهه / بخش', r.front], ...(r.operation === 'consume' ? [['نوع کار', r.workOp], ['حجم کار', r.activityQty ? `${fa(r.activityQty)} ${r.activityUnit}` : ''], ['پیمانکار', a.contractor]] : []),
    ...(r.operation === 'adjust' ? [['جهت تعدیل', r.adjustSign === 1 ? 'افزایش موجودی' : 'کاهش موجودی']] : []), ['علت', r.reason], ['هدف مصرف', r.purpose], ['وضعیت', REQUISITION_STATUS_LABEL_FA[r.status]], ['توضیح', r.notes],
  ] as [string, string][]).filter(([, v]) => v)
  return paper({
    title: VOUCHER_OP_TITLE_FA[r.operation], no: r.number, date: r.requestDate, project: a.project, parties: a.parties, css: CSS,
    body: `${draft(!issued, r.status === 'awaiting_signatures' ? 'پیش از اجرا' : 'باطل')}<div class="blk">${facts(info)}</div>
      ${block('کالاها', table(['واحد', 'درخواست', issued ? 'اجراشده' : 'مقدار اجرا', 'شمارهٔ ذوب / سریال'], a.lines.map((l) => `${goods(a.byId.get(l.materialId))}<td class="c">${esc(a.byId.get(l.materialId)?.unit)}</td><td class="c">${fa(l.qtyRequested)}</td><td class="c">${issued ? `<b>${fa(l.qtyIssued)}</b>` : ''}</td><td class="c" dir="ltr">${esc(l.heatNo)}</td>`)))}
      ${signs([...SIGNER_ROLES.map((role): Sig => { const s = a.signers.find((x) => x.role === role); return { title: SIGNER_ROLE_LABEL_FA[role], name: s?.userId ? a.people.get(s.userId) : '', at: s?.signedAt, image: s?.signatureImage, rejected: s?.decision === 'rejected' } }), ...(takes ? [{ title: 'تحویل‌گیرنده', name: r.receiver, hand: true }] : [])])}
      ${note(issued ? 'مقدارهای اجراشده در دفتر انبار ثبت شده است.' : 'این برگه تا امضای انباردار مجوز خروج کالا نیست.')}`,
  })
}

export function mrsHtml(a: { r: WarehouseReceipt; lines: WarehouseLine[]; signs: MrsSignature[]; byId: Mats; project: string; parties: PaperParty[]; source: string }): string {
  const { r } = a
  return paper({
    title: 'رسید و تأیید ورود کالا (MRS)', no: r.receiptNumber, date: r.receiptDate, project: a.project, parties: a.parties, css: CSS,
    body: `${draft(!r.mrsDate, 'امضا نشده')}<div class="blk">${facts([['انبار / محوطه', r.warehouseLocation], ['سفارش / محموله', a.source || '—'], ['تکمیل امضا', r.mrsDate ? fmt(r.mrsDate) : '—'], ['توضیح', r.notes || '—']])}</div>
      ${block('کالاها', table(['واحد', 'مقدار', 'ذوب / سریال', 'گواهی', 'وضعیت', 'بازرسی ورودی', 'سالم و پذیرفته'], a.lines.map((l) => { const x = a.byId.get(l.materialId); return `${goods(x, l.employerItemId ? '<span class="sub">کالای کارفرما؛ مشمول پرداخت به پیمانکار نیست</span>' : '')}<td class="c">${esc(x?.unit)}</td><td class="c">${fa(l.quantityReceived)}</td><td class="c" dir="ltr">${esc(l.heatNo)}</td><td class="c" dir="ltr">${esc(l.certNo)}</td><td class="c">${WAREHOUSE_LINE_CONDITION_LABEL_FA[l.condition]}</td><td class="c">${l.condition === 'ok' ? INSPECTION_STATUS_LABEL_FA[l.inspectionStatus] : '—'}</td><td class="c"><b>${soundLine(l) ? fa(l.quantityReceived) : '—'}</b></td>` })))}
      ${signs(MRS_ROLES.map((role) => { const s = a.signs.find((x) => x.role === role); return { title: MRS_ROLE_LABEL_FA[role], name: s?.userName, at: s?.signedAt, image: s?.image } }))}`,
  })
}

export function kitHtml(a: { rows: KitRow[]; place: string; byId: Mats; project: string; date: string }): string {
  return paper({
    title: 'برگهٔ جمع‌آوری کالا', no: '', date: a.date, project: a.project, css: CSS,
    body: `<div class="blk">${facts([['ایستگاه / جبهه', a.place], ['تعداد قلم', fa(a.rows.length)]])}</div>${block('اقلام به ترتیب قفسه', table(['نشانی در انبار', 'واحد', 'نیاز', 'قابل تحویل', 'کسری', 'جمع شد'], a.rows.map((k) => `${goods(a.byId.get(k.materialId))}<td>${k.stores.map((s) => `${esc(s.store)}${s.address ? ` — <b dir="ltr">${esc(s.address)}</b>` : ''}`).join('<br>') || '—'}</td><td class="c">${esc(a.byId.get(k.materialId)?.unit)}</td><td class="c">${fa(k.need)}</td><td class="c"><b>${fa(k.pick)}</b></td><td class="c">${k.short > 0 ? `<span class="bad">${fa(k.short)}</span>` : '—'}</td><td></td>`)))}
      ${note('این برگه فقط برای جمع‌آوری است و مجوز خروج نیست؛ خروج با حوالهٔ امضاشده انجام می‌شود.')}`,
  })
}

/** `blank`: the sheet taken to the shelves, without the book's quantities */
export function countHtml(a: { c: StoreCount; lines: CountLine[]; byId: Mats; address: (materialId: string) => string; project: string; parties: PaperParty[]; blank?: boolean }): string {
  const { c } = a, closed = c.status === 'closed', off = a.lines.filter((l) => diffOf(l))
  const value = (l: CountLine) => { const x = a.byId.get(l.materialId); return diffOf(l) * (x?.unitPrice ?? 0) * (x?.fxRate || 1) }
  return paper({
    title: a.blank ? 'برگهٔ شمارش انبار' : 'صورت‌جلسهٔ انبارگردانی', no: c.number, date: c.createdAt.slice(0, 10), project: a.project, parties: a.blank ? undefined : a.parties, css: CSS,
    body: `${draft(!closed && !a.blank, COUNT_STATUS_FA[c.status])}<div class="blk">${facts([['انبار', c.store], ['شمارنده', COUNT_PARTY_FA[c.party]], ['دامنه', COUNT_SCOPE_FA[c.scope]], ['توضیح', c.note || '—']])}</div>
      ${a.blank ? block('اقلام', table(['نشانی', 'واحد', 'شمارش اول', 'شمارش دوم', 'توضیح'], a.lines.map((l) => `${goods(a.byId.get(l.materialId))}<td class="c" dir="ltr">${esc(a.address(l.materialId))}</td><td class="c">${esc(a.byId.get(l.materialId)?.unit)}</td><td></td><td></td><td></td>`))) + signs([{ title: 'شمارش‌کننده', hand: true }, { title: 'انباردار', hand: true }])
        : `${block('نتیجه', `<div class="txt">${fa(a.lines.length)} قلم شمرده شد؛ ${fa(a.lines.length - off.length)} قلم مطابق دفتر و ${fa(off.length)} قلم دارای اختلاف است. ارزش کسری ${fa(-off.reduce((s, l) => s + Math.min(0, value(l)), 0) / 1e6, 1)} و ارزش اضافه ${fa(off.reduce((s, l) => s + Math.max(0, value(l)), 0) / 1e6, 1)} میلیون ریال.</div>`)}
      ${block('اقلام', table(['واحد', 'دفتر', 'شمارش', 'اختلاف', 'علت'], [...off, ...a.lines.filter((l) => !diffOf(l))].map((l) => { const d = diffOf(l); return `${goods(a.byId.get(l.materialId))}<td class="c">${esc(a.byId.get(l.materialId)?.unit)}</td><td class="c">${fa(l.bookQty ?? 0)}</td><td class="c">${fa(l.countedQty ?? 0)}</td><td class="c">${d ? `<span class="bad">${d > 0 ? '+' : '−'}${fa(Math.abs(d))}</span>` : '—'}</td><td>${esc(l.reason)}</td>` })))}
      ${signs([{ title: 'انباردار / پیمانکار', name: c.keeperName, at: c.keeperAt, image: c.keeperImage }, { title: c.party === 'contractor' ? 'مشاور / کارفرما' : COUNT_PARTY_FA[c.party], name: c.reviewName, at: c.reviewAt, image: c.reviewImage }])}
      ${note(closed ? 'با امضای دوم، موجودی دفتر با همین اختلاف‌ها اصلاح شده است.' : 'تا امضای هر دو طرف، موجودی دفتر تغییر نمی‌کند.')}`}`,
  })
}

// ── labels
export interface Label { m: Material; line?: WarehouseLine; store: string; address: string; po: string; arrived: string; group: string; care: string }
/** opened by the phone's own camera: signs in, then shows the item */
export const labelUrl = (projectId: string, code: string) => `${siteUrl()}${usesPaths() ? '' : '#/'}material/stock/storage?p=${projectId}&r=${code}`
const bars = (text: string) => { const w = code128Widths(text); let x = 0; const r: string[] = []; w.forEach((n, i) => { if (i % 2 === 0) r.push(`<rect x="${x}" y="0" width="${n}" height="10"/>`); x += n }); return `<svg class="bars" viewBox="-10 0 ${x + 20} 10" preserveAspectRatio="none" shape-rendering="crispEdges">${r.join('')}</svg>` }
const LABEL_CSS = (roll: boolean) => `${FONT_CSS}
  @page { size: ${roll ? '100mm 60mm' : 'A4'}; margin: ${roll ? '0' : '8.5mm 5mm'}; } * { box-sizing: border-box; } body { margin: 0; color: #000; font-family: Vazirmatn, Tahoma, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .sheet { display: grid; grid-template-columns: ${roll ? '100mm' : '100mm 100mm'}; } .lb { width: 100mm; height: ${roll ? '59.5mm' : '56mm'}; padding: 3mm 3.5mm; display: grid; grid-template-rows: auto 1fr auto; gap: 1mm; overflow: hidden; break-inside: avoid; ${roll ? 'break-after: page;' : 'outline: .3mm dashed #bbb; outline-offset: -.15mm;'} }
  .hd { display: flex; justify-content: space-between; align-items: baseline; gap: 3mm; border-bottom: .4mm solid #000; padding-bottom: .8mm; font-size: 7pt; } .hd b { font-size: 11pt; letter-spacing: .2px; }
  .md { display: flex; gap: 3mm; min-height: 0; } .qr { flex: none; width: 27mm; text-align: center; font-size: 6pt; line-height: 1.5; } .qr svg { width: 27mm; height: 27mm; display: block; } .tx { flex: 1; min-width: 0; font-size: 7.6pt; line-height: 1.55; }
  .ds { font-size: 9.6pt; font-weight: 700; line-height: 1.35; max-height: 2.7em; overflow: hidden; } .sp { direction: ltr; text-align: right; max-height: 1.55em; overflow: hidden; } .tx i { font-style: normal; color: #444; } .to { font-weight: 700; max-height: 3.1em; overflow: hidden; } .w { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .bars { width: 100%; height: 6mm; display: block; } @media screen { body { background: #e9ebf3; padding: 6mm; } .lb { background: #fff; } }`
export function labelsHtml(labels: Label[], a: { projectId: string; project: string; roll: boolean; copies: number }): string {
  const one = (l: Label) => {
    const code = labelCode(l.m, l.line), at = l.m.stations ?? (l.m.facility ? [l.m.facility] : []), row = (k: string, v: string, ltr = false) => (v ? `<div class="w"><i>${k}:</i> ${ltr ? `<bdi dir="ltr">${esc(v)}</bdi>` : esc(v)}</div>` : '')
    return `<div class="lb"><div class="hd"><span class="w">${esc(a.project)}</span><b dir="ltr">${esc(l.m.itemUid)}</b></div>
      <div class="md"><div class="qr">${qrSvg(labelUrl(a.projectId, code))}با دوربین گوشی اسکن کنید</div><div class="tx"><div class="ds">${esc(l.m.description || l.m.materialCode)}</div><div class="sp">${esc([l.m.spec, l.m.size, l.m.rating].filter(Boolean).join(' · '))}</div>
        <div class="to"><i>محل مصرف:</i> ${at.length ? esc(at.slice(0, 3).join('، ')) + (at.length > 3 ? ` و ${fa(at.length - 3)} محل دیگر` : '') : 'مشخص نشده'}</div>
        ${row('نشانی', [l.store, l.address].filter(Boolean).join(' — '))}${row('ذوب / سریال', [l.line?.heatNo, l.line?.certNo && `Cert ${l.line.certNo}`].filter(Boolean).join(' · '), true)}${row('سفارش', [l.po, l.arrived].filter(Boolean).join(' · '))}${row('نگهداری', l.care)}${l.line?.expiresOn ? `<div class="w"><b>انقضا: ${fmt(l.line.expiresOn)}</b></div>` : ''}</div></div>
      ${bars(l.m.itemUid)}</div>`
  }
  return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>برچسب کالا</title><style>${LABEL_CSS(a.roll)}</style></head><body><div class="sheet">${labels.flatMap((l) => Array.from({ length: Math.max(1, a.copies) }, () => one(l))).join('')}</div></body></html>`
}
