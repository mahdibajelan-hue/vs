import { useEffect, useRef, useState } from 'react'
import { Bus, Car, CheckCircle2, Download, Loader2, MessageCircle, Plane, Share2, TrainFront, type LucideIcon } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { faNum, shamsiLong } from '../../lib/fa'
import { DIRECTION_LABEL, isTicketed, TRANSPORT_LABEL, type Direction, type Leg, type Participant, type Ticket } from '../../lib/travel'
import { baleSendPhoto, loadCarrierLogos, type TravelData } from '../../repo/travelRepo'
import type { Mission } from '../../types'
import { faTime } from './inputs'
import { code128Widths } from '../../lib/barcode'
import { trimLogo } from '../../lib/trimLogo'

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
  useEffect(() => {
    let on = true
    // each logo without its blank margin, so it fills its box on the card (and in the image sent to Bale)
    loadCarrierLogos().then(async (m) => {
      const out = new Map<string, string>()
      await Promise.all([...m].map(async ([k, url]) => { const u = await trimLogo(url); if (u) out.set(k, u) }))
      if (on) setLogos(out)
    })
    return () => { on = false }
  }, [])
  return logos
}

/** every pass of these legs: one per traveller on a ticketed leg (with a ticket), one per car leg */
export function BoardingPasses({ m, t, legs, review = null, onSent }: { m: Mission; t: TravelData; legs: Leg[]; review?: Direction[] | null; onSent?: () => void }) {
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
  async function sendPicked(keys: Set<string> = picked) {
    setBusy(true); setReport(null)
    const sent = new Map<string, number>(), missing = new Set<string>(), greeted = new Set<string>()
    try {
      for (const d of passes.filter((p) => keys.has(p.key))) {
        const el = nodes.current.get(d.key)
        if (!el) continue
        const to = [...new Set([m.requesterId, ...(d.person.userId ? [d.person.userId] : [])])]
        const greet = to.filter((id) => !greeted.has(id))
        greet.forEach((id) => greeted.add(id))
        const r = await baleSendPhoto(m.id, await cardImage(el), passSummary(m, d, others), to, { ticketId: d.ticket?.id, greet })
        r.sent.forEach((n) => sent.set(n, (sent.get(n) ?? 0) + 1))
        r.notLinked.forEach((n) => missing.add(n))
      }
      const got = [...sent].map(([n, k]) => `${n} (${faNum(k)} کارت)`).join('، ')
      if (sent.size > 0) onSent?.()
      setReport({ ok: sent.size > 0, text: [got && `در بله فرستاده شد برای: ${got}.`, missing.size ? `${[...missing].join('، ')} هنوز حساب بله را وصل نکرده‌اند.` : ''].filter(Boolean).join(' ') || 'کارتی فرستاده نشد.' })
    } catch (e) {
      setReport({ ok: false, text: e instanceof Error ? e.message : String(e) })
    } finally { setBusy(false) }
  }

  // the cards of the tickets support has just recorded: checked against the tickets before anything goes to Bale
  const fresh = review ? passes.filter((p) => review.includes(p.leg.direction)) : []
  return (
    <section aria-label="کارت‌های سفر">
      {fresh.length > 0 && (
        <div className="ms-review" role="region" aria-label="پیش‌نمایش پیش از ارسال">
          <div className="min-w-0">
            <b className="text-[13.5px]">پیش‌نمایش پیش از ارسال به بله</b>
            <p className="ms-ink2 text-[12px] leading-6">نام مسافر، تاریخ، ساعت، شرکت و شمارهٔ {faNum(fresh.length)} کارت زیر را با اصل بلیت تطبیق دهید. پس از تأیید، پیام «همکار گرامی، سلام» و کارت‌ها برای متقاضی و هر مسافر فرستاده می‌شود.</p>
          </div>
          <button className="ms-btn ms-btn-primary" disabled={busy} onClick={() => sendPicked(new Set(fresh.map((p) => p.key)))}>
            {busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <CheckCircle2 size={15} aria-hidden />} اطلاعات صحیح است، ارسال شود
          </button>
        </div>
      )}
      <div className="ms-passbar">
        <b className="text-[13.5px]">کارت‌های سفر ({faNum(passes.length)})</b>
        <label className="ms-passbar-all"><input type="checkbox" checked={all} onChange={() => setPicked(all ? new Set() : new Set(passes.map((p) => p.key)))} /> انتخاب همه</label>
        <button className="ms-btn ms-btn-primary ms-btn-sm" disabled={busy || picked.size === 0} onClick={() => sendPicked()}>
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
/**
 * The card as a PNG: captured with transparent corners, the two tear-off cut-outs punched out of the picture itself
 * (the renderer cannot draw CSS masks), then laid on a deep navy surface with a margin and a soft shadow, so the rounded
 * corners and the cut-outs read clearly in any viewer.
 */
async function cardImage(el: HTMLElement): Promise<string> {
  // a card scrolled far out of view can come out empty; bring it into view first
  el.scrollIntoView({ block: 'nearest' })
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  // phones cap the memory all canvases may use: after several big cards the browser hands back black canvases.
  // Each picture is checked, and a blank one is made again at a lower resolution.
  for (const S of [3, 2, 1.5]) {
    const url = await renderCard(el, S)
    if (url) return url
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error('تصویر کارت ساخته نشد؛ صفحه را تازه کنید و دوباره بفرستید.')
}

/** one capture at scale S; null when the browser returned an empty or black picture */
async function renderCard(el: HTMLElement, S: number): Promise<string | null> {
  const { default: html2canvas } = await import('html2canvas-pro')
  const box = el.getBoundingClientRect()
  const stub = el.querySelector('.ms-pass-stub')?.getBoundingClientRect()
  // the dashed line runs along the stub's inner edge (the stub sits on the left in this right-to-left card)
  const lineX = stub ? stub.right - box.left - 1 : 83
  const card = await html2canvas(el, {
    backgroundColor: null, scale: S, useCORS: true,
    onclone: (_doc, clone) => {
      clone.style.setProperty('mask', 'none'); clone.style.setProperty('-webkit-mask', 'none')
      // an image that did not load would spoil the whole picture: leave it out
      const live = [...el.querySelectorAll('img')]
      clone.querySelectorAll('img').forEach((img, i) => { const o = live[i]; if (!o || !o.complete || !o.naturalWidth) img.remove() })
    },
  })
  const out = document.createElement('canvas')
  try {
    const c = card.getContext('2d')
    if (!c || !card.width || !card.height || blank(c, card.width, card.height)) return null
    c.setTransform(1, 0, 0, 1, 0, 0) // the renderer leaves its own scale on the context
    c.globalCompositeOperation = 'destination-out'
    for (const y of [0, card.height]) { c.beginPath(); c.ellipse(lineX * S, y, 10 * S, 9 * S, 0, 0, Math.PI * 2); c.fill() }
    const pad = Math.round(26 * S)
    out.width = card.width + pad * 2; out.height = card.height + pad * 2
    const o = out.getContext('2d')
    if (!o) return null
    const g = o.createLinearGradient(0, 0, out.width, out.height)
    g.addColorStop(0, '#16213a'); g.addColorStop(1, '#0b1222')
    o.fillStyle = g; o.fillRect(0, 0, out.width, out.height)
    o.shadowColor = 'rgba(0, 0, 0, 0.45)'; o.shadowBlur = 22 * S; o.shadowOffsetY = 8 * S
    o.drawImage(card, pad, pad)
    if (blank(o, out.width, out.height)) return null
    return out.toDataURL('image/png')
  } finally {
    // hand the memory back at once, or the next cards run out of it
    card.width = card.height = 0
    out.width = out.height = 0
  }
}

/** the card body is light: a capture whose middle is transparent or nearly black failed */
function blank(c: CanvasRenderingContext2D, w: number, h: number): boolean {
  const d = c.getImageData(Math.floor(w * 0.35), Math.floor(h * 0.3), Math.max(1, Math.floor(w * 0.3)), Math.max(1, Math.floor(h * 0.4))).data
  let lit = 0, n = 0
  for (let i = 0; i < d.length; i += 4 * 37) { n++; if (d[i + 3] > 200 && d[i] + d[i + 1] + d[i + 2] > 360) lit++ }
  return lit < n * 0.3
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
      : [brand.name, ticket?.flightNo && `پرواز ${ticket.flightNo}`, ticket?.ticketNo && `بلیت ${ticket.ticketNo}`, ticket?.seat && `صندلی ${ticket.seat}`].filter(Boolean).join(' · '),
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
      const r = await baleSendPhoto(m.id, await cardImage(ref.current), summary, to, { ticketId: ticket?.id, greet: true })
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

  return (
    <div className={`ms-pass-wrap ${picked ? 'is-picked' : ''}`}>
      <div ref={(el) => { ref.current = el; refCard(el) }} className="ms-pass" style={{ ['--b1' as string]: brand.from, ['--b2' as string]: brand.to, ['--bi' as string]: brand.ink }}>
        <div className="ms-pass-main">
          <div className="ms-pass-band">
            <span className="ms-pass-brand">
              {logo ? <span className="ms-pass-logo"><img src={logo} alt={brand.name} crossOrigin="anonymous" /></span> : <Icon size={20} aria-hidden />}
              <b>{brand.name}</b>
            </span>
            <span className="ms-pass-kind">{car ? 'کارت خودرو' : 'کارت سفر'} · {DIRECTION_LABEL[leg.direction]}</span>
          </div>
          {logo ? <img className="ms-pass-water is-logo" src={logo} alt="" crossOrigin="anonymous" aria-hidden /> : <Icon className="ms-pass-water" size={120} strokeWidth={1} aria-hidden />}
          <div className="ms-pass-route">
            <div><small>مبدأ</small><b>{leg.origin || '—'}</b><Clock t={time} /></div>
            <div className="ms-pass-line" aria-hidden><i /><Icon size={18} /><i /></div>
            <div><small>مقصد</small><b>{leg.destination || '—'}</b><Clock t={ticket?.arriveTime ?? null} /></div>
          </div>
          <dl className="ms-pass-grid">
            <div className={leg.transport === 'air' && !car ? '' : 'is-wide'}><dt>مسافر</dt><dd>{person.fullName}{car && others > 0 ? ` +${faNum(others)}` : ''}</dd></div>
            {/* flight: the flight and ticket numbers stacked in the left column, beside the passenger and the date */}
            {leg.transport === 'air' && !car && <div><dt>شمارهٔ پرواز</dt><dd dir="ltr">{ticket?.flightNo || '—'}</dd></div>}
            <div><dt>تاریخ</dt><dd>{shamsiLong(date)}</dd></div>
            {leg.transport === 'air' && !car && <div><dt>شمارهٔ بلیت</dt><dd dir="ltr" className="is-long">{ticket?.ticketNo || '—'}</dd></div>}
            {car ? (
              <>
                <div><dt>خودرو</dt><dd>{leg.vehicle.vehicleType || TRANSPORT_LABEL[leg.transport!]}</dd></div>
                <div><dt>پلاک</dt><dd>{leg.vehicle.plate || '—'}</dd></div>
                <div><dt>راننده</dt><dd>{leg.vehicle.driver || '—'}</dd></div>
              </>
            ) : (
              <>
                {leg.transport === 'air' ? (
                  <>
                    <div className="is-wide ms-pass-notice"><dd>حضور در فرودگاه ۱ ساعت قبل از پرواز الزامی است.<br />طرح خط ششم سراسری</dd></div>
                  </>
                ) : (
                  <>
                    <div><dt>شمارهٔ بلیت</dt><dd dir="ltr">{ticket?.ticketNo || '—'}</dd></div>
                    <div><dt>{leg.transport === 'rail' ? 'کوپه / صندلی' : 'صندلی'}</dt><dd dir="ltr" className="is-big">{ticket?.seat || '—'}</dd></div>
                  </>
                )}
              </>
            )}
          </dl>
          {!car && <ETicket code={m.code} />}
        </div>
        <div className="ms-pass-stub">
          <span className="ms-pass-code" dir="ltr">{brand.code}</span>
          <span className="ms-pass-qr"><QRCodeSVG value={summary} size={58} bgColor="#ffffff" fgColor="#0f172a" level="L" /></span>
          <small dir="ltr">{m.code}</small>
        </div>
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

/** شناسهٔ الکترونیکی بلیت — a real Code 128 barcode of the mission order number, with the number printed under it */
function ETicket({ code }: { code: string }) {
  const widths = code128Widths(code)
  const total = widths.reduce((a, w) => a + w, 0)
  let x = 0
  const bars: { x: number; w: number }[] = []
  widths.forEach((w, i) => { if (i % 2 === 0) bars.push({ x, w }); x += w })
  return (
    <div className="ms-eticket">
      <div className="ms-eticket-head"><b dir="ltr">E-TICKET</b><span>شناسهٔ الکترونیکی بلیت</span></div>
      <svg className="ms-eticket-bars" viewBox={`-10 0 ${total + 20} 40`} preserveAspectRatio="none" shapeRendering="crispEdges" role="img" aria-label={`بارکد ${code}`}>
        {bars.map((b) => <rect key={b.x} x={b.x} y={0} width={b.w} height={40} fill="#0f172a" />)}
      </svg>
      <div className="ms-eticket-no"><span>شمارهٔ حکم مأموریت</span><b dir="ltr">{code}</b></div>
    </div>
  )
}

/** «HH:MM» as one left-to-right run in Latin digits, as on any boarding pass: the image renderer splits Persian digits around «:» */
function Clock({ t }: { t: string | null | undefined }) {
  return <span className="ms-pass-time" dir="ltr">{t ?? '—'}</span>
}
