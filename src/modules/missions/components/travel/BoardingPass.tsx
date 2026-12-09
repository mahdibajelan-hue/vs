import { useEffect, useRef, useState } from 'react'
import { Building2, Bus, CalendarDays, Car, Clock3, Download, FileText, Hash, IdCard, Loader2, MessageCircle, Plane, Share2, TrainFront, UserRound, type LucideIcon } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { faNum, shamsiLong } from '../../lib/fa'
import { DIRECTION_LABEL, isTicketed, TRANSPORT_LABEL, type Leg, type Participant, type Ticket } from '../../lib/travel'
import { baleSendPhoto, loadCarrierLogos, type TravelData } from '../../repo/travelRepo'
import type { Mission } from '../../types'
import { faTime } from './inputs'

/**
 * Tickets shown as boarding passes once support has recorded them — for the applicant, the executive and
 * Administrative Affairs. Each carrier gets its own colours, and its logo once the system admin has uploaded it
 * (ms_carrier_logos); a carrier we do not know gets a neutral band. Cards can be ticked and sent together to Bale — each
 * to the applicant and to the traveller it belongs to — or saved / shared one by one.
 */

export interface Brand { name: string; code: string; from: string; to: string; ink: string }
/** a colour scheme per carrier, recognised by name (Persian or Latin) */
export const BRANDS: { match: RegExp; brand: Brand }[] = [
  { match: /ماهان|mahan/i, brand: { name: 'ماهان', code: 'W5', from: '#7a1230', to: '#b3263f', ink: '#fff' } },
  { match: /ایران\s*‌?ایر(?!\s*تور)|iran\s*air(?!\s*tour)|هما/i, brand: { name: 'ایران‌ایر', code: 'IR', from: '#0b3d91', to: '#1565c0', ink: '#fff' } },
  { match: /آسمان|aseman/i, brand: { name: 'آسمان', code: 'EP', from: '#0a4a7a', to: '#2a8bc9', ink: '#fff' } },
  { match: /ایران\s*‌?ایر\s*تور|iran\s*air\s*tour/i, brand: { name: 'ایران‌ایرتور', code: 'B9', from: '#7a5b0c', to: '#c29a2a', ink: '#fff' } },
  { match: /قشم|qeshm/i, brand: { name: 'قشم‌ایر', code: 'QB', from: '#0e6b6b', to: '#1aa3a3', ink: '#fff' } },
  { match: /کیش|kish/i, brand: { name: 'کیش‌ایر', code: 'Y9', from: '#0d5c3a', to: '#25a06a', ink: '#fff' } },
  { match: /زاگرس|zagros/i, brand: { name: 'زاگرس', code: 'ZV', from: '#4a2a7a', to: '#7c4dbe', ink: '#fff' } },
  { match: /وارش|varesh/i, brand: { name: 'وارش', code: 'VR', from: '#9a3412', to: '#ea580c', ink: '#fff' } },
  { match: /کاسپین|caspian/i, brand: { name: 'کاسپین', code: 'IV', from: '#1e3a5f', to: '#3b6ea5', ink: '#fff' } },
  { match: /تابان|taban/i, brand: { name: 'تابان', code: 'HH', from: '#7c2d12', to: '#c2410c', ink: '#fff' } },
  { match: /آتا|\bata\b/i, brand: { name: 'آتا', code: 'I3', from: '#134e4a', to: '#0f766e', ink: '#fff' } },
  { match: /سپهران|sepehran/i, brand: { name: 'سپهران', code: 'IS', from: '#1f2937', to: '#4b5563', ink: '#fff' } },
  { match: /کارون|karun/i, brand: { name: 'کارون', code: 'NV', from: '#164e63', to: '#0891b2', ink: '#fff' } },
  { match: /معراج|meraj/i, brand: { name: 'معراج', code: 'JI', from: '#3f2a14', to: '#8b5e34', ink: '#fff' } },
  { match: /پویا|pouya/i, brand: { name: 'پویا', code: 'PY', from: '#365314', to: '#65a30d', ink: '#fff' } },
  { match: /چابهار|chabahar/i, brand: { name: 'چابهار', code: 'IRU', from: '#1e40af', to: '#3b82f6', ink: '#fff' } },
  { match: /پارس|pars/i, brand: { name: 'پارس‌ایر', code: 'PS', from: '#581c87', to: '#9333ea', ink: '#fff' } },
  { match: /رجا|raja/i, brand: { name: 'رجا', code: 'RAJA', from: '#14532d', to: '#16a34a', ink: '#fff' } },
  { match: /فدک|fadak/i, brand: { name: 'فدک', code: 'FDK', from: '#1e3a8a', to: '#2563eb', ink: '#fff' } },
  { match: /سبز|sabz/i, brand: { name: 'قطار سبز', code: 'SBZ', from: '#166534', to: '#22c55e', ink: '#fff' } },
]
const NEUTRAL: Record<string, Brand> = {
  air: { name: 'پرواز', code: '✈', from: '#1e293b', to: '#475569', ink: '#fff' },
  rail: { name: 'قطار', code: 'RAIL', from: '#1e293b', to: '#475569', ink: '#fff' },
  bus: { name: 'اتوبوس', code: 'BUS', from: '#1e293b', to: '#475569', ink: '#fff' },
  car: { name: 'خودرو', code: 'CAR', from: '#1f2937', to: '#334155', ink: '#fff' },
}
export function brandOf(carrier: string, transport: string | null): Brand {
  const hit = BRANDS.find((b) => b.match.test(carrier))?.brand
  if (hit) return hit
  const n = NEUTRAL[transport === 'air' || transport === 'rail' || transport === 'bus' ? transport : 'car']
  return carrier.trim() ? { ...n, name: carrier.trim() } : n
}
const ICON: Record<string, LucideIcon> = { air: Plane, rail: TrainFront, bus: Bus }

interface PassData { key: string; leg: Leg; person: Participant; ticket: Ticket | null }

/** the carrier logos (loaded once per page) */
function useLogos(): Map<string, string> {
  const [logos, setLogos] = useState<Map<string, string>>(new Map())
  useEffect(() => { let on = true; loadCarrierLogos().then((m) => on && setLogos(m)); return () => { on = false } }, [])
  return logos
}

/** every pass of these legs: one per traveller on a ticketed leg (with a ticket), one per car leg */
export function BoardingPasses({ m, t, legs }: { m: Mission; t: TravelData; legs: Leg[] }) {
  const logos = useLogos()
  const nodes = useRef(new Map<string, HTMLDivElement>())
  const passes: PassData[] = []
  for (const leg of legs) {
    if (leg.direction === 'back' && leg.deferred) continue
    if (isTicketed(leg.transport)) {
      for (const p of t.participants) {
        const tk = t.tickets.find((x) => x.legId === leg.id && x.participantId === p.id)
        if (tk) passes.push({ key: `${leg.id}${p.id}`, leg, person: p, ticket: tk })
      }
    } else if (leg.transport === 'company_car' || leg.transport === 'contractor_car') {
      const req = t.participants.find((p) => p.role === 'requester') ?? t.participants[0]
      if (req && leg.vehicle.supplier) passes.push({ key: `${leg.id}car`, leg, person: req, ticket: null })
    }
  }
  const [picked, setPicked] = useState<Set<string>>(() => new Set(passes.map((p) => p.key)))
  const [busy, setBusy] = useState(false)
  const [report, setReport] = useState<{ ok: boolean; text: string } | null>(null)
  if (!passes.length) return null
  const others = t.participants.length - 1
  const all = passes.every((p) => picked.has(p.key))

  /** each card goes to the applicant and to the traveller on it (when they have an account) */
  async function sendPicked() {
    setBusy(true); setReport(null)
    const sent = new Map<string, number>(), missing = new Set<string>()
    try {
      for (const d of passes.filter((p) => picked.has(p.key))) {
        const el = nodes.current.get(d.key)
        if (!el) continue
        const to = [...new Set([m.requesterId, ...(d.person.userId ? [d.person.userId] : [])])]
        const r = await baleSendPhoto(m.id, await cardImage(el), passSummary(m, d, others), to)
        r.sent.forEach((n) => sent.set(n, (sent.get(n) ?? 0) + 1))
        r.notLinked.forEach((n) => missing.add(n))
      }
      const got = [...sent].map(([n, k]) => `${n} (${faNum(k)} کارت)`).join('، ')
      setReport({ ok: sent.size > 0, text: [got && `در بله فرستاده شد برای: ${got}.`, missing.size ? `${[...missing].join('، ')} هنوز حساب بله را وصل نکرده‌اند.` : ''].filter(Boolean).join(' ') || 'کارتی فرستاده نشد.' })
    } catch (e) {
      setReport({ ok: false, text: e instanceof Error ? e.message : String(e) })
    } finally { setBusy(false) }
  }

  return (
    <section aria-label="کارت‌های سفر">
      {/* the «مأموریت‌یار» banner, faded into the sheet so it frames the cards rather than sitting on them */}
      <div className="ms-pass-hero" aria-hidden><img src={`${import.meta.env.BASE_URL}missions/mission-banner.webp`} alt="" /></div>
      <div className="ms-passbar">
        <b className="text-[13.5px]">کارت‌های سفر ({faNum(passes.length)})</b>
        <label className="ms-passbar-all"><input type="checkbox" checked={all} onChange={() => setPicked(all ? new Set() : new Set(passes.map((p) => p.key)))} /> انتخاب همه</label>
        <button className="ms-btn ms-btn-primary ms-btn-sm" disabled={busy || picked.size === 0} onClick={sendPicked}>
          {busy ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <MessageCircle size={13} aria-hidden />} ارسال {faNum(picked.size)} کارت به بله
        </button>
        <span className="ms-muted text-[11px]">هر کارت برای متقاضی و برای خود مسافر فرستاده می‌شود.</span>
      </div>
      {report && <p role={report.ok ? 'status' : 'alert'} className="mb-2 text-[12px] leading-6" style={{ color: report.ok ? 'var(--ms-good)' : 'var(--ms-bad)' }}>{report.text}</p>}
      <div className="ms-passes">
        {passes.map((p) => (
          <PassCard key={p.key} m={m} d={p} others={others} logo={logos.get(brandOf(p.ticket?.carrier || p.leg.vehicle.supplier || '', p.leg.transport).code) ?? null}
            picked={picked.has(p.key)} onPick={(on) => setPicked((s) => { const n = new Set(s); if (on) n.add(p.key); else n.delete(p.key); return n })}
            refCard={(el) => { if (el) nodes.current.set(p.key, el); else nodes.current.delete(p.key) }} />
        ))}
      </div>
    </section>
  )
}

/** the card as a PNG data URL */
async function cardImage(el: HTMLElement): Promise<string> {
  const { default: html2canvas } = await import('html2canvas-pro')
  const canvas = await html2canvas(el, { backgroundColor: null, scale: 2, useCORS: true })
  return canvas.toDataURL('image/png')
}
function passSummary(m: Mission, d: PassData, others: number): string {
  const { leg, person, ticket } = d
  const car = !ticket
  const brand = brandOf(ticket?.carrier || leg.vehicle.supplier || '', leg.transport)
  return [
    `${car ? 'خودروی' : 'بلیت'} ${DIRECTION_LABEL[leg.direction]} مأموریت ${m.code}`,
    `${leg.origin} ← ${leg.destination}`,
    `${shamsiLong(ticket?.departDate ?? leg.proposedDate)} ساعت ${faTime(ticket?.departTime ?? leg.proposedTime)}`,
    car ? [leg.vehicle.supplier, leg.vehicle.vehicleType, leg.vehicle.plate && `پلاک ${leg.vehicle.plate}`, leg.vehicle.driver && `راننده: ${leg.vehicle.driver}`].filter(Boolean).join(' · ')
      : [brand.name, ticket?.ticketNo && `شماره ${ticket.ticketNo}`, ticket?.seat && `صندلی ${ticket.seat}`].filter(Boolean).join(' · '),
    `مسافر: ${person.fullName}${car && others > 0 ? ` و ${faNum(others)} همراه` : ''}`,
  ].join('\n')
}

function PassCard({ m, d, others, logo, picked, onPick, refCard }: {
  m: Mission; d: PassData; others: number; logo: string | null; picked: boolean; onPick: (on: boolean) => void; refCard: (el: HTMLDivElement | null) => void
}) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const { leg, person, ticket } = d
  const car = !ticket
  const brand = brandOf(ticket?.carrier || leg.vehicle.supplier || '', leg.transport)
  const Icon = car ? Car : ICON[leg.transport ?? 'air'] ?? Plane
  const date = ticket?.departDate ?? leg.proposedDate
  const time = ticket?.departTime ?? leg.proposedTime
  const fileName = `${m.code}-${DIRECTION_LABEL[leg.direction]}-${person.fullName}`.replace(/\s+/g, '-')
  const summary = passSummary(m, d, others)

  async function blob(): Promise<Blob | null> {
    if (!ref.current) return null
    const url = await cardImage(ref.current)
    return (await fetch(url)).blob()
  }
  async function toBale() {
    if (!ref.current) return
    setBusy(true); setNote(null)
    try {
      const to = [...new Set([m.requesterId, ...(person.userId ? [person.userId] : [])])]
      const r = await baleSendPhoto(m.id, await cardImage(ref.current), summary, to)
      setNote({ ok: r.sent.length > 0, text: [r.sent.length ? `فرستاده شد برای ${r.sent.join('، ')}.` : '', r.notLinked.length ? `${r.notLinked.join('، ')} هنوز حساب بله را وصل نکرده‌اند.` : ''].filter(Boolean).join(' ') })
    } catch (e) { setNote({ ok: false, text: e instanceof Error ? e.message : String(e) }) } finally { setBusy(false) }
  }
  async function share() {
    setBusy(true)
    try {
      const b = await blob()
      const file = b ? new File([b], `${fileName}.png`, { type: 'image/png' }) : null
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
      if (file && nav.share && nav.canShare?.({ files: [file] })) await nav.share({ files: [file], title: `کارت سفر ${m.code}`, text: summary })
      else if (nav.share) await nav.share({ title: `کارت سفر ${m.code}`, text: summary })
      else if (b) download(b)
    } catch { /* the share sheet was closed */ } finally { setBusy(false) }
  }
  async function save() {
    setBusy(true)
    try { const b = await blob(); if (b) download(b) } finally { setBusy(false) }
  }
  function download(b: Blob) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${fileName}.png`; document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 4000)
  }

  const kind = car ? 'خودرو' : leg.transport === 'rail' ? 'قطار' : leg.transport === 'bus' ? 'اتوبوس' : 'پرواز'
  const arrive = ticket?.arriveTime ?? null
  const span = ticket?.departDate && ticket.departTime && ticket.arriveTime ? minutesBetween(ticket.departDate, ticket.departTime, ticket.arriveDate ?? ticket.departDate, ticket.arriveTime) : null
  const barcode = `${m.code}-${ticket?.ticketNo || (leg.direction === 'out' ? 'OUT' : 'BACK')}`
  return (
    <div className={`ms-pass-wrap ${picked ? 'is-picked' : ''}`}>
      <div ref={(el) => { ref.current = el; refCard(el) }} className="ms-bp" style={{ ['--c' as string]: brand.from, ['--c2' as string]: brand.to }}>
        {logo && <img className="ms-bp-water" src={logo} alt="" crossOrigin="anonymous" aria-hidden />}
        <div className="ms-bp-tab">شرکت مهندسی و توسعهٔ گاز ایران</div>
        <div className="ms-bp-head">
          <div className="ms-bp-title"><b>کارت {kind} مأموریتی</b><small>{DIRECTION_LABEL[leg.direction]} · {m.code}</small></div>
          <div className="ms-bp-brand">
            <span><b>مأموریت‌یار</b><small>دستیار هوشمند سفر و حمل‌ونقل مأموریتی</small></span>
            <img src={`${import.meta.env.BASE_URL}missions/mission-logo.png`} alt="" />
          </div>
        </div>

        <div className="ms-bp-route">
          <div className="ms-bp-carrier">
            {logo ? <img src={logo} alt={brand.name} crossOrigin="anonymous" /> : <Icon size={16} aria-hidden />}
            <b>{brand.name}</b>
          </div>
          <div className="ms-bp-cities">
            <div className="from"><small>مبدأ</small><b>{leg.origin || '—'}</b><Clock t={time} /></div>
            <div className="ms-bp-path" aria-hidden><i /><Icon size={22} /><i /></div>
            <div className="to"><small>مقصد</small><b>{leg.destination || '—'}</b><Clock t={arrive} /></div>
          </div>
          {span != null && span > 0 && <div className="ms-bp-span">مدت {kind}: {durationFa(span)}</div>}
        </div>

        <section className="ms-bp-sec">
          <h4><UserRound size={14} aria-hidden /> مشخصات مسافر و مأموریت اداری</h4>
          <dl>
            <div className="wide"><dt>نام و نام خانوادگی</dt><dd>{person.fullName}{car && others > 0 ? ` و ${faNum(others)} همراه` : ''}</dd></div>
            <div><dt><IdCard size={12} aria-hidden /> کد پرسنلی</dt><dd>{person.personnelCode ? faNum(person.personnelCode) : '—'}</dd></div>
            <div><dt><IdCard size={12} aria-hidden /> کد ملی</dt><dd>{person.nationalId ? faNum(person.nationalId) : '—'}</dd></div>
            <div><dt><Building2 size={12} aria-hidden /> واحد سازمانی</dt><dd>{person.orgUnit || person.position || '—'}</dd></div>
            <div><dt><FileText size={12} aria-hidden /> شمارهٔ مأموریت</dt><dd dir="ltr">{m.code}</dd></div>
          </dl>
        </section>

        <section className="ms-bp-sec">
          <h4><Icon size={14} aria-hidden /> مشخصات {kind} و اطلاعات سفر</h4>
          <div className="ms-bp-rows">
            {car ? (
              <>
                <div><Car size={16} aria-hidden /><span>خودرو</span><b>{[leg.vehicle.vehicleType || TRANSPORT_LABEL[leg.transport!], leg.vehicle.supplier].filter(Boolean).join(' · ')}</b></div>
                <div><Hash size={16} aria-hidden /><span>پلاک</span><b>{leg.vehicle.plate || '—'}</b></div>
                <div><UserRound size={16} aria-hidden /><span>راننده</span><b>{leg.vehicle.driver || '—'}</b></div>
              </>
            ) : (
              <>
                <div><Hash size={16} aria-hidden /><span>{leg.transport === 'air' ? 'شمارهٔ پرواز' : 'شمارهٔ بلیت'}</span><b dir="ltr">{ticket?.ticketNo || '—'}</b></div>
                <div><Icon size={16} aria-hidden /><span>{leg.transport === 'rail' ? 'کوپه / صندلی' : 'صندلی'}</span><b dir="ltr">{ticket?.seat || '—'}</b></div>
              </>
            )}
            <div><CalendarDays size={16} aria-hidden /><span>تاریخ حرکت</span><b>{shamsiLong(date)}</b></div>
            <div><Clock3 size={16} aria-hidden /><span>ساعت حرکت</span><b><Clock t={time} plain /></b></div>
          </div>
        </section>

        <div className="ms-bp-tear" aria-hidden><i /><span /><i /></div>
        <div className="ms-bp-stub">
          <span className="ms-bp-qr"><QRCodeSVG value={summary} size={74} bgColor="#ffffff" fgColor="#0f172a" level="L" /></span>
          <span className="ms-bp-bar"><Code39 value={barcode} /><small dir="ltr">* {code39Text(barcode)} *</small></span>
        </div>
        <div className="ms-bp-foot"><b>سفرهای مأموریتی، ساده‌تر و منظم‌تر با مأموریت‌یار</b></div>
      </div>
      <div className="ms-pass-acts ms-no-print">
        <label className="ms-pass-pick"><input type="checkbox" checked={picked} onChange={(e) => onPick(e.target.checked)} /> انتخاب</label>
        <button className="ms-btn ms-btn-sm" disabled={busy} onClick={toBale}>{busy ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <MessageCircle size={13} aria-hidden />} ارسال به بله</button>
        <button className="ms-btn ms-btn-sm ms-btn-ghost" disabled={busy} onClick={share}><Share2 size={13} aria-hidden /> اشتراک‌گذاری</button>
        <button className="ms-btn ms-btn-sm ms-btn-ghost" disabled={busy} onClick={save}><Download size={13} aria-hidden /> ذخیرهٔ تصویر</button>
        {note && <p role={note.ok ? 'status' : 'alert'} className="w-full text-[11.5px]" style={{ color: note.ok ? 'var(--ms-good)' : 'var(--ms-bad)' }}>{note.text}</p>}
      </div>
    </div>
  )
}

function minutesBetween(d1: string, t1: string, d2: string, t2: string): number {
  return (Date.parse(`${d2}T${t2}:00Z`) - Date.parse(`${d1}T${t1}:00Z`)) / 60000
}
function durationFa(min: number): string {
  const h = Math.floor(min / 60), m = Math.round(min % 60)
  return [h ? `${faNum(h)} ساعت` : '', m ? `${faNum(m)} دقیقه` : ''].filter(Boolean).join(' و ')
}

/** Code 39 (the characters it can carry: A–Z, 0–9, - . space); a real, scannable barcode */
const C39: Record<string, string> = {
  '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn', '4': 'nnnwwnnnw', '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw', '8': 'wnnwnnwnn', '9': 'nnwwnnwnn',
  A: 'wnnnnwnnw', B: 'nnwnnwnnw', C: 'wnwnnwnnn', D: 'nnnnwwnnw', E: 'wnnnwwnnn', F: 'nnwnwwnnn', G: 'nnnnnwwnw', H: 'wnnnnwwnn', I: 'nnwnnwwnn', J: 'nnnnwwwnn',
  K: 'wnnnnnnww', L: 'nnwnnnnww', M: 'wnwnnnnwn', N: 'nnnnwnnww', O: 'wnnnwnnwn', P: 'nnwnwnnwn', Q: 'nnnnnnwww', R: 'wnnnnnwwn', S: 'nnwnnnwwn', T: 'nnnnwnwwn',
  U: 'wwnnnnnnw', V: 'nwwnnnnnw', W: 'wwwnnnnnn', X: 'nwnnwnnnw', Y: 'wwnnwnnnn', Z: 'nwwnwnnnn', '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn', '*': 'nwnnwnwnn',
}
const code39Text = (v: string) => v.toUpperCase().replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).split('').filter((c) => C39[c] && c !== '*').join('').slice(0, 24)
function Code39({ value }: { value: string }) {
  const chars = `*${code39Text(value)}*`.split('')
  const bars: { x: number; w: number }[] = []
  let x = 0
  for (const ch of chars) {
    C39[ch].split('').forEach((e, i) => { const w = e === 'w' ? 3 : 1; if (i % 2 === 0) bars.push({ x, w }); x += w })
    x += 1 // the gap between characters
  }
  return <svg className="ms-bp-code" viewBox={`0 0 ${x} 40`} preserveAspectRatio="none" aria-hidden>{bars.map((b, i) => <rect key={i} x={b.x} y={0} width={b.w} height={40} fill="#0f172a" />)}</svg>
}

/** «HH:MM» as one left-to-right run, so the saved image keeps it whole and in order */
function Clock({ t, plain }: { t: string | null | undefined; plain?: boolean }) {
  // Latin digits, as on any boarding pass: Persian digits around «:» are split apart by the image renderer
  return <span className={plain ? 'ms-bp-clock is-plain' : 'ms-bp-clock'}>{t ?? '—'}</span>
}
