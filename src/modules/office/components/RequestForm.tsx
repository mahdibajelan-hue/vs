import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarPlus, Check, Forward, Loader2, Send, Sparkles, X } from 'lucide-react'
import { JalaliDateTimeInput } from '../../../components/common/JalaliDateTimeInput'
import { useOfficeStore, type OfcRequest } from '../store/useOfficeStore'
import { findConflicts, suggestSlots } from '../lib/schedule'
import { CHANNEL, MODE, REQUEST_STATUS, REQ_KIND, URGENCY, dateFa, dateTimeFa, fromLocalInput, timeFa, toLocalInput } from '../lib/labels'
import { Chip, Field, HistoryList, Note, Sheet } from './ui'

/**
 * A call or a meeting request. The office manager records it and sends it to the executive for a decision;
 * the executive accepts it (it becomes a meeting with the same details, no typing again), rejects it or refers it.
 */
export function RequestForm({ request, onClose, onOpenMeeting }: { request?: OfcRequest; onClose: () => void; onOpenMeeting?: (id: string) => void }) {
  const st = useOfficeStore()
  const boss = st.role === 'executive' || st.role === 'admin'
  const r = request
  const [f, setF] = useState({
    channel: r?.channel ?? 'phone', kind: r?.kind ?? 'meeting', requester_name: r?.requester_name ?? '', requester_role: r?.requester_role ?? '',
    requester_org: r?.requester_org ?? '', requester_phone: r?.requester_phone ?? '', subject: r?.subject ?? '', details: r?.details ?? '',
    urgency: r?.urgency ?? 'normal', meeting_mode: r?.meeting_mode ?? 'in_person', proposed: toLocalInput(r?.proposed_at), duration_min: r?.duration_min ?? 30,
  })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [convert, setConvert] = useState(false)
  const [convertAsk, setConvertAsk] = useState(0)
  const convertRef = useRef<HTMLDivElement>(null)
  // the time box opens at the top of the panel: bring it into view every time the button is pressed
  useEffect(() => { if (convert) convertRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, [convert, convertAsk])
  const [refer, setRefer] = useState(false)
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }))
  const closed = !!r && ['rejected', 'referred', 'closed'].includes(r.status)
  const phoneOk = !f.requester_phone.trim() || /^[0-9+()\- ۰-۹]{4,20}$/.test(f.requester_phone.trim())
  const valid = f.requester_name.trim().length >= 2 && f.subject.trim().length >= 2 && phoneOk

  const row = (): Partial<OfcRequest> => ({
    channel: f.channel as OfcRequest['channel'], kind: f.kind as OfcRequest['kind'], requester_name: f.requester_name.trim(), requester_role: f.requester_role.trim() || null,
    requester_org: f.requester_org.trim() || null, requester_phone: f.requester_phone.trim().replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))) || null,
    subject: f.subject.trim(), details: f.details.trim() || null, urgency: f.urgency as OfcRequest['urgency'], meeting_mode: f.meeting_mode as OfcRequest['meeting_mode'],
    proposed_at: f.proposed ? fromLocalInput(f.proposed) : null, duration_min: f.duration_min,
  })
  const run = async (fn: () => Promise<unknown>, done: string, close = true) => {
    setBusy(true); setErr(null); setOk(null)
    try { await fn(); setOk(done); if (close) setTimeout(onClose, 450) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  const save = (extra: Partial<OfcRequest> = {}, done = 'ذخیره شد') => {
    if (!valid) { setErr(!phoneOk ? 'شمارهٔ تلفن درست نیست' : 'نام درخواست‌کننده و موضوع را بنویسید'); return }
    return run(() => st.saveRequest({ ...(r ? { id: r.id } : {}), ...row(), ...extra }), done)
  }

  const meeting = r?.meeting_id ? st.meetings.find((m) => m.id === r.meeting_id) : null
  return (
    <Sheet title={r ? `${r.code} — ${r.requester_name}` : 'تماس یا درخواست تازه'} sub={r ? `${REQUEST_STATUS[r.status].fa} — ${dateTimeFa(r.received_at)}` : 'ثبت سریع؛ بقیهٔ جزئیات را بعداً هم می‌شود افزود'} onClose={onClose}
      footer={!closed && (
        <div className="ofc-foot-row">
          <button type="button" className="ofc-btn is-primary" disabled={busy} onClick={() => void save()}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}{r ? 'ذخیره' : 'ثبت'}</button>
          {!boss && (!r || r.status === 'new') && f.kind === 'meeting' && <button type="button" className="ofc-btn" disabled={busy} onClick={() => void save({ status: 'awaiting_decision' }, 'برای تصمیم مجری طرح فرستاده شد')}><Send size={15} /> برای تصمیم مجری</button>}
          {r && !r.meeting_id && f.kind === 'meeting' && <button type="button" className="ofc-btn is-ok" disabled={busy} onClick={() => { setConvert(true); setConvertAsk((n) => n + 1) }}><CalendarPlus size={15} /> {boss ? 'پذیرش و تعیین وقت' : 'پیشنهاد وقت جلسه'}</button>}
          {r && boss && r.status !== 'approved' && <button type="button" className="ofc-btn is-danger" disabled={busy} onClick={() => { const n = window.prompt('دلیل رد درخواست (برای پاسخ به درخواست‌کننده):'); if (n !== null) void save({ status: 'rejected', decision_note: n.trim() || null }, 'درخواست رد شد') }}><X size={15} /> رد</button>}
          {r && <button type="button" className="ofc-btn is-ghost" disabled={busy} onClick={() => setRefer(true)}><Forward size={15} /> ارجاع</button>}
          {r && f.kind !== 'meeting' && <button type="button" className="ofc-btn is-ghost" disabled={busy} onClick={() => { const n = window.prompt('نتیجه (اختیاری):'); if (n !== null) void save({ status: 'closed', decision_note: n.trim() || null }, 'بسته شد') }}>انجام شد و بسته شود</button>}
        </div>
      )}>
      <Note ok={ok} err={err} />
      {r?.contact_archived_at && <p className="ofc-hint">اطلاعات تماس طبق دورهٔ نگهداری بایگانی و پاک شده است.</p>}
      {meeting && <p className="ofc-hint">جلسهٔ ساخته‌شده: <button type="button" className="ofc-link" onClick={() => onOpenMeeting?.(meeting.id)}>{meeting.code} — {dateTimeFa(meeting.starts_at)}</button></p>}
      {refer && r && <ReferBox onSave={(to, note) => { setRefer(false); void save({ status: 'referred', referred_to: to, decision_note: note || null }, 'ارجاع شد') }} onCancel={() => setRefer(false)} />}
      {convert && r && <div ref={convertRef}><ConvertBox request={r} onDone={(id) => { setConvert(false); setOk(boss ? 'جلسه ساخته و تأیید شد' : 'جلسه ساخته شد و برای تأیید مجری طرح فرستاده شد'); if (id && onOpenMeeting) setTimeout(() => onOpenMeeting(id), 500) }} onCancel={() => setConvert(false)} /></div>}

      <div className="ofc-form">
        <Field label="نوع"><select className="ofc-input" value={f.kind} disabled={closed} onChange={(e) => set('kind', e.target.value as OfcRequest['kind'])}>{Object.entries(REQ_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="کانال"><select className="ofc-input" value={f.channel} disabled={closed} onChange={(e) => set('channel', e.target.value as OfcRequest['channel'])}>{Object.entries(CHANNEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="نام درخواست‌کننده" required><input className="ofc-input" value={f.requester_name} maxLength={120} disabled={closed} onChange={(e) => set('requester_name', e.target.value)} /></Field>
        <Field label="تلفن" hint={phoneOk ? 'پس از یک سال از بسته شدن پاک می‌شود' : 'فقط رقم، فاصله، + و خط تیره'}><input className="ofc-input" dir="ltr" inputMode="tel" value={f.requester_phone} disabled={closed} onChange={(e) => set('requester_phone', e.target.value)} aria-invalid={!phoneOk} /></Field>
        <Field label="سمت"><input className="ofc-input" value={f.requester_role} disabled={closed} onChange={(e) => set('requester_role', e.target.value)} /></Field>
        <Field label="سازمان"><input className="ofc-input" value={f.requester_org} disabled={closed} onChange={(e) => set('requester_org', e.target.value)} /></Field>
        <Field label="موضوع" required wide><input className="ofc-input" value={f.subject} maxLength={300} disabled={closed} onChange={(e) => set('subject', e.target.value)} /></Field>
        <Field label="شرح" wide><textarea className="ofc-input" rows={3} value={f.details} disabled={closed} onChange={(e) => set('details', e.target.value)} /></Field>
        <Field label="فوریت"><div className="ofc-seg" role="radiogroup" aria-label="فوریت">{Object.entries(URGENCY).map(([k, v]) => (
          <button key={k} type="button" role="radio" aria-checked={f.urgency === k} disabled={closed} className={f.urgency === k ? 'is-on' : ''} style={{ ['--c' as string]: v.c }} onClick={() => set('urgency', k as OfcRequest['urgency'])}>{v.fa}</button>
        ))}</div></Field>
        {f.kind === 'meeting' && <>
          <Field label="نحوهٔ ملاقات"><select className="ofc-input" value={f.meeting_mode} disabled={closed} onChange={(e) => set('meeting_mode', e.target.value as OfcRequest['meeting_mode'])}>{Object.entries(MODE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="زمان پیشنهادی درخواست‌کننده" wide><JalaliDateTimeInput value={f.proposed} onChange={(v) => set('proposed', v)} /></Field>
          <Field label="مدت لازم"><select className="ofc-input" value={f.duration_min} disabled={closed} onChange={(e) => set('duration_min', Number(e.target.value))}>{[15, 30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m} دقیقه</option>)}</select></Field>
        </>}
      </div>
      {r && (r.decision_note || r.referred_to) && <p className="ofc-hint">{r.referred_to ? `ارجاع به: ${r.referred_to} — ` : ''}{r.decision_note}</p>}
      {r && <><p className="ofc-hint">وضعیت: <Chip label={REQUEST_STATUS[r.status].fa} c={REQUEST_STATUS[r.status].c} /></p><HistoryList recordId={r.id} /></>}
    </Sheet>
  )
}

function ReferBox({ onSave, onCancel }: { onSave: (to: string, note: string) => void; onCancel: () => void }) {
  const [to, setTo] = useState('')
  const [note, setNote] = useState('')
  return (
    <div className="ofc-callout is-info">
      <b>ارجاع درخواست</b>
      <Field label="ارجاع به (واحد یا شخص)" required><input className="ofc-input" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
      <Field label="یادداشت"><input className="ofc-input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <div className="ofc-row"><button type="button" className="ofc-btn is-primary" disabled={!to.trim()} onClick={() => onSave(to.trim(), note.trim())}>ثبت ارجاع</button><button type="button" className="ofc-btn is-ghost" onClick={onCancel}>انصراف</button></div>
    </div>
  )
}

/** pick the time (free times are suggested) and turn the request into a meeting with the same details */
function ConvertBox({ request, onDone, onCancel }: { request: OfcRequest; onDone: (meetingId: string | null) => void; onCancel: () => void }) {
  const st = useOfficeStore()
  const dur = request.duration_min || 30
  const first = useMemo(() => {
    if (request.proposed_at && new Date(request.proposed_at).getTime() > Date.now()) return new Date(request.proposed_at).getTime()
    const s = st.settings ? suggestSlots(Date.now(), dur, st.meetings, st.missions, st.settings, 1)[0] : undefined
    return s?.start ?? Date.now() + 86400000
  }, [request.proposed_at, dur, st.settings, st.meetings, st.missions])
  const [s, setS] = useState(toLocalInput(new Date(first).toISOString()))
  const [location, setLocation] = useState('')
  const [link, setLink] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const startIso = fromLocalInput(s), endIso = startIso ? new Date(new Date(startIso).getTime() + dur * 60000).toISOString() : ''
  const conflicts = useMemo(() => (st.settings && startIso ? findConflicts({ starts_at: startIso, ends_at: endIso }, st.meetings, st.missions, st.settings) : []), [st.settings, st.meetings, st.missions, startIso, endIso])
  const slots = useMemo(() => (st.settings ? suggestSlots(Date.now(), dur, st.meetings, st.missions, st.settings, 4) : []), [st.settings, st.meetings, st.missions, dur])
  return (
    <div className="ofc-callout is-info">
      <b>تعیین وقت جلسه ({dur} دقیقه)</b>
      <Field label="شروع" required><JalaliDateTimeInput value={s} onChange={setS} /></Field>
      {conflicts.length > 0 && <p className="ofc-err">{conflicts.map((c) => c.title).join('؛ ')}</p>}
      <div className="ofc-slots"><span><Sparkles size={13} aria-hidden /> وقت‌های آزاد:</span>{slots.map((x) => (
        <button key={x.start} type="button" className="ofc-slot" onClick={() => setS(toLocalInput(new Date(x.start).toISOString()))}>{dateFa(x.start)} <b>{timeFa(x.start)}</b></button>
      ))}</div>
      {request.meeting_mode === 'online'
        ? <Field label="پیوند جلسهٔ برخط"><input className="ofc-input" dir="ltr" value={link} onChange={(e) => setLink(e.target.value)} /></Field>
        : <Field label="محل"><input className="ofc-input" value={location} onChange={(e) => setLocation(e.target.value)} /></Field>}
      {err && <p className="ofc-err">{err}</p>}
      <div className="ofc-row">
        <button type="button" className="ofc-btn is-primary" disabled={busy || !startIso} onClick={async () => {
          setBusy(true); setErr(null)
          try { onDone(await st.requestToMeeting(request.id, startIso, endIso, undefined, location.trim() || undefined, link.trim() || undefined)) } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
        }}>{busy ? <Loader2 size={15} className="animate-spin" /> : <CalendarPlus size={15} />} ساخت جلسه</button>
        <button type="button" className="ofc-btn is-ghost" onClick={onCancel}>انصراف</button>
      </div>
    </div>
  )
}
