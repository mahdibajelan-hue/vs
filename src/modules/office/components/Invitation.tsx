import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Download, Loader2, Mail, PenLine, Printer, Send } from 'lucide-react'
import vazirArabic from '@fontsource-variable/vazirmatn/files/vazirmatn-arabic-wght-normal.woff2?url'
import vazirLatin from '@fontsource-variable/vazirmatn/files/vazirmatn-latin-wght-normal.woff2?url'
import { supabase } from '../../../lib/supabaseClient'
import { JALALI_MONTHS, toJalali } from '../../../lib/jalali'
import { letterUrl } from '../../correspondence/lib/letterPaper'
import { explainCor } from '../../correspondence/store/useCorStore'
import { openPrintDocument } from '../../../lib/printWindow'
import { useOfficeStore, type OfcInvite, type OfcMeeting } from '../store/useOfficeStore'
import { LH_ADDRESS, LH_CSS, LOGO_INLINE, LOGO_URL, bandHtml, footHtml, headHtml } from '../lib/letterhead'
import { Field, Sheet } from './ui'

/**
 * The invitation of a meeting in two forms, both from what the meeting holds (title, day and time, place, chair,
 * secretary, agenda, invitees):
 *   • a formal letter on the company letterhead, one page per invitee, to print and sign;
 *   • a modern card image (1080×1350 PNG) to send in Bale or WhatsApp, for one invitee or for everyone.
 * The card is drawn on a canvas, so the preview is exactly the image that is saved.
 */

interface Paper { company_fa: string; project_fa: string; company_en: string; project_en: string; office_en: string; address: string }
const DEFAULT: Paper = {
  company_fa: 'شرکت مهندسی و توسعه گاز ایران', project_fa: 'طرح خط لوله ششم سراسری', company_en: 'Iranian Gas Engineering & Development Company',
  project_en: '6th National Gas Pipeline Project', office_en: 'Project Executive Office • IGEDC', address: '',
}
const DEFAULT_LOGO = () => new URL(LOGO_URL, location.href).href
const fa = (s: unknown) => String(s ?? '').replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const WEEKDAY = ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه']
const hm = (iso: string) => { const d = new Date(iso); return fa(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`) }
function longDate(iso: string): string {
  const d = new Date(iso), j = toJalali(d.getFullYear(), d.getMonth() + 1, d.getDate())
  return `${WEEKDAY[d.getDay()]} ${fa(j.jd)} ${JALALI_MONTHS[j.jm - 1]} ${fa(j.jy)}`
}
const agendaLines = (a: string | null) => (a ?? '').split(/\n+/).map((l) => l.replace(/^[\s\d۰-۹.\-–•)]+/, '').trim()).filter(Boolean)

/** who the invitation is addressed to: «جناب آقای مهندس …» and «مدیرعامل محترم شرکت …» */
export interface Recipient { name: string; honorific: string | null; position: string | null; org: string | null }
export const addressee = (r: Recipient) => `${r.honorific ? `${r.honorific} ` : ''}${r.name}`
export const roleLine = (r: Recipient) => (r.position ? `${r.position} محترم${r.org ? ` ${r.org}` : ''}` : r.org ?? '')
export const recipientOf = (v: OfcInvite): Recipient => ({ name: v.name, honorific: v.honorific ?? null, position: v.position ?? null, org: v.org ?? null })
export interface InviteFacts {
  code: string; title: string; date: string; time: string; place: string; chair: string; secretary: string; agenda: string[]; recipient: Recipient | null
}
export function factsOf(m: OfcMeeting, recipient: Recipient | null): InviteFacts {
  return {
    code: m.code, title: m.title, date: longDate(m.starts_at), time: m.all_day ? 'تمام روز' : `${hm(m.starts_at)} تا ${hm(m.ends_at)}`,
    place: m.location || (m.online_link ? 'جلسهٔ برخط (پیوند در پیام بله)' : 'دفتر مجری طرح'), chair: m.chair || '—', secretary: m.secretary || '—',
    agenda: agendaLines(m.agenda), recipient,
  }
}

// ── the card, drawn on a canvas
let fontReady: Promise<void> | null = null
function loadFont(): Promise<void> {
  if (!fontReady) {
    const faces = [new FontFace('VazirCard', `url(${vazirArabic})`, { weight: '100 900', unicodeRange: 'U+0600-06FF, U+0750-077F, U+200C-200E, U+FB50-FDFF, U+FE70-FEFC' }),
      new FontFace('VazirCard', `url(${vazirLatin})`, { weight: '100 900', unicodeRange: 'U+0000-00FF, U+2000-206F' })]
    fontReady = Promise.all(faces.map((f) => f.load().then((x) => { document.fonts.add(x) }))).then(() => undefined).catch(() => undefined)
  }
  return fontReady
}
/**
 * The logo as a picture the canvas may export: fetched as bytes and shown from a local blob URL. An image drawn
 * straight from another address (the storage server) would load without its CORS header and «taint» the canvas,
 * after which the card could not be saved — the reason the logo or the download failed before.
 */
async function loadImg(src: string): Promise<HTMLImageElement | null> {
  const direct = (u: string) => new Promise<HTMLImageElement | null>((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = u })
  if (src.startsWith('data:') || src.startsWith('blob:')) return direct(src)
  try {
    const r = await fetch(src, { cache: 'force-cache' })
    if (!r.ok) return null
    const url = URL.createObjectURL(await r.blob())
    return await new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = url })
  } catch { return null }
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean), out: string[] = []
  let cur = ''
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w
    if (ctx.measureText(t).width <= width || !cur) cur = t
    else { out.push(cur); cur = w }
  }
  if (cur) out.push(cur)
  if (out.length > maxLines) { const keep = out.slice(0, maxLines); keep[maxLines - 1] = keep[maxLines - 1].replace(/\s*\S*$/, '') + '…'; return keep }
  return out
}

/** an eight-pointed girih star, the module's own ornament */
function star(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  ctx.beginPath()
  for (let i = 0; i < 16; i++) { const a = (Math.PI / 8) * i - Math.PI / 2, rr = i % 2 ? r * 0.62 : r; ctx.lineTo(cx + rr * Math.cos(a), cy + rr * Math.sin(a)) }
  ctx.closePath(); ctx.stroke()
}

export async function drawCard(cv: HTMLCanvasElement, f: InviteFacts, p: Paper, logo: string) {
  await loadFont()
  const W = 1080, H = 1350, PAD = 84, R = W - PAD
  cv.width = W; cv.height = H
  const ctx = cv.getContext('2d')!
  const font = (w: number, s: number) => `${w} ${s}px VazirCard, Vazirmatn, Tahoma, sans-serif`
  ctx.direction = 'rtl'; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic'
  // ground: deep navy with a soft light at the top
  const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#0a1a33'); g.addColorStop(0.55, '#132c55'); g.addColorStop(1, '#1f3f74')
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
  const glow = ctx.createRadialGradient(W * 0.78, 120, 20, W * 0.78, 120, 640); glow.addColorStop(0, 'rgba(242,183,5,.16)'); glow.addColorStop(1, 'rgba(242,183,5,0)')
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H)
  // girih stars, faint, along the top
  ctx.strokeStyle = 'rgba(242,183,5,.09)'; ctx.lineWidth = 2
  for (let y = 70; y < 330; y += 120) for (let x = (y / 120) % 2 ? 60 : 120; x < W; x += 120) star(ctx, x, y, 44)
  // gold frame and bars
  ctx.strokeStyle = 'rgba(242,183,5,.55)'; ctx.lineWidth = 2
  ctx.beginPath(); ctx.roundRect(36, 36, W - 72, H - 72, 30); ctx.stroke()
  ctx.fillStyle = '#f2b705'; ctx.fillRect(0, H - 16, W * 0.26, 16); ctx.fillStyle = '#2c5aa0'; ctx.fillRect(W * 0.26, H - 16, W * 0.74, 16)

  // letterhead: logo in a white tile, company lines beside it
  // the uploaded logo when there is one, else the emblem bundled with the app (a data URL: no request, never missing)
  const img = (logo !== DEFAULT_LOGO() ? await loadImg(logo) : null) ?? (await loadImg(LOGO_INLINE))
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.roundRect(R - 108, 86, 108, 108, 22); ctx.fill()
  if (img) { const s = Math.min(88 / img.width, 88 / img.height); ctx.drawImage(img, R - 54 - (img.width * s) / 2, 140 - (img.height * s) / 2, img.width * s, img.height * s) }
  ctx.fillStyle = '#ffffff'; ctx.font = font(800, 32); ctx.fillText(p.company_fa, R - 132, 128)
  ctx.fillStyle = '#c4d2ea'; ctx.font = font(500, 24); ctx.fillText(p.project_fa, R - 132, 166)
  ctx.direction = 'ltr'; ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(196,210,234,.75)'; ctx.font = font(500, 17)
  ctx.fillText(p.office_en.toUpperCase(), PAD, 112); ctx.fillText(`MEETING ${f.code}`, PAD, 140)
  ctx.direction = 'rtl'; ctx.textAlign = 'right'

  // eyebrow, recipient, the line of courtesy
  let y = 300
  ctx.fillStyle = '#f2b705'; ctx.font = font(800, 30); ctx.fillText('دعوت‌نامهٔ جلسه', R, y)
  const ew = ctx.measureText('دعوت‌نامهٔ جلسه').width
  ctx.fillRect(PAD, y - 11, R - ew - 28 - PAD, 2)
  y += 66
  ctx.fillStyle = '#ffffff'; ctx.font = font(700, 34); ctx.fillText(f.recipient ? addressee(f.recipient) : 'شرکت‌کنندگان محترم', R, y)
  const role = f.recipient ? roleLine(f.recipient) : ''
  if (role) { y += 42; ctx.fillStyle = '#f6d36b'; ctx.font = font(500, 24); ctx.fillText(wrap(ctx, role, R - PAD, 1)[0] ?? '', R, y) }
  y += 50
  ctx.fillStyle = '#c4d2ea'; ctx.font = font(400, 25); ctx.fillText('با سلام و احترام؛ از حضور ارزشمند شما در جلسهٔ زیر دعوت می‌شود.', R, y)
  // the title, large
  y += 82
  ctx.fillStyle = '#ffffff'; ctx.font = font(900, 54)
  for (const l of wrap(ctx, f.title, R - PAD, 3)) { ctx.fillText(l, R, y); y += 70 }
  y += 10

  // the facts panel
  const rows: [string, string][][] = [[['تاریخ', f.date], ['ساعت', f.time]], [['مکان', f.place]], [['رئیس جلسه', f.chair], ['دبیر جلسه', f.secretary]]]
  const panelTop = y, rowH = 104
  ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.lineWidth = 1.5
  ctx.beginPath(); ctx.roundRect(PAD, panelTop, R - PAD, rows.length * rowH + 20, 24); ctx.fill(); ctx.stroke()
  rows.forEach((row, i) => {
    const top = panelTop + 22 + i * rowH, colW = (R - PAD - 48) / row.length
    row.forEach(([k, v], j) => {
      const x = R - 28 - j * colW
      ctx.fillStyle = '#f2b705'; ctx.font = font(700, 21); ctx.fillText(k, x, top + 30)
      ctx.fillStyle = '#ffffff'; ctx.font = font(700, 29); ctx.fillText(wrap(ctx, v, colW - 20, 1)[0] ?? '', x, top + 74)
      if (j > 0) { ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(x + 14, top + 8, 1.5, 76) }
    })
    if (i > 0) { ctx.fillStyle = 'rgba(255,255,255,.1)'; ctx.fillRect(PAD + 24, top - 6, R - PAD - 48, 1.5) }
  })
  y = panelTop + rows.length * rowH + 20 + 52

  // the agenda
  if (f.agenda.length && y < H - 200) {
    ctx.fillStyle = '#f2b705'; ctx.font = font(800, 25); ctx.fillText('دستور جلسه', R, y); y += 46
    ctx.font = font(500, 26)
    // what fits above the foot; the last row says how many more there are
    // lines sit at y, y+44 …; the last must stay above the foot. At least one item is always shown.
    const room = Math.max(1, Math.floor((H - 150 - y) / 44) + 1)
    const fitsAll = f.agenda.length <= room
    const items = f.agenda.slice(0, fitsAll ? room : Math.max(1, room - 1))
    items.forEach((a, i) => {
      ctx.fillStyle = '#f2b705'; ctx.fillText(`${fa(i + 1)}.`, R, y)
      ctx.fillStyle = '#e4ebf6'; ctx.fillText(wrap(ctx, a, R - PAD - 48, 1)[0] ?? '', R - 44, y); y += 44
    })
    if (f.agenda.length > items.length) { ctx.fillStyle = '#c4d2ea'; ctx.fillText(`و ${fa(f.agenda.length - items.length)} بند دیگر`, R - 44, y) }
  }
  // the foot
  ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.fillRect(PAD, H - 128, R - PAD, 1.5)
  ctx.fillStyle = '#ffffff'; ctx.font = font(700, 23); ctx.fillText('دفتر مجری طرح', R, H - 82)
  ctx.fillStyle = '#c4d2ea'; ctx.font = font(400, 20); ctx.textAlign = 'left'; ctx.fillText(`کد جلسه: ${fa(f.code)}`, PAD, H - 82)
  ctx.textAlign = 'right'
}

// ── the formal letter, one page per invitee
/** the letter as «مکاتبات» issued it: without it the paper is only a draft */
interface Official { no: string; date: string; url: string; title: string }
interface Look { signers: { id: string; name: string; title: string }[]; letter: { id: string; status: 'draft' | 'to_sign' | 'issued'; no: string; letter_date: string; code: string; check: string; signer_id: string; signer: string; from_name: string; from_title: string; note: string; body: string } | null }
/** what the signer reads and signs: one text for the meeting, with the names it goes to */
function officialText(m: OfcMeeting, names: Recipient[], briefHours: number): string {
  const f = factsOf(m, null)
  return [`بدین‌وسیله از شما دعوت می‌شود در جلسهٔ «${m.title}» که در روز ${f.date}${m.all_day ? '' : ` از ساعت ${f.time}`} در ${f.place} به ریاست ${f.chair} برگزار می‌گردد، حضور به هم رسانید.`,
    ...(f.agenda.length ? ['دستور جلسه:', ...f.agenda.map((a, i) => `${fa(i + 1)}. ${a}`)] : []),
    `خواهشمند است خلاصهٔ موضوعات، گزارش‌ها و مستندات مرتبط حداکثر ${fa(briefHours)} ساعت پیش از برگزاری جلسه به دفتر مجری طرح ارسال گردد.`,
    'مدعوین:', ...names.map((r) => `- ${[addressee(r), roleLine(r)].filter(Boolean).join('، ')}`)].join('\n')
}
/**
 * The formal invitation on the company letterhead («سربرگ نهایی»): one A4 page per invitee — logo and names, number /
 * date / attachment / classification with the tracking QR code, the addressee with his position, the subject box, the
 * text with the agenda, the signer, the copies, the footer with the address, and the navy band down the page edge.
 */
export function letterHtml(m: OfcMeeting, names: (Recipient | null)[], p: Paper, logo: string, signer: string, briefHours: number, official: Official | null = null): string {
  const f = factsOf(m, null)
  const issued = (() => { if (!official) return '………'; const d = new Date(`${official.date}T12:00:00`), j = toJalali(d.getFullYear(), d.getMonth() + 1, d.getDate()); return `${fa(j.jy)}/${fa(String(j.jm).padStart(2, '0'))}/${fa(String(j.jd).padStart(2, '0'))}` })()
  const head = headHtml({
    logo, company: p.company_fa, project: p.project_fa, column: true, qr: official?.url,
    meta: [['شماره', official ? `\u2068${fa(official.no)}\u2069` : '………'], ['تاریخ', issued], ['پیوست', m.attachment_path ? 'دارد' : 'ندارد'], ['طبقه‌بندی', m.confidential ? 'محرمانه' : 'عادی', true]],
  })
  const page = (to: Recipient | null, i: number, n: number) => `
  <section class="page">
    <div class="pg">
      ${head}${official ? '' : '<div class="dr">پیش‌نویس — صادر نشده</div>'}
      <div class="body">
        <div class="to">${to ? `<div class="nm">${esc(addressee(to))}</div>${roleLine(to) ? `<div class="rl">${esc(roleLine(to))}</div>` : ''}` : '<div class="nm">شرکت‌کنندگان محترم جلسه</div>'}</div>
        <div class="subj"><div class="s1">موضوع: دعوت به جلسهٔ «${esc(m.title)}»</div>
          <div class="s2">${esc(f.date)}${m.all_day ? '' : ` &nbsp;|&nbsp; ساعت ${esc(f.time)}`} &nbsp;|&nbsp; ${esc(f.place)}</div></div>
        <div>با سلام و احترام؛</div>
        <div>بدین‌وسیله از ${to ? 'جنابعالی' : 'شما'} دعوت می‌شود در جلسهٔ «${esc(m.title)}» که در روز <b>${esc(f.date)}</b>${m.all_day ? '' : ` از ساعت <b>${esc(f.time)}</b>`} در <b>${esc(f.place)}</b> به ریاست <b>${esc(f.chair)}</b> برگزار می‌گردد، حضور به هم رسانید.</div>
        ${f.agenda.length ? `<div class="ag"><b>دستور جلسه:</b><ol>${f.agenda.map((a) => `<li>${esc(a)}</li>`).join('')}</ol></div>` : ''}
        <div>خواهشمند است خلاصهٔ موضوعات، گزارش‌ها و مستندات مرتبط حداکثر ${fa(briefHours)} ساعت پیش از برگزاری جلسه به دفتر مجری طرح ارسال گردد و حضور یا عدم امکان حضور خود را از طریق ربات دفتر در پیام‌رسان بله یا تماس با دفتر اعلام فرمایید.</div>
        <div class="sign"><div class="sg">${esc(signer || 'مجری طرح')}</div><div class="sp">${esc(official ? official.title : `مجری ${p.project_fa}`)}</div>${official ? '<div class="se">امضاشده در سامانهٔ فرین؛ اصالت نامه با اسکن رمزینهٔ بالا بررسی می‌شود</div>' : ''}</div>
        <div class="cc"><b>رونوشت:</b><span>دفتر مجری طرح — جهت ثبت و پیگیری${m.secretary ? ` &nbsp;/&nbsp; دبیر جلسه: ${esc(m.secretary)}` : ''}</span></div>
      </div>
      ${footHtml(p.address || LH_ADDRESS, `صفحه ${fa(i + 1)} از ${fa(n)}`)}
    </div>
    ${bandHtml()}
  </section>`
  const list = names.length ? names : [null]
  return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>دعوت‌نامه — ${esc(m.title)}</title><style>${LH_CSS}
  @page { size: A4; margin: 0; }
  .page { position: relative; width: 210mm; height: 297mm; overflow: hidden; break-after: page; page-break-after: always; }
  .page:last-child { break-after: auto; page-break-after: auto; }
  .page .lh-band { position: absolute; }
  .pg { position: absolute; inset: 0 13mm 0 0; display: flex; flex-direction: column; padding: 13mm 16mm 9mm 18mm; }
  .body { flex: 1; display: flex; flex-direction: column; gap: 5mm; padding-top: 8mm; font-size: 11pt; line-height: 2.05; text-align: justify; min-height: 0; }
  .to .nm { font-size: 11.6pt; font-weight: 600; } .to .rl { font-size: 10.2pt; color: var(--muted); line-height: 1.7; }
  .subj { background: var(--soft); border-radius: 8px; padding: 4mm 5mm; display: flex; flex-direction: column; gap: 1.4mm; }
  .subj .s1 { font-size: 11pt; font-weight: 600; line-height: 1.8; } .subj .s2 { font-size: 9.4pt; color: var(--vio-ink); line-height: 1.8; }
  .ag { border-inline-start: 2.5pt solid var(--vio); padding: 1mm 4mm; }
  .ag ol { margin: 1mm 0 0; padding-inline-start: 7mm; list-style-type: persian; }
  .sign { margin-top: auto; align-self: flex-end; display: flex; flex-direction: column; align-items: center; gap: .6mm; min-width: 62mm; padding-top: 16mm; }
  .sign .sg { font-size: 11pt; font-weight: 600; } .sign .sp { font-size: 9.4pt; color: var(--muted); } .sign .se { font-size: 7.6pt; color: var(--vio-ink); margin-top: 1.4mm; }
  .dr { text-align: center; color: #b42318; font-size: 10pt; font-weight: 600; padding-top: 3mm; }
  .cc { display: flex; gap: 4mm; font-size: 9pt; color: var(--muted); line-height: 1.9; } .cc b { color: #1b1c2c; font-weight: 500; flex: none; }
  @media screen { body { background: #e9ebf3; } .page { margin: 6mm auto; box-shadow: 0 8px 30px rgba(20, 24, 60, .18); background: #fff; } }
  </style></head><body>${list.map((to, i) => page(to, i, list.length)).join('')}</body></html>`
}

/** the company's paper (texts and logo), from the minutes centre's settings — read once per page */
let paperCache: Promise<{ paper: Paper; logo: string }> | null = null
export function loadPaper(): Promise<{ paper: Paper; logo: string }> {
  if (!paperCache) {
    paperCache = (async () => {
      const { data } = await supabase.from('ofc_mn_settings').select('paper, logo_path').eq('id', 1).maybeSingle()
      const d = data as { paper?: Partial<Paper>; logo_path?: string | null } | null
      let logo = DEFAULT_LOGO()
      if (d?.logo_path) {
        // the uploaded logo, downloaded with the user's own rights and kept as a local blob (no cross-origin image)
        const { data: f } = await supabase.storage.from('office-minutes').download(d.logo_path)
        if (f) logo = URL.createObjectURL(f)
      }
      return { paper: { ...DEFAULT, ...(d?.paper ?? {}) }, logo }
    })().catch(() => ({ paper: DEFAULT, logo: DEFAULT_LOGO() }))
  }
  return paperCache
}

const canvasBlob = (cv: HTMLCanvasElement) => new Promise<Blob | null>((res) => { try { cv.toBlob(res, 'image/png') } catch { res(null) } })

/**
 * The cards the office's Bale bot sends: one per invitee of each meeting (not to the requester, who hears through his
 * request), uploaded to the office bucket and handed to the invitation. `onlyMissing` keeps the cards already made.
 */
export async function issueCards(meetingIds: string[], onlyMissing = false): Promise<number> {
  const st = useOfficeStore.getState()
  const { paper, logo } = await loadPaper()
  let n = 0
  for (const id of meetingIds) {
    const m = st.meetings.find((x) => x.id === id)
    if (!m || m.status === 'cancelled' || m.status === 'done') continue
    for (const v of useOfficeStore.getState().invites.filter((x) => x.meeting_id === id && x.state !== 'removed' && x.via !== 'request')) {
      if (onlyMissing && v.card_path) continue
      const cv = document.createElement('canvas')
      await drawCard(cv, factsOf(m, recipientOf(v)), paper, logo)
      const b = await canvasBlob(cv)
      if (!b) continue
      const path = `invites/${m.id}/${v.id}-${Date.now()}.png`
      const up = await supabase.storage.from('office').upload(path, b, { contentType: 'image/png', upsert: false })
      if (up.error) continue
      const { error } = await supabase.rpc('ofc_invite_card', { p_invite: v.id, p_path: path })
      if (!error) n++
    }
  }
  await useOfficeStore.getState().loadInvites()
  return n
}

export function InvitationSheet({ meeting, onClose }: { meeting: OfcMeeting; onClose: () => void }) {
  const st = useOfficeStore()
  const invites = useMemo(() => st.invites.filter((v: OfcInvite) => v.meeting_id === meeting.id && v.state !== 'removed'), [st.invites, meeting.id])
  const formal = invites.filter((v) => v.formal)
  const [to, setTo] = useState<string>('')                       // '' = everyone
  const [pp, setPp] = useState<{ paper: Paper; logo: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const cv = useRef<HTMLCanvasElement>(null)
  useEffect(() => { void loadPaper().then(setPp) }, [])
  const pick = to ? invites.find((v) => v.id === to) : undefined
  const recipient = pick ? recipientOf(pick) : null
  // drawn again only when what the card says changes (not on every refresh of the page's data)
  const facts = factsOf(meeting, recipient)
  const sig = JSON.stringify(facts)
  const drawn = useRef('')
  useEffect(() => {
    if (!cv.current || !pp) return
    const key = `${sig}|${pp.logo}|${JSON.stringify(pp.paper)}`
    if (drawn.current === key) return
    drawn.current = key
    setErr(null)
    // drawn off screen, then copied in one step: the visible card never flashes empty
    const off = document.createElement('canvas')
    void drawCard(off, JSON.parse(sig) as InviteFacts, pp.paper, pp.logo).then(() => {
      const c = cv.current; if (!c || drawn.current !== key) return
      c.width = off.width; c.height = off.height; c.getContext('2d')!.drawImage(off, 0, 0)
    }).catch(() => setErr('تصویر کارت ساخته نشد'))
  }, [sig, pp])

  const fileName = `invitation-${meeting.code}${pick ? `-${pick.id.slice(0, 6)}` : ''}.png`
  // saving works on every phone: the file itself where the browser allows it, else the picture opens for a long press
  const download = async () => {
    setErr(null)
    const b = cv.current ? await canvasBlob(cv.current) : null
    if (!b) { setErr('تصویر کارت ساخته نشد؛ صفحه را دوباره باز کنید'); return }
    const file = new File([b], fileName, { type: 'image/png' })
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    if (ios && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: meeting.title }); return } catch { /* closed */ } }
    const url = URL.createObjectURL(b)
    const a = document.createElement('a'); a.href = url; a.download = fileName
    document.body.appendChild(a); a.click(); a.remove()
    if (ios) setPreview(url)                    // Safari may ignore «download»: the picture is shown to be kept with a long press
    else setTimeout(() => URL.revokeObjectURL(url), 8000)
  }
  const hours = st.settings?.brief_hours ?? 2
  const [look, setLook] = useState<Look | null>(null), [signerId, setSignerId] = useState('')
  const readLook = useCallback(async () => {
    const { data } = await supabase.rpc('cor_invite_look', { p_meeting: meeting.id })
    const x = (data ?? null) as Look | null
    setLook(x)
    if (x) setSignerId((s) => s || x.letter?.signer_id || x.signers.find((p) => p.id === useOfficeStore.getState().settings?.executive_id)?.id || x.signers[0]?.id || '')
  }, [meeting.id])
  useEffect(() => { void readLook() }, [readLook])
  const letter = look?.letter ?? null, text = officialText(meeting, formal.map(recipientOf), hours)
  // the meeting was changed after its letter was written: what goes out has to say the new time and place
  const f0 = factsOf(meeting, null), stale = !!letter && ![f0.title, f0.date, f0.place, ...(meeting.all_day ? [] : [f0.time])].every((x) => letter.body.includes(x))
  const official: Official | null = letter?.status === 'issued' && !stale ? { no: letter.no, date: letter.letter_date, url: letterUrl(letter.code, letter.check), title: letter.from_title } : null
  const signer = official ? letter!.from_name : look?.signers.find((p) => p.id === signerId)?.name ?? st.people.find((p) => p.id === st.settings?.executive_id)?.full_name ?? ''
  const toSign = async () => {
    setBusy(true); setErr(null); setOk(null)
    const { error } = await supabase.rpc('cor_invite_save', { p_meeting: meeting.id, p_signer: signerId, p: { to: 'شرکت‌کنندگان محترم جلسه', subject: `دعوت به جلسهٔ «${meeting.title}»`, body: text, cc: '' } })
    if (error) setErr(explainCor(error.message)); else { setOk('نامه برای امضا فرستاده شد و در «نامه‌ها»ی کارتابل امضاکننده است. پس از امضا، دعوت‌نامه‌ها با شمارهٔ رسمی چاپ می‌شود.'); await readLook() }
    setBusy(false)
  }
  const printLetters = () => {
    if (!pp) return
    setErr(null)
    const list = pick ? (pick.formal ? [recipientOf(pick)] : []) : formal.map(recipientOf)
    if (!list.length) { setErr('دعوت‌نامهٔ رسمی فقط برای مدعوینی چاپ می‌شود که «نامهٔ رسمی چاپی» دارند (مدیران عامل و مدیران پروژهٔ بیرونی)؛ دیگران کارت دعوت را در بله می‌گیرند.'); return }
    if (!openPrintDocument(letterHtml(meeting, list, pp.paper, pp.logo, signer, hours, official), { print: true, delay: 900 })) setErr('پنجرهٔ چاپ باز نشد؛ اجازهٔ پنجرهٔ تازه را در مرورگر بدهید')
  }
  const sendCards = async () => {
    setBusy(true); setErr(null); setOk(null)
    try {
      const n = await issueCards([meeting.id])
      await supabase.functions.invoke('office-bot', { body: { action: 'invites' } }).catch(() => undefined)
      setOk(meeting.status === 'confirmed' ? `${fa(n)} کارت دعوت ساخته شد و ربات بله آن‌ها را برای مدعوین می‌فرستد` : `${fa(n)} کارت دعوت آماده شد؛ پس از تأیید جلسه در بله فرستاده می‌شود`)
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  const cards = invites.filter((v) => v.via !== 'request')
  return (
    <Sheet title="دعوت‌نامهٔ جلسه" sub={`${meeting.code} · ${meeting.title}`} onClose={onClose}
      footer={<div className="ofc-foot-row">
        <button type="button" className="ofc-btn is-primary" disabled={busy || !cards.length} onClick={() => void sendCards()}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} ارسال کارت دعوت در بله{cards.length ? ` (${fa(cards.length)} نفر)` : ''}</button>
        <button type="button" className="ofc-btn" disabled={!pp} onClick={printLetters}><Printer size={15} /> {official ? 'چاپ دعوت‌نامهٔ رسمی' : 'چاپ پیش‌نویس دعوت‌نامه'}{!to && formal.length ? ` (${fa(formal.length)} برگ)` : ''}</button>
        <button type="button" className="ofc-btn is-ghost" onClick={() => void download()}><Download size={15} /> دریافت تصویر کارت</button>
      </div>}>
      {err && <p className="ofc-err">{err}</p>}
      {ok && <p className="ofc-ok" role="status">{ok}</p>}
      <Field label="پیش‌نمایش برای" wide hint={invites.length ? `کارت هر مدعو با عنوان و سمت خود او ساخته می‌شود · نامهٔ رسمی: ${formal.length ? formal.map((v) => v.name).join('، ') : 'هیچ‌کس'}` : 'هنوز مدعوی برای این جلسه ثبت نشده؛ کارت عمومی ساخته می‌شود'}>
        <select className="ofc-input" value={to} onChange={(e) => setTo(e.target.value)}>
          <option value="">{invites.length ? 'کارت عمومی (همهٔ مدعوین)' : 'شرکت‌کنندگان محترم'}</option>
          {invites.map((v) => <option key={v.id} value={v.id}>{addressee(recipientOf(v))}{v.formal ? ' — نامهٔ رسمی' : ''}</option>)}
        </select>
      </Field>
      {look && formal.length > 0 && <div className={`ofc-callout ${official ? 'is-info' : 'is-warn'}`}>
        <b>{!letter ? 'دعوت‌نامهٔ رسمی هنوز صادر نشده است' : stale ? 'جلسه پس از تهیهٔ نامه تغییر کرده است' : letter.status === 'issued' ? `نامهٔ شمارهٔ ${fa(letter.no)} صادر شد` : letter.status === 'to_sign' ? `منتظر امضای ${letter.signer}` : 'امضاکننده نامه را برای اصلاح برگرداند'}</b>
        <small>{official ? `امضاکننده: ${letter!.from_name}. برای هر مدعو یک برگ با همین شماره چاپ می‌شود.` : stale && letter!.status === 'issued' ? `نامهٔ ${fa(letter!.no)} با اطلاعات قبلی صادر شده است؛ برای اطلاعات تازه نامهٔ دیگری بفرستید.` : letter?.note || 'شماره و تاریخ هنگام امضا از «مکاتبات» داده می‌شود.'}</small>
        {!official && !(letter?.status === 'to_sign' && !stale) && (look.signers.length ? <div className="ofc-foot-row"><select className="ofc-input" aria-label="امضاکننده" value={signerId} onChange={(e) => setSignerId(e.target.value)}>{look.signers.map((p) => <option key={p.id} value={p.id}>{p.name}{p.title && ` — ${p.title}`}</option>)}</select><button type="button" className="ofc-btn is-primary" disabled={busy || !signerId} onClick={() => void toSign()}><PenLine size={15} /> ارسال برای امضا</button></div> : <small>امضاکننده‌ای برای نامه‌های دفتر تعیین نشده است. مدیر سامانه در «مکاتبات ← تنظیمات» یک امضاکننده با دسترسی «همهٔ پروژه‌ها» مشخص کند.</small>)}
      </div>}
      <div className="ofc-invite-card"><canvas ref={cv} role="img" aria-label={`کارت دعوت جلسهٔ ${meeting.title}`} /></div>
      {preview && <div className="ofc-callout is-info"><b>تصویر کارت</b><small>انگشت را روی تصویر نگه دارید و «ذخیره در Photos» را بزنید.</small><img src={preview} alt="کارت دعوت" style={{ width: '100%', borderRadius: 14 }} /></div>}
      <p className="ofc-hint"><Mail size={13} aria-hidden /> با تأیید جلسه، ربات بله کارت هر مدعو را همراه متن دعوت و دکمه‌های اعلام حضور از طرف دفتر مجری طرح می‌فرستد. نامهٔ رسمی چاپی فقط برای مدیران عامل و مدیران پروژهٔ بیرونی است.</p>
    </Sheet>
  )
}
