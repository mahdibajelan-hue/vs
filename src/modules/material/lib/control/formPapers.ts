import { footHtml } from '../../../office/lib/letterhead'
import { PARTY_CSS, partyHeadHtml, type PaperParty } from '../../../../lib/partyHead'
import { paperPdfBlob, paperShell, type PaperParts } from '../../../office/lib/paperShell'
import { jalaliText } from '../../../execution/lib/periods'
import type { EmployerTest, EmployerTestLine, Inspection, Material } from '../../types'
import { EMPLOYER_STAGE_FA, SOURCE_FA, TEST_KIND_FA, TEST_NEED_FA, goodsText, type EmployerRow } from './employer'
import { INSPECTION_POINT_FA, INSPECTION_RESULT_FA, VERDICT_FA, attendText } from './thirdParty'

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
export const fa = (n: number, d = 2) => n.toLocaleString('fa-IR', { maximumFractionDigits: d })
const day = (d: string | null | undefined) => (d ? jalaliText(d) : '………')
const text = (s: string) => s.split(/\n+/).filter((l) => l.trim()).map((l) => `<p>${esc(l)}</p>`).join('')
type Mode = PaperParts['mode']

const CSS = `
  .kv { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 8.8pt; line-height: 1.7; } .kv td { border: .7px solid var(--line-2); padding: 1.3mm 2mm; vertical-align: top; } .kv .k { background: var(--soft); color: var(--navy); font-weight: 600; font-size: 8.4pt; width: 29mm; }
  .mt .spec { text-align: right; } .fill { height: 17mm; } .fill.s { height: 9mm; }
  .box { border: .7px solid var(--line); border-radius: 4px; display: inline-block; width: 3.4mm; height: 3.4mm; vertical-align: -0.6mm; margin-inline: 3mm 1.2mm; }
  .signs { display: flex; gap: 4mm; margin-top: 5mm; } .signs > div { flex: 1; border: .7px solid var(--line); border-radius: 6px; padding: 2mm 3mm; min-height: 24mm; font-size: 8.6pt; } .signs b { display: block; color: var(--navy); font-weight: 600; } .signs span { color: var(--muted); display: block; }
  .verdict { display: inline-block; border: 1px solid var(--navy); color: var(--navy); border-radius: 6px; padding: .8mm 4mm; font-weight: 700; font-size: 10pt; }`
/** a form of the project: the three parties at the top, no company's letterhead. Without `parties` (a working sheet) only the project's name. */
export const paper = (x: { title: string; no: string; date: string | null; project: string; parties?: PaperParty[]; attach?: boolean; body: string; mode?: Mode; css?: string }) => paperShell({
  title: `${x.title} ${x.no}`, mode: x.mode, css: PARTY_CSS + CSS + (x.css ?? ''),
  header: partyHeadHtml({ parties: x.parties ?? [], project: x.project, meta: [['شماره', x.no || '………'], ['تاریخ', day(x.date)], ['پیوست', x.attach ? 'دارد' : 'ندارد']] }),
  footer: footHtml('تهیه‌شده در سامانهٔ فرین', `${x.title} ${x.no}`), body: `<div class="title-row"><div class="ttl">${esc(x.title)}</div></div>${x.body}`,
})
/** pairs of title and value, two in a row */
export const facts = (rows: [string, string | null | undefined][]) => { const c = rows.map(([k, v]) => `<td class="k">${esc(k)}</td><td>${v ? esc(v) : '………'}</td>`); const out: string[] = []; for (let i = 0; i < c.length; i += 2) out.push(`<tr>${c[i]}${c[i + 1] ?? '<td class="k"></td><td></td>'}</tr>`); return `<table class="kv"><tbody>${out.join('')}</tbody></table>` }
export const block = (title: string, body: string) => `<div class="blk"><div class="sec">${esc(title)}</div>${body}</div>`
const signs = (xs: [string, string?][]) => `<div class="signs keep">${xs.map(([t, n]) => `<div><b>${esc(t)}</b><span>${n ? esc(n) : 'نام، تاریخ و امضا'}</span></div>`).join('')}</div>`
const goods = (i: Inspection, extra: string[] = []) => `<table class="mt"><thead><tr><th class="c" style="width:8mm">ردیف</th><th>شرح و مشخصات کالا</th><th class="c">مقدار</th><th class="c">واحد</th>${extra.map((e) => `<th class="c">${esc(e)}</th>`).join('')}</tr></thead><tbody>${i.items.map((g, n) => `<tr><td class="c">${fa(n + 1)}</td><td><b>${esc(g.title)}</b>${g.specs ? `<div class="muted spec" dir="ltr">${esc(g.specs)}</div>` : ''}</td><td class="c">${fa(g.qty)}</td><td class="c">${esc(g.unit)}</td>${extra.map(() => '<td></td>').join('')}</tr>`).join('')}</tbody></table>`

export interface PaperCtx { project: string; parties: PaperParty[]; mode?: Mode; poNo?: string; parentNo?: string }
const inspectionFacts = (i: Inspection, x: PaperCtx): [string, string][] => [
  ['سفارش خرید', x.poNo || '—'], ['سند ITP و بند آن', [i.itpRef, i.itpClause].filter(Boolean).join(' / ') || '—'], ['نوع بازرسی', INSPECTION_POINT_FA[i.point]], ['استاندارد مرجع', i.standards || '—'],
  ['سازنده', i.manufacturer], ['محل بازرسی', i.place], ['فرد رابط و تلفن', i.contact || '—'], ['زمان پیشنهادی', `${day(i.wantedOn)}${i.wantedTime ? `، ساعت ${i.wantedTime}` : ''} — ${fa(i.wantedDays, 1)} روز`],
]

/** the contractor asks for a third-party inspection: from the consultant, or straight from the agency with a copy to the consultant */
export const inspectionRequestHtml = (i: Inspection, x: PaperCtx) => { const own = i.arranger === 'contractor'; return paper({
  title: own ? 'دعوت به بازرسی شخص ثالث' : 'درخواست بازرسی شخص ثالث', no: i.reqNo, date: i.requestedAt.slice(0, 10), project: x.project, parties: x.parties, mode: x.mode, attach: i.attachments.length > 0,
  body: `${x.parentNo ? `<div class="note">بازرسی مجدد درخواست ${esc(x.parentNo)}</div>` : ''}<div class="blk">${facts(own ? [['گیرنده', i.agency || 'شرکت بازرسی'], ['رونوشت', 'مشاور — جهت اطلاع و در صورت تمایل، شرکت در بازرسی']] : [['گیرنده', 'مشاور'], ['هماهنگی و هزینهٔ بازرس', 'طبق پیمان']])}</div><div class="blk">${facts(inspectionFacts(i, x))}</div>
    ${block('کالاهای مورد بازرسی', goods(i))}${block('محدودهٔ بازرسی (Scope)', `<div class="txt">${text(i.scope)}</div>`)}
    ${i.readyNote ? block('آمادگی سازنده و کنترل‌های انجام‌شده', `<div class="txt">${text(i.readyNote)}</div>`) : ''}${i.attachments.length ? block('پیوست‌ها', `<div class="txt">${text(i.attachments.map((a) => a.name).join('\n'))}</div>`) : ''}
    ${i.agency ? block(own ? 'بازرس و زمان قطعی' : 'هماهنگی مشاور', facts([['شرکت بازرسی', i.agency], ['تاریخ بازرسی', day(i.agreedOn)], ['بازرس', i.inspector || '—'], ['توضیح', i.callNote || '—'], ...(own && i.attend != null ? [['حضور مشاور', attendText(i.attend, i.attendNote)]] as [string, string][] : [])])) : ''}
    ${signs(own ? [['پیمانکار'], ['شرکت بازرسی']] : [['پیمانکار'], ['مشاور'], ['شرکت بازرسی']])}`,
}) }

/** the form the inspector fills in at the factory, with what is already known printed on it */
export const inspectionReportFormHtml = (i: Inspection, x: PaperCtx) => paper({
  title: 'گزارش بازرسی شخص ثالث', no: '', date: null, project: x.project, parties: x.parties, mode: x.mode, attach: true,
  body: `<div class="blk">${facts([['درخواست بازرسی', i.reqNo], ['شرکت بازرسی', i.agency], ...inspectionFacts(i, x).slice(0, 6), ['بازرس', i.inspector], ['تاریخ و مدت بازرسی', '……… / ……… نفرروز']])}</div>
    ${block('کالاهای بازرسی‌شده', goods(i, ['بازرسی‌شده', 'قبول', 'مردود', 'شمارهٔ ذوب / سریال']))}
    ${block('شرح بازرسی و آزمون‌های انجام‌شده', '<table class="kv"><tbody><tr><td class="fill"></td></tr></tbody></table>')}
    ${block('مدارک و گواهی‌های بررسی‌شده', '<table class="kv"><tbody><tr><td class="fill s"></td></tr></tbody></table>')}
    ${block('عدم انطباق‌ها و اقدام لازم', '<table class="kv"><tbody><tr><td class="fill"></td></tr></tbody></table>')}
    ${block('نتیجه', `<div class="txt">${Object.values(INSPECTION_RESULT_FA).map((r) => `<span class="box"></span>${esc(r.label)}`).join('')}</div>`)}
    ${signs([['بازرس'], ['نمایندهٔ سازنده'], ['نمایندهٔ پیمانکار']])}`,
})

/** the consultant's page for the employer; kept to one page by the length of its parts and checked on the finished file */
export function analysisHtml(i: Inspection, x: PaperCtx): string {
  const a = i.analysis, shown = i.items.slice(0, 5)
  return paper({
    title: 'گزارش تحلیلی بازرسی', no: i.analysisNo, date: i.analysisOn, project: x.project, parties: x.parties, mode: x.mode, attach: i.reportFiles.length > 0,
    css: ' .blk { margin-top: 2.6mm; gap: 1.2mm; } .txt { line-height: 1.7; font-size: 9pt; } .signs { margin-top: 3mm; }',
    body: `<div class="blk">${facts([['درخواست بازرسی', i.reqNo], ['گزارش بازرس', `${i.reportNo} — ${day(i.visitedOn)}`], ['شرکت بازرسی', [i.agency, i.inspector].filter(Boolean).join(' / ')], ['سازنده و محل', `${i.manufacturer}، ${i.place}`], ['سند ITP و بند آن', [i.itpRef, i.itpClause].filter(Boolean).join(' / ') || '—'], ['نتیجهٔ بازرس', i.result ? INSPECTION_RESULT_FA[i.result].label : '']])}
      <div class="muted">کالا: ${shown.map((g) => `<bdi>${esc(g.title)}</bdi> — ${fa(g.qty)} <bdi>${esc(g.unit)}</bdi>`).join('؛ ')}${i.items.length > shown.length ? ` و ${fa(i.items.length - shown.length)} قلم دیگر` : ''}</div></div>
      ${block('خلاصه', `<div class="txt">${text(a.summary)}</div>`)}
      ${a.findings.trim() ? block('یافته‌ها و عدم انطباق‌ها', `<div class="txt">${text(a.findings)}</div>`) : ''}
      ${a.risks.trim() ? block('اثر بر کیفیت، زمان و هزینه', `<div class="txt">${text(a.risks)}</div>`) : ''}
      ${block('پیشنهاد به کارفرما', `${a.verdict ? `<div><span class="verdict">${esc(VERDICT_FA[a.verdict].label)}</span></div>` : ''}<div class="txt">${text(a.advice)}</div>`)}
      ${signs([['تهیه‌کننده (مشاور)', [a.signer, a.signerTitle].filter(Boolean).join('، ')], ['تصمیم کارفرما']])}`,
  })
}
/** pages of a finished PDF of paperPdfBlob */
export const pdfPages = async (b: Blob) => ((await b.text()).match(/\/Type\s*\/Page(?!s)/g) ?? []).length
export const analysisPdf = (i: Inspection, x: PaperCtx) => paperPdfBlob(analysisHtml(i, { ...x, mode: 'pdf' }), { title: `${i.analysisNo} — ${i.reqNo}`, subject: 'گزارش تحلیلی بازرسی' })

/** the employer asks the contractor to test, overhaul or repair goods from its stores before they go to site */
export function testRequestHtml(t: EmployerTest, lines: EmployerTestLine[], rows: Map<string, EmployerRow>, mats: Map<string, Material>, x: PaperCtx): string {
  const done = t.status === 'reported' || t.status === 'closed'
  return paper({
    title: `درخواست ${t.kinds.map((k) => TEST_KIND_FA[k]).join('، ')} کالای کارفرما`, no: t.testNo, date: t.requestedOn, project: x.project, parties: x.parties, mode: x.mode, attach: t.attachments.length > 0,
    body: `<div class="blk txt"><p>پیمانکار محترم؛ کالاهای زیر در تعهد تأمین کارفرماست و پیش از حمل به کارگاه به ${esc(t.kinds.map((k) => TEST_KIND_FA[k]).join('، '))} نیاز دارد. کالا پس از تأیید گزارش آزاد و به کارگاه منتقل می‌شود.</p></div>
      ${block('کالاها', `<table class="mt"><thead><tr><th class="c" style="width:8mm">ردیف</th><th>شرح و مشخصات کالا</th><th>محل تحویل</th><th class="c">مقدار</th><th class="c">واحد</th><th class="c">قبول</th><th>نتیجه</th></tr></thead><tbody>${lines.map((l, n) => { const r = rows.get(l.employerItemId), m = r && mats.get(r.item.materialId); return `<tr><td class="c">${fa(n + 1)}</td><td><b>${esc(m?.description || m?.materialCode)}</b><div class="muted spec" dir="ltr">${esc(goodsText(m))}</div></td><td>${esc(r?.item.place || (r ? SOURCE_FA[r.item.source] : ''))}</td><td class="c">${fa(l.qty)}</td><td class="c">${esc(m?.unit)}</td><td class="c">${done && l.passed != null ? fa(l.passed) : ''}</td><td>${esc(l.resultNote)}</td></tr>` }).join('')}</tbody></table>`)}
      ${block('شرح کار و الزامات', `<div class="txt">${text(t.scope || 'مطابق استاندارد و دستورالعمل سازنده؛ گزارش و گواهی آزمون پیوست شود.')}</div>`)}
      <div class="blk">${facts([['مهلت انجام', day(t.dueOn)], ['کارگاه تعمیر / آزمایشگاه', t.workshop], ['تاریخ تحویل به کارگاه', day(t.takenOn)], ['شماره و تاریخ گزارش', t.reportNo ? `${t.reportNo} — ${day(t.reportOn)}` : '']])}</div>
      ${signs([['درخواست‌کننده (کارفرما / مشاور)'], ['تحویل‌گیرنده (پیمانکار)'], ['کارگاه تعمیر / آزمایشگاه']])}`,
  })
}

/** the list of the employer's goods, to hand to the employer or its store */
export const employerListHtml = (rows: EmployerRow[], mats: Map<string, Material>, x: PaperCtx & { date: string }) => paper({
  title: 'فهرست کالای در تعهد کارفرما', no: '', date: x.date, project: x.project, parties: x.parties, mode: x.mode,
  body: `<div class="blk"><table class="mt"><thead><tr><th class="c" style="width:8mm">ردیف</th><th style="width:62mm">شرح و مشخصات کالا</th><th class="c">مقدار</th><th class="c">رسیده</th><th>محل تأمین</th><th class="c">تحویل</th><th class="c">تست / اورهال</th><th class="c">وضعیت</th></tr></thead><tbody>${rows.map((r, n) => { const m = mats.get(r.item.materialId); return `<tr><td class="c">${fa(n + 1)}</td><td><b>${esc(m?.description || m?.materialCode)}</b><div class="muted spec" dir="ltr">${esc([m?.materialCode, goodsText(m)].filter(Boolean).join(' | '))}</div></td><td class="c">${fa(r.item.qty)} ${esc(m?.unit)}</td><td class="c">${fa(r.arrived)}</td><td>${esc([SOURCE_FA[r.item.source], r.item.place].filter(Boolean).join('، '))}</td><td class="c">${day(r.item.deliveryDate)}</td><td class="c">${esc(TEST_NEED_FA[r.item.testNeed])}</td><td class="c">${esc(EMPLOYER_STAGE_FA[r.stage].label)}</td></tr>` }).join('')}</tbody></table></div>`,
})
