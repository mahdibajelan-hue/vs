import { formatJalaliFa } from '../../../lib/jalali'
import { openPrintDocument } from '../../../lib/printWindow'
import { MODE, MTYPE, P_ROLE, R_STATUS, SIGN, effStatus } from './labels'
import { LH_ADDRESS, LH_CSS, LOGO_URL, bandHtml, footHtml, headHtml } from '../lib/letterhead'
import type { DirPerson, MPerson, MRes, MTopic, Minutes, MnSettings, PaperText, Proj } from './useMinutesStore'
import { verifyUrl, type MarkOf } from '../../../lib/esign'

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
  /** the document's code in the trust center: the QR code then opens its public verification */
  verifyCode?: MarkOf | null
}
/** `manual`: a copy for signing by hand — no electronic signatures, empty signature cells for everyone */
export interface PaperOpts { word?: boolean; manual?: boolean; /** flat parts (letterhead, body, footer, band) that minutesPdfBlob lays out page by page */ pdf?: boolean }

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
  const logo = x.logoUrl ?? new URL(LOGO_URL, location.href).href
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
      return `${img ? `<img class="sig-img" src="${esc(img)}" alt="امضای ${esc(p.name)}" />` : ''}<span class="esign">تأیید الکترونیکی${p.signed_by ? ` به نیابت (${esc(nm(p.signed_by))})` : ''}${when ? ` · ${esc(formatJalaliFa(when.slice(0, 10)))}` : ''}</span>`
    }
    if (final && p.sign_state && p.sign_state !== 'none') return `<span class="st">${esc(SIGN[p.sign_state]?.fa)}</span>`
    return ''
  }
  const time = m.starts_at ? `${t5(m.starts_at)}${m.ends_at ? ` تا ${t5(m.ends_at)}` : ''}` : ''

  // the letterhead of «فرم صورتجلسه»: logo and names, number / date / attachment with the tracking code, the hairline
  const header = headHtml({
    logo, company: P.company_fa, project: P.project_fa, qr: opts.word ? undefined : x.verifyCode ? verifyUrl(x.verifyCode.code, x.verifyCode) : `${location.origin}/meetings?code=${m.code}`,
    meta: [['شماره', `${fa(m.code)}${m.version > 1 ? ` (نسخهٔ ${fa(m.version)})` : ''}`], ['تاریخ', formatJalaliFa(m.held_on)], ['پیوست', hasAttach ? 'دارد' : 'ندارد'], ...(x.verifyCode && !opts.word ? [['اعتبار', x.verifyCode.code], ['کد کنترل', x.verifyCode.check]] as [string, string][] : [])],
  })
  const footer = footHtml(P.address || LH_ADDRESS, `صورتجلسهٔ ${fa(m.code)}`)
  const body = `
    ${final || opts.manual ? '' : '<div class="draft">پیش‌نویس</div>'}
    <div class="title-row">
      <div class="ttl">صورتجلسه</div>
      <div class="facts">
        ${m.location ? `<span>محل: <b>${esc(m.location)}</b></span>` : ''}
        ${time ? `<span>ساعت: <b>${time}</b></span>` : ''}
        <span>نوع: <b>${esc(MTYPE[m.mtype] ?? '')}${m.mode && m.mode !== 'in_person' ? ` / ${esc(MODE[m.mode] ?? '')}` : ''}</b></span>
      </div>
    </div>
    <div class="subj">
      <div class="s1">موضوع: ${esc(m.title)}</div>
      <div class="s2">${[projText ? esc(projText) : '', `رئیس جلسه: ${esc(nm(m.chair_id, m.chair_name))}`, `دبیر جلسه: ${esc(nm(m.secretary_id, m.secretary_name))}`].filter(Boolean).join(' &nbsp;|&nbsp; ')}</div>
    </div>

    <div class="blk keep">
      <div class="sec">حاضرین جلسه</div>
      <table class="mt sign"><thead><tr><th class="c" style="width:8mm">ردیف</th><th>نام و نام خانوادگی</th><th>سمت</th><th>شرکت / واحد</th><th class="c" style="width:${opts.manual ? 30 : 40}mm">امضا</th></tr></thead><tbody>
        ${present.map((p, i) => `<tr><td class="c">${fa(i + 1)}</td><td>${esc(p.name)}${p.role === 'chair' || p.role === 'secretary' ? `<div class="muted">${esc(P_ROLE[p.role])}</div>` : ''}</td><td>${esc(p.position ?? '')}</td><td>${esc(p.org ?? '')}</td><td class="c">${signOf(p, p.user_id === m.chair_id)}</td></tr>`).join('')}
      </tbody></table>
      ${absent.length ? `<div class="note"><b>غایبین:</b> ${esc(absent.map((p) => p.name + (p.absence_reason ? ` (${p.absence_reason})` : '')).join('، '))}</div>` : ''}
    </div>

    <div class="blk">
      <div class="sec">خلاصه مذاکرات</div>
      ${m.intro ? `<div class="txt">${lines(m.intro)}</div>` : ''}
      ${topics.length ? topics.map((t, i) => `<div class="topic"><h3>${fa(i + 1)}. ${esc(t.title)}</h3><div class="txt">${lines(t.discussion)}</div>${t.notes ? `<div class="muted">${lines(t.notes)}</div>` : ''}</div>`).join('') : (m.intro ? '' : '<p class="muted">—</p>')}
    </div>

    <div class="blk">
      <div class="sec">مصوبات</div>
      <table class="mt"><thead><tr><th class="c" style="width:8mm">بند</th><th>شرح مصوبه</th><th style="width:34mm">مسئول اقدام</th><th class="c" style="width:22mm">مهلت</th></tr></thead><tbody>
        ${live.length ? live.map((r, i) => `<tr><td class="c">${fa(i + 1)}</td><td><b>${esc(r.title)}</b>${r.body ? `<div>${esc(r.body)}</div>` : ''}${r.collaborators.length ? `<div class="muted">همکاران: ${esc(r.collaborators.map((c) => nm(c)).join('، '))}</div>` : ''}${r.follow_up_id ? `<div class="muted">مسئول پیگیری: ${esc(nm(r.follow_up_id))}</div>` : ''}</td>
          <td>${r.needs_followup ? esc(nm(r.owner_id, r.owner_name)) : '—'}${r.org_unit ? `<div class="muted">${esc(r.org_unit)}</div>` : ''}</td>
          <td class="c">${r.needs_followup ? (r.due_date ? esc(formatJalaliFa(r.due_date)) : 'مستمر') : 'تصمیم'}${final && r.needs_followup ? `<div class="muted">${esc(R_STATUS[effStatus(r, today)]?.fa ?? '')}</div>` : ''}</td></tr>`).join('')
          : '<tr><td class="c">—</td><td colspan="3" class="muted">مصوبه‌ای ثبت نشده است.</td></tr>'}
      </tbody></table>
    </div>

    ${m.closing ? `<div class="blk"><div class="sec">توضیحات</div><div class="txt">${lines(m.closing)}</div></div>` : ''}
    ${m.exception_note ? `<p class="note">ابلاغ با وجود تأییدنشده‌ها: ${esc(m.exception_note)}</p>` : ''}
    <div class="note keep">این صورتجلسه در ${fa(live.length)} بند تنظیم و پس از قرائت به امضای حاضرین رسید و هر نسخهٔ آن حکم واحد دارد.</div>
    <div class="who keep"><div><b>تنظیم‌کننده:</b><span>${esc(nm(m.secretary_id, m.secretary_name))} — دبیر جلسه</span></div><div><b>رونوشت:</b><span>اعضای حاضر در جلسه</span></div></div>`

  const css = `${LH_CSS}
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
  .mt.sign td { height: ${opts.manual ? '15mm' : '11mm'}; vertical-align: middle; }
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

  if (opts.word) {
    // Word has no repeating header/footer or fixed band for HTML: the letterhead at the top, the footer at the end
    return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="fa" dir="rtl"><head><meta charset="utf-8"><title>${esc(m.code)}</title>
<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->
<style>${css} .draft, .lh-band { display: none } .wrap { margin: 0; padding: 0 } .lh-head, .lh-meta { display: block } @page Section1 { size: 21cm 29.7cm; margin: 1.4cm 1.3cm; } div.Section1 { page: Section1; }</style></head>
<body><div class="Section1">${header}${body}${footer}</div></body></html>`
  }
  if (opts.pdf) {
    return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>${esc(m.code)}</title><style>${css}
  body { background: #fff !important; width: 794px; } .draft { display: none; }
  #pg-hd { padding-top: 11mm; } #pg-ft { padding-bottom: 8mm; } #pg-bd { padding-top: .5mm; padding-bottom: 1mm; }
  #pg-band { position: relative; width: 794px; height: 1123px; } #pg-band .lh-band { position: absolute; }</style></head>
<body><div id="pg-hd" class="wrap">${header}</div><div id="pg-bd" class="wrap">${body}</div><div id="pg-ft" class="wrap">${footer}</div><div id="pg-band">${bandHtml()}</div></body></html>`
  }
  return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>${esc(m.code)} — ${esc(m.title)}</title><style>${css}</style></head>
<body>${bandHtml()}<table class="page"><thead><tr><td><div class="wrap hd">${header}</div></td></tr></thead><tfoot><tr><td><div class="wrap ft">${footer}</div></td></tr></tfoot><tbody><tr><td><div class="wrap">${body}</div></td></tr></tbody></table></body></html>`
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

/**
 * The paper of a final minutes as a PDF file (A4, with the signatures), laid out like the print: on every page the
 * letterhead at the top, the footer (with «صفحهٔ x از y») above a fixed bottom margin and the band down the edge. The
 * body is cut only between lines of text or between table rows — never through a row, never right under a heading — and
 * a table that runs on repeats its header row at the top of the next page.
 */
export async function minutesPdfBlob(x: PaperInput): Promise<Blob> {
  const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([import('html2canvas-pro'), import('jspdf')])
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;height:1123px;border:0;visibility:hidden'
  document.body.appendChild(frame)
  try {
    await new Promise<void>((done) => { frame.onload = () => done(); frame.srcdoc = minutesHtml(x, { pdf: true }) })
    const doc = frame.contentDocument!
    await doc.fonts?.ready
    await Promise.all(Array.from(doc.images).map((im) => (im.complete ? null : new Promise((r) => { im.onload = r; im.onerror = r }))))
    frame.style.height = `${Math.max(1123, doc.body.scrollHeight)}px`
    await new Promise((r) => setTimeout(r, 150))
    const hd = doc.getElementById('pg-hd')!, bd = doc.getElementById('pg-bd')!, ft = doc.getElementById('pg-ft')!, band = doc.getElementById('pg-band')!
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
    const pw = pdf.internal.pageSize.getWidth(), ph = pdf.internal.pageSize.getHeight()
    const mm = pw / 794 // millimetres per CSS pixel of the 794px-wide frame
    const hdH = hd.offsetHeight * mm, ftH = ft.offsetHeight * mm
    const bodyTop = hdH + 1.5, bodyBottom = ph - ftH - 2
    const availBase = (bodyBottom - bodyTop) / mm // body pixels a page can hold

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
    const [hdC, bdC, bandC] = await Promise.all([shot(hd, '#ffffff'), shot(bd, '#ffffff'), shot(band, null)])
    const k = bdC.width / bd.offsetWidth
    const slice = (y0: number, y1: number) => {
      const c = document.createElement('canvas')
      c.width = bdC.width; c.height = Math.max(1, Math.round((y1 - y0) * k))
      const g = c.getContext('2d')!
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height)
      g.drawImage(bdC, 0, Math.round(y0 * k), c.width, c.height, 0, 0, c.width, c.height)
      return c.toDataURL('image/jpeg', 0.92)
    }
    const hdImg = hdC.toDataURL('image/jpeg', 0.92), bandImg = bandC.toDataURL('image/png')
    const note = ft.querySelector<HTMLElement>('.lh-foot div > span:last-child')
    const noteText = note?.textContent ?? ''
    const bw = bd.offsetWidth * mm
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i]
      if (i) pdf.addPage()
      pdf.addImage(hdImg, 'JPEG', 0, 0, hd.offsetWidth * mm, hdH)
      let y = bodyTop
      if (p.head) { const h = (p.head.hb - p.head.ht) * mm; pdf.addImage(slice(p.head.ht, p.head.hb), 'JPEG', 0, y, bw, h); y += h }
      pdf.addImage(slice(p.y0, p.y1), 'JPEG', 0, y, bw, (p.y1 - p.y0) * mm)
      if (note) note.textContent = `${noteText}${pages.length > 1 ? ` • صفحهٔ ${fa(i + 1)} از ${fa(pages.length)}` : ''}`
      const ftC = await shot(ft, '#ffffff')
      pdf.addImage(ftC.toDataURL('image/jpeg', 0.92), 'JPEG', 0, ph - ftH, ft.offsetWidth * mm, ftH)
      pdf.addImage(bandImg, 'PNG', 0, 0, pw, ph)
    }
    pdf.setProperties({ title: `${x.m.code} — ${x.m.title}`, subject: 'صورت‌جلسهٔ نهایی', creator: 'Farin' })
    return pdf.output('blob')
  } finally {
    frame.remove()
  }
}
