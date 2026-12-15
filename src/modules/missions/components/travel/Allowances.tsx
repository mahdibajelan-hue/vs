import { useEffect, useState } from 'react'
import { BadgeCheck, ChevronDown, FileText, Info, Loader2, Paperclip, TriangleAlert } from 'lucide-react'
import { faNum, shamsi } from '../../lib/fa'
import { calculateFor, COUNT_LABEL, LODGING_GROUPS, LODGING_LABEL, ZERO, type AllowanceRules, type Counts, type Leg, type LodgingType, type Participant, type Ticket } from '../../lib/travel'
import { claimDocUrl, saveAllowance, uploadClaimDoc, type Allowance } from '../../repo/travelRepo'
import { claimAmounts, hasClaim, jalaliYear, rial, type RateYear } from '../../lib/claim'
import { useTravelStore } from '../../store/useTravelStore'
import { Pill } from '../ui'
import { faTime } from './inputs'

/** the items a traveller may have paid personally; the mission days are counted, never entered */
const PAID: (keyof Counts)[] = ['breakfast', 'lunch', 'dinner', 'lodging']
const same = (a: Counts, b: Counts) => PAID.every((k) => a[k] === b[k]) && a.days === b.days

/**
 * «کلیم هزینه‌های مأموریت اداری», the items per traveller. The system counts the meals and lodgings of the mission
 * (محاسبه); the applicant enters how many of them each traveller paid personally (شخصی) — what the company
 * provided is not paid — and the lodging type. Every change is saved at once with its amounts. Only company staff
 * (travellers with an account) have a claim; people entered by hand are listed apart and left out.
 */
export function AllowancesPanel({ missionId, legs, participants, tickets, rows, rules, canEdit, startDate, rates }: {
  missionId: string; legs: Leg[]; participants: Participant[]; tickets: Ticket[]; rows: Allowance[]; rules: AllowanceRules; canEdit: boolean
  /** kept for older callers; the claim is approved by signing it */
  canApprove?: boolean
  /** for the money: the mission's start (its Jalali year picks the rates) and the yearly rates */
  startDate?: string; rates?: RateYear[]
}) {
  const staff = participants.filter(hasClaim)
  const manual = participants.filter((p) => !hasClaim(p))
  return (
    <div className="flex flex-col gap-3">
      {staff.map((p) => <Person key={p.id} p={p} missionId={missionId} legs={legs} tickets={tickets} row={rows.find((r) => r.participantId === p.id)} rules={rules} canEdit={canEdit} startDate={startDate} rates={rates} />)}
      {!staff.length && <p className="ms-muted text-[12px]">هیچ‌یک از مسافران حساب کاربری (کارمند طرح) ندارد؛ کلیمی محاسبه نمی‌شود.</p>}
      {manual.length > 0 && (
        <p className="ms-muted flex items-start gap-1.5 text-[11.5px] leading-6"><Info size={13} className="mt-1 shrink-0" aria-hidden />
          {manual.map((p) => p.fullName || '—').join('، ')} به‌صورت دستی ثبت {manual.length > 1 ? 'شده‌اند' : 'شده است'} و کارمند طرح نیست؛ هزینهٔ مأموریت به {manual.length > 1 ? 'آن‌ها' : 'او'} تعلق نمی‌گیرد.
        </p>
      )}
    </div>
  )
}

function Person({ p, missionId, legs, tickets, row, rules, canEdit, startDate, rates }: {
  p: Participant; missionId: string; legs: Leg[]; tickets: Ticket[]; row: Allowance | undefined; rules: AllowanceRules; canEdit: boolean; startDate?: string; rates?: RateYear[]
}) {
  const run = useTravelStore((s) => s.run)
  const c = calculateFor(legs, tickets, p.id, rules)
  const computed: Counts = 'error' in c ? ZERO : c.counts
  // until the applicant says otherwise, everything counted is taken as paid personally
  const saved: Counts = row ? { ...row.final, days: computed.days } : computed
  const [personal, setPersonal] = useState<Counts>(saved)
  const [type, setType] = useState<LodgingType | null>(row?.lodgingType ?? null)
  const [note, setNote] = useState(row?.reason ?? '')
  // directive years: the traveller's own part — hotel invoice, home town outside the terminal's city, its distance
  const [extra, setExtra] = useState({ invoice: row?.lodgingInvoice ?? false, invoicePath: row?.invoicePath ?? null as string | null, homeTown: row?.homeTown ?? '', homeKm: row?.homeKm ?? 0 })
  const directive = !!startDate && rates?.find((y) => y.year === jalaliYear(startDate))?.scheme === 2
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(false)
  const key = row ? `${row.updatedAt ?? ''}${JSON.stringify(row.final)}${row.lodgingType}${row.reason}` : 'new'
  useEffect(() => {
    setPersonal(saved); setType(row?.lodgingType ?? null); setNote(row?.reason ?? '')
    setExtra({ invoice: row?.lodgingInvoice ?? false, invoicePath: row?.invoicePath ?? null, homeTown: row?.homeTown ?? '', homeKm: row?.homeKm ?? 0 })
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  const stale = !!row && !('error' in c) && !same({ ...row.computed, days: row.computed.days }, computed)
  const amounts = startDate && rates ? claimAmounts({ counts: personal, lodgingType: type, legs, tickets, participantId: p.id, startDate, years: rates, ...extra }) : null

  async function save(next: { personal?: Counts; type?: LodgingType | null; note?: string; extra?: Partial<typeof extra> } = {}) {
    if ('error' in c) return
    const fin = { ...(next.personal ?? personal), days: computed.days }
    const t = next.type !== undefined ? next.type : type
    const n = next.note ?? note
    const x = { ...extra, ...next.extra }
    const sameExtra = !!row && row.lodgingInvoice === x.invoice && row.invoicePath === x.invoicePath && row.homeTown === x.homeTown.trim() && row.homeKm === x.homeKm
    if (row && same(row.final, fin) && row.lodgingType === t && row.reason === n && sameExtra && !stale) return
    setBusy(true)
    const a = startDate && rates ? claimAmounts({ counts: fin, lodgingType: t, legs, tickets, participantId: p.id, startDate, years: rates, ...x }) : null
    await run(() => saveAllowance({ missionId, participantId: p.id, computed, final: fin, lodgingType: t, reason: n, explanation: { start: c.start, end: c.end, hours: c.hours, lines: c.lines, rules }, amounts: a,
      lodgingInvoice: x.invoice, invoicePath: x.invoicePath, homeTown: x.homeTown, homeKm: x.homeKm }))
    setBusy(false)
  }
  const setX = (p2: Partial<typeof extra>, now = false) => { setExtra((e) => ({ ...e, ...p2 })); if (now) void save({ extra: p2 }) }
  async function attach(file: File) {
    setBusy(true)
    try { const path = await uploadClaimDoc(missionId, file); setExtra((e) => ({ ...e, invoicePath: path, invoice: true })); await save({ extra: { invoicePath: path, invoice: true } }) }
    finally { setBusy(false) }
  }

  return (
    <article className="ms-card-flat p-4">
      <header className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] font-extrabold">{p.fullName || '—'} {p.role === 'requester' && <span className="ms-muted font-normal">(متقاضی)</span>}</p>
        <span className="flex flex-wrap items-center gap-1.5">
          {busy && <Loader2 size={13} className="animate-spin" aria-label="در حال ذخیره" />}
          {row?.status === 'approved' ? <Pill tone="good"><BadgeCheck size={12} aria-hidden /> تأیید شد {shamsi(row.approvedAt)}</Pill> : row ? <Pill tone="info">ذخیره شده</Pill> : <Pill>هنوز ذخیره نشده</Pill>}
        </span>
      </header>

      {'error' in c ? <p className="text-[12px]" style={{ color: 'var(--ms-warn)' }}>{c.error}</p> : (
        <>
          <p className="ms-ink2 mb-2 text-[11.5px] leading-6">
            از {shamsi(c.start.date)} ساعت {faTime(c.start.time)} تا {shamsi(c.end.date)} ساعت {faTime(c.end.time)} — {faNum(c.hours)} ساعت، {faNum(computed.days)} روز مأموریت
          </p>
          <div className="ms-scroll-x">
            <table className="ms-ttable ms-claim-items">
              <thead><tr><th />{PAID.map((k) => <th key={k} className="ms-c">{COUNT_LABEL[k]}</th>)}<th>نوع اسکان</th></tr></thead>
              <tbody>
                <tr><td className="ms-muted">محاسبهٔ سیستم</td>{PAID.map((k) => <td key={k} className="ms-c">{faNum(computed[k])}</td>)}<td className="ms-muted" rowSpan={2} style={{ verticalAlign: 'middle' }}>
                  {canEdit ? (
                    <select className="ms-select" aria-label={`نوع اسکان ${p.fullName}`} value={type ?? 'hotel'} onChange={(e) => { const t = e.target.value as LodgingType; setType(t); void save({ type: t }) }}>
                      {LODGING_GROUPS.map((g) => <optgroup key={g.label} label={g.label}>{g.types.map((k) => <option key={k} value={k}>{LODGING_LABEL[k]}</option>)}</optgroup>)}
                    </select>
                  ) : LODGING_LABEL[type ?? 'hotel']}
                </td></tr>
                <tr>
                  <td className="font-bold">شخصی <span className="ms-muted font-normal">(ثبت متقاضی)</span></td>
                  {PAID.map((k) => (
                    <td key={k} className="ms-c font-bold" style={personal[k] !== computed[k] ? { color: 'var(--ms-warn)' } : undefined}>
                      {canEdit ? (
                        <input className="ms-input ms-claim-num" type="number" inputMode="numeric" min={0} max={99} aria-label={`${COUNT_LABEL[k]} شخصی ${p.fullName}`}
                          value={personal[k]} onChange={(e) => setPersonal({ ...personal, [k]: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} onBlur={() => void save()} />
                      ) : faNum(personal[k])}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          {canEdit ? (
            <input className="ms-input mt-2" value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => void save()} placeholder="توضیح (اختیاری) — مثلاً: ناهار روزهای دوم و سوم را کارفرما تأمین کرد" aria-label={`توضیح ${p.fullName}`} />
          ) : note && <p className="ms-ink2 mt-2 text-[12px] leading-6">توضیح متقاضی: {note}</p>}
          {PAID.some((k) => personal[k] > computed[k]) && <p className="mt-1 text-[11.5px]" style={{ color: 'var(--ms-warn)' }}>تعداد شخصی از محاسبهٔ سیستم بیشتر است؛ دلیل را در توضیح بنویسید.</p>}

          {directive && (
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {(type ?? 'hotel') === 'hotel' && personal.lodging > 0 && (
                <div className="flex flex-col gap-1 text-[12px]">
                  <span className="ms-muted">اقامت در هتل</span>
                  {canEdit ? (
                    <span className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1"><input type="radio" checked={!extra.invoice} onChange={() => setX({ invoice: false }, true)} /> بدون صورتحساب</label>
                      <label className="inline-flex items-center gap-1"><input type="radio" checked={extra.invoice} onChange={() => setX({ invoice: true }, true)} /> با صورتحساب</label>
                    </span>
                  ) : <b>{extra.invoice ? 'با صورتحساب' : 'بدون صورتحساب'}</b>}
                  {extra.invoice && (
                    <span className="flex flex-wrap items-center gap-2">
                      {extra.invoicePath && <button className="ms-btn ms-btn-ghost ms-btn-sm" onClick={async () => window.open(await claimDocUrl(extra.invoicePath!), '_blank', 'noopener')}><FileText size={13} aria-hidden /> صورتحساب</button>}
                      {canEdit && <label className="ms-btn ms-btn-sm cursor-pointer"><Paperclip size={13} aria-hidden /> {extra.invoicePath ? 'تعویض صورتحساب' : 'پیوست صورتحساب'}
                        <input type="file" hidden accept="image/*,application/pdf" onChange={(e) => { const f = e.target.files?.[0]; if (f) void attach(f); e.target.value = '' }} /></label>}
                      {!extra.invoicePath && <span className="text-[11px]" style={{ color: 'var(--ms-warn)' }}>صورتحساب هتل پیوست نشده است.</span>}
                    </span>
                  )}
                </div>
              )}
              <label className="flex flex-col gap-1 text-[12px]">
                <span className="ms-muted">محل سکونت، اگر با شهر مبدأ فرق دارد</span>
                {canEdit ? <input className="ms-input" value={extra.homeTown} onChange={(e) => setX({ homeTown: e.target.value })} onBlur={() => void save()} placeholder="مثلاً شاهین شهر" aria-label={`محل سکونت ${p.fullName}`} />
                  : <b>{extra.homeTown || '—'}</b>}
              </label>
              {extra.homeTown.trim() && (
                <label className="flex flex-col gap-1 text-[12px]">
                  <span className="ms-muted">فاصلهٔ محل سکونت تا شهر (کیلومتر) · اگر در جدول نیست</span>
                  {canEdit ? <input className="ms-input" dir="ltr" inputMode="numeric" value={extra.homeKm || ''} onChange={(e) => setX({ homeKm: Math.max(0, Number(e.target.value.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[^\d.]/g, '')) || 0) })} onBlur={() => void save()} placeholder="۰" aria-label={`فاصله ${p.fullName}`} />
                    : <b>{faNum(extra.homeKm)}</b>}
                </label>
              )}
            </div>
          )}

          {amounts && (
            <div className="ms-scroll-x mt-2">
              <table className="ms-ttable">
                <thead><tr>{(['صبحانه', 'ناهار', 'شام', 'اسکان', 'ایاب‌وذهاب درون‌شهری', 'بلیت', 'جمع (ریال)'] as const).map((h) => <th key={h} className="ms-c">{h}</th>)}</tr></thead>
                <tbody><tr>{[amounts.breakfast, amounts.lunch, amounts.dinner, amounts.lodging, amounts.transfer, amounts.tickets].map((v, i) => <td key={i} className="ms-c">{rial(v)}</td>)}<td className="ms-c font-black">{rial(amounts.total)}</td></tr></tbody>
              </table>
              {amounts.missing.length > 0 && <ul className="mt-1 text-[11.5px] leading-6" style={{ color: 'var(--ms-warn)' }}>{amounts.missing.map((m) => <li key={m}>• {m}</li>)}</ul>}
            </div>
          )}
          {stale && <p className="mt-2 flex items-center gap-1.5 text-[12px]" style={{ color: 'var(--ms-warn)' }}><TriangleAlert size={13} aria-hidden /> زمان‌های سفر پس از ذخیره تغییر کرده‌اند؛ {canEdit ? 'با تغییر هر عدد، محاسبهٔ جدید ذخیره می‌شود.' : 'متقاضی باید دوباره ذخیره کند.'}</p>}
          {canEdit && !row && <button className="ms-btn ms-btn-sm mt-2" disabled={busy} onClick={() => void save()}>ذخیرهٔ محاسبه</button>}

          <button className="ms-btn ms-btn-ghost ms-btn-sm mt-2" aria-expanded={open} onClick={() => setOpen(!open)}><ChevronDown size={13} aria-hidden /> ریز محاسبه</button>
          {open && (
            <ul className="ms-ink2 mt-1 list-inside list-disc text-[11.5px] leading-6">
              <li>روز: {faNum(c.hours)} ساعت ← {faNum(computed.days)} روز</li>
              {c.lines.map((l) => <li key={l}>{faNum(l.replace(/^(\d{4}-\d{2}-\d{2})/, (d) => shamsi(d)))}</li>)}
              {amounts?.transfers?.map((x, i) => <li key={`t${i}`}>{x.label}: {rial(x.amount)} ریال</li>)}
            </ul>
          )}
        </>
      )}
    </article>
  )
}
