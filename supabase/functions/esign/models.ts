// What the sealed paper of each kind of document says, from the frozen content of the signed version (esg_versions.content).
import { keepTags } from './faText.ts'

export interface Col { t: string; w: number; num?: boolean; ltr?: boolean }
export interface Row { cells: string[]; group?: boolean; id?: string; amount?: number }
export interface Table { title: string; cols: Col[]; rows: Row[]; /** more header rows under the first */ heads?: string[][] }
export interface Model {
  title: string; project: string; landscape: boolean; meta: [string, string][]; facts: string[]
  summary: [string, string, string, ('sum' | 'key')?][]; /** the sum to be paid, in words */ words?: string; blocks?: [string, string][]
  table?: Table; reason: string
  /** longer papers: texts [heading, body] and tables in their order */ parts?: ([string, string] | Table)[]
  /** texts and tables that come after the signatures */ after?: ([string, string] | Table)[]
  /** a line under the signatures that were given with a one-time code */ pledge?: string
  /** a certificate: its own first page (certPage.ts) */ cover?: import('./certPage.ts').Cover
}
type J = Record<string, any> // deno-lint-ignore-line no-explicit-any
export const fa = (s: unknown) => String(s ?? '').replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const num = (v: unknown, d = 0) => fa((Math.round(Number(v ?? 0) * 10 ** d) / 10 ** d).toLocaleString('en-US', { maximumFractionDigits: d }))
const rial = (v: unknown) => (Number(v) < 0 ? `(${num(-Number(v))})` : num(v))
const ONES = ' یک دو سه چهار پنج شش هفت هشت نه ده یازده دوازده سیزده چهارده پانزده شانزده هفده هجده نوزده'.split(' '), TENS = '  بیست سی چهل پنجاه شصت هفتاد هشتاد نود'.split(' '), HUNDREDS = ' صد دویست سیصد چهارصد پانصد ششصد هفتصد هشتصد نهصد'.split(' '), SCALE = ['', ' هزار', ' میلیون', ' میلیارد', ' تریلیون', ' کوادریلیون']
/** a whole number in Persian words: changing one digit on the paper then needs other words too */
export function inWords(v: unknown): string {
  let n = Math.round(Math.abs(Number(v ?? 0))); if (!Number.isSafeInteger(n)) return ''
  if (!n) return 'صفر'
  const parts: string[] = []
  for (let i = 0; n; i++, n = Math.floor(n / 1000)) { const t = n % 1000, r = t % 100; if (t) parts.unshift([HUNDREDS[Math.floor(t / 100)], r < 20 ? ONES[r] : TENS[Math.floor(r / 10)], r < 20 ? '' : ONES[r % 10]].filter(Boolean).join(' و ') + SCALE[i]) }
  return (Number(v) < 0 ? 'منفی ' : '') + parts.join(' و ')
}
const payWords = (t: J) => (t?.payable == null ? undefined : `خالص قابل پرداخت به حروف: ${inWords(t.payable)} ریال`)
/** the figures of the summary, for whoever compares a paper with the record (words and names stay out) */
export const figuresOf = (m: Model): { label: string; value: string; key: boolean }[] => m.summary.filter(([, , v]) => /^[\d۰-۹(),.٬٫٪%\s-]+$/.test(v)).map(([label, , value, kind]) => ({ label, value, key: kind === 'key' }))
const cal = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' })
export function jalali(iso: unknown): string {
  if (!iso) return '—'
  const s = String(iso), p = Object.fromEntries(cal.formatToParts(new Date(s.length === 10 ? `${s}T09:00:00Z` : s)).map((x) => [x.type, x.value]))
  return fa(`${p.year}/${p.month}/${p.day}`)
}
export const clock = (iso: string) => fa(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)))
export const AUTH: Record<string, string> = { totp: 'کد یک‌بارمصرف', sms: 'پیامک', bale: 'بله', passkey: 'گوشی شخصی امضاکننده', session: 'نشست ورود', legacy: 'پیشین' }
const STEP: Record<string, string> = { none: 'ارسال نشده', first: 'ارسال اول', later: 'ارسال بعدی', noted: 'تأیید با ملاحظات', approved: 'تأیید نهایی + AFD', no_afd: 'تأیید نهایی، بدون AFD', removed: 'حذف‌شده از فهرست' }
const PART: Record<string, string> = { E: 'مهندسی', P: 'تأمین کالا', C: 'اجرا' }
const DECISION: Record<string, string> = { approved: 'تأیید', rejected: 'رد', returned: 'برگشت', waiting: 'در انتظار', active: 'در انتظار' }

function deductions(t: J, c: J): Model['summary'] {
  const rows: Model['summary'] = [['کارکرد تجمعی تا پایان دوره', '', rial(t.cum)], ['کسر می‌شود: کارکرد تأییدشدهٔ قبلی', '', rial(-Number(t.prev ?? 0))], ['مبلغ این صورت‌وضعیت (ناخالص)', '', rial(t.this), 'sum']]
  for (const [k, l, p] of [['advance', 'کسر پیش‌پرداخت', 'adv_pct'], ['retention', 'کسر حسن انجام کار', 'ret_pct'], ['insurance', 'کسر بیمه', 'ins_pct'], ['tax', 'کسر مالیات', 'tax_pct']]) if (Number(t[k]) || Number(c[p])) rows.push([l, c[p] != null ? `${num(c[p], 2)}٪` : '', rial(-Number(t[k] ?? 0))])
  if (Number(t.vat)) rows.push(['مالیات بر ارزش افزوده (اضافه می‌شود)', c.vat_pct != null ? `${num(c.vat_pct, 2)}٪` : '', rial(t.vat)])
  rows.push(['خالص قابل پرداخت (ریال)', '', rial(t.payable), 'key'])
  return rows
}
const grouped = (lines: J[], key: (l: J) => string, row: (l: J, i: number) => Row, head: (g: string, ls: J[]) => string[]): Row[] => {
  const m = new Map<string, J[]>(); for (const l of lines) { const k = key(l) || 'سایر'; m.set(k, [...(m.get(k) ?? []), l]) }
  return [...m].flatMap(([g, ls]) => [{ cells: head(g, ls), group: true }, ...ls.map(row)])
}
const add = (ls: J[], k: string) => ls.reduce((s, l) => s + Number(l[k] ?? 0), 0)

const PLEDGE = 'هر امضاکننده پیش از امضا، تعهدنامهٔ پذیرش مسئولیت حقوقی و مالی این سند را پذیرفته و با رمز یک‌بارمصرف گوشی خود تأیید کرده است؛ متن تعهدنامه در سوابق سند ثبت است.'
const MTYPE: Record<string, string> = { management: 'مدیریتی', technical: 'فنی', executive: 'اجرایی', contractual: 'قراردادی', coordination: 'هماهنگی', supervisory: 'نظارتی', followup: 'پیگیری مصوبات', other: 'سایر' }
const MODE: Record<string, string> = { in_person: 'حضوری', online: 'آنلاین', hybrid: 'ترکیبی' }
const t5 = (t: unknown) => fa(String(t ?? '').slice(0, 5))
/** the sheet a report's table makes: joined cells are written once, in their first place */
function grid(rows: J[][], width: number): string[][] {
  const out: string[][] = [], taken = new Set<string>()
  rows.forEach((row, r) => { out[r] ??= []; let c = 0
    for (const x of row) { while (taken.has(`${r}:${c}`)) c++; const rs = x.rs ?? 1, cs = x.cs ?? 1; out[r][c] = typeof x.v === 'number' ? num(x.v, 3) : String(x.v ?? ''); for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) taken.add(`${r + i}:${c + j}`); c += cs } })
  return out.map((r) => Array.from({ length: width }, (_, i) => r?.[i] ?? ''))
}
/** a table of an execution report, its columns as wide as their words need */
function reportTable(t: J): Table {
  const heads = (t.heads ?? [(t.head ?? []).map((v: string) => ({ v }))]) as J[][], width = Math.max(...heads.map((h) => h.reduce((s, x) => s + (x.cs ?? 1), 0)), 1), h = grid(heads, width), rows = grid(t.rows ?? [], width)
  const w = Array.from({ length: width }, (_, i) => { const l = rows.slice(0, 200).map((r) => r[i].length).sort((a, b) => a - b); return Math.max(5, Math.min(34, Math.max(l[Math.floor(l.length * 0.9)] ?? 0, ...h.map((r) => Math.min(14, Math.max(0, ...r[i].split(' ').map((x) => x.length)))))) + 2) })
  const number = (i: number) => rows.length > 0 && rows.every((r) => !r[i] || /^[\d۰-۹.,٪%()+\-—\s]+$/.test(r[i]))
  return { title: [t.title, t.note].filter(Boolean).join(' — '), cols: w.map((x, i) => ({ t: h[0][i], w: x, num: number(i) })), heads: h.slice(1), rows: rows.map((cells) => ({ cells, id: cells.find((x) => x) })) }
}
const GATE: Record<string, string> = { operator: 'پاسخ بهره‌بردار به همهٔ مدارک', meeting: 'جلسهٔ بازبینی طراحی با صورت‌جلسهٔ نهایی', basis: 'ثبت مراجع مدارک', file: 'فایل الکترونیکی مدرک', afd: 'نسخهٔ AFD' }
const OUT: Record<string, string> = { clarified: 'با توضیح برطرف شد', rejected: 'پذیرفته نشد', apply: 'در ویرایش تازه اعمال شد', reserved: 'تحفظ' }
export function modelOf(c: J, more: { names?: Record<string, string>; note?: string | null } = {}): Model {
  if (c.type === 'minutes') {
    const m = c.minutes ?? {}, nm = (id: unknown, fb?: unknown) => String((id && more.names?.[String(id)]) || fb || '—'), all = (c.people ?? []) as J[], here = all.filter((p) => p.attendance === 'present' || p.attendance === 'online'), away = all.filter((p) => !here.includes(p))
    const place = [m.location && `محل: ${m.location}`, m.starts_at && `ساعت: ${t5(m.starts_at)}${m.ends_at ? ` تا ${t5(m.ends_at)}` : ''}`, `نوع: ${MTYPE[m.mtype] ?? 'جلسه'}${MODE[m.mode] ? `، ${MODE[m.mode]}` : ''}`].filter(Boolean).join(' · ')
    return { title: 'صورتجلسه', project: m.title ?? '', landscape: false, reason: 'مهر اصالت صورت‌جلسهٔ نهایی', meta: [['شماره', `${m.code ?? '—'}${m.version > 1 ? ` (نسخهٔ ${fa(m.version)})` : ''}`], ['تاریخ', jalali(m.held_on)]],
      facts: [`پروژه: ${m.scope === 'general' ? 'جلسهٔ عمومی / ستادی' : (c.projects ?? []).map((p: string) => nm(p)).join('، ') || '—'}`, place, `رئیس جلسه: ${nm(m.chair_id, m.chair_name)}`, `دبیر جلسه: ${nm(m.secretary_id, m.secretary_name)}`], summary: [],
      parts: [
        { title: 'حاضران جلسه', cols: [{ t: 'ردیف', w: 7 }, { t: 'نام', w: 27 }, { t: 'سمت', w: 34 }, { t: 'شرکت / واحد', w: 32 }], rows: here.map((p, i) => ({ cells: [fa(i + 1), `${p.name}${p.role === 'chair' ? ' (رئیس)' : p.role === 'secretary' ? ' (دبیر)' : ''}`, p.position ?? '', p.org ?? ''], id: p.name })) },
        ...(away.length ? [['غایبان', away.map((p) => p.name + (p.absence_reason ? ` (${p.absence_reason})` : '')).join('، ')] as [string, string]] : []),
        ...(m.agenda ? [['دستور جلسه', m.agenda] as [string, string]] : []),
        ...(m.intro ? [['خلاصهٔ مذاکرات', m.intro] as [string, string]] : []),
        ...((c.topics ?? []) as J[]).map((t, i) => [`${fa(i + 1)}. ${t.title}`, [t.discussion, t.notes].filter(Boolean).join('\n') || '—'] as [string, string]),
        { title: 'مصوبات', cols: [{ t: 'بند', w: 6 }, { t: 'شرح مصوبه', w: 56 }, { t: 'مسئول اقدام', w: 24 }, { t: 'مهلت', w: 14 }], rows: ((c.resolutions ?? []) as J[]).map((r, i) => ({ id: fa(i + 1), cells: [fa(i + 1), [r.title, r.body, r.collaborators?.length ? `همکاران: ${r.collaborators.map((x: string) => nm(x)).join('، ')}` : '', r.follow_up_id ? `مسئول پیگیری: ${nm(r.follow_up_id)}` : ''].filter(Boolean).join('\n'),
          r.needs_followup ? [nm(r.owner_id, r.owner_name), r.org_unit].filter(Boolean).join('\n') : '—', r.needs_followup ? (r.due_date ? jalali(r.due_date) : 'مستمر') : 'تصمیم'] })) },
        ...(m.closing ? [['توضیحات', m.closing] as [string, string]] : []), ...(more.note ? [['ابلاغ با وجود امضاهای ناتمام', more.note] as [string, string]] : [])] }
  }
  if (c.kind === 'work_quantity') {
    const r = c.report ?? {}, tables = ((r.tables ?? []) as J[]).filter((t) => t.rows?.length).map(reportTable)
    return { title: String(c.title ?? r.title ?? 'گزارش مقادیر کار'), project: c.project?.name ?? '', landscape: true, reason: 'مهر اصالت مقادیر تأییدشده', meta: [['شمارهٔ مدرک', c.no ?? '—'], ['بازنگری', fa(c.revision ?? 0)]],
      facts: [`دوره: ${jalali(c.period_from)} تا ${jalali(c.period_to)}`, `تهیه: ${c.prepared?.name ?? '—'}، ${jalali(c.prepared?.at)}`, `بررسی: ${c.checked?.name ?? '—'}، ${jalali(c.checked?.at)}`, c.reason ? `علت بازنگری: ${c.reason}` : '', c.distribution ? `توزیع: ${c.distribution}` : ''].filter(Boolean),
      summary: [...(r.header ?? []), ...(r.kpis ?? [])].map((x: J) => [String(x.label), '', String(x.value)] as [string, string, string]), parts: tables }
  }
  if (c.kind === 'authenticity_sheet') return {
    title: 'شناسنامهٔ اصالت', project: c.title ?? '', landscape: false, reason: 'مهر شناسنامهٔ اصالت', meta: [['شمارهٔ مدرک', c.no || '—'], ['بازنگری', c.revision || '—']], facts: [`پروژه: ${c.project?.name ?? '—'}`, `صادرکنندهٔ فایل: ${c.source || '—'}`, `تعداد فایل: ${fa((c.files ?? []).length)}`, 'فایل اصلی دست نخورده و جدا نگه داشته شده است.'], summary: [],
    parts: [{ title: 'فایل‌های زیر پوشش این شناسنامه', cols: [{ t: 'ردیف', w: 8 }, { t: 'نام فایل', w: 27, ltr: true }, { t: 'اندازه (بایت)', w: 12, num: true }, { t: 'صفحه', w: 7, num: true }, { t: 'قطع', w: 12 }, { t: 'SHA-256', w: 44, ltr: true }], rows: ((c.files ?? []) as J[]).map((f, i) => ({ id: f.name, cells: [fa(i + 1), String(f.name).replace(/([^\s]{26})(?=\S)/g, '$1 '), num(f.size), f.pages ? fa(f.pages) : '—', f.format || '—', String(f.sha256).replace(/(.{16})(?=.)/g, '$1 ')] })) },
      ...(c.note ? [['توضیح', c.note] as [string, string]] : []), ['روش بررسی', 'فایل در دست خود را در صفحهٔ راستی‌آزمایی فرین انتخاب کنید. اگر حتی یک بایت آن با فایل بالا فرق داشته باشد، یکی شناخته نمی‌شود.']] }
  if (c.kind === 'design_freeze') {
    // one certificate for both registers: basic design, and detailed design between the contractor and the supervision consultant
    const detail = c.stage === 'detail', what = detail ? 'طراحی تفصیلی' : 'طراحی پایه', mark = detail ? 'AFC' : 'AFD', gate = (g: string) => (GATE[g] ?? g).replace('AFD', mark)
    const docs = (c.docs ?? []) as J[], pts = (c.points ?? []) as J[], held = pts.filter((x) => x.outcome === 'reserved'), rest = pts.filter((x) => x.outcome !== 'reserved'), packs = (c.packs ?? []) as J[], moved = docs.filter((d) => d.change === 'revised' || (c.prev && d.change === 'new'))
    const total = Number(c.total) || 0, sha = (h: unknown) => (h ? String(h).replace(/(.{32})(?=.)/g, '$1 ') : '—'), waived = Object.entries((c.waived ?? {}) as Record<string, string>)
    return { title: c.rev > 0 ? `گواهی بازنگری‌شدهٔ تأیید و تثبیت ${what}` : `گواهی تأیید و تثبیت ${what}`, project: c.project?.name ?? '', landscape: false, reason: `مهر گواهی تثبیت ${what}`, pledge: 'هر امضاکننده پیش از امضا، متن کامل این گواهی را دیده و با کد یک‌بارمصرف خود تأیید کرده است. مهر دیجیتال پروندهٔ PDF و اثر انگشت SHA-256 هر فایل، هر تغییر بعدی را آشکار می‌کند.',
      meta: [['شماره', keepTags(c.code ?? '—')], ['بازنگری گواهی', `Rev ${fa(c.rev)}`]], cover: { stage: detail ? 'detail' as const : 'basic' as const, code: String(c.code ?? '—'), project: String(c.project?.name ?? ''),
        // «all documents» only when the certificate really holds them all; older contents do not say how many there are
        text: `${!total ? `${fa(docs.length)} مدرک ${what} این پروژه` : docs.length >= total ? `کلیهٔ مدارک ${detail ? what : 'طراحی پایهٔ'} این پروژه، شامل ${fa(docs.length)} مدرک،` : `${fa(docs.length)} مدرک از مجموع ${fa(total)} مدرک ${detail ? what : 'طراحی پایهٔ'} این پروژه،`} پس از بررسی و تأیید ذی‌نفعان، مورد تأیید قرار گرفت و تثبیت گردید و از این تاریخ مبنای ${detail ? 'تأمین و اجراست' : 'طراحی تفصیلی و تهیهٔ اسناد پیمان EPC خواهد بود'}.`,
        small: `هر تغییر، تنها با درخواست تغییر مصوب و صدور گواهی بازنگری‌شده معتبر است. فهرست مدارک، تحفظات و اثر انگشت فایل‌ها در پیوست آمده است.${c.prev ? ` این گواهی جایگزین ${keepTags(c.prev)} است.` : ''}`,
        numbers: [[fa(docs.length), 'مدرک تثبیت‌شده'], [held.length ? fa(held.length) : 'ندارد', 'تحفظ باقی‌مانده']], rev: c.rev > 0 ? fa(c.rev) : 'صفر', lead: c.lead ?? undefined },
      facts: [`${detail ? 'Detailed' : 'Base'} Design Approval & Freeze Certificate`, `تعداد مدارک تثبیت‌شده: ${fa(docs.length)}`, c.prev ? `جایگزین گواهی ${keepTags(c.prev)}` : `نخستین گواهی تثبیت ${detail ? 'طراحی تفصیلی' : 'طراحی پایهٔ'} پروژه`, 'تاریخ تثبیت، تاریخ آخرین امضای پای این گواهی است.'],
      summary: [['مدارک تثبیت‌شده', '', fa(docs.length), 'sum'], ...(c.prev ? [['مدارک تغییرکرده نسبت به گواهی قبل', '', fa(moved.length)] as [string, string, string]] : []), ['نظرهای تعیین‌تکلیف‌شدهٔ بهره‌بردار و جلسات بازبینی', '', fa(rest.length)], ['تحفظات باقی‌مانده', '', fa(held.length)]],
      parts: [
        ['متن گواهی', `ویرایش‌های مندرج در این گواهی، آخرین ویرایش معتبر مدارک ${what} هستند و از تاریخ تثبیت، مبنای ${detail ? 'تأمین و اجرا' : 'طراحی تفصیلی و تهیهٔ اسناد پیمان EPC'} به شمار می‌روند. هر تغییر در این مدارک فقط با درخواست تغییرِ مصوب در نظام مدیریت تغییر و صدور گواهی بازنگری‌شده معتبر است.${c.note ? `\n${c.note}` : ''}`],
        ...(moved.length && c.prev ? [{ title: 'تغییرات نسبت به گواهی قبل', cols: [{ t: 'شماره مدرک', w: 27, ltr: true }, { t: 'از', w: 8 }, { t: 'به', w: 8 }, { t: 'درخواست تغییر', w: 17, ltr: true }, { t: 'شرح تغییر', w: 40 }], rows: moved.map((d) => ({ id: d.no, cells: [d.no, d.prev_rev ?? '—', d.rev, d.cr ?? '—', d.change === 'new' ? 'افزوده‌شده' : d.change_note || '—'] })) } as Table] : []),
        ...(packs.length ? [{ title: 'نظرخواهی از بهره‌بردار', cols: [{ t: 'بسته / نامه', w: 24 }, { t: 'گیرنده', w: 20 }, { t: 'مهلت', w: 13 }, { t: 'مدرک', w: 7, num: true }, { t: 'بدون نظر', w: 8, num: true }, { t: 'با نظر', w: 7, num: true }, { t: 'با تحفظ', w: 7, num: true }, { t: 'بی‌پاسخ', w: 7, num: true }], rows: packs.map((k) => ({ id: k.code, cells: [`${keepTags(k.code)}\nنامهٔ ${k.letter_no}، ${jalali(k.letter_date)}`, k.recipient, jalali(k.due_on), fa(k.docs), fa(k.no_objection), fa(k.comment), fa(k.reservation), fa(k.lapsed)] })) } as Table] : []),
        ...packs.filter((k) => k.lapse_note).map((k) => [`مبنای تعیین تکلیف مدارک بی‌پاسخ — ${keepTags(k.code)}`, k.lapse_note] as [string, string]),
        ...((c.reviews ?? []).length ? [['جلسات بازبینی طراحی', (c.reviews as J[]).map((r) => `صورت‌جلسهٔ ${r.code}، ${jalali(r.held_on)}: ${r.title}${r.esg ? ` (شناسهٔ اصالت ${keepTags(r.esg)})` : ''}`).join('\n')] as [string, string]] : []),
        ...(held.length ? [{ title: 'تحفظات', cols: [{ t: 'نظر', w: 6 }, { t: 'مدرک', w: 24, ltr: true }, { t: 'اعلام‌کننده', w: 16 }, { t: 'متن تحفظ', w: 30 }, { t: 'تصمیم', w: 24 }], rows: held.map((x) => ({ id: fa(x.no), cells: [fa(x.no), x.doc ? `${x.doc} Rev ${x.rev}` : '—', x.by, x.body, x.decision] })) } as Table] : []),
        ...(waived.length ? [['شرط‌های تکمیل‌نشده و دلیل پذیرش', waived.map(([k, v]) => `${gate(k)} (${fa(c.gates?.[k] ?? 0)} مورد): ${v}`).join('\n')] as [string, string]] : []),
        ...((c.external ?? []).length ? [['تأیید مکتوب ذی‌نفعان بیرون از سامانه', (c.external as J[]).map((e) => `${[e.name, e.org].filter(Boolean).join('، ')} — نامهٔ ${e.letter_no}، ${jalali(e.letter_date)}`).join('\n')] as [string, string]] : []),
        { title: 'مدارک و ویرایش‌های تثبیت‌شده', cols: [{ t: 'ردیف', w: 7 }, { t: 'شماره مدرک', w: 24, ltr: true }, { t: 'عنوان', w: 37 }, { t: 'رشته', w: 14 }, { t: 'Rev', w: 6, ltr: true }, { t: 'تأیید نهایی', w: 12 }], rows: docs.map((d, i) => ({ id: d.no, cells: [fa(i + 1), d.no, d.title, d.discipline, d.rev, jalali(d.approved_on)] })) } as Table,
        ...(rest.length ? [{ title: 'نظرهای تعیین‌تکلیف‌شده', cols: [{ t: 'نظر', w: 6 }, { t: 'مدرک', w: 22, ltr: true }, { t: 'اعلام‌کننده', w: 14 }, { t: 'متن', w: 28 }, { t: 'نتیجه و مسئول تصمیم', w: 30 }], rows: rest.map((x) => ({ id: fa(x.no), cells: [fa(x.no), x.doc ? `${x.doc} Rev ${x.rev}` : '—', x.by, x.body, `${OUT[x.outcome] ?? ''}: ${x.decision}\n${x.decided}، ${jalali(x.at)}`] })) } as Table] : []),
        { title: 'اثر انگشت فایل‌ها (SHA-256)', cols: [{ t: 'ردیف', w: 7 }, { t: 'شماره مدرک', w: 23, ltr: true }, { t: 'فایل ویرایش تأییدشده', w: 35, ltr: true }, { t: `نسخهٔ ${mark}`, w: 35, ltr: true }], rows: docs.map((d, i) => ({ id: d.no, cells: [fa(i + 1), `${d.no} Rev ${d.rev}`, sha(d.sha256), sha(d.afd_sha256)] })) } as Table,
        ['روش بررسی', 'هر فایل در دست خود را در صفحهٔ راستی‌آزمایی فرین انتخاب کنید؛ فقط فایلی که حتی یک بایت آن تغییر نکرده باشد، متعلق به این گواهی شناخته می‌شود.']] }
  }
  const k = c.contract ?? {}, project = c.project?.name ?? ''
  if (c.kind === 'basic_design_statement') return {
    title: `صورت‌وضعیت شمارهٔ ${fa(c.no)} — خدمات طراحی پایه`, project, landscape: true, pledge: PLEDGE, reason: 'مهر اصالت صورت‌وضعیت امضاشده',
    meta: [['تاریخ مبنا', jalali(c.cutoff)], ['شمارهٔ قرارداد', k.contract_no || '—']],
    facts: [`مشاور: ${k.consultant || '—'}`, `مبلغ قرارداد: ${rial(k.amount)} ریال`, c.prev_cutoff ? `صورت‌وضعیت قبلی تا ${jalali(c.prev_cutoff)}` : 'نخستین صورت‌وضعیت'], summary: deductions(c.totals ?? {}, k), words: payWords(c.totals),
    table: { title: `ریز مدارک تا پایان ${jalali(c.cutoff)}`, cols: [{ t: 'ردیف', w: 4 }, { t: 'شماره مدرک', w: 15, ltr: true }, { t: 'عنوان', w: 25 }, { t: 'سهم', w: 5, num: true }, { t: 'مبلغ مدرک', w: 11, num: true }, { t: 'مرحله', w: 11 }, { t: 'پیشرفت', w: 6, num: true }, { t: 'تجمعی', w: 11, num: true }, { t: 'قبلی', w: 11, num: true }, { t: 'این دوره', w: 11, num: true }],
      rows: grouped(c.lines ?? [], (l) => l.discipline, (l, i) => ({ id: l.doc_no, amount: Number(l.cum_amount) - Number(l.prev_amount), cells: [fa(i + 1), l.doc_no, l.title, `${num(l.share, 2)}٪`, rial(l.amount), STEP[l.step] ?? '', `${num(l.pct, 1)}٪`, rial(l.cum_amount), rial(l.prev_amount), rial(Number(l.cum_amount) - Number(l.prev_amount))] }),
        (g, ls) => ['', '', g, '', rial(add(ls, 'amount')), '', '', rial(add(ls, 'cum_amount')), rial(add(ls, 'prev_amount')), rial(add(ls, 'cum_amount') - add(ls, 'prev_amount'))]) } }
  if (c.kind === 'payment_statement') return {
    title: `صورت‌وضعیت شمارهٔ ${fa(c.no)} — ${PART[c.part] ?? c.part} (${c.part})`, project, landscape: true, pledge: PLEDGE, reason: 'مهر اصالت صورت‌وضعیت تأییدشده',
    meta: [['دوره', `${jalali(c.period_from)} تا ${jalali(c.period_to)}`], ['شمارهٔ قرارداد', k.contract_no || '—']],
    facts: [`قرارداد: ${k.title || '—'}`, c.prepared?.name ? `ارسال‌کننده: ${c.prepared.name}` : '', c.note ? `توضیح: ${c.note}` : ''].filter(Boolean), summary: deductions(c.totals ?? {}, k), words: payWords(c.totals),
    table: { title: 'ریز کارکرد', cols: [{ t: 'ردیف', w: 4 }, { t: 'کد', w: 14, ltr: true }, { t: 'شرح', w: 28 }, { t: 'واحد', w: 6 }, { t: 'مقدار پیمان', w: 9, num: true }, { t: 'بهای واحد', w: 11, num: true }, { t: 'مبلغ پیمان', w: 12, num: true }, { t: 'مقدار تجمعی', w: 9, num: true }, { t: 'مبلغ تجمعی', w: 12, num: true }],
      rows: grouped(c.lines ?? [], (l) => l.group, (l, i) => ({ id: l.code, amount: Number(l.cum ?? 0), cells: [fa(i + 1), l.code, `${l.title}${l.edited ? ' *' : ''}`, l.unit ?? '', num(l.qty, 2), rial(l.price), rial(l.amount), num(l.cum_qty, 3), rial(l.cum)] }), (g, ls) => ['', '', g, '', '', '', rial(add(ls, 'amount')), '', rial(add(ls, 'cum'))]) } }
  if (c.kind === 'change_request') return {
    title: `درخواست تغییر ${keepTags(c.no ?? '')}`, project, landscape: false, reason: 'مهر اصالت تغییر مصوب', meta: [['شمارهٔ قرارداد', k.contract_no || '—']], facts: [`قرارداد: ${k.title || '—'}`, `درخواست‌کننده: ${[c.requester?.name, c.requester?.org].filter(Boolean).join('، ') || '—'}`],
    summary: [['مبلغ درخواستی', '', rial(c.proposed?.amount)], ['مبلغ مصوب', '', rial(c.approved?.amount), 'key'], ['زمان درخواستی (روز)', '', num(c.proposed?.days)], ['زمان مصوب (روز)', '', num(c.approved?.days), 'sum']],
    blocks: ([['موضوع', c.title], ['شرح', c.description], ['دلیل', c.reason], ['نظر تصمیم‌گیرنده', c.note]] as [string, string][]).filter((x) => x[1]),
    table: { title: 'مراحل تصمیم‌گیری', cols: [{ t: 'مرحله', w: 26 }, { t: 'نتیجه', w: 9 }, { t: 'تصمیم‌گیرنده', w: 19 }, { t: 'تاریخ', w: 12 }, { t: 'نظر', w: 34 }], rows: (c.steps ?? []).map((s: J) => ({ id: s.label, cells: [s.label, DECISION[s.status] ?? s.status, s.by ?? '—', jalali(s.at), [s.opinion, s.ref && `مرجع: ${s.ref}`].filter(Boolean).join(' — ')] })) } }
  return { title: 'سند', project, landscape: false, reason: 'مهر اصالت سند', meta: [], facts: [], summary: [] }
}

export const KIND: Record<string, string> = { minutes: 'صورت‌جلسه', payment_statement: 'صورت‌وضعیت مالی', change_request: 'درخواست تغییر', work_quantity: 'تأیید مقادیر کار', authenticity_sheet: 'شناسنامهٔ اصالت', design_freeze: 'گواهی تثبیت طراحی', ex_reports: 'گزارش کارگاهی', mtl_requisitions: 'سند انبار', ms_request: 'درخواست مأموریت', ms_claim: 'هزینهٔ مأموریت', ms_ticket: 'درخواست بلیت', sv_month: 'کارکرد ماهانهٔ نظارت', wq_joints: 'شناسنامهٔ سرجوش', wq_capa: 'اقدام اصلاحی جوش' }
const FACT: Record<string, string> = { no: 'شماره', contract: 'شمارهٔ قرارداد', cutoff: 'تاریخ مبنا', this: 'کارکرد این صورت‌وضعیت (ریال)', payable: 'خالص قابل پرداخت (ریال)', amount: 'مبلغ مصوب', days: 'زمان مصوب (روز)', date: 'تاریخ', items: 'تعداد مصوبه', people: 'تعداد حاضران', rev: 'بازنگری', rows: 'تعداد ردیف', files: 'تعداد فایل', docs: 'تعداد مدارک' }
const factValue = (k: string, v: string) => (k === 'cutoff' || k === 'date' ? jalali(v) : k === 'this' || k === 'payable' || k === 'amount' ? rial(v) : ['days', 'items', 'people', 'rows', 'files', 'rev', 'docs'].includes(k) ? fa(v) : v)
/** the official report of a check: what was asked, what the server found, for the level of the person who asked */
export function reportModel(r: J, verdict: string, file: { name: string; sha256: string; match: boolean } | null, at: Date, who: string): Model {
  const v = (r.versions ?? []).find((x: J) => x.version === (r.held_version ?? r.current_version)) ?? {}
  return { title: 'گزارش راستی‌آزمایی سند', project: r.title ?? KIND[r.type] ?? '', landscape: false, reason: 'گزارش راستی‌آزمایی', meta: [['تاریخ بررسی', jalali(at.toISOString())], ['ساعت', clock(at.toISOString())]],
    facts: [`شناسهٔ سند: ${r.code ?? '—'}`, `درخواست‌کننده: ${who}`], summary: [['نتیجه', '', verdict, 'key'], ['نوع سند', '', KIND[r.type] ?? '—'], ['نسخهٔ جاری', '', fa(r.current_version ?? '—')], ...(r.held_version ? [['نسخهٔ در دست درخواست‌کننده', '', fa(r.held_version)] as [string, string, string]] : []),
      ...(v.closed_at ? [['تاریخ نهایی شدن', '', jalali(v.closed_at)] as [string, string, string]] : []), ...(r.facts ?? []).map((x: J) => [FACT[x.k] ?? x.k, '', factValue(x.k, x.v)] as [string, string, string])],
    blocks: [...(file ? [['فایل بررسی‌شده', `${file.name}\nSHA-256: ${file.sha256}\n${file.match ? 'با فایل ثبت‌شده یکی است.' : 'با هیچ فایل ثبت‌شده‌ای یکی نیست.'}`] as [string, string]] : []), ...(v.content_sha256 ? [['اثر انگشت محتوای ثبت‌شده', `SHA-256: ${v.content_sha256}`] as [string, string]] : []),
      ['حدود این گزارش', 'این گزارش آنچه را سامانهٔ فرین در لحظهٔ بررسی دربارهٔ سند ثبت کرده است نشان می‌دهد و در حد دسترسی درخواست‌کننده تنظیم شده است. مهر دیجیتال آن، تغییر بعدی گزارش را آشکار می‌کند.']],
    table: (v.signatures ?? []).length ? { title: 'امضاها', cols: [{ t: 'نقش', w: 40 }, { t: 'نام', w: 20 }, { t: 'زمان', w: 20 }, { t: 'روش تأیید', w: 20 }], rows: v.signatures.map((s: J) => ({ cells: [s.role, s.name ?? '—', `${jalali(s.signed_at)} ${clock(s.signed_at)}`, AUTH[s.auth] ?? s.auth] })) } : undefined }
}

const WAY: Record<string, string> = { secretariat: 'مهر دبیرخانهٔ گیرنده', courier: 'پیک', post: 'پست', email: 'رایانامه', fax: 'دورنگار', hand: 'تحویل حضوری', other: 'روش دیگر' }
/** the browser and the system of a device, in short */
export const device = (ua: unknown): string => { const u = String(ua ?? ''); return [/iPhone|iPad/.test(u) ? 'iPhone' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac OS/.test(u) ? 'Mac' : /Linux/.test(u) ? 'Linux' : '', /Edg\//.test(u) ? 'Edge' : /CriOS|Chrome\//.test(u) ? 'Chrome' : /Firefox|FxiOS/.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : ''].filter(Boolean).join(' ') }
const BY: Record<string, string> = { email: 'ایمیل', sms: 'پیامک' }
/** «گواهی ابلاغ نامه»: what the system recorded of one letter's delivery, and what it did not (correspondence/009, cor_receipt_facts) */
export function receiptModel(x: J, chain: J, at: Date, who: string): Model {
  const l = x.letter, rs = (x.receipts ?? []) as J[], when = (s: string) => `${jalali(s)} ${clock(s)}`, inn = l.dir === 'in'
  const act: Record<string, (r: J) => string> = { issued: () => 'امضا و صدور نامه', registered: () => 'ثبت نامهٔ وارده', delivered: (r) => (r.detail?.formal ? 'قرار گرفتن در کارتابل گیرنده' : 'ارجاع به کارتابل'), opened: () => 'باز کردن نامه', file: (r) => `باز کردن فایل: ${r.detail?.name ?? ''}`, answer: () => 'ثبت پاسخ گیرنده', ack: (r) => `اعلام وصول با ${AUTH[r.detail?.method] ?? 'رمز یک‌بارمصرف'}`, proof: (r) => `تحویل بیرونی (${WAY[r.detail?.way] ?? ''})`, out_sent: (r) => (r.detail?.way === 'link' ? 'ساختن لینک امن برای گیرندهٔ بیرونی' : `ارسال لینک امن با ${BY[r.detail?.way] ?? ''}`), out_open: () => 'باز کردن نامه از لینک امن', out_ack: () => 'اعلام وصول از لینک امن' }
  // somebody without an account: a link of his own, opened with a code
  const outs = [...new Set(rs.filter((r) => /^out_/.test(r.kind)).map((r) => r.detail.send))].map((id): [string, string] => {
    const mine = rs.filter((r) => /^out_/.test(r.kind) && r.detail.send === id), of = (k: string) => mine.filter((r) => r.kind === k), sent = of('out_sent'), seen = of('out_open'), got = of('out_ack')[0]
    return ['گیرندهٔ بیرون از سامانه', [`${mine[0].detail.to}`, ...sent.map((r) => (r.detail.way === 'link' ? `لینک امن در ${when(r.at)} ساخته و به دست فرستنده سپرده شد؛ راه رساندن آن در سامانه ثبت نیست.` : `ارسال با ${BY[r.detail.way] ?? ''} به ${keepTags(r.detail.at_address ?? '')} در ${when(r.at)}`)),
      seen.length ? `نخستین باز شدن: ${when(seen[0].at)}، ${seen[0].detail.method === 'pin' ? 'با رمزی که فرستنده به او داده بود' : `با کد یک‌بارمصرف فرستاده‌شده به ${keepTags(seen[0].detail.at_address ?? '')}`}${seen.length > 1 ? ` (${fa(seen.length)} بار)` : ''}` : 'هنوز باز نشده است.',
      got ? `اعلام وصول: ${when(got.at)}، به نام «${got.detail.by_name}»\n«${got.detail.statement}»` : 'اعلام وصول ثبت نشده است.'].join('\n')]
  })
  // for each person: served, opened, acknowledged, answered
  const people = [...new Set(rs.filter((r) => r.kind === 'delivered').map((r) => r.name))].map((name) => {
    const of = (k: string) => rs.filter((r) => r.kind === k && r.name === name), first = (k: string) => { const r = of(k)[0]; return r ? when(r.at) : '—' }, n = of('opened').length
    const w = (x.work ?? []).filter((y: J) => y.name === name), d = w.find((y: J) => y.done_at && y.purpose !== 'info')
    return { cells: [name + (of('delivered')[0].title ? `، ${of('delivered')[0].title}` : ''), first('delivered'), n ? `${first('opened')}${n > 1 ? `، ${fa(n)} بار` : ''}` : 'باز نشده', first('ack'), d ? when(d.done_at) : 'ثبت نشده'] }
  })
  const proofs = rs.filter((r) => r.kind === 'proof').map((r): [string, string] => ['تحویل بیرون از سامانه', `${WAY[r.detail.way] ?? ''} · تحویل‌گیرنده: ${r.detail.to}${r.detail.no ? ` · شماره: ${fa(r.detail.no)}` : ''} · تاریخ: ${jalali(r.detail.on)}\nاین ردیف را ${r.name} در ${when(r.at)} ثبت کرده است.${r.detail.sha ? `\nSHA-256: ${r.detail.sha}` : ''}`])
  const answers = rs.filter((r) => r.kind === 'answer').map((r): [string, string] => ['پاسخ ثبت‌شده در سامانه', `${r.name}، ${when(r.at)}:\n${r.detail.text ?? ''}`]), accords = (x.accords ?? []) as J[]
  const bad = rs.filter((r) => !r.intact).length, moved = rs.some((r) => r.print !== l.print), ack = rs.find((r) => r.kind === 'ack')
  return { title: inn ? 'گواهی دریافت و گردش نامه' : 'گواهی ابلاغ نامه', project: l.subject, landscape: false, reason: 'گواهی ابلاغ نامه', meta: [['تاریخ گواهی', jalali(at.toISOString())], ['ساعت', clock(at.toISOString())]],
    facts: [`شمارهٔ نامه: ${fa(l.no)}`, `تاریخ نامه: ${jalali(l.date)}`, ...(l.project ? [`پروژه: ${l.project}`] : []), `درخواست‌کننده: ${who}`],
    summary: [['فرستنده', '', l.from || '—'], ...(inn ? [] : [['گیرنده', '', l.to || '—'] as [string, string, string]]), ...(l.their_no ? [['شمارهٔ نامهٔ فرستنده', '', fa(l.their_no)] as [string, string, string]] : []), ...(l.reply_by ? [['مهلت پاسخ', '', jalali(l.reply_by)] as [string, string, string]] : []),
      ['پاسخ ثبت‌شده', '', (x.replies ?? []).length ? x.replies.map((r: J) => `${fa(r.no)} (${jalali(r.date)})`).join('، ') : answers.length ? 'در همین گواهی آمده است' : 'تا این لحظه پاسخی ثبت نشده است'], ...(l.status === 'void' ? [['وضعیت نامه', '', `باطل: ${l.void ?? ''}`, 'key'] as [string, string, string, 'key']] : [])],
    parts: [
      ...(people.length ? [{ title: 'خلاصه به تفکیک شخص', cols: [{ t: 'شخص', w: 28 }, { t: 'در کارتابل', w: 18 }, { t: 'نخستین باز شدن', w: 22 }, { t: 'اعلام وصول', w: 16 }, { t: 'نتیجهٔ اقدام', w: 16 }], rows: people }] : []),
      ...(accords.length ? [['توافق پیشین دربارهٔ ابلاغ الکترونیکی', accords.map((a) => `${a.name}${a.org ? `، ${a.org}` : ''} در ${when(a.at)} با رمز یک‌بارمصرف خود پذیرفته است که قرار گرفتن نامه در کارتابل او در سامانهٔ فرین، ابلاغ رسمی است. شناسهٔ توافق‌نامه: ${keepTags(a.code)}`).join('\n')] as [string, string]] : []),
      ...outs, ...proofs, ...answers,
      ...(ack?.detail?.statement ? [['متن اعلام وصول', String(ack.detail.statement) + (ack.detail.note ? `\nتوضیح گیرنده: ${ack.detail.note}` : '')] as [string, string]] : []),
      { title: 'رویدادها به ترتیب زمان', cols: [{ t: 'رویداد', w: 28 }, { t: 'شخص', w: 20 }, { t: 'زمان', w: 17 }, { t: 'نشانی و دستگاه', w: 21, ltr: true }, { t: 'شمارهٔ رویداد', w: 14 }], rows: rs.map((r) => ({ cells: [(act[r.kind]?.(r) ?? r.kind) + (r.intact ? '' : ' (دستکاری‌شده)'), r.name || '—', when(r.at), r.kind === 'delivered' ? '' : [r.detail?.ip ?? r.ip, device(r.detail?.ua ?? r.ua)].filter(Boolean).join(' '), fa(r.event)] })) },
      ...((x.told ?? []).length ? [['خبر در پیام‌رسان بله', x.told.map((t: J) => `${t.name}: ${when(t.at)}`).join('\n')] as [string, string]] : []),
      ['اعتبار این سابقه', `${bad || chain?.ok === false ? 'هشدار: زنجیرهٔ رویدادها سالم نیست؛ به این سابقه استناد نکنید.' : 'زنجیرهٔ رویدادها از این نامه تا امروز بررسی شد و سالم است: هیچ رویدادی حذف، جابه‌جا یا بازنویسی نشده است.'}\n${x.anchor ? `اثر انگشت زنجیره در ${when(x.anchor.at)} بیرون از سامانه نیز نگهداری شده است: ${x.anchor.head}` : 'اثر انگشت بیرونی زنجیره شب همان روز ثبت می‌شود؛ گواهی فردا آن را نیز نشان می‌دهد.'}${moved ? '\nمشخصات یا فایل نامه پس از برخی از این رویدادها در سامانه تغییر کرده است.' : ''}\nاثر انگشت نامه: ${l.print}${l.file_sha ? `\nاثر انگشت فایل نامه: ${l.file_sha}` : ''}`],
      ['حدود این گواهی', 'این گواهی آنچه را سامانهٔ فرین با ساعت سرور ثبت کرده است نشان می‌دهد: قرار گرفتن نامه در کارتابل شخص، باز شدن آن با حساب کاربری او و اعلام وصول با رمز یک‌بارمصرف خود او. دربارهٔ گیرندهٔ بیرون از سامانه، ارسال یعنی سرویس ایمیل یا پیامک پیام را پذیرفته است، و نام اعلام‌کنندهٔ وصول را خود او نوشته است. باز شدن نامه یا اعلام وصول به معنی پذیرش مفاد آن نیست. اگر نامه برای اطلاع به کسانی نیز رسیده باشد که نامشان روی آن نوشته نشده است، در این گواهی ذکر نمی‌شود.'],
    ] }
}

/** «توافق‌نامهٔ ابلاغ الکترونیکی»: the text both parties signed, their signatures, and the record of each step (correspondence/011, cor_accord_facts) */
export function accordModel(x: J, chain: J, at: Date): { model: Model; signatures: { role: string; name: string; position: string; at: string; auth: string; seal: string; image: string | null }[] } {
  const a = x.accord, ev = (x.events ?? []) as J[], when = (s: string) => `${jalali(s)} ${clock(s)}`, hash = (k: string) => String(ev.find((e) => e.kind === k)?.hash ?? ''), signed = a.status === 'accepted' || a.status === 'ended', bad = ev.some((e) => !e.intact) || chain?.ok === false
  const one = !!a.single, STEP: Record<string, string> = { offered: 'قرار گرفتن متن پیش روی پذیرنده', sent: 'امضا و ارسال طرف اول', opened: 'باز کردن متن', accepted: one ? 'پذیرش و امضا' : 'پذیرش و امضای طرف دوم', refused: 'نپذیرفتن', withdrawn: 'پس گرفتن', ended: 'پایان دادن' }, person = (n: string, t: string, o: string) => [n, t, o].filter(Boolean).join('، ')
  return {
    signatures: [...(one ? [] : [{ role: `طرف اول: ${a.sender_org}`, name: [a.sender_name, a.sender_title].filter(Boolean).join('، '), position: a.sender_title, at: a.sent_at, auth: a.sent_method, seal: hash('sent'), image: a.sender_sign }]), ...(signed ? [{ role: `${one ? 'پذیرنده' : 'طرف دوم'}${a.party_org ? `: ${a.party_org}` : ''}`, name: [a.party_name, a.party_title].filter(Boolean).join('، '), position: a.party_title, at: a.answered_at, auth: a.answer_method, seal: hash('accepted'), image: a.party_sign }] : [])],
    model: { title: a.title, project: x.project ? `نامه‌های پروژهٔ «${x.project}»` : 'نامه‌های همهٔ پروژه‌های میان دو طرف', landscape: false, reason: 'توافق‌نامهٔ ابلاغ الکترونیکی', meta: [['تاریخ', jalali(signed ? a.answered_at : a.sent_at)], ['شناسه', keepTags(a.code)]],
      facts: [`${one ? 'کارفرما' : 'طرف اول'}: ${person(a.sender_org, a.sender_name, a.sender_title)}`, `${one ? 'پذیرنده' : 'طرف دوم'}: ${person(a.party_org, a.party_name, a.party_title)}`, ...(a.status === 'accepted' ? [] : [`وضعیت: ${({ waiting: 'هنوز امضا نشده است', refused: 'پذیرفته نشد', withdrawn: 'پس گرفته شد', ended: `از ${jalali(a.ended_at)} پایان یافته است` } as Record<string, string>)[a.status]}`])], summary: [],
      parts: [['متن توافق‌نامه', a.body]],
      after: [
        ...(signed ? [[one ? 'اعلام پذیرنده هنگام امضا' : 'اعلام طرف دوم هنگام امضا', 'متن این توافق‌نامه را خواندم و آن را می‌پذیرم. می‌دانم که از این پس باید به نامه‌هایی که در این سامانه به من می‌رسد، در مهلت خود پاسخ بدهم.'] as [string, string]] : []),
        { title: 'سابقهٔ امضا', cols: [{ t: 'رویداد', w: 26 }, { t: 'شخص', w: 20 }, { t: 'زمان', w: 18 }, { t: 'نشانی و دستگاه', w: 22, ltr: true }, { t: 'شمارهٔ رویداد', w: 14 }], rows: ev.map((e) => ({ cells: [(STEP[e.kind] ?? e.kind) + (e.method ? ` با ${AUTH[e.method] ?? 'رمز یک‌بارمصرف'}` : '') + (e.intact ? '' : ' (دستکاری‌شده)'), e.name || '—', when(e.at), [e.ip, device(e.ua)].filter(Boolean).join(' '), fa(e.event)] })) },
        ...(a.end_reason ? [[a.status === 'ended' ? 'علت پایان' : 'علت پس گرفتن', a.end_reason] as [string, string]] : []),
        ['اعتبار این سند', `${bad ? 'هشدار: متن یا زنجیرهٔ رویدادها سالم نیست؛ به این سند استناد نکنید.' : 'متن و زنجیرهٔ رویدادها بررسی شد و سالم است: از زمان امضا هیچ واژه‌ای تغییر نکرده است.'}${x.anchor ? `\nاثر انگشت زنجیره در ${when(x.anchor.at)} بیرون از سامانه نیز نگهداری شده است: ${x.anchor.head}` : ''}\nاثر انگشت متن: ${x.print}\nتاریخ ساخت این فایل: ${when(at.toISOString())}`],
      ] },
  }
}
