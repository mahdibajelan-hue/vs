import { openPrintDocument } from '../../../lib/printWindow'
import { downloadWorkbook } from '../../scheduling/lib/exportXlsx'
import { jalaliFileDate } from '../../../lib/jalali'
import type { OfcItem, OfcMeeting, OfcRequest } from '../store/useOfficeStore'
import { CHANNEL, ITEM_CATEGORY, ITEM_STATUS, MEETING_KIND, MEETING_STATUS, MODE, PRIORITY, REQUEST_STATUS, REQ_KIND, URGENCY, dateFa, dateTimeFa, spanFa } from './labels'
import { dayKey } from './schedule'

export type Table = 'requests' | 'meetings' | 'items'
type Row = (string | number | null)[]

const time = (iso: string) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }

export function rowsFor(table: Table, rows: (OfcRequest | OfcMeeting | OfcItem)[]): Row[] {
  if (table === 'requests') {
    return [['کد', 'تاریخ دریافت', 'کانال', 'نوع', 'درخواست‌کننده', 'سمت', 'سازمان', 'تلفن', 'موضوع', 'فوریت', 'نحوهٔ ملاقات', 'وضعیت', 'نتیجه / ارجاع'],
      ...(rows as OfcRequest[]).map((r) => [r.code, jalaliFileDate(dayKey(new Date(r.received_at))), CHANNEL[r.channel], REQ_KIND[r.kind], r.requester_name, r.requester_role, r.requester_org,
        r.requester_phone, r.subject, URGENCY[r.urgency]?.fa, MODE[r.meeting_mode], REQUEST_STATUS[r.status]?.fa, r.decision_note || r.referred_to])]
  }
  if (table === 'meetings') {
    return [['کد', 'عنوان', 'نوع', 'تاریخ', 'شروع', 'پایان', 'محل / پیوند', 'رئیس جلسه', 'دبیر جلسه', 'وضعیت', 'زمان اولیه', 'دلیل تغییر', 'نتیجه'],
      ...(rows as OfcMeeting[]).map((m) => [m.code, m.confidential ? 'وقت محرمانه' : m.title, MEETING_KIND[m.kind], jalaliFileDate(dayKey(new Date(m.starts_at))),
        m.all_day ? 'تمام روز' : time(m.starts_at), m.all_day ? '' : time(m.ends_at), m.location || m.online_link, m.confidential ? '' : (m.chair ?? ''), m.confidential ? '' : (m.secretary ?? ''),
        MEETING_STATUS[m.status]?.fa, m.original_starts_at ? `${jalaliFileDate(dayKey(new Date(m.original_starts_at)))} ${time(m.original_starts_at)}` : '', m.change_reason, m.confidential ? '' : m.outcome])]
  }
  return [['کد', 'عنوان', 'دسته', 'اولویت', 'مسئول', 'مهلت', 'وضعیت', 'نتیجه', 'تاریخ بستن'],
    ...(rows as OfcItem[]).map((i) => [i.code, i.title, ITEM_CATEGORY[i.category], PRIORITY[i.priority]?.fa, i.owner_name, i.due_date ? jalaliFileDate(i.due_date) : '',
      ITEM_STATUS[i.status]?.fa, i.result, i.closed_at ? jalaliFileDate(dayKey(new Date(i.closed_at))) : ''])]
}

const TITLE: Record<Table, string> = { requests: 'تماس‌ها و درخواست‌های ملاقات و جلسه', meetings: 'جلسات و تعهدات مجری طرح', items: 'امور مهم و اقدامات قابل پیگیری' }

export async function exportExcel(table: Table, rows: (OfcRequest | OfcMeeting | OfcItem)[]): Promise<void> {
  await downloadWorkbook(`${TITLE[table]}-${jalaliFileDate(dayKey(new Date()))}.xlsx`, { [TITLE[table]]: rowsFor(table, rows) })
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** a printable A4-landscape page of a table, in the app's Persian print style */
export function printTable(table: Table, rows: (OfcRequest | OfcMeeting | OfcItem)[], subtitle = ''): boolean {
  const data = rowsFor(table, rows).map((r) => r.map((c) => (typeof c === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c) ? c.replace(/-/g, '/') : c)))
  const [head, ...body] = data
  const html = `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>${esc(TITLE[table])}</title>
<style>
@page{size:A4 landscape;margin:12mm}
body{font-family:Vazirmatn,Tahoma,sans-serif;color:#111;font-size:10.5px;margin:0}
h1{font-size:15px;margin:0 0 2px}p{margin:0 0 10px;color:#555}
table{width:100%;border-collapse:collapse}th,td{border:1px solid #bbb;padding:4px 5px;text-align:right;vertical-align:top}
th{background:#eef1f6;font-weight:800}tr:nth-child(even) td{background:#fafbfc}
footer{margin-top:8px;color:#777;font-size:9px}
</style></head><body>
<h1>${esc(TITLE[table])}</h1><p>${esc(subtitle)} · تاریخ چاپ: ${esc(dateFa(Date.now()))} · ${body.length} ردیف</p>
<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
<tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>
<footer>دفتر مجری طرح · فرین</footer></body></html>`
  return openPrintDocument(html, { print: true })
}

/** one day's agenda for the executive, to print or keep on the desk */
export function printAgenda(day: string, meetings: OfcMeeting[], missionsText: string): boolean {
  const list = meetings.filter((m) => m.status !== 'cancelled').sort((a, b) => a.starts_at.localeCompare(b.starts_at))
  const html = `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>برنامهٔ روز</title>
<style>@page{size:A4;margin:14mm}body{font-family:Vazirmatn,Tahoma,sans-serif;font-size:12px;color:#111}
h1{font-size:17px;margin:0 0 4px}.m{border-bottom:1px solid #ddd;padding:8px 0;display:grid;grid-template-columns:7.5rem 1fr;gap:8px}
.t{font-weight:800}.s{color:#666;font-size:11px}.w{background:#fff7e6;border:1px solid #f0c36d;padding:6px 8px;border-radius:6px;margin:6px 0}</style></head><body>
<h1>برنامهٔ مجری طرح · ${esc(dateFa(day))}</h1>${missionsText ? `<div class="w">${esc(missionsText)}</div>` : ''}
${list.length ? list.map((m) => `<div class="m"><div class="t">${esc(spanFa(m.starts_at, m.ends_at, m.all_day).split(' ').slice(1).join(' ') || 'تمام روز')}</div><div><b>${esc(m.confidential ? 'وقت محرمانه' : m.title)}</b>
<div class="s">${esc([MEETING_STATUS[m.status]?.fa, m.location, m.confidential || !m.chair ? '' : `رئیس جلسه: ${m.chair}`, m.confidential || !m.secretary ? '' : `دبیر: ${m.secretary}`].filter(Boolean).join(' · '))}</div></div></div>`).join('') : '<p>جلسه‌ای ثبت نشده است.</p>'}
<p class="s">چاپ: ${esc(dateTimeFa(new Date().toISOString()))}</p></body></html>`
  return openPrintDocument(html, { print: true })
}
