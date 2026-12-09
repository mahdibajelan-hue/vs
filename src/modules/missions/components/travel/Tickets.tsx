import { useState } from 'react'
import { Check, Copy, FileUp, Paperclip, Pencil, X } from 'lucide-react'
import { JalaliDateInput } from '../../platform'
import { faNum, shamsi } from '../../lib/fa'
import { DIRECTION_LABEL, isDate, isTicketed, isTime, ticketShift, TRANSPORT_LABEL, type Leg, type Participant, type Ticket, type Vehicle } from '../../lib/travel'
import { saveTicket, saveVehicle, ticketFileUrl, uploadTicketFile } from '../../repo/travelRepo'
import { useTravelStore } from '../../store/useTravelStore'
import { Field, Pill } from '../ui'
import { faTime, shiftText, TimeInput, TRANSPORT_ICON } from './inputs'

type Draft = Omit<Ticket, 'id'>
const blank = (leg: Leg, p: Participant): Draft => ({ missionId: leg.missionId, legId: leg.id, participantId: p.id, carrier: '', ticketNo: '', flightNo: '', seat: '', departDate: leg.proposedDate, departTime: null, arriveDate: null, arriveTime: null, price: null, filePath: null, note: '' })

/**
 * Tickets per person per leg. The proposed time of the leg stays visible next to the ticket's actual time, and the
 * difference is spelled out. `canEdit`: the support officer (or Administrative Affairs) after approval.
 */
export function TicketsPanel({ legs, participants, tickets, canEdit }: { legs: Leg[]; participants: Participant[]; tickets: Ticket[]; canEdit: boolean }) {
  const run = useTravelStore((s) => s.run)
  const [edit, setEdit] = useState<Draft | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [car, setCar] = useState<{ legId: string; v: Vehicle } | null>(null)
  /** fellow travellers usually share the flight: the same details go to those of the leg who have no ticket yet */
  const [forOthers, setForOthers] = useState(true)

  async function save() {
    if (!edit) return
    if (!isDate(edit.departDate) || !isTime(edit.departTime)) { setProblem('تاریخ و ساعت حرکت بلیت لازم است.'); return }
    if ((edit.arriveDate && !edit.arriveTime) || (!edit.arriveDate && edit.arriveTime)) { setProblem('تاریخ و ساعت رسیدن را با هم وارد کنید.'); return }
    setBusy(true)
    const ok = await run(async () => {
      const filePath = file ? await uploadTicketFile(edit.missionId, file) : edit.filePath
      await saveTicket({ ...edit, filePath })
      if (forOthers) for (const p of othersWithout(edit.legId, edit.participantId)) await saveTicket({ ...edit, participantId: p.id, seat: '', filePath, note: '' })
    })
    setBusy(false)
    if (ok) { setEdit(null); setFile(null); setProblem('') }
  }
  /** the other travellers of a leg who have no ticket on it yet */
  const othersWithout = (legId: string, participantId: string) => participants.filter((p) => p.id !== participantId && !tickets.some((x) => x.legId === legId && x.participantId === p.id))
  async function copyToOthers(t: Ticket) {
    const others = othersWithout(t.legId, t.participantId)
    if (!others.length) return
    setBusy(true)
    await run(async () => { for (const p of others) await saveTicket({ ...t, id: undefined, participantId: p.id, seat: '', note: '' }) })
    setBusy(false)
  }
  async function openFile(path: string) {
    try { window.open(await ticketFileUrl(path), '_blank', 'noopener') } catch { /* surfaced by the store on the next write */ }
  }

  return (
    <div className="flex flex-col gap-4">
      {legs.map((leg) => {
        const Icon = leg.transport ? TRANSPORT_ICON[leg.transport] : null
        return (
          <section key={leg.id} className="ms-leg">
            <div className="ms-leg-head">
              <span className="ms-leg-dir">{Icon && <i aria-hidden><Icon size={14} /></i>} مسیر {DIRECTION_LABEL[leg.direction]}: {leg.origin || '—'} ← {leg.destination || '—'}</span>
              <span className="ms-ink2 text-[11.5px]">{leg.direction === 'back' && leg.deferred ? `تاریخ تقریبی برگشت: ${shamsi(leg.proposedDate)}` : <>پیشنهاد متقاضی: {shamsi(leg.proposedDate)} ساعت {faTime(leg.proposedTime)}{leg.transport ? ` · ${TRANSPORT_LABEL[leg.transport]}` : ''}</>}</span>
            </div>

            {leg.direction === 'back' && leg.deferred ? <p className="ms-muted text-[12px]">برگشت باز است؛ بلیت برگشت پس از «درخواست بلیت برگشت» متقاضی تهیه می‌شود.</p>
              : !leg.transport ? <p className="ms-muted text-[12px]">وسیلهٔ نقلیه تعیین نشده است.</p>
              : leg.transport === 'personal_car' ? <p className="ms-muted text-[12px]">با خودروی شخصی؛ تهیهٔ بلیت یا خودرو لازم نیست.</p>
              : !isTicketed(leg.transport) ? (
              car?.legId === leg.id ? (
                <div className="grid gap-3 sm:grid-cols-4">
                  {([['supplier', 'شرکت تأمین‌کننده'], ['vehicleType', 'نوع خودرو'], ['plate', 'پلاک'], ['driver', 'نام راننده']] as [keyof Vehicle, string][]).map(([k, label]) => (
                    <Field key={k} label={label}><input className="ms-input" value={car.v[k]} onChange={(e) => setCar({ ...car, v: { ...car.v, [k]: e.target.value } })} /></Field>
                  ))}
                  <div className="flex gap-2 sm:col-span-4">
                    <button className="ms-btn ms-btn-primary ms-btn-sm" disabled={busy} onClick={async () => { setBusy(true); if (await run(() => saveVehicle(leg.id, car.v))) setCar(null); setBusy(false) }}><Check size={14} aria-hidden /> ذخیره</button>
                    <button className="ms-btn ms-btn-ghost ms-btn-sm" onClick={() => setCar(null)}>انصراف</button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                  <span>{[leg.vehicle.supplier && `تأمین: ${leg.vehicle.supplier}`, leg.vehicle.vehicleType && `خودرو: ${leg.vehicle.vehicleType}`, leg.vehicle.plate && `پلاک: ${leg.vehicle.plate}`, leg.vehicle.driver && `راننده: ${leg.vehicle.driver}`].filter(Boolean).join(' · ') || <span className="ms-muted">مشخصات خودرو ثبت نشده است.</span>}</span>
                  {canEdit && <button className="ms-btn ms-btn-sm" onClick={() => setCar({ legId: leg.id, v: { ...leg.vehicle } })}><Pencil size={13} aria-hidden /> تکمیل مشخصات خودرو</button>}
                </div>
              )
            ) : (
              <div className="ms-scroll-x">
                <table className="ms-ttable">
                  <thead><tr><th>مسافر</th><th>شرکت / شماره</th><th>حرکت قطعی</th><th>رسیدن</th><th>صندلی</th><th className="ms-c">مبلغ (ریال)</th><th>اختلاف با پیشنهاد</th><th /></tr></thead>
                  <tbody>
                    {participants.map((p) => {
                      const t = tickets.find((x) => x.legId === leg.id && x.participantId === p.id)
                      const shift = ticketShift(leg, t)
                      const editing = edit && edit.legId === leg.id && edit.participantId === p.id
                      return editing ? (
                        <tr key={p.id}><td colSpan={8}>
                          <div className="grid gap-3 py-2 sm:grid-cols-4">
                            <p className="text-[12.5px] font-extrabold sm:col-span-4">بلیت {p.fullName}</p>
                            <Field label="شرکت حمل‌ونقل"><input className="ms-input" value={edit.carrier} onChange={(e) => setEdit({ ...edit, carrier: e.target.value })} placeholder="مثلاً ایران‌ایر / رجا" /></Field>
                            {leg.transport === 'air' && <Field label="شمارهٔ پرواز"><input className="ms-input" dir="ltr" value={edit.flightNo} placeholder="W5-1072" onChange={(e) => setEdit({ ...edit, flightNo: e.target.value })} /></Field>}
                            <Field label="شمارهٔ بلیت"><input className="ms-input" dir="ltr" value={edit.ticketNo} onChange={(e) => setEdit({ ...edit, ticketNo: e.target.value })} /></Field>
                            <Field label="صندلی / کوپه"><input className="ms-input" dir="ltr" value={edit.seat} onChange={(e) => setEdit({ ...edit, seat: e.target.value })} /></Field>
                            <Field label="مبلغ (ریال)"><input className="ms-input ms-money" dir="ltr" inputMode="numeric" value={edit.price != null ? faNum(edit.price.toLocaleString('en-US')).replace(/,/g, '٬') : ''} onChange={(e) => { const d = e.target.value.replace(/[^\d۰-۹]/g, '').replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))); setEdit({ ...edit, price: d ? Number(d) : null }) }} /></Field>
                            <Field label="تاریخ حرکت *"><JalaliDateInput value={edit.departDate ?? ''} onChange={(v) => setEdit({ ...edit, departDate: v || null })} /></Field>
                            <Field label="ساعت حرکت *"><TimeInput value={edit.departTime} onChange={(v) => setEdit({ ...edit, departTime: v })} /></Field>
                            <Field label="تاریخ رسیدن"><JalaliDateInput value={edit.arriveDate ?? ''} onChange={(v) => setEdit({ ...edit, arriveDate: v || null })} /></Field>
                            <Field label="ساعت رسیدن"><TimeInput value={edit.arriveTime} onChange={(v) => setEdit({ ...edit, arriveTime: v })} /></Field>
                            <Field label="فایل بلیت (PDF یا تصویر)" className="sm:col-span-2">
                              <label className="ms-btn ms-btn-sm cursor-pointer"><FileUp size={14} aria-hidden /> {file ? file.name : edit.filePath ? 'جایگزینی فایل' : 'انتخاب فایل'}<input type="file" accept="application/pdf,image/*" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
                            </Field>
                            <Field label="توضیح" className="sm:col-span-2"><input className="ms-input" value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} /></Field>
                            {othersWithout(leg.id, p.id).length > 0 && (
                              <label className="flex items-center gap-2 text-[12px] font-bold sm:col-span-4">
                                <input type="checkbox" checked={forOthers} onChange={(e) => setForOthers(e.target.checked)} />
                                همین پرواز / بلیت برای همسفرانِ بدون بلیت هم ثبت شود ({othersWithout(leg.id, p.id).map((o) => o.fullName).join('، ')}) — صندلی هر نفر جدا وارد می‌شود
                              </label>
                            )}
                            {problem && <p role="alert" className="text-[12px] sm:col-span-4" style={{ color: 'var(--ms-bad)' }}>{problem}</p>}
                            <div className="flex gap-2 sm:col-span-4">
                              <button className="ms-btn ms-btn-primary ms-btn-sm" disabled={busy} onClick={save}><Check size={14} aria-hidden /> ذخیرهٔ بلیت</button>
                              <button className="ms-btn ms-btn-ghost ms-btn-sm" onClick={() => { setEdit(null); setFile(null); setProblem('') }}><X size={14} aria-hidden /> انصراف</button>
                            </div>
                          </div>
                        </td></tr>
                      ) : (
                        <tr key={p.id}>
                          <td><b>{p.fullName || '—'}</b>{p.role === 'requester' && <span className="ms-muted"> (متقاضی)</span>}</td>
                          <td>{t ? <span dir="auto">{[t.carrier, t.flightNo && `پرواز ${t.flightNo}`, t.ticketNo].filter(Boolean).join(' · ') || '—'}</span> : <Pill tone="warn">ثبت نشده</Pill>}</td>
                          <td className="whitespace-nowrap">{t ? `${shamsi(t.departDate)} ${faTime(t.departTime)}` : '—'}</td>
                          <td className="whitespace-nowrap">{t?.arriveDate ? `${shamsi(t.arriveDate)} ${faTime(t.arriveTime)}` : '—'}</td>
                          <td dir="auto">{t?.seat || '—'}</td>
                          <td className="ms-c">{t?.price != null ? faNum(t.price.toLocaleString('en-US')).replace(/,/g, '٬') : '—'}</td>
                          <td>{shift == null ? '—' : <span style={{ color: shift === 0 ? 'var(--ms-good)' : 'var(--ms-warn)' }}>{shiftText(shift)}</span>}</td>
                          <td className="whitespace-nowrap">
                            {t?.filePath && <button className="ms-btn ms-btn-ghost ms-btn-sm" aria-label="مشاهدهٔ فایل بلیت" onClick={() => openFile(t.filePath!)}><Paperclip size={14} aria-hidden /></button>}
                            {canEdit && t && othersWithout(leg.id, p.id).length > 0 && <button className="ms-btn ms-btn-ghost ms-btn-sm" disabled={busy} title="کپی این بلیت برای همسفرانِ بدون بلیت" aria-label={`کپی بلیت ${p.fullName} برای همسفران`} onClick={() => copyToOthers(t)}><Copy size={14} aria-hidden /></button>}
                            {canEdit && <button className="ms-btn ms-btn-ghost ms-btn-sm" aria-label={`ثبت بلیت ${p.fullName}`} onClick={() => { setProblem(''); setFile(null); setEdit(t ? { ...t } : blank(leg, p)) }}><Pencil size={14} aria-hidden /></button>}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )
      })}
    </div>
  )
}
