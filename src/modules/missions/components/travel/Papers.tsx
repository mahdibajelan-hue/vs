import { LightCorner } from '../../../../components/common/DocMark'
import { faNum, shamsi, todayIso } from '../../lib/fa'
import { calculateFor, COUNT_LABEL, DIRECTION_LABEL, isTicketed, LODGING_LABEL, TRANSPORT_LABEL, ZERO, type Counts, type Leg, type Participant } from '../../lib/travel'
import type { FormDoc, FormSignature, SignSlot, TicketRequest, TravelData } from '../../repo/travelRepo'
import type { Mission } from '../../types'
import { faTime, shiftText } from './inputs'
import { claimAmounts, hasClaim, rial } from '../../lib/claim'
import { REASON_LABEL, requestTitle } from '../../lib/requests'
import { ticketShift } from '../../lib/travel'

const KEYS = Object.keys(ZERO) as (keyof Counts)[]
/** the items a traveller may have paid personally */
const PAID: (keyof Counts)[] = ['breakfast', 'lunch', 'dinner', 'lodging']
/** the employer's logo (the same file the execution forms use) */
const COMPANY_LOGO = `${import.meta.env.BASE_URL}form-logo-welding-original.png`
export const DOC_TITLE: Record<FormDoc, string> = { request: 'فرم درخواست مأموریت اداری', ticket: 'فرم درخواست تهیهٔ بلیت مأموریت اداری', claim: 'کلیم هزینه‌های مأموریت اداری' }

/** who signs which box, and what the screen lets the viewer do (nothing of this is printed) */
export interface SignControls { can: (slot: SignSlot) => boolean; mine: (s: FormSignature) => boolean; onSign: (slot: SignSlot) => void; onUnsign: (id: string) => void; busy?: boolean }
const SLOTS: { slot: SignSlot; label: Record<FormDoc, string> }[] = [
  { slot: 'requester', label: { request: 'متقاضی', ticket: '۱. متقاضی', claim: 'متقاضی مأموریت' } },
  { slot: 'manager', label: { request: 'مجری طرح (تأیید)', ticket: '۲. مجری طرح', claim: 'مجری طرح (مسئول تأیید)' } },
  { slot: 'support', label: { request: 'پشتیبانی', ticket: 'پشتیبانی', claim: 'پشتیبانی' } },
  { slot: 'admin_affairs', label: { request: 'امور اداری', ticket: '۳. امور اداری (ارسال برای پشتیبانی)', claim: 'امور اداری / مالی' } },
]
/** the ticket request is signed by three, in this order; support acts on it, it does not sign it */
export const TICKET_SLOTS: SignSlot[] = ['requester', 'manager', 'admin_affairs']
const DOC_SLOTS: Record<FormDoc, SignSlot[]> = { request: ['requester', 'manager'], ticket: TICKET_SLOTS, claim: ['requester', 'manager', 'admin_affairs'] }

const dash = (v: string | null | undefined) => (v && String(v).trim() ? faNum(String(v)) : '—')

export function Head({ title, m, docNo, mark }: { title: string; m: Mission; docNo: string; /** the light mark's record, once the form is final */ mark?: [table: string, id: string] }) {
  return (
    <header className="ms-a4-head">
      <div className="meta">
        <div>شمارهٔ مأموریت: <b>{faNum(m.code)}</b></div>
        <div>پروژه: <b>{m.projectName}</b></div>
      </div>
      <div className="title">
        <img src={COMPANY_LOGO} alt="شرکت مهندسی و توسعهٔ گاز ایران" />
        <h1>{title}</h1>
      </div>
      <div className="meta">
        <div>شمارهٔ فرم: <b>{docNo}</b></div>
        <div>تاریخ تهیه: <b>{shamsi(todayIso())}</b></div>
        {mark && <LightCorner table={mark[0]} id={mark[1]} />}
      </div>
    </header>
  )
}

export function KV({ items }: { items: [string, string][] }) {
  return <dl className="kv">{items.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
}

export function PeopleTable({ people }: { people: Participant[] }) {
  return (
    <table>
      <thead><tr><th className="ms-c">ردیف</th><th>نام و نام خانوادگی</th><th>نقش</th><th className="ms-c">کد پرسنلی</th><th className="ms-c">کد ملی</th><th className="ms-c">تاریخ تولد</th><th>سمت / واحد</th><th className="ms-c">تلفن</th></tr></thead>
      <tbody>
        {people.map((p, i) => (
          <tr key={p.id}>
            <td className="ms-c">{faNum(i + 1)}</td><td><b>{p.fullName || '—'}</b></td><td>{p.role === 'requester' ? 'متقاضی' : 'همراه'}</td>
            <td className="ms-c">{dash(p.personnelCode)}</td><td className="ms-c">{dash(p.nationalId)}</td><td className="ms-c">{p.birthDate ? shamsi(p.birthDate) : '—'}</td>
            <td>{[p.position, p.orgUnit].filter(Boolean).join(' / ') || '—'}</td><td className="ms-c" dir="ltr">{dash(p.phone)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function legMeans(l: Leg) {
  if (!l.transport) return '—'
  const v = l.vehicle
  return isTicketed(l.transport) ? TRANSPORT_LABEL[l.transport] : `${TRANSPORT_LABEL[l.transport]}${v.supplier ? ` — ${v.supplier}` : ''}${v.vehicleType ? `، ${v.vehicleType}` : ''}${v.plate ? `، پلاک ${v.plate}` : ''}${v.driver ? `، راننده: ${v.driver}` : ''}`
}

export function Signs({ doc, sigs, ctl, only }: { doc: FormDoc; sigs: FormSignature[]; ctl?: SignControls; /** fewer boxes than the form usually has */ only?: SignSlot[] }) {
  const slots = SLOTS.filter((s) => (only ?? DOC_SLOTS[doc]).includes(s.slot))
  return (
    <div className="signs" style={{ gridTemplateColumns: `repeat(${slots.length}, minmax(0, 1fr))` }}>
      {slots.map(({ slot, label }) => {
        const sg = sigs.find((x) => x.doc === doc && x.slot === slot)
        return (
          <div key={slot}>
            <b>{label[doc]}</b>
            {sg ? (
              <>
                <img className="sig" src={sg.image} alt={`امضای ${sg.name}`} />
                <span className="who">{sg.name}{sg.position ? ` — ${sg.position}` : ''}</span>
                <span className="who">{shamsi(sg.signedAt)} ساعت {new Date(sg.signedAt).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', hour12: false })}</span>
              </>
            ) : <span className="who">نام، تاریخ و امضا</span>}
            {ctl && (
              <span className="ms-no-print sign-ctl">
                {sg && (ctl.mine(sg)) && <button type="button" disabled={ctl.busy} onClick={() => ctl.onUnsign(sg.id)}>لغو امضا</button>}
                {ctl.can(slot) && <button type="button" className="is-primary" disabled={ctl.busy} onClick={() => ctl.onSign(slot)}>{sg ? 'امضای دوباره' : 'درج امضا'}</button>}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** «کلیم هزینه‌های مأموریت اداری»: mission details and the items the mission allowance is paid for */
export function CostItemsPaper({ m, t, ctl }: { m: Mission; t: TravelData; ctl?: SignControls }) {
  const sorted = [...t.participants].sort((a, b) => (a.role === 'requester' ? -1 : 1) - (b.role === 'requester' ? -1 : 1) || a.sort - b.sort)
  // a claim is paid to company staff only: people entered by hand are named once and left out of the money
  const people = sorted.filter(hasClaim)
  const manual = sorted.filter((p) => !hasClaim(p))
  const approved = m.status === 'claimed' || (t.allowances.length > 0 && t.allowances.every((a) => a.status === 'approved') && people.every((p) => t.allowances.some((a) => a.participantId === p.id)))
  const totals: Counts = { ...ZERO }
  const rows = people.map((p) => {
    const row = t.allowances.find((a) => a.participantId === p.id)
    const c = calculateFor(t.legs, t.tickets, p.id, t.rules)
    const computed = row?.computed ?? ('error' in c ? null : c.counts)
    const personal = row?.final ?? computed
    if (personal) for (const k of KEYS) totals[k] += personal[k]
    return { p, row, computed, personal, span: 'error' in c ? null : c }
  })
  // the money: an approved claim keeps what it was approved with; until then it follows the current rates
  const money = rows.map(({ p, row, personal }) => ({
    p, a: row?.status === 'approved' && row.amounts ? row.amounts : claimAmounts({ counts: personal ?? ZERO, lodgingType: row?.lodgingType ?? null, legs: t.legs, tickets: t.tickets, participantId: p.id, startDate: m.startDate, years: t.rates, invoice: row?.lodgingInvoice, homeTown: row?.homeTown, homeKm: row?.homeKm }),
  }))
  const stage = m.status === 'ready_for_claim' ? (m.claimStage === 'calc' ? 'requester' : m.claimStage ?? 'requester') : null
  const STATE: Record<string, string> = { requester: 'منتظر ثبت اقلام شخصی و امضای متقاضی', manager: 'منتظر تأیید مجری طرح', admin_affairs: 'منتظر ثبت و امضای امور اداری' }
  return (
    <article className="ms-a4" aria-label="کلیم هزینه‌های مأموریت اداری">
      <Head title={DOC_TITLE.claim} m={m} docNo={`${m.code}-HZ`} mark={m.status === 'claimed' ? ['ms_claim', m.id] : undefined} />
      <p className="note" style={{ textAlign: 'center', margin: '-4px 0 6px' }}>
        وضعیت: <span className="stamp" style={{ color: approved ? '#047857' : '#b45309' }}>{approved ? 'تأییدشده و ثبت‌شده توسط امور اداری' : stage ? STATE[stage] : 'پیش‌نویس — هنوز تأیید نشده'}</span>
      </p>

      <section className="ms-a4-sec">
        <h2>۱. مشخصات مأموریت</h2>
        <KV items={[
          ['متقاضی', m.requesterName], ['پروژه', m.projectName], ['محل بازدید', m.destination || '—'],
          ['مجری طرح (تأییدکننده)', m.approverName || '—'], ['تاریخ تأیید درخواست', m.approvedAt ? shamsi(m.approvedAt) : '—'], ['مشمول کلیم', `${faNum(people.length)} نفر`],
        ]} />
      </section>

      <section className="ms-a4-sec">
        <h2>۲. مشخصات مسافران مشمول کلیم</h2>
        <PeopleTable people={people} />
        {m.reportWaivedAt && <p className="note" style={{ marginTop: 3 }}><b>بدون گزارش مأموریت:</b> هزینه‌ها با تأیید {m.reportWaivedByName || 'مجری طرح / امور اداری'} در {shamsi(m.reportWaivedAt)} و بدون ثبت گزارش محاسبه شد{m.reportWaivedReason ? ` — دلیل: ${m.reportWaivedReason}` : ''}.</p>}
        {manual.length > 0 && <p className="note" style={{ marginTop: 3 }}>{manual.map((p) => p.fullName).join('، ')}: ثبت دستی، کارمند طرح نیست؛ هزینهٔ مأموریت تعلق نمی‌گیرد.</p>}
      </section>

      <section className="ms-a4-sec">
        <h2>۳. مسیر و زمان‌بندی</h2>
        <table>
          <thead><tr><th>مسیر</th><th>مبدأ ← مقصد</th><th>وسیلهٔ نقلیه</th><th className="ms-c">زمان پیشنهادی</th><th className="ms-c">زمان قطعی (بلیت متقاضی)</th></tr></thead>
          <tbody>
            {t.legs.map((l) => {
              const req = people.find((p) => p.role === 'requester')
              const tk = req ? t.tickets.find((x) => x.legId === l.id && x.participantId === req.id) : undefined
              return (
                <tr key={l.id}>
                  <td>{DIRECTION_LABEL[l.direction]}</td><td>{l.origin || '—'} ← {l.destination || '—'}</td><td>{legMeans(l)}</td>
                  <td className="ms-c">{shamsi(l.proposedDate)} {faTime(l.proposedTime)}</td>
                  <td className="ms-c">{tk?.departDate ? `${shamsi(tk.departDate)} ${faTime(tk.departTime)}` : '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>

      <section className="ms-a4-sec">
        <h2>۴. اقلام مشمول هزینه</h2>
        <table>
          <thead>
            <tr><th rowSpan={2}>نام</th><th rowSpan={2} className="ms-c">شروع ← پایان</th><th rowSpan={2} className="ms-c">روز</th>{PAID.map((k) => <th key={k} colSpan={2} className="ms-c">{COUNT_LABEL[k]}</th>)}<th rowSpan={2}>نوع اسکان</th></tr>
            <tr>{PAID.map((k) => [<th key={`${k}c`} className="ms-c">محاسبه</th>, <th key={`${k}f`} className="ms-c">شخصی</th>])}</tr>
          </thead>
          <tbody>
            {rows.map(({ p, row, computed, personal, span }) => (
              <tr key={p.id}>
                <td><b>{p.fullName}</b></td>
                <td className="ms-c" style={{ fontSize: 9.5 }}>{span ? <>{shamsi(span.start.date)} {faTime(span.start.time)}<br />{shamsi(span.end.date)} {faTime(span.end.time)}</> : '—'}</td>
                <td className="ms-c">{computed ? faNum(computed.days) : '—'}</td>
                {PAID.map((k) => [
                  <td key={`${k}c`} className="ms-c">{computed ? faNum(computed[k]) : '—'}</td>,
                  <td key={`${k}f`} className="ms-c" style={{ fontWeight: 800 }}>{personal ? faNum(personal[k]) : '—'}</td>,
                ])}
                <td>{LODGING_LABEL[row?.lodgingType ?? 'hotel']}</td>
              </tr>
            ))}
            <tr><td colSpan={3}><b>جمع</b></td>{PAID.map((k) => [<td key={`${k}c`} />, <td key={`${k}f`} className="ms-c" style={{ fontWeight: 900 }}>{faNum(totals[k])}</td>])}<td /></tr>
          </tbody>
        </table>
        {rows.some((r) => r.row?.reason) && (
          <div className="note" style={{ marginTop: 4 }}>
            <b>توضیح متقاضی:</b> {rows.filter((r) => r.row?.reason).map((r) => `${r.p.fullName}: ${r.row!.reason}`).join('؛ ')}
          </div>
        )}
        <p className="note" style={{ marginTop: 3 }}>«محاسبه» شمار سیستم است و «شخصی» آنچه مسافر خودش پرداخت کرده (ثبت متقاضی، تأیید مجری طرح)؛ فقط اقلام شخصی پرداخت می‌شود.</p>
        <p className="note ms-no-print" style={{ marginTop: 4 }}>
          قواعد محاسبه: روز = {t.rules.dayMode === 'calendar' ? 'تعداد روزهای تقویمی از شروع تا پایان مأموریت (روز اول و آخر هر دو حساب می‌شوند)' : `مدت مأموریت ÷ ۲۴ ساعت ${t.rules.dayMode === 'half' ? '(به نیم‌روز)' : '(رو به بالا)'}`}؛ صبحانه {faNum(t.rules.breakfast.from)}–{faNum(t.rules.breakfast.to)}، ناهار {faNum(t.rules.lunch.from)}–{faNum(t.rules.lunch.to)}، شام {faNum(t.rules.dinner.from)}–{faNum(t.rules.dinner.to)} در هر روزی که بازهٔ وعده با مأموریت هم‌پوشانی دارد؛ عامل اسکان برای هر بار عبور از ساعت {faNum(t.rules.lodgingCheck)} بامداد. پایان مأموریت: {t.rules.endBasis === 'arrival' ? 'زمان رسیدن برگشت' : 'زمان حرکت برگشت'}.
        </p>
      </section>

      <section className="ms-a4-sec">
        <h2>۵. مبالغ (ریال)</h2>
        <table>
          <thead><tr><th>نام</th><th className="ms-c">صبحانه</th><th className="ms-c">ناهار</th><th className="ms-c">شام</th><th className="ms-c">اسکان</th><th className="ms-c">ایاب‌وذهاب درون‌شهری</th><th className="ms-c">بلیت</th><th className="ms-c">جمع</th></tr></thead>
          <tbody>
            {money.map(({ p, a }) => (
              <tr key={p.id}><td><b>{p.fullName}</b></td>{[a.breakfast, a.lunch, a.dinner, a.lodging, a.transfer, a.tickets].map((v, i) => <td key={i} className="ms-c">{rial(v)}</td>)}<td className="ms-c" style={{ fontWeight: 900 }}>{rial(a.total)}</td></tr>
            ))}
            <tr><td><b>جمع کل</b></td>{(['breakfast', 'lunch', 'dinner', 'lodging', 'transfer', 'tickets'] as const).map((k) => <td key={k} className="ms-c" style={{ fontWeight: 800 }}>{rial(money.reduce((s, x) => s + x.a[k], 0))}</td>)}<td className="ms-c" style={{ fontWeight: 900 }}>{rial(money.reduce((s, x) => s + x.a.total, 0))}</td></tr>
          </tbody>
        </table>
        {money.some((x) => x.a.missing.length) && <p className="note" style={{ marginTop: 4, color: '#b45309' }}>{[...new Set(money.flatMap((x) => x.a.missing))].join(' ')}</p>}
        {money.some((x) => x.a.transfers?.length) && (
          <div className="ms-no-print">
            <h3 style={{ fontSize: 11.5, fontWeight: 800, margin: '8px 0 4px' }}>ریز ایاب‌وذهاب درون‌شهری</h3>
            <table>
              <thead><tr><th>نام</th><th>مسیر</th><th>شرح جابه‌جایی</th><th>شهر</th><th className="ms-c">مبلغ (ریال)</th></tr></thead>
              <tbody>
                {money.flatMap(({ p, a }) => (a.transfers ?? []).map((x, i) => (
                  <tr key={`${p.id}${i}`}><td>{i === 0 ? <b>{p.fullName}</b> : ''}</td><td>{DIRECTION_LABEL[x.direction]}</td><td>{x.label.replace(/\s*\([^)]*\)$/, '')}</td><td>{x.city || '—'}</td><td className="ms-c">{rial(x.amount)}</td></tr>
                )))}
                <tr><td colSpan={4}><b>جمع ایاب‌وذهاب درون‌شهری</b></td><td className="ms-c" style={{ fontWeight: 900 }}>{rial(money.reduce((s, x) => s + x.a.transfer, 0))}</td></tr>
              </tbody>
            </table>
          </div>
        )}
        <p className="note ms-no-print" style={{ marginTop: 4 }}>نرخ‌های سال {faNum(money[0]?.a.year ?? '—')} از «تنظیمات»؛ اسکان به نرخ شهر مأموریت ({money[0]?.a.lodgingCity || '—'}) و نوع اسکان؛ ایاب‌وذهاب درون‌شهری برای هر سفر هوایی/ریلی/اتوبوس: منزل ↔ فرودگاه/ایستگاه در شهر محل سکونت و فرودگاه/ایستگاه ↔ محل مأموریت در شهر مأموریت، هر کدام به نرخ خودش. {approved ? 'مبالغ همان است که هنگام تأیید ذخیره شد.' : ''}</p>
      </section>

      <Signs doc="claim" sigs={t.signatures.filter((s) => s.doc === 'claim')} ctl={ctl} />
    </article>
  )
}

const REQUEST_STAMP: Record<TicketRequest['status'], [string, string]> = {
  awaiting_signatures: ['در انتظار امضا (متقاضی، مجری طرح، امور اداری)', '#1d4ed8'],
  sent: ['ارسال‌شده برای پشتیبانی', '#b45309'],
  issued: ['بلیت / خودرو تهیه و ثبت شد', '#047857'],
  cancelled: ['لغوشده', '#6b7280'],
}

/**
 * «فرم درخواست تهیه بلیت مأموریت اداری» — one per ticket request (the trip after approval; a later return has its
 * own form and signatures). Without a request (missions from before the staged workflow) it covers every leg.
 */
export function TicketRequestPaper({ m, t, ctl, req }: { m: Mission; t: TravelData; ctl?: SignControls; req?: TicketRequest | null }) {
  const people = [...t.participants].sort((a, b) => (a.role === 'requester' ? -1 : 1) - (b.role === 'requester' ? -1 : 1) || a.sort - b.sort)
  if (req && req.kind !== 'book') return <TripChangePaper m={m} t={t} ctl={ctl} req={req} people={people} />
  const legs = req ? t.legs.filter((l) => req.directions.includes(l.direction)) : t.legs
  const sigs = t.signatures.filter((s) => s.doc === 'ticket' && (req ? s.requestId === req.id : !s.requestId))
  const issued = req ? req.status === 'issued' : t.tickets.length > 0
  const [stamp, color] = req ? REQUEST_STAMP[req.status] : issued ? ['بلیت‌ها ثبت شده‌اند', '#047857'] : ['درخواست تهیهٔ بلیت', '#1d4ed8']
  const onlyBack = !!req && req.directions.length === 1 && req.directions[0] === 'back'
  return (
    <article className="ms-a4" aria-label="فرم درخواست تهیه بلیت مأموریت اداری">
      <Head title={onlyBack ? `${DOC_TITLE.ticket} (برگشت)` : DOC_TITLE.ticket} m={m} docNo={req ? `${m.code}-BL-${faNum(req.seq)}` : `${m.code}-BL`} mark={req && ['sent', 'issued'].includes(req.status) ? ['ms_ticket', req.id] : undefined} />
      <p className="note" style={{ textAlign: 'center', margin: '-4px 0 6px' }}>
        وضعیت: <span className="stamp" style={{ color }}>{stamp}</span>
      </p>

      <section className="ms-a4-sec">
        <h2>۱. مشخصات درخواست</h2>
        <KV items={[
          ['متقاضی', m.requesterName], ['پروژه', m.projectName], ['محل بازدید', m.destination || '—'],
          ['مجری طرح', m.approverName || '—'], ['تاریخ تأیید', m.approvedAt ? shamsi(m.approvedAt) : 'هنوز تأیید نشده'], ['توضیح', req?.note || m.ticketNote || '—'],
        ]} />
      </section>

      <section className="ms-a4-sec">
        <h2>۲. مسافران</h2>
        <PeopleTable people={people} />
      </section>

      <section className="ms-a4-sec">
        <h2>۳. مسیرها و زمان پیشنهادی</h2>
        <table>
          <thead><tr><th>مسیر</th><th>مبدأ ← مقصد</th><th>وسیلهٔ نقلیه</th><th className="ms-c">تاریخ پیشنهادی</th><th className="ms-c">ساعت پیشنهادی</th><th>توضیح</th></tr></thead>
          <tbody>
            {legs.map((l) => (
              <tr key={l.id}><td>{DIRECTION_LABEL[l.direction]}</td><td>{l.origin || '—'} ← {l.destination || '—'}</td><td>{legMeans(l)}</td><td className="ms-c">{shamsi(l.proposedDate)}</td><td className="ms-c">{faTime(l.proposedTime)}</td><td>{l.note || '—'}</td></tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* the booked tickets appear on the form once support has issued them */}
      {issued && <section className="ms-a4-sec">
        <h2>۴. بلیت‌ها و خودروی تهیه‌شده</h2>
        <table>
          <thead><tr><th>مسیر</th><th>مسافر</th><th>شرکت / شمارهٔ بلیت</th><th className="ms-c">حرکت قطعی</th><th className="ms-c">رسیدن</th><th className="ms-c">صندلی</th><th className="ms-c">مبلغ (ریال)</th><th>اختلاف با پیشنهاد</th></tr></thead>
          <tbody>
            {legs.filter((l) => isTicketed(l.transport)).flatMap((l) => people.map((p) => {
              const tk = t.tickets.find((x) => x.legId === l.id && x.participantId === p.id)
              const s = ticketShift(l, tk)
              return (
                <tr key={`${l.id}${p.id}`} style={{ height: 24 }}>
                  <td>{DIRECTION_LABEL[l.direction]}</td><td>{p.fullName}</td><td>{tk ? [tk.carrier, tk.ticketNo].filter(Boolean).join(' · ') || '—' : ''}</td>
                  <td className="ms-c">{tk?.departDate ? `${shamsi(tk.departDate)} ${faTime(tk.departTime)}` : ''}</td>
                  <td className="ms-c">{tk?.arriveDate ? `${shamsi(tk.arriveDate)} ${faTime(tk.arriveTime)}` : ''}</td>
                  <td className="ms-c">{tk ? dash(tk.seat) : ''}</td><td className="ms-c">{tk?.price != null ? faNum(tk.price.toLocaleString('en-US')) : ''}</td>
                  <td style={{ fontSize: 9.5 }}>{s == null ? '' : shiftText(s)}</td>
                </tr>
              )
            }))}
            {!legs.some((l) => isTicketed(l.transport)) && <tr><td colSpan={8} style={{ textAlign: 'center' }}>در این درخواست مسیری با هواپیما، قطار یا اتوبوس نیست؛ خودرو در بند ۳ آمده است.</td></tr>}
          </tbody>
        </table>
      </section>}

      <Signs doc="ticket" sigs={sigs} ctl={ctl} />
    </article>
  )
}

const CHANGE_TITLE = { cancel: 'فرم درخواست لغو بلیت مأموریت اداری', change: 'فرم درخواست تغییر سفر مأموریت اداری', extend: 'فرم درخواست تمدید مأموریت اداری' }
const CHANGE_DONE = { cancel: 'بلیت باطل و تسویه شد', change: 'بلیت / خودروی تازه تهیه و ثبت شد', extend: 'تمدید انجام شد' }
const riyal = (n: number | null) => (n == null ? '' : faNum(n.toLocaleString('en-US')))

/** «لغو بلیت، تغییر سفر، تمدید مأموریت»: what was booked, what is asked for, the reason, and the money once support has settled it */
function TripChangePaper({ m, t, ctl, req, people }: { m: Mission; t: TravelData; ctl?: SignControls; req: TicketRequest; people: Participant[] }) {
  const kind = req.kind as 'cancel' | 'change' | 'extend'
  const sigs = t.signatures.filter((s) => s.doc === 'ticket' && s.requestId === req.id)
  const [stamp, color] = req.status === 'issued' ? [CHANGE_DONE[kind], '#047857'] : req.status === 'awaiting_signatures' && !req.service ? ['در انتظار امضا (متقاضی، مجری طرح)', '#1d4ed8'] : REQUEST_STAMP[req.status]
  const dirs = (['out', 'back'] as const).filter((d) => req.oldLegs[d])
  const time = (l?: { date: string | null; time: string | null }) => (l?.date ? `${shamsi(l.date)}${l.time ? ` ساعت ${faTime(l.time)}` : ''}` : '—')
  const means = (l?: { transport: keyof typeof TRANSPORT_LABEL | null }) => (l?.transport ? TRANSPORT_LABEL[l.transport] : '—')
  const settled = req.tickets.some((k) => k.penalty != null || k.refund != null)
  const sum = (f: (k: TicketRequest['tickets'][number]) => number | null) => riyal(req.tickets.reduce((n, k) => n + (f(k) ?? 0), 0))
  let n = 2
  return (
    <article className="ms-a4" aria-label={CHANGE_TITLE[kind]}>
      <Head title={CHANGE_TITLE[kind]} m={m} docNo={`${m.code}-${{ cancel: 'LG', change: 'TG', extend: 'TM' }[kind]}-${faNum(req.seq)}`} mark={['sent', 'issued'].includes(req.status) ? ['ms_ticket', req.id] : undefined} />
      <p className="note" style={{ textAlign: 'center', margin: '-4px 0 6px' }}>وضعیت: <span className="stamp" style={{ color }}>{stamp}</span></p>

      <section className="ms-a4-sec">
        <h2>۱. موضوع درخواست</h2>
        <KV items={[
          ['موضوع', requestTitle(req)], ['دلیل', req.reason ? REASON_LABEL[req.reason] : '—'], ['تاریخ درخواست', shamsi(req.createdAt)],
          ['متقاضی', m.requesterName], ['پروژه', m.projectName], ['محل بازدید', m.destination || '—'],
          ...(kind === 'extend' ? [['پایان پیشین', shamsi(req.oldEnd)], ['پایان تازه', shamsi(req.newEnd)]] as [string, string][] : []),
        ]} />
        <p style={{ margin: '6px 0 0' }}><b>توضیح متقاضی:</b> {req.note || '—'}</p>
        {req.status === 'cancelled' && req.closeNote && <p style={{ margin: '4px 0 0' }}><b>دلیل بسته‌شدن:</b> {req.closeNote}</p>}
      </section>

      <section className="ms-a4-sec">
        <h2>۲. مسافران</h2>
        <PeopleTable people={people} />
      </section>

      {dirs.length > 0 && (kind !== 'extend' || req.service) && <section className="ms-a4-sec">
        <h2>{faNum(++n)}. مسیر</h2>
        <table>
          <thead><tr><th>مسیر</th><th>مبدأ ← مقصد</th><th>زمان و وسیلهٔ پیشین</th><th>{kind === 'cancel' ? 'درخواست' : 'زمان و وسیلهٔ درخواستی'}</th></tr></thead>
          <tbody>
            {dirs.map((d) => {
              const l = t.legs.find((x) => x.direction === d)
              return <tr key={d}><td>{DIRECTION_LABEL[d]}</td><td>{l?.origin || '—'} ← {l?.destination || '—'}</td><td>{means(req.oldLegs[d])} — {time(req.oldLegs[d])}</td><td><b>{kind === 'cancel' ? 'لغو و استرداد' : `${means(req.newLegs[d])} — ${time(req.newLegs[d])}`}</b></td></tr>
            })}
          </tbody>
        </table>
      </section>}

      {req.tickets.length > 0 && <section className="ms-a4-sec">
        <h2>{faNum(++n)}. بلیت‌های پس‌داده‌شده</h2>
        <table>
          <thead><tr><th>مسیر</th><th>مسافر</th><th>شرکت / شمارهٔ بلیت</th><th className="ms-c">حرکت</th><th className="ms-c">مبلغ (ریال)</th><th className="ms-c">جریمه (ریال)</th><th className="ms-c">برگشتی (ریال)</th></tr></thead>
          <tbody>
            {req.tickets.map((k) => (
              <tr key={k.id} style={{ height: 24 }}><td>{DIRECTION_LABEL[k.direction]}</td><td>{k.name}</td><td>{[k.carrier, k.ticketNo && faNum(k.ticketNo)].filter(Boolean).join(' · ') || '—'}</td><td className="ms-c">{k.date ? `${shamsi(k.date)} ${faTime(k.time)}` : ''}</td><td className="ms-c">{riyal(k.price)}</td><td className="ms-c">{riyal(k.penalty)}</td><td className="ms-c">{riyal(k.refund)}</td></tr>
            ))}
            {settled && req.tickets.length > 1 && <tr><td colSpan={4}><b>جمع</b></td><td className="ms-c"><b>{sum((k) => k.price)}</b></td><td className="ms-c"><b>{sum((k) => k.penalty)}</b></td><td className="ms-c"><b>{sum((k) => k.refund)}</b></td></tr>}
          </tbody>
        </table>
        {req.issueNote && <p style={{ margin: '4px 0 0' }}><b>توضیح پشتیبانی:</b> {req.issueNote}</p>}
      </section>}

      <Signs doc="ticket" sigs={sigs} ctl={ctl} only={req.service ? undefined : ['requester', 'manager']} />
    </article>
  )
}
