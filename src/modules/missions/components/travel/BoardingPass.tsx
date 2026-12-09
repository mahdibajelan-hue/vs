import { useRef, useState } from 'react'
import { Bus, Car, Download, Loader2, MessageCircle, Plane, Share2, TrainFront, type LucideIcon } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { faNum, shamsiLong } from '../../lib/fa'
import { DIRECTION_LABEL, isTicketed, TRANSPORT_LABEL, type Leg, type Participant, type Ticket } from '../../lib/travel'
import { baleSendPhoto, type TravelData } from '../../repo/travelRepo'
import type { Mission } from '../../types'
import { faTime } from './inputs'

/**
 * Tickets shown as boarding passes once support has recorded them — for the applicant, the executive and
 * Administrative Affairs. Each carrier gets its own colour band and wordmark (no third-party logos are copied; a
 * carrier we do not know gets a neutral band). A pass can be saved as an image or sent with the phone's share sheet
 * (Bale, WhatsApp, Telegram … whatever is installed).
 */

interface Brand { name: string; code: string; from: string; to: string; ink: string }
/** a colour scheme per carrier, recognised by name (Persian or Latin) */
const BRANDS: { match: RegExp; brand: Brand }[] = [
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

/** every pass of these legs: one per traveller on a ticketed leg (with a ticket), one per car leg */
export function BoardingPasses({ m, t, legs }: { m: Mission; t: TravelData; legs: Leg[] }) {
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
  if (!passes.length) return null
  return (
    <section aria-label="کارت‌های سفر">
      <p className="mb-2 text-[13px] font-extrabold">کارت‌های سفر</p>
      <div className="ms-passes">{passes.map((p) => <PassCard key={p.key} m={m} d={p} others={t.participants.length - 1} />)}</div>
    </section>
  )
}

function PassCard({ m, d, others }: { m: Mission; d: PassData; others: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const { leg, person, ticket } = d
  const car = !ticket
  const brand = brandOf(ticket?.carrier || leg.vehicle.supplier || '', leg.transport)
  const Icon = car ? Car : ICON[leg.transport ?? 'air'] ?? Plane
  const date = ticket?.departDate ?? leg.proposedDate
  const time = ticket?.departTime ?? leg.proposedTime
  const fileName = `${m.code}-${DIRECTION_LABEL[leg.direction]}-${person.fullName}`.replace(/\s+/g, '-')
  const summary = [
    `${car ? 'خودروی' : 'بلیت'} ${DIRECTION_LABEL[leg.direction]} مأموریت ${m.code}`,
    `${leg.origin} ← ${leg.destination}`,
    `${shamsiLong(date)} ساعت ${faTime(time)}`,
    car ? [leg.vehicle.supplier, leg.vehicle.vehicleType, leg.vehicle.plate && `پلاک ${leg.vehicle.plate}`, leg.vehicle.driver && `راننده: ${leg.vehicle.driver}`].filter(Boolean).join(' · ')
      : [brand.name, ticket?.ticketNo && `شماره ${ticket.ticketNo}`, ticket?.seat && `صندلی ${ticket.seat}`].filter(Boolean).join(' · '),
    `مسافر: ${person.fullName}${car && others > 0 ? ` و ${faNum(others)} همراه` : ''}`,
  ].join('\n')

  async function image(): Promise<Blob | null> {
    if (!ref.current) return null
    const { default: html2canvas } = await import('html2canvas-pro')
    const canvas = await html2canvas(ref.current, { backgroundColor: null, scale: 2, useCORS: true })
    return new Promise((res) => canvas.toBlob((b) => res(b), 'image/png'))
  }
  /** send the card as an image to the applicant's Bale chat, through the bot */
  async function toBale() {
    setBusy(true); setNote(null)
    try {
      const blob = await image()
      if (!blob) throw new Error('تصویر کارت ساخته نشد.')
      const dataUrl = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(blob) })
      await baleSendPhoto(m.id, dataUrl, summary)
      setNote({ ok: true, text: 'کارت در بله برای متقاضی فرستاده شد.' })
    } catch (e) { setNote({ ok: false, text: e instanceof Error ? e.message : String(e) }) } finally { setBusy(false) }
  }
  async function share() {
    setBusy(true)
    try {
      const blob = await image()
      const file = blob ? new File([blob], `${fileName}.png`, { type: 'image/png' }) : null
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
      if (file && nav.share && nav.canShare?.({ files: [file] })) await nav.share({ files: [file], title: `کارت سفر ${m.code}`, text: summary })
      else if (nav.share) await nav.share({ title: `کارت سفر ${m.code}`, text: summary })
      else if (blob) download(blob)
    } catch { /* the share sheet was closed */ } finally { setBusy(false) }
  }
  async function save() {
    setBusy(true)
    try { const blob = await image(); if (blob) download(blob) } finally { setBusy(false) }
  }
  function download(blob: Blob) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${fileName}.png`; document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 4000)
  }

  return (
    <div className="ms-pass-wrap">
      <div ref={ref} className="ms-pass" style={{ ['--b1' as string]: brand.from, ['--b2' as string]: brand.to, ['--bi' as string]: brand.ink }}>
        <div className="ms-pass-main">
          <div className="ms-pass-band">
            <span className="ms-pass-brand"><Icon size={18} aria-hidden /> <b>{brand.name}</b></span>
            <span className="ms-pass-kind">{car ? 'کارت خودرو' : 'کارت سفر'} · {DIRECTION_LABEL[leg.direction]}</span>
          </div>
          <div className="ms-pass-route">
            <div><small>مبدأ</small><b>{leg.origin || '—'}</b><Clock t={time} /></div>
            <div className="ms-pass-line" aria-hidden><i /><Icon size={16} /><i /></div>
            <div><small>مقصد</small><b>{leg.destination || '—'}</b><Clock t={ticket?.arriveTime ?? null} /></div>
          </div>
          <dl className="ms-pass-grid">
            <div><dt>مسافر</dt><dd>{person.fullName}{car && others > 0 ? ` +${faNum(others)}` : ''}</dd></div>
            <div><dt>تاریخ</dt><dd>{shamsiLong(date)}</dd></div>
            {car ? (
              <>
                <div><dt>خودرو</dt><dd>{leg.vehicle.vehicleType || TRANSPORT_LABEL[leg.transport!]}</dd></div>
                <div><dt>پلاک</dt><dd>{leg.vehicle.plate || '—'}</dd></div>
                <div><dt>راننده</dt><dd>{leg.vehicle.driver || '—'}</dd></div>
              </>
            ) : (
              <>
                <div><dt>{leg.transport === 'air' ? 'شمارهٔ پرواز / بلیت' : 'شمارهٔ بلیت'}</dt><dd dir="ltr">{ticket?.ticketNo || '—'}</dd></div>
                <div><dt>{leg.transport === 'rail' ? 'کوپه / صندلی' : 'صندلی'}</dt><dd dir="ltr">{ticket?.seat || '—'}</dd></div>
                <div><dt>مأموریت</dt><dd dir="ltr">{m.code}</dd></div>
              </>
            )}
          </dl>
        </div>
        <div className="ms-pass-stub">
          <span className="ms-pass-code" dir="ltr">{brand.code}</span>
          <QRCodeSVG value={summary} size={74} bgColor="transparent" fgColor="#0f172a" level="L" />
          <small dir="ltr">{m.code}</small>
        </div>
      </div>
      <div className="ms-pass-acts ms-no-print">
        <button className="ms-btn ms-btn-sm ms-btn-primary" disabled={busy} onClick={toBale}>{busy ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <MessageCircle size={13} aria-hidden />} ارسال به بلهٔ متقاضی</button>
        <button className="ms-btn ms-btn-sm" disabled={busy} onClick={share}><Share2 size={13} aria-hidden /> اشتراک‌گذاری</button>
        <button className="ms-btn ms-btn-sm" disabled={busy} onClick={save}><Download size={13} aria-hidden /> ذخیرهٔ تصویر</button>
        {note && <p role={note.ok ? 'status' : 'alert'} className="w-full text-[11.5px]" style={{ color: note.ok ? 'var(--ms-good)' : 'var(--ms-bad)' }}>{note.text}</p>}
      </div>
    </div>
  )
}

/** «HH:MM» as three pieces, so it reads left to right in the page and in the saved image alike */
function Clock({ t }: { t: string | null | undefined }) {
  if (!t) return <span className="ms-pass-time">—</span>
  const [h, m] = faTime(t).split(':')
  return <span className="ms-pass-time" dir="ltr"><span>{h}</span><span>:</span><span>{m}</span></span>
}
