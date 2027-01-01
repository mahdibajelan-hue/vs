/** What the records of one part of the app say, written from the rows themselves. Nothing here is computed in a way of its own: rows are counted, sorted and quoted. Pure. */
import { formatJalaliFa } from '../../../lib/jalali'
import { STOPPAGE_CATEGORY_FA } from '../../execution/lib/formCatalog'
import { ENG_STATUS_LABEL_FA } from '../../execution/epcTypes'
import { FIN_CONTRACT_ROLE_LABEL_FA, FIN_GUARANTEE_TYPE_LABEL_FA } from '../../finance/types'
import { PERMIT_LABEL } from '../../landacq/lib/facilities'
import { PO_STATUS_LABEL_FA, SHIPMENT_STATUS_LABEL_FA } from '../../material/types'
import { STATUS_FA as STATEMENT_FA } from '../../statements/lib/stmtCore'
import { HT_STAGE_FA } from '../../testing/lib/htCore'
import { TOPICS, type TopicId } from './asks'
import { excerpt } from './brief'
import { fa, isoIn, lateText, quoted, type Line } from './read'

export type Row = Record<string, unknown>
export interface TopicData { rows: Record<string, Row[]>; /** reading stopped at a limit: counts are «at least» */ cut?: boolean; /** a table that is not on this server or not open to the person: «nothing» is not said for it */ shut?: boolean }
export interface Said { lead: string; lines: Line[]; notes: string[]; next: string[] }
interface Ask { topic: TopicId; late?: boolean; words?: string; today: string; /** the project's name when several are spoken of */ of: (id: unknown) => string; /** «این پروژه» or «پروژه‌های شما» */ about: string }

const s = (v: unknown) => (v == null ? '' : String(v)), day = (v: unknown) => s(v).slice(0, 10), date = (v: unknown) => (v ? formatJalaliFa(day(v)) : ''), num = (v: unknown) => Number(v) || 0
const join = (...x: string[]) => x.filter(Boolean).join('، ')
const money = (v: unknown, cur: unknown) => { const a = num(v), c = !cur || cur === 'IRR' ? 'ریال' : s(cur); return c === 'ریال' && a >= 1e9 ? `${fa(a / 1e9, 1)} میلیارد ریال` : `${fa(a)} ${c}` }
const count = (rows: Row[], f: string) => rows.reduce((m, r) => m.set(s(r[f]), (m.get(s(r[f])) ?? 0) + 1), new Map<string, number>())
const from = (today: string, d: unknown) => Math.round((Date.parse(today) - Date.parse(day(d))) / 864e5)
const ready = (v: unknown) => ['approved', 'superseded', 'restricted', 'issued'].includes(s(v))

export function topicSay(a: Ask, d: TopicData): Said {
  const R = (k: string) => d.rows[k] ?? [], out: Said = { lead: '', lines: [], notes: [], next: [] }, label = TOPICS[a.topic].label, at = d.cut ? 'دست‌کم ' : ''
  const none = (what: string) => { if (d.shut) { out.lead = `«${label}» را نتوانستم بخوانم؛ پس نمی‌توانم بگویم چیزی هست یا نیست.`; out.notes.push('این بخش برای شما باز نیست یا روی این سرور راه‌اندازی نشده است.'); return out }; out.lead = `${what} پیدا نشد.`; out.notes.push('اگر این بخش برای شما باز نباشد هم همین پاسخ را می‌بینید.'); return out }
  const go = (module: NonNullable<Line['go']>['module'], r: Row, tab?: string) => ({ module, ...(tab ? { tab } : {}), projectId: s(r.project_id ?? r.master_project_id) || null })
  switch (a.topic) {
    case 'people': {
      const all = R('team').filter((r) => s(r.person_name).trim() && (!r.end_date || day(r.end_date) >= a.today)), plain = (t: string) => t.replace(/[ٔ\u200c]/g, ' ').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[أإآ]/g, 'ا').replace(/ئ/g, 'ی').replace(/\s+/g, ' ')
      const w = plain(a.words ?? '').split(' ').filter((x) => x.length > 2), fit = w.length ? all.map((r) => ({ r, n: w.filter((x) => plain(`${s(r.position_title)} ${s(r.person_name)}`).includes(x)).length })).filter((x) => x.n === w.length || (x.n > 0 && w.length > 2 && x.n >= w.length - 1)).map((x) => x.r) : all
      if (!all.length) return none(`تیم ${a.about}`)
      if (!fit.length) { out.lead = `کسی با سمت یا نام «${a.words}» در تیم ${a.about} ثبت نشده است.`; out.lines = all.slice(0, 8).map((r) => ({ text: `${s(r.position_title) || 'بی‌سمت'}: ${s(r.person_name)}`, sub: a.of(r.project_id) || undefined })); return out }
      out.lead = fit.length === 1 ? `${s(fit[0].position_title) || 'این فرد'}${a.of(fit[0].project_id) ? ` در ${quoted(a.of(fit[0].project_id))}` : ''} ${s(fit[0].person_name)} است.` : `${fa(fit.length)} نفر ${w.length ? 'با این سمت یا نام ' : ''}در تیم ${a.about} ثبت شده‌اند.`
      out.lines = fit.slice(0, 12).map((r) => ({ text: `${s(r.person_name)}، ${s(r.position_title) || 'سمت نوشته نشده'}`, sub: join(a.of(r.project_id), s(r.phone) ? `تلفن ${s(r.phone)}` : '') || undefined, quiet: true }))
      out.next = ['مسائل مهم باز کدام‌اند؟']; break
    }
    case 'firms': {
      const rows = R('contracts').filter((r) => !['terminated', 'replaced', 'draft'].includes(s(r.status))), role = /مشاور|ناظر|نظارت/.test(a.words ?? '') ? 'supervision_consultant' : /بازرس/.test(a.words ?? '') ? 'tpi' : /پیمانکار/.test(a.words ?? '') ? 'main_epc' : ''
      const use = role ? rows.filter((r) => r.contract_role === role) : rows; if (!use.length) return none('قراردادی')
      const main = use.filter((r) => r.contract_role === 'main_epc'), first = main[0] ?? use[0], name = (r: Row) => s(r.firm) || 'نام شرکت ثبت نشده'
      out.lead = main.length === 1 || use.length === 1 ? `${s(first.firm) ? `${FIN_CONTRACT_ROLE_LABEL_FA[s(first.contract_role) as 'other'] ?? 'طرف قرارداد'} ${a.about} ${s(first.firm)} است.` : `قرارداد «${excerpt(s(first.title), 90)}» ثبت است، ولی نام شرکت طرف آن در سامانه نوشته نشده.`}` : `${fa(use.length)} قرارداد برای ${a.about} ثبت است.`
      out.lines = use.slice(0, 10).map((r) => ({ text: `${FIN_CONTRACT_ROLE_LABEL_FA[s(r.contract_role) as 'other'] ?? 'قرارداد'}: ${name(r)}`, sub: join(a.of(r.master_project_id), excerpt(s(r.title), 90), r.start_date ? `شروع ${date(r.start_date)}` : '', r.planned_completion_date ? `پایان پیمان ${date(r.planned_completion_date)}` : ''), go: go('finance', r, 'contracts') }))
      out.next = ['وضعیت مالی چطور است؟']; break
    }
    case 'guarantees': {
      const rows = R('guarantees').filter((r) => r.status === 'active').sort((x, y) => s(x.expiry_date || '9').localeCompare(s(y.expiry_date || '9'))); if (!rows.length) return none('ضمانت‌نامهٔ فعالی')
      const gone = rows.filter((r) => r.expiry_date && day(r.expiry_date) < a.today), soon = rows.filter((r) => r.expiry_date && day(r.expiry_date) >= a.today && from(a.today, r.expiry_date) >= -60)
      out.lead = `${fa(rows.length)} ضمانت‌نامه فعال است${gone.length ? `؛ تاریخ ${fa(gone.length)} مورد گذشته` : ''}${soon.length ? `${gone.length ? ' و' : '؛'} ${fa(soon.length)} مورد تا دو ماه دیگر تمام می‌شود` : gone.length ? ' است' : ' و هیچ‌کدام تا دو ماه دیگر تمام نمی‌شود'}.`
      out.lines = rows.slice(0, 8).map((r) => ({ text: `${FIN_GUARANTEE_TYPE_LABEL_FA[s(r.guarantee_type) as 'other'] ?? 'ضمانت‌نامه'} ${s(r.number)}، ${money(r.amount, r.currency)}`, sub: join(a.of(r.master_project_id), r.expiry_date ? `اعتبار تا ${date(r.expiry_date)}` : 'تاریخ اعتبار ندارد', r.expiry_date ? lateText(from(a.today, r.expiry_date)).replace('از مهلت گذشته', 'از اعتبار گذشته').replace('تا مهلت', 'مانده').replace('مهلت امروز است', 'امروز تمام می‌شود') : ''), tone: gone.includes(r) ? 'bad' : soon.includes(r) ? 'warn' : undefined, go: go('finance', r, 'contracts') }))
      break
    }
    case 'letters': {
      const all = R('letters'), answered = new Set(all.map((r) => s(r.reply_to)).filter(Boolean)), open = all.filter((r) => r.dir === 'in' && r.reply_by && !answered.has(s(r.id))), late = open.filter((r) => day(r.reply_by) < a.today); if (!all.length) return none('نامه‌ای')
      const rows = a.late ? open : all, sign = (r: Row) => s(r.their_no) || s(r.no)
      out.lead = a.late ? (open.length ? `${at}${fa(open.length)} نامهٔ رسیده هنوز پاسخ می‌خواهد${late.length ? ` و مهلت ${fa(late.length)} مورد گذشته است` : ''}.` : 'نامهٔ رسیده‌ای که مهلت پاسخ داشته باشد و بی‌پاسخ مانده باشد نیست.') : `آخرین نامه ${all[0].dir === 'in' ? 'رسیده' : 'صادره'} است: «${s(all[0].subject)}»، ${date(all[0].letter_date)}${open.length ? `؛ ${fa(open.length)} نامه پاسخ می‌خواهد` : ''}.`
      out.lines = rows.slice(0, 8).map((r) => ({ text: `${r.dir === 'in' ? 'رسیده' : 'صادره'}: ${s(r.subject)}`, sub: join(a.of(r.project_id), sign(r) ? `شمارهٔ ${sign(r)}` : '', date(r.letter_date), r.dir === 'in' ? s(r.from_org) || s(r.from_name) : s(r.to_org) || s(r.to_name), open.includes(r) ? `مهلت پاسخ ${date(r.reply_by)}` : ''), tone: late.includes(r) ? 'bad' : undefined, go: { module: 'correspondence', record: s(r.id), deep: 'correspondence', projectId: s(r.project_id) || null } }))
      out.notes.push('نامه‌های محرمانه در پاسخ دستیار نمی‌آید.'); out.next = a.late ? ['آخرین نامه‌های رسیده کدام‌اند؟'] : ['کدام نامه‌ها بی‌پاسخ مانده است؟']; break
    }
    case 'statements': {
      const rows = R('statements').filter((r) => !r.voided_at); if (!rows.length) return none('صورت‌وضعیتی')
      const wait = rows.filter((r) => r.status === 'submitted' || r.status === 'rejected'), x = rows[0], line = (r: Row) => `صورت‌وضعیت ${fa(num(r.no))}، ${STATEMENT_FA[s(r.status) as 'draft'] ?? s(r.status)}`
      out.lead = `آخرین صورت‌وضعیت${a.of(x.master_project_id) ? ` در ${quoted(a.of(x.master_project_id))}` : ''} شمارهٔ ${fa(num(x.no))} است${x.period_to ? ` و تا ${date(x.period_to)} را می‌پوشاند` : ''}؛ وضعیت: ${STATEMENT_FA[s(x.status) as 'draft'] ?? s(x.status)}${wait.length ? `؛ ${fa(wait.length)} مورد در گردش بررسی است` : ''}.`
      out.lines = (a.late && wait.length ? wait : rows).slice(0, 8).map((r) => ({ text: line(r), sub: join(a.of(r.master_project_id), r.period_to ? `تا ${date(r.period_to)}` : '', r.this_amount != null ? `این دوره ${money(r.this_amount, 'IRR')}` : '', r.payable != null ? `قابل پرداخت ${money(r.payable, 'IRR')}` : ''), tone: r.status === 'rejected' ? 'bad' : r.status === 'submitted' ? 'warn' : undefined, go: go('statements', r) }))
      break
    }
    case 'land': {
      const p = R('parcels'), c = R('crossings'), stages = R('stages'), done = (k: string) => stages.filter((x) => x.stage_key === k && x.status === 'done').length; if (!p.length && !c.length) return none('قطعه زمین یا تقاطعی')
      const issued = c.filter((r) => r.permit_status === 'issued').length, near = [...p, ...c].filter((r) => r.next_deadline).sort((x, y) => day(x.next_deadline).localeCompare(day(y.next_deadline))), late = near.filter((r) => day(r.next_deadline) < a.today)
      out.lead = join(p.length ? `${at}${fa(p.length)} قطعه زمین ثبت است که پرداخت ${fa(done('payment'))} قطعه انجام و پروندهٔ ${fa(done('case_file'))} قطعه کامل شده` : '', c.length ? `مجوز ${fa(issued)} تقاطع از ${fa(c.length)} تقاطع صادر شده` : '') + ` است${late.length ? `؛ مهلت ${fa(late.length)} مورد گذشته` : ''}.`
      out.lines = [...(a.late ? late : near).slice(0, 5).map((r): Line => ({ text: `${s(r.code)}: ${s(r.title ?? r.name)}`, sub: join(a.of(r.master_project_id), s(r.next_deadline_label), lateText(from(a.today, r.next_deadline))), tone: day(r.next_deadline) < a.today ? 'bad' : 'warn', go: go('landacq', r) })),
        ...c.filter((r) => r.permit_status !== 'issued').slice(0, 5).map((r): Line => ({ text: `تقاطع ${s(r.name) || s(r.code)}: ${PERMIT_LABEL[s(r.permit_status) as 'requested'] ?? s(r.permit_status)}`, sub: join(a.of(r.master_project_id), s(r.custodian)), tone: r.permit_status === 'rejected' ? 'bad' : undefined, go: go('landacq', r) }))]
      out.next = ['نگرانی اهالی چیست؟']; break
    }
    case 'daily': {
      const reps = R('reports'); if (!reps.length) return none('گزارش روزانه‌ای')
      const on = day(reps[0].report_date), today = reps.filter((r) => day(r.report_date) === on), ids = new Set(today.map((r) => s(r.id))), res = R('resources').filter((r) => ids.has(s(r.report_id))), stop = R('stoppages').filter((r) => s(r.description) || num(r.hours)), sum = (k: string, f: string) => res.filter((r) => r.kind === k).reduce((n, r) => n + num(r[f]), 0)
      const gap = from(a.today, on), men = sum('man', 'active_qty'), mach = sum('equip', 'active_qty')
      out.lead = `آخرین گزارش کارگاه ${a.about} ${gap === 0 ? 'امروز' : gap === 1 ? 'دیروز' : `مربوط به ${date(on)}، ${fa(gap)} روز پیش،`} است${res.length ? `: ${fa(men)} نفر و ${fa(mach)} دستگاه فعال` : '؛ نیرو و ماشین‌آلات در آن نوشته نشده است'}.`
      const top = [...res.filter((r) => r.kind === 'man' && num(r.active_qty)).reduce((m, r) => m.set(s(r.name), (m.get(s(r.name)) ?? 0) + num(r.active_qty)), new Map<string, number>())].sort((x, y) => y[1] - x[1]).slice(0, 5)
      if (top.length) out.lines.push({ text: `نیروها: ${top.map(([n, q]) => `${n} ${fa(q)}`).join('، ')}`, go: go('execution', today[0]) })
      const idle = sum('equip', 'idle_qty'); if (idle) out.lines.push({ text: `${fa(idle)} دستگاه بیکار بوده است`, tone: 'warn' })
      out.lines.push(...today.slice(0, 5).map((r): Line => ({ text: `گزارش ${s(r.report_no)}${s(r.front) ? `، ${s(r.front)}` : ''}`, sub: join(a.of(r.project_id), r.status === 'approved' ? 'تأییدشده' : 'در انتظار بررسی', excerpt(s(r.notes), 160)), go: go('execution', r) })),
        ...stop.slice(0, 4).map((r, i): Line => ({ ...(i ? {} : { head: 'توقف‌های ثبت‌شده در آخرین گزارش‌ها' }), text: `${STOPPAGE_CATEGORY_FA[s(r.category)] ?? 'توقف'}: ${fa(num(r.hours), 1)} ساعت`, sub: join(date(reps.find((x) => s(x.id) === s(r.report_id))?.report_date), excerpt(s(r.description), 160)), tone: 'warn' })))
      if (gap > 3) out.notes.push(`${fa(gap)} روز است گزارشی ارسال نشده؛ وضع امروز کارگاه از این عدد معلوم نمی‌شود.`)
      out.notes.push('گزارش‌های پیش‌نویس حساب نشده است.'); out.next = ['علت عقب‌ماندگی چیست؟']; break
    }
    case 'orders': {
      const o = R('orders'), h = R('shipments'); if (!o.length && !h.length) return none('سفارش یا محموله‌ای')
      const way = h.filter((r) => r.status !== 'delivered'), late = way.filter((r) => r.eta && day(r.eta) < a.today), live = o.filter((r) => r.status === 'issued' || r.status === 'active')
      out.lead = `${fa(live.length)} سفارش خرید باز است؛ ${way.length ? `${fa(way.length)} محموله هنوز نرسیده${late.length ? ` و موعد ${fa(late.length)} مورد گذشته` : ''}` : 'محموله‌ای در راه نیست'}${way.length ? ' است' : ''}.`
      out.lines = [...(a.late && late.length ? late : way).slice(0, 6).map((r): Line => ({ text: `محمولهٔ ${s(r.shipment_number)}: ${SHIPMENT_STATUS_LABEL_FA[s(r.status) as 'planned'] ?? s(r.status)}`, sub: join(a.of(r.master_project_id), [s(r.origin), s(r.destination)].filter(Boolean).join(' به '), s(r.carrier), r.eta ? `موعد رسیدن ${date(r.eta)}` : 'موعد رسیدن ثبت نشده'), tone: late.includes(r) ? 'bad' : undefined, go: go('material', r) })),
        ...(a.late ? [] : live.slice(0, 5)).map((r): Line => ({ text: `سفارش ${s(r.po_number)}: ${PO_STATUS_LABEL_FA[s(r.status) as 'draft'] ?? s(r.status)}`, sub: join(a.of(r.master_project_id), s(r.firm), date(r.po_date)), go: go('material', r) }))]
      out.next = ['پیشرفت تأمین کالا چقدر است؟']; break
    }
    case 'docs': {
      const all = R('docs').filter((r) => r.status !== 'superseded'); if (!all.length) return none('مدرک مهندسی')
      const ok = all.filter((r) => r.status === 'approved' || r.status === 'restricted').length, late = all.filter((r) => !ready(r.status) && r.due_date && day(r.due_date) < a.today).sort((x, y) => Number(!!y.critical) - Number(!!x.critical) || day(x.due_date).localeCompare(day(y.due_date)))
      out.lead = `از ${at}${fa(all.length)} مدرک مهندسی، ${fa(ok)} مورد تأیید شده${late.length ? ` و ${fa(late.length)} مورد از موعد تهیه گذشته` : ''} است.`
      const by = count(all, 'status'); out.lines = [{ text: [...by].sort((x, y) => y[1] - x[1]).map(([k, n]) => `${ENG_STATUS_LABEL_FA[k as 'issued'] ?? k} ${fa(n)}`).join('، ') }, ...late.slice(0, 7).map((r, i): Line => ({ ...(i ? {} : { head: 'از موعد گذشته' }), text: join(s(r.doc_no), s(r.title)), sub: join(a.of(r.project_id), s(r.discipline), lateText(from(a.today, r.due_date))), tone: r.critical ? 'bad' : 'warn', go: go('engineering', r) }))]
      if (a.late && !late.length) out.notes.push(all.some((r) => r.due_date) ? 'هیچ مدرکی از موعد تهیه‌اش نگذشته است.' : 'برای این مدارک موعد تهیه ثبت نشده؛ پس عقب‌افتادن تک‌تک آن‌ها را نمی‌توان گفت.')
      out.next = ['پیشرفت مهندسی چقدر است؟']; break
    }
    case 'tests': {
      const t = [...R('sections'), ...R('packs')]; if (!t.length) return none('مقطع آزمون فشاری')
      const ok = t.filter((r) => r.stage === 'accepted').length, bad = t.filter((r) => r.failed), by = count(t, 'stage')
      out.lead = `از ${fa(t.length)} مقطع و بستهٔ آزمون فشار، ${fa(ok)} مورد پذیرفته شده${bad.length ? ` و ${fa(bad.length)} مورد رد شده` : ''} است.`
      out.lines = [{ text: [...by].map(([k, n]) => `${HT_STAGE_FA[k as 'planned'] ?? k} ${fa(n)}`).join('، ') }, ...[...bad, ...t.filter((r) => !r.failed && r.stage !== 'accepted')].slice(0, 7).map((r): Line => ({ text: `${s(r.code)}: ${r.failed ? 'رد شده' : HT_STAGE_FA[s(r.stage) as 'planned'] ?? s(r.stage)}`, sub: join(a.of(r.master_project_id), s(r.title), excerpt(s(r.failed ? r.failed_note : r.note), 120), r.planned_date ? `برنامه ${date(r.planned_date)}` : ''), tone: r.failed ? 'bad' : undefined, go: go('testing', r) }))]
      break
    }
    case 'locals': {
      const open = R('concerns').filter((r) => !['resolved', 'closed'].includes(s(r.status))), todo = R('talks').filter((r) => !r.next_done && s(r.next_action)).sort((x, y) => s(x.next_due || '9').localeCompare(s(y.next_due || '9'))); if (!R('concerns').length && !R('talks').length) return none('نگرانی یا گفت‌وگویی با ذی‌نفعان')
      const late = (r: Row, f: string) => !!r[f] && day(r[f]) < a.today
      out.lead = `${open.length ? `${fa(open.length)} نگرانی ذی‌نفعان هنوز باز است` : 'نگرانی بازی ثبت نیست'}${todo.length ? `؛ ${fa(todo.length)} پیگیری هم مانده${todo.some((r) => late(r, 'next_due')) ? ` که مهلت ${fa(todo.filter((r) => late(r, 'next_due')).length)} مورد گذشته` : ''} است` : ''}.`
      out.lines = [...open.slice(0, 6).map((r): Line => ({ text: s(r.title), sub: join(a.of(r.master_project_id), s(r.owner) ? `مسئول: ${s(r.owner)}` : 'بدون مسئول', r.due_date ? lateText(from(a.today, r.due_date)) : ''), tone: late(r, 'due_date') ? 'bad' : undefined, go: go('stakeholders', r) })),
        ...todo.slice(0, 5).map((r, i): Line => ({ ...(i ? {} : { head: 'پیگیری‌های مانده' }), text: s(r.next_action), sub: join(a.of(r.master_project_id), s(r.next_owner) ? `مسئول: ${s(r.next_owner)}` : '', r.next_due ? lateText(from(a.today, r.next_due)) : ''), tone: late(r, 'next_due') ? 'warn' : undefined, go: go('stakeholders', r) }))]
      break
    }
    case 'milestones': {
      const rows = R('milestones').sort((x, y) => day(x.contract_date).localeCompare(day(y.contract_date))), ends = R('contracts').filter((r) => r.contract_role === 'main_epc' && r.planned_completion_date); if (!rows.length && !ends.length) return none('نقطهٔ عطف یا تاریخ پایان پیمان')
      const next = rows.find((r) => day(r.contract_date) >= a.today)
      out.lead = next ? `نقطهٔ عطف بعدی «${s(next.title)}»${a.of(next.project_id) ? ` در ${quoted(a.of(next.project_id))}` : ''} با موعد پیمانی ${date(next.contract_date)} است، ${fa(-from(a.today, next.contract_date))} روز دیگر.` : ends.length === 1 ? `تاریخ پایان پیمان ${date(ends[0].planned_completion_date)} است.` : rows.length ? 'موعد پیمانی همهٔ نقاط عطف ثبت‌شده گذشته است.' : 'نقطهٔ عطفی ثبت نیست؛ تاریخ پایان پیمان‌ها در فهرست آمده است.'
      out.lines = [...rows.slice(0, 10).map((r): Line => ({ text: `${s(r.title)}: ${date(r.contract_date)}`, sub: join(a.of(r.project_id), lateText(from(a.today, r.contract_date)).replace('از مهلت گذشته', 'از موعد گذشته').replace('تا مهلت', 'مانده')), go: go('scheduling', r) })), ...ends.slice(0, 6).map((r): Line => ({ text: `پایان پیمان: ${date(r.planned_completion_date)}`, sub: join(a.of(r.master_project_id), excerpt(s(r.title), 90)), go: go('finance', r, 'contracts') }))]
      out.notes.push('این‌ها تاریخ‌های پیمان است؛ اینکه کار در آن روز تمام می‌شود یا نه از انحراف پیشرفت معلوم می‌شود.'); out.next = ['پیشرفت از برنامه چقدر عقب است؟']; break
    }
    case 'ncr': {
      const n = R('ncr').filter((r) => !['closed', 'void'].includes(s(r.status))), c = R('capa').filter((r) => !['closed', 'void'].includes(s(r.status))); if (!R('ncr').length && !R('capa').length) return none('عدم انطباقی')
      out.lead = `${fa(n.length)} عدم انطباق و ${fa(c.length)} اقدام اصلاحی باز است.`
      out.lines = [...n.slice(0, 6).map((r): Line => ({ text: `${s(r.code)}: ${excerpt(s(r.description), 140)}`, sub: join(a.of(r.project_id), r.due_date ? lateText(from(a.today, r.due_date)) : ''), tone: r.severity === 'high' ? 'bad' : undefined, go: go('weldqc', r) })), ...c.slice(0, 6).map((r): Line => ({ text: `${s(r.code)}: ${s(r.title)}`, sub: join(a.of(r.project_id), s(r.owner_name) ? `مسئول: ${s(r.owner_name)}` : '', excerpt(s(r.problem), 120)), go: go('weldqc', r, 'capa') }))]
      out.next = ['تعمیر جوش چند درصد است؟']; break
    }
  }
  out.lines = out.lines.map((l) => ({ ...l, text: isoIn(l.text) }))
  if (d.cut) out.notes.push(`${label} زیاد است و بخشی از آن شمرده شد؛ نام پروژه را بگویید تا کامل شمرده شود.`)
  return out
}
