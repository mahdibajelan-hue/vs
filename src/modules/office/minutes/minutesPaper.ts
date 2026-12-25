import { PARTY_CSS, partyHeadHtml, partyWordHtml, type PaperParty } from '../../../lib/partyHead'
import { formatJalaliFa } from '../../../lib/jalali'
import { openPrintDocument } from '../../../lib/printWindow'
import { MODE, MTYPE, P_ROLE, R_STATUS, SIGN, effStatus } from './labels'
import { LH_ADDRESS, LOGO_URL, footHtml, headHtml, qrSvg } from '../lib/letterhead'
import { downloadWord, paperPdfBlob, paperShell } from '../lib/paperShell'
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
  /** a meeting about one project is signed by all its parties: their logos stand at the top in place of the company's letterhead */
  parties?: PaperParty[]
}
/** `manual`: a copy for signing by hand — no electronic signatures, empty signature cells for everyone */
export interface PaperOpts { word?: boolean; manual?: boolean; /** flat parts (letterhead, body, footer, band) that paperPdfBlob lays out page by page */ pdf?: boolean }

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
  const shared = !!x.parties?.length
  const qr = opts.word ? undefined : x.verifyCode ? verifyUrl(x.verifyCode.code, x.verifyCode) : `${location.origin}/meetings?code=${m.code}`
  const meta: [string, string][] = [['شماره', `${fa(m.code)}${m.version > 1 ? ` (نسخهٔ ${fa(m.version)})` : ''}`], ['تاریخ', formatJalaliFa(m.held_on)], ['پیوست', hasAttach ? 'دارد' : 'ندارد'], ...(x.verifyCode && !opts.word ? [['اعتبار', x.verifyCode.code], ['کد کنترل', x.verifyCode.check]] as [string, string][] : [])]
  const header = shared && opts.word ? partyWordHtml({ parties: x.parties!, project: x.projects[0]?.name ?? P.project_fa, meta }) : shared ? partyHeadHtml({ parties: x.parties!, project: x.projects[0]?.name ?? P.project_fa, meta, qr: qr && qrSvg(qr) }) : headHtml({ logo, company: P.company_fa, project: P.project_fa, qr, meta })
  const footer = footHtml(shared ? 'تهیه‌شده در سامانهٔ فرین' : P.address || LH_ADDRESS, `صورتجلسهٔ ${fa(m.code)}`)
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

  return paperShell({
    title: opts.word || opts.pdf ? m.code : `${m.code} — ${m.title}`, header, body, footer, mode: opts.word ? 'word' : opts.pdf ? 'pdf' : 'print',
    css: (shared && !opts.word ? `${PARTY_CSS} .title-row { justify-content: space-between; }` : '') + (opts.manual ? '\n  .mt.sign td { height: 15mm; }' : ''),
  })
}

export function printMinutes(x: PaperInput, opts: PaperOpts = {}): boolean {
  return openPrintDocument(minutesHtml(x, opts), { print: true, delay: 900 })
}

/** a .doc file that Word opens with the same layout */
export function downloadMinutesWord(x: PaperInput) { downloadWord(minutesHtml(x, { word: true }), x.m.code) }

/** the paper of a final minutes as a PDF file, with the signatures */
export const minutesPdfBlob = (x: PaperInput): Promise<Blob> => paperPdfBlob(minutesHtml(x, { pdf: true }), { title: `${x.m.code} — ${x.m.title}`, subject: 'صورت‌جلسهٔ نهایی' })
