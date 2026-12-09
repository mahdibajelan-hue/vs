import { faNum, shamsi, todayIso } from '../../lib/fa'
import { calculateFor, COUNT_LABEL, DIRECTION_LABEL, isOverridden, isTicketed, LODGING_LABEL, TRANSPORT_LABEL, ZERO, type Counts, type Leg, type Participant } from '../../lib/travel'
import type { FormDoc, FormSignature, SignSlot, TravelData } from '../../repo/travelRepo'
import type { Mission } from '../../types'
import { faTime, shiftText } from './inputs'
import { ticketShift } from '../../lib/travel'

const KEYS = Object.keys(ZERO) as (keyof Counts)[]
/** the employer's logo (the same file the execution forms use) */
const COMPANY_LOGO = `${import.meta.env.BASE_URL}form-logo-welding-original.png`
export const DOC_TITLE: Record<FormDoc, string> = { ticket: 'فرم درخواست تهیهٔ بلیت مأموریت اداری', claim: 'کلیم مأموریت اداری' }

/** who signs which box, and what the screen lets the viewer do (nothing of this is printed) */
export interface SignControls { can: (slot: SignSlot) => boolean; mine: (s: FormSignature) => boolean; onSign: (slot: SignSlot) => void; onUnsign: (id: string) => void; busy?: boolean }
const SLOTS: { slot: SignSlot; label: Record<FormDoc, string> }[] = [
  { slot: 'requester', label: { ticket: 'متقاضی', claim: 'متقاضی مأموریت' } },
  { slot: 'manager', label: { ticket: 'مجری طرح', claim: 'مجری طرح (مسئول تأیید)' } },
  { slot: 'support', label: { ticket: 'پشتیبانی (تهیهٔ بلیت)', claim: 'پشتیبانی' } },
  { slot: 'admin_affairs', label: { ticket: 'امور اداری', claim: 'امور اداری / مالی' } },
]

const dash = (v: string | null | undefined) => (v && String(v).trim() ? faNum(String(v)) : '—')

function Head({ title, m, docNo }: { title: string; m: Mission; docNo: string }) {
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
      </div>
    </header>
  )
}

function KV({ items }: { items: [string, string][] }) {
  return <dl className="kv">{items.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
}

function PeopleTable({ people }: { people: Participant[] }) {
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

function legMeans(l: Leg) {
  if (!l.transport) return '—'
  const v = l.vehicle
  return isTicketed(l.transport) ? TRANSPORT_LABEL[l.transport] : `${TRANSPORT_LABEL[l.transport]}${v.supplier ? ` — ${v.supplier}` : ''}${v.vehicleType ? `، ${v.vehicleType}` : ''}${v.plate ? `، پلاک ${v.plate}` : ''}${v.driver ? `، راننده: ${v.driver}` : ''}`
}

function Signs({ doc, sigs, ctl }: { doc: FormDoc; sigs: FormSignature[]; ctl?: SignControls }) {
  return (
    <div className="signs">
      {SLOTS.map(({ slot, label }) => {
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

/** «کلیم مأموریت اداری»: mission details and the items the mission allowance is paid for */
export function CostItemsPaper({ m, t, ctl }: { m: Mission; t: TravelData; ctl?: SignControls }) {
  const people = [...t.participants].sort((a, b) => (a.role === 'requester' ? -1 : 1) - (b.role === 'requester' ? -1 : 1) || a.sort - b.sort)
  const approved = t.allowances.length > 0 && t.allowances.every((a) => a.status === 'approved') && people.every((p) => t.allowances.some((a) => a.participantId === p.id))
  const totals: Counts = { ...ZERO }
  const rows = people.map((p) => {
    const row = t.allowances.find((a) => a.participantId === p.id)
    const c = calculateFor(t.legs, t.tickets, p.id, t.rules)
    const computed = row?.computed ?? ('error' in c ? null : c.counts)
    const final = row?.final ?? computed
    if (final) for (const k of KEYS) totals[k] += final[k]
    return { p, row, computed, final, span: 'error' in c ? null : c }
  })
  return (
    <article className="ms-a4" aria-label="کلیم مأموریت اداری">
      <Head title={DOC_TITLE.claim} m={m} docNo={`${m.code}-HZ`} />
      <p className="note" style={{ textAlign: 'center', margin: '-4px 0 6px' }}>
        وضعیت: <span className="stamp" style={{ color: approved ? '#047857' : '#b45309' }}>{approved ? 'تأییدشده توسط امور اداری' : 'پیش‌نویس — هنوز تأیید نشده'}</span>
      </p>

      <section className="ms-a4-sec">
        <h2>۱. مشخصات مأموریت</h2>
        <KV items={[
          ['متقاضی', m.requesterName], ['پروژه', m.projectName], ['محل بازدید', m.destination || '—'],
          ['مجری طرح (تأییدکننده)', m.approverName || '—'], ['تاریخ تأیید درخواست', m.approvedAt ? shamsi(m.approvedAt) : '—'], ['تعداد مسافران', faNum(people.length)],
        ]} />
      </section>

      <section className="ms-a4-sec">
        <h2>۲. مشخصات مسافران</h2>
        <PeopleTable people={people} />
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
            <tr><th rowSpan={2}>نام</th><th rowSpan={2} className="ms-c">شروع ← پایان</th>{KEYS.map((k) => <th key={k} colSpan={2} className="ms-c">{COUNT_LABEL[k]}</th>)}<th rowSpan={2}>اسکان</th></tr>
            <tr>{KEYS.map((k) => [<th key={`${k}c`} className="ms-c">محاسبه</th>, <th key={`${k}f`} className="ms-c">نهایی</th>])}</tr>
          </thead>
          <tbody>
            {rows.map(({ p, row, computed, final, span }) => (
              <tr key={p.id}>
                <td><b>{p.fullName}</b></td>
                <td className="ms-c" style={{ fontSize: 9.5 }}>{span ? <>{shamsi(span.start.date)} {faTime(span.start.time)}<br />{shamsi(span.end.date)} {faTime(span.end.time)}</> : '—'}</td>
                {KEYS.map((k) => [
                  <td key={`${k}c`} className="ms-c">{computed ? faNum(computed[k]) : '—'}</td>,
                  <td key={`${k}f`} className="ms-c" style={{ fontWeight: 800 }}>{row ? faNum(row.final[k]) : final ? faNum(final[k]) : '—'}</td>,
                ])}
                <td>{row?.lodgingType ? LODGING_LABEL[row.lodgingType] : '—'}</td>
              </tr>
            ))}
            <tr><td colSpan={2}><b>جمع</b></td>{KEYS.map((k) => [<td key={`${k}c`} />, <td key={`${k}f`} className="ms-c" style={{ fontWeight: 900 }}>{faNum(totals[k])}</td>])}<td /></tr>
          </tbody>
        </table>
        {rows.some((r) => r.row && isOverridden(r.row.computed, r.row.final)) && (
          <div className="note" style={{ marginTop: 4 }}>
            <b>اصلاحات دستی:</b> {rows.filter((r) => r.row && isOverridden(r.row.computed, r.row.final)).map((r) => `${r.p.fullName}: ${r.row!.reason}`).join('؛ ')}
          </div>
        )}
        <p className="note" style={{ marginTop: 4 }}>
          قواعد محاسبه: روز = مدت مأموریت ÷ ۲۴ ساعت {t.rules.dayMode === 'half' ? '(به نیم‌روز)' : '(رو به بالا)'}؛ صبحانه {faNum(t.rules.breakfast.from)}–{faNum(t.rules.breakfast.to)}، ناهار {faNum(t.rules.lunch.from)}–{faNum(t.rules.lunch.to)}، شام {faNum(t.rules.dinner.from)}–{faNum(t.rules.dinner.to)} در هر روزی که بازهٔ وعده با مأموریت هم‌پوشانی دارد؛ عامل اسکان برای هر بار عبور از ساعت {faNum(t.rules.lodgingCheck)} بامداد. پایان مأموریت: {t.rules.endBasis === 'arrival' ? 'زمان رسیدن برگشت' : 'زمان حرکت برگشت'}.
        </p>
      </section>

      <Signs doc="claim" sigs={t.signatures} ctl={ctl} />
    </article>
  )
}

/** «فرم درخواست تهیه بلیت مأموریت اداری» — printable before the tickets exist (request) and after (with the tickets). */
export function TicketRequestPaper({ m, t, ctl }: { m: Mission; t: TravelData; ctl?: SignControls }) {
  const people = [...t.participants].sort((a, b) => (a.role === 'requester' ? -1 : 1) - (b.role === 'requester' ? -1 : 1) || a.sort - b.sort)
  const issued = t.tickets.length > 0
  return (
    <article className="ms-a4" aria-label="فرم درخواست تهیه بلیت مأموریت اداری">
      <Head title={DOC_TITLE.ticket} m={m} docNo={`${m.code}-BL`} />
      <p className="note" style={{ textAlign: 'center', margin: '-4px 0 6px' }}>
        وضعیت: <span className="stamp" style={{ color: issued ? '#047857' : '#1d4ed8' }}>{issued ? 'بلیت‌ها ثبت شده‌اند' : 'درخواست تهیهٔ بلیت'}</span>
      </p>

      <section className="ms-a4-sec">
        <h2>۱. مشخصات درخواست</h2>
        <KV items={[
          ['متقاضی', m.requesterName], ['پروژه', m.projectName], ['محل بازدید', m.destination || '—'],
          ['مجری طرح', m.approverName || '—'], ['تاریخ تأیید', m.approvedAt ? shamsi(m.approvedAt) : 'هنوز تأیید نشده'], ['توضیح متقاضی', m.ticketNote || '—'],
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
            {t.legs.map((l) => (
              <tr key={l.id}><td>{DIRECTION_LABEL[l.direction]}</td><td>{l.origin || '—'} ← {l.destination || '—'}</td><td>{legMeans(l)}</td><td className="ms-c">{shamsi(l.proposedDate)}</td><td className="ms-c">{faTime(l.proposedTime)}</td><td>{l.note || '—'}</td></tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="ms-a4-sec">
        <h2>۴. بلیت‌های تهیه‌شده {issued ? '' : '(توسط پشتیبانی تکمیل می‌شود)'}</h2>
        <table>
          <thead><tr><th>مسیر</th><th>مسافر</th><th>شرکت / شمارهٔ بلیت</th><th className="ms-c">حرکت قطعی</th><th className="ms-c">رسیدن</th><th className="ms-c">صندلی</th><th className="ms-c">مبلغ (ریال)</th><th>اختلاف با پیشنهاد</th></tr></thead>
          <tbody>
            {t.legs.filter((l) => isTicketed(l.transport)).flatMap((l) => people.map((p) => {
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
            {!t.legs.some((l) => isTicketed(l.transport)) && <tr><td colSpan={8} style={{ textAlign: 'center' }}>هیچ مسیری با هواپیما، قطار یا اتوبوس انجام نمی‌شود.</td></tr>}
          </tbody>
        </table>
      </section>

      <Signs doc="ticket" sigs={t.signatures} ctl={ctl} />
    </article>
  )
}
