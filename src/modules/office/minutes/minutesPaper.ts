import { formatJalaliFa } from '../../../lib/jalali'
import { openPrintDocument } from '../../../lib/printWindow'
// the app's own Persian font (fonts.googleapis.com is often unreachable from Iran)
import vazirArabic from '@fontsource-variable/vazirmatn/files/vazirmatn-arabic-wght-normal.woff2?url'
import vazirLatin from '@fontsource-variable/vazirmatn/files/vazirmatn-latin-wght-normal.woff2?url'
import { MTYPE, P_ROLE, R_STATUS, SIGN, effStatus } from './labels'
import type { DirPerson, MPerson, MRes, MTopic, Minutes, MnSettings, PaperText, Proj } from './useMinutesStore'

/**
 * The official minutes paper («صورتجلسه»), laid out on the company's letterhead: the logo and company lines with
 * number / date / attachment at the top, the title with «MINUTES OF MEETING», the facts table (subject, date and time,
 * place, chair, secretary), the attendees, «شرح مذاکرات» with numbered topics, the «مصوبات و تصمیمات اتخاذ شده» table
 * (row, resolution, owner, deadline, follow-up state), the attendees' signature table, and a footer with the company
 * lines and the chair's and secretary's signature boxes. The letterhead and the footer repeat on every page; the page
 * number («صفحه x از y») is printed by the browser in the page margin. Long tables continue on the next page with
 * their header; rows are never split. The same HTML is saved as a Word document.
 */
export interface PaperInput {
  m: Minutes; projects: Proj[]; people: MPerson[]; topics: MTopic[]; res: MRes[]; dir: DirPerson[]; settings: MnSettings | null; logoUrl: string | null
  /** saved sample signatures (PNG data URLs) of those who approved, by user id */
  signatures?: Record<string, string>
}
/** `manual`: a copy for signing by hand — no electronic signatures, empty signature cells for everyone */
export interface PaperOpts { word?: boolean; manual?: boolean }

export const DEFAULT_PAPER: PaperText = {
  company_fa: 'شرکت مهندسی و توسعه گاز ایران', project_fa: 'طرح خط لوله ششم سراسری',
  company_en: 'Iranian Gas Engineering & Development Company', project_en: '6th National Gas Pipeline Project',
  office_en: 'Project Executive Office • IGEDC', address: '',
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const fa = (s: unknown) => String(s ?? '').replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const lines = (s: string | null | undefined) => (s ? esc(s).split(/\n+/).filter((l) => l.trim()).map((l) => `<p>${l}</p>`).join('') : '')
const t5 = (t: string | null) => (t ? fa(t.slice(0, 5)) : '')

export function minutesHtml(x: PaperInput, opts: PaperOpts = {}): string {
  const { m, people, topics, res, dir, settings } = x
  const P = { ...DEFAULT_PAPER, ...(settings?.paper ?? {}) }
  const nm = (id: string | null, fb?: string | null) => (id ? dir.find((p) => p.user_id === id)?.name : null) ?? fb ?? '—'
  const present = people.filter((p) => p.attendance === 'present' || p.attendance === 'online')
  const absent = people.filter((p) => !(p.attendance === 'present' || p.attendance === 'online'))
  const today = new Date().toISOString().slice(0, 10)
  const hasAttach = topics.some((t) => (t.attachments ?? []).length) || res.some((r) => (r.attachments ?? []).length)
  const projText = m.scope === 'general' ? 'جلسهٔ عمومی / ستادی' : x.projects.map((p) => p.name).join('، ')
  const subject = (m.agenda ?? '').split(/\n+/).map((l) => l.replace(/^[\s\d۰-۹.\-–•)]+/, '').trim()).filter(Boolean).join('، ') || m.title
  const logo = x.logoUrl ?? `${location.origin}${import.meta.env.BASE_URL}form-logo-welding-original.png`
  const abs = (u: string) => new URL(u, location.href).href
  const live = res.filter((r) => r.status !== 'cancelled')
  const final = m.status === 'final'
  const sigs = x.signatures ?? {}
  // approved electronically: the person's saved signature (when there is one) with the date of approval
  const signOf = (p: MPerson | undefined, isChair: boolean) => {
    if (!p || opts.manual) return ''
    const approved = isChair ? ['signing', 'final'].includes(m.status) : p.sign_state === 'approved'
    if (approved) {
      const img = p.user_id ? sigs[p.user_id] : undefined
      const when = p.signed_at ?? (isChair ? m.finalized_at : null)
      return `${img ? `<img class="sig-img" src="${esc(img)}" alt="امضای ${esc(p.name)}" />` : ''}<span class="esign">تأیید الکترونیکی${when ? ` · ${esc(formatJalaliFa(when.slice(0, 10)))}` : ''}</span>`
    }
    if (final && p.sign_state && p.sign_state !== 'none') return `<span class="st">${esc(SIGN[p.sign_state]?.fa)}</span>`
    return ''
  }
  const chairP = people.find((p) => p.user_id && p.user_id === m.chair_id)
  const secP = people.find((p) => p.user_id && p.user_id === m.secretary_id)

  const css = `
  @font-face { font-family: 'Vazirmatn'; font-weight: 100 900; src: url(${abs(vazirArabic)}) format('woff2'); unicode-range: U+0600-06FF, U+0750-077F, U+200C-200E, U+FB50-FDFF, U+FE70-FEFC; }
  @font-face { font-family: 'Vazirmatn'; font-weight: 100 900; src: url(${abs(vazirLatin)}) format('woff2'); unicode-range: U+0000-00FF, U+2000-206F; }
  @page { size: A4; margin: 9mm 11mm 13mm;
    @bottom-right { content: "شماره صفحه: " counter(page) " از " counter(pages); font: 8pt Vazirmatn, Tahoma, sans-serif; color: #475569; } }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html { direction: rtl; }
  body { font-family: Vazirmatn, Tahoma, sans-serif; font-size: 10.5pt; color: #111827; line-height: 1.85; margin: 0; }
  :root { --navy: #1f3f74; --navy-2: #2c5aa0; --gold: #f2b705; --line: #c7d0db; --soft: #eef2f7; }
  table.page { width: 100%; border-collapse: collapse; }
  table.page > thead > tr > td, table.page > tfoot > tr > td, table.page > tbody > tr > td { padding: 0; border: 0; }
  /* letterhead */
  .bar { height: 4mm; background: linear-gradient(90deg, var(--gold) 0 22%, var(--navy) 22% 100%); margin-bottom: 4mm; }
  .lh { display: grid; grid-template-columns: 1fr auto; align-items: start; gap: 6mm; padding-bottom: 3mm; border-bottom: .8pt solid var(--line); margin-bottom: 4mm; }
  .brand { display: flex; align-items: center; gap: 3mm; }
  .brand img { width: 24mm; height: 18mm; object-fit: contain; }
  .brand .t1 { font-size: 13pt; font-weight: 900; color: #0f172a; line-height: 1.5; }
  .brand .t2 { font-size: 9pt; font-weight: 700; }
  .brand .t3 { font-size: 8.5pt; }
  .brand .en { direction: ltr; text-align: right; font-size: 7.5pt; color: #334155; line-height: 1.45; }
  .meta { font-size: 9.5pt; line-height: 1.95; text-align: right; } .meta b { font-weight: 800; }
  .heading { text-align: center; margin: 1mm 0 4mm; }
  .heading h1 { margin: 0; font-size: 15pt; font-weight: 900; }
  .heading div { direction: ltr; font-size: 9pt; letter-spacing: .06em; color: #475569; }
  /* boxes and tables */
  table.facts, table.grid { width: 100%; border-collapse: collapse; }
  table.facts td { border: .8pt solid var(--line); padding: 1.8mm 2.5mm; font-size: 10pt; vertical-align: top; }
  table.facts td.hl { background: var(--soft); }
  table.facts b, .box b.k { font-weight: 800; }
  .box { border: .8pt solid var(--line); margin-top: 3mm; }
  .box > .bh { background: var(--soft); padding: 1.6mm 2.5mm; border-bottom: .8pt solid var(--line); }
  .box > .bh b { font-size: 11pt; font-weight: 900; } .box > .bh small { display: block; direction: ltr; text-align: right; font-size: 7.5pt; color: #475569; letter-spacing: .05em; }
  .box > .bb { padding: 2mm 3mm; }
  .box.inline { padding: 1.8mm 2.5mm; }
  .topic { break-inside: avoid; margin-bottom: 2mm; } .topic h3 { margin: 0; font-size: 10.5pt; font-weight: 800; }
  .topic p { margin: 0; padding: .4mm 0; border-bottom: .6pt dotted #cbd5e1; }
  .sec-title { margin: 5mm 0 1.5mm; break-after: avoid; } .sec-title b { font-size: 11.5pt; font-weight: 900; } .sec-title small { display: block; direction: ltr; text-align: right; font-size: 7.5pt; color: #475569; letter-spacing: .05em; }
  table.grid th, table.grid td { border: .8pt solid var(--line); padding: 1.6mm 2mm; font-size: 9.5pt; vertical-align: top; text-align: right; }
  table.grid th { background: var(--soft); font-weight: 800; }
  table.grid thead { display: table-header-group; } table.grid tr { break-inside: avoid; page-break-inside: avoid; }
  table.grid td.n { text-align: center; width: 10mm; }
  .muted { color: #475569; font-size: 8.5pt; } p { margin: 0; }
  .esign { color: #15803d; font-weight: 800; font-size: 8.5pt; } .st { color: #374151; font-size: 8.5pt; }
  .keep { break-inside: avoid; page-break-inside: avoid; }
  table.sign td { height: ${opts.manual ? '17mm' : '13mm'}; vertical-align: middle; }
  .sig-img { display: block; max-height: 13mm; max-width: 40mm; margin: 0 auto .5mm; object-fit: contain; }
  .foot .sig .sig-img { max-height: 11mm; }
  /* footer */
  .foot { margin-top: 4mm; padding-top: 2mm; border-top: .6pt solid var(--line); }
  .foot .sig { display: grid; grid-template-columns: 1fr 1fr auto; gap: 4mm; align-items: start; }
  .foot .sig > div { min-height: 13mm; text-align: center; font-size: 9pt; font-weight: 800; }
  .foot .sig > div + div { border-inline-start: .6pt solid var(--line); }
  .foot .org { margin-top: 2mm; padding-top: 1.5mm; border-top: 2.2pt solid var(--gold); font-size: 8pt; color: #334155; line-height: 1.6; background: #f6f8fb; padding: 1.5mm 2mm; }
  .foot .org .en { direction: ltr; text-align: right; }
  .draft { position: fixed; inset: 42% 0 auto; text-align: center; font-size: 64pt; color: rgba(220, 38, 38, .07); transform: rotate(-24deg); font-weight: 900; pointer-events: none; }
  `
  const header = `
    <div class="bar"></div>
    <div class="lh">
      <div class="brand"><img src="${esc(logo)}" alt="" />
        <div><div class="t1">${esc(P.company_fa)}</div><div class="t2">${esc(P.project_fa)}</div>
          ${projText ? `<div class="t3">عنوان پروژه: ${esc(projText)}</div>` : ''}
          <div class="en">${esc(P.company_en)}<br>${esc(P.project_en)}</div></div>
      </div>
      <div class="meta"><div><b>شماره:</b> ${esc(fa(m.code))}${m.version > 1 ? ` (نسخهٔ ${fa(m.version)})` : ''}</div><div><b>تاریخ:</b> ${esc(formatJalaliFa(m.held_on))}</div><div><b>پیوست:</b> ${hasAttach ? 'دارد' : 'ندارد'}</div></div>
    </div>`
  const footer = `
    <div class="foot">
      <div class="sig">
        <div>امضای رئیس جلسه<br>${signOf(chairP, true)}</div>
        <div>امضای دبیر جلسه<br>${signOf(secP, false)}</div>
        <div></div>
      </div>
      <div class="org">${esc(P.company_fa)} • ${esc(P.project_fa)}<div class="en">${esc(P.office_en)}</div>${P.address ? `<div>${esc(P.address)}</div>` : ''}</div>
    </div>`
  const body = `
    ${final || opts.manual ? '' : '<div class="draft">پیش‌نویس</div>'}
    <div class="heading"><h1>صورتجلسه ${esc(m.title)}</h1><div>MINUTES OF MEETING</div></div>
    <table class="facts"><tbody>
      <tr><td colspan="2" class="hl"><b>موضوع:</b> ${esc(subject)}</td></tr>
      <tr><td><b>تاریخ و ساعت:</b> ${esc(formatJalaliFa(m.held_on))}${m.starts_at ? ` - ساعت ${t5(m.starts_at)}${m.ends_at ? ` تا ${t5(m.ends_at)}` : ''}` : ''}</td><td><b>محل برگزاری:</b> ${esc(m.location ?? '—')}</td></tr>
      <tr><td><b>رئیس جلسه:</b> ${esc(nm(m.chair_id, m.chair_name))}</td><td><b>دبیر جلسه:</b> ${esc(nm(m.secretary_id, m.secretary_name))}</td></tr>
      <tr><td><b>نوع جلسه:</b> ${esc(MTYPE[m.mtype] ?? '')}</td><td><b>پروژه‌ها:</b> ${esc(projText || '—')}</td></tr>
    </tbody></table>
    <div class="box inline"><b class="k">حاضرین در جلسه:</b> ${esc(present.map((p) => p.name + (p.org ? ` (${p.org})` : '')).join('، ') || '—')}
      ${absent.length ? `<div class="muted"><b>غایبین:</b> ${esc(absent.map((p) => p.name + (p.absence_reason ? ` — ${p.absence_reason}` : '')).join('، '))}</div>` : ''}</div>
    <div class="box"><div class="bh"><b>شرح مذاکرات و بررسی وضعیت پروژه‌ها</b><small>DISCUSSION &amp; REVIEWS</small></div>
      <div class="bb">${topics.length ? topics.map((t, i) => `<div class="topic"><h3>${fa(i + 1)}. ${esc(t.title)}</h3>${lines(t.discussion)}${t.notes ? `<div class="muted">${lines(t.notes)}</div>` : ''}</div>`).join('') : (m.intro ? lines(m.intro) : '<p class="muted">—</p>')}</div></div>
    <div class="sec-title"><b>مصوبات و تصمیمات اتخاذ شده</b><small>DECISIONS &amp; ACTION ITEMS</small></div>
    <table class="grid"><thead><tr><th class="n">ردیف</th><th>مصوبه / اقدام</th><th style="width:30mm">مسئول اجرا</th><th style="width:22mm">مهلت اجرا</th><th style="width:28mm">وضعیت پیگیری</th></tr></thead><tbody>
      ${live.map((r, i) => `<tr><td class="n">${fa(i + 1)}</td><td><b>${esc(r.title)}</b>${r.body ? `<div>${esc(r.body)}</div>` : ''}${r.collaborators.length ? `<div class="muted">همکاران: ${esc(r.collaborators.map((c) => nm(c)).join('، '))}</div>` : ''}${r.follow_up_id ? `<div class="muted">مسئول پیگیری: ${esc(nm(r.follow_up_id))}</div>` : ''}</td>
        <td>${esc(nm(r.owner_id, r.owner_name))}${r.org_unit ? `<div class="muted">${esc(r.org_unit)}</div>` : ''}</td><td>${r.due_date ? esc(formatJalaliFa(r.due_date)) : '—'}</td>
        <td>${r.needs_followup ? (final ? esc(R_STATUS[effStatus(r, today)]?.fa ?? '') : 'نیازمند پیگیری') : 'تصمیم (بدون پیگیری)'}</td></tr>`).join('')}
    </tbody></table>
    ${m.closing ? `<div class="box inline"><b class="k">توضیحات:</b> ${lines(m.closing)}</div>` : ''}
    ${m.exception_note ? `<p class="muted">ابلاغ با وجود تأییدنشده‌ها: ${esc(m.exception_note)}</p>` : ''}
    <div class="keep"><div class="sec-title"><b>امضای حاضرین</b><small>ATTENDEES' SIGNATURES</small></div>
    <table class="grid sign"><thead><tr><th class="n">ردیف</th><th>نام و نام خانوادگی</th><th>سمت</th><th>شرکت</th><th style="width:46mm">${opts.manual ? 'امضا' : 'امضا / تأیید الکترونیکی'}</th></tr></thead><tbody>
      ${present.map((p, i) => `<tr><td class="n">${fa(i + 1)}</td><td>${esc(p.name)}${p.role === 'chair' || p.role === 'secretary' ? `<div class="muted">${esc(P_ROLE[p.role])}</div>` : ''}</td><td>${esc(p.position ?? '')}</td><td>${esc(p.org ?? '')}</td><td>${signOf(p, p.user_id === m.chair_id)}</td></tr>`).join('')}
    </tbody></table></div>`

  if (opts.word) {
    // Word has no repeating header/footer for HTML: the letterhead at the top, the footer at the end
    return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="fa" dir="rtl"><head><meta charset="utf-8"><title>${esc(m.code)}</title>
<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->
<style>${css} .draft{display:none} .lh{display:block} .meta{margin-top:2mm} .foot .sig{display:block} @page Section1 { size: 21cm 29.7cm; margin: 1.4cm 1.3cm; } div.Section1 { page: Section1; }</style></head>
<body><div class="Section1">${header}${body}${footer}</div></body></html>`
  }
  return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>${esc(m.code)} — ${esc(m.title)}</title><style>${css}</style></head>
<body><table class="page"><thead><tr><td>${header}</td></tr></thead><tfoot><tr><td>${footer}</td></tr></tfoot><tbody><tr><td>${body}</td></tr></tbody></table></body></html>`
}

export function printMinutes(x: PaperInput, opts: PaperOpts = {}): boolean {
  return openPrintDocument(minutesHtml(x, opts), { print: true, delay: 900 })
}

/** a .doc file that Word opens with the same layout */
export function downloadMinutesWord(x: PaperInput) {
  const blob = new Blob(['﻿', minutesHtml(x, { word: true })], { type: 'application/msword' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `${x.m.code.replace(/[^\p{L}\p{N}-]+/gu, '-')}.doc`
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}
