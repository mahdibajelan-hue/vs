import { useMemo, useRef, useState } from 'react'
import { AlertTriangle, CalendarClock, Check, CheckCircle2, FileSignature, Gavel, Loader2, Send, Sparkles, XCircle } from 'lucide-react'
import { JalaliDateTimeInput } from '../../../components/common/JalaliDateTimeInput'
import { useOfficeStore, type OfcMeeting } from '../store/useOfficeStore'
import { blockAdvice, findConflicts, planOverlaps, suggestSlots, type Recurrence } from '../lib/schedule'
import { DayPlanner } from './DayPlanner'
import { PlanCheck } from './PlanCheck'
import { ATTENDANCE_NEED, PRIORITY_CLASS, REVIEW_AGENDA, MEETING_KIND, MEETING_STATUS, REQ_KIND, dateTimeFa, fromLocalInput, numFa, spanFa, timeFa, dateFa, toLocalInput } from '../lib/labels'
import { Attachment, Chip, Field, HistoryList, Note, Sheet, Toggle } from './ui'
import { InvitationSheet, issueCards } from './Invitation'
import { PersonPick } from './PersonPick'
import { matchUser } from '../minutes/fromMeeting'
import { Invitees, inviteeProblem, normPhone, rowsFrom, sameInvitees, type InviteeRow } from './Invitees'

const DURATIONS = [15, 30, 45, 60, 90, 120, 180]
const CONFLICT_FA = { overlap: 'هم‌زمانی', buffer: 'فاصلهٔ کمتر از حاشیهٔ زمانی', mission: 'مأموریت', off_hours: 'زمان کاری' } as const

/**
 * Add or edit a meeting / commitment. Conflicts (other meetings with the buffer, missions, working hours) are checked
 * while typing, with free times to pick from. A confirmed meeting is moved or cancelled only by the executive; the
 * office manager sends a change request instead, which the executive approves here too.
 */
export function MeetingForm({ meeting, initial, onClose, onMinutes }: { meeting?: OfcMeeting; initial?: Partial<OfcMeeting>; onClose: () => void; onMinutes?: (meetingId: string) => void }) {
  const st = useOfficeStore()
  const boss = st.role === 'executive' || st.role === 'admin'
  const base = meeting ?? initial ?? {}
  // a new meeting starts at the first free working time, not «the next hour» (which may be at night or on a busy slot)
  const startDefault = base.starts_at ?? (() => {
    const slot = st.settings ? suggestSlots(Date.now(), 60, st.meetings, st.missions, st.settings, 1)[0] : undefined
    if (slot) return new Date(slot.start).toISOString()
    const d = new Date(); d.setMinutes(0, 0, 0); d.setHours(d.getHours() + 1); return d.toISOString()
  })()
  const [f, setF] = useState({
    title: base.title ?? '', kind: base.kind ?? 'external', location: base.location ?? '', online_link: base.online_link ?? '',
    start: toLocalInput(startDefault), end: toLocalInput(base.ends_at ?? new Date(new Date(startDefault).getTime() + 60 * 60000).toISOString()),
    all_day: base.all_day ?? false, confidential: base.confidential ?? false, free_in_mission: base.free_in_mission ?? false,
    chair: base.chair ?? '', secretary: base.secretary ?? '',
    chair_id: base.chair_id ?? matchUser(st.directory, base.chair)?.user_id ?? null, secretary_id: base.secretary_id ?? matchUser(st.directory, base.secretary)?.user_id ?? null, agenda: base.agenda ?? '', notes: base.notes ?? '', outcome: base.outcome ?? '',
    attachment_path: base.attachment_path ?? null as string | null, change_reason: '',
    priority_class: base.priority_class ?? '', organizer: base.organizer ?? '', attendance_need: base.attendance_need ?? '',
    project_id: base.project_id ?? '', committee_id: base.committee_id ?? '', brief_needed: base.brief_needed ?? false, brief_received: base.brief_received ?? false,
  })
  const savedInv = useMemo(() => rowsFrom(meeting ? st.invites.filter((i) => i.meeting_id === meeting.id) : []), [st.invites, meeting])
  const [inv, setInv] = useState<InviteeRow[]>(savedInv)
  const invList = () => inv.map((r) => ({ name: r.name.trim(), phone: normPhone(r.phone), user_id: r.user_id, honorific: r.honorific ?? null, position: r.position?.trim() || null, org: r.org?.trim() || null, formal: !!r.formal }))
  // the office manager confirms meetings himself (the setting allows it) or refers them to the executive
  const canConfirm = boss || !!st.settings?.manager_can_confirm
  const invChanged = !sameInvitees(inv.map((r) => ({ ...r, phone: normPhone(r.phone) })), savedInv)
  const [rec, setRec] = useState<{ on: boolean; rule: Recurrence; mode: 'count' | 'until' }>({ on: false, rule: { freq: 'weekly', interval: 1, count: 4 }, mode: 'count' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [propose, setPropose] = useState<null | 'move' | 'cancel'>(null)
  const [inviteOpen, setInviteOpen] = useState(false)
  const isSession = !!meeting?.request_id && st.requests.find((q) => q.id === meeting.request_id)?.kind === 'session'
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }))
  const startsAt = fromLocalInput(f.start), endsAt = fromLocalInput(f.end)
  const durMin = startsAt && endsAt ? Math.round((new Date(endsAt).getTime() - new Date(startsAt).getTime()) / 60000) : 60
  const lockedTime = !!meeting && meeting.status === 'confirmed' && !boss
  const closed = !!meeting && (meeting.status === 'cancelled' || meeting.status === 'done')
  const sameT = (x: string, y: string) => new Date(x).getTime() === new Date(y).getTime()
  const timeChanged = !!meeting && !f.all_day && (!sameT(startsAt, meeting.starts_at) || !sameT(endsAt, meeting.ends_at))

  const conflicts = useMemo(() => (!st.settings || !startsAt || !endsAt ? [] : findConflicts(
    { id: meeting?.id, starts_at: startsAt, ends_at: endsAt, all_day: f.all_day, free_in_mission: f.free_in_mission }, st.meetings, st.missions, st.settings)),
  [st.settings, st.meetings, st.missions, startsAt, endsAt, f.all_day, f.free_in_mission, meeting?.id])
  const slots = useMemo(() => (!st.settings || conflicts.length === 0 ? [] : suggestSlots(Math.max(Date.now(), new Date(startsAt).setHours(0, 0, 0, 0)), Math.max(15, durMin), st.meetings, st.missions, st.settings, 4, 14, meeting?.id)),
  [conflicts.length, st.settings, st.meetings, st.missions, startsAt, durMin, meeting?.id])
  const hard = conflicts.some((c) => c.kind === 'overlap' || c.kind === 'mission')
  // the base daily plan: staff visits, contractors and project reviews have their own bands; focused work is kept free
  const want = f.priority_class === 'staff' ? 'internal' : f.priority_class === 'contractor' ? 'external' : f.priority_class === 'project_review' ? 'projects' : null
  const advice = !f.all_day && startsAt && endsAt ? blockAdvice(new Date(startsAt).getTime(), new Date(endsAt).getTime(), st.settings?.day_blocks ?? [], want) : { warn: null, note: null }
  // before a new time is saved: the bands of the base plan it takes and the clashes, confirmed at the top of the form
  const overlaps = !f.all_day && startsAt && endsAt ? planOverlaps(new Date(startsAt).getTime(), new Date(endsAt).getTime(), st.settings?.day_blocks ?? [], want) : []
  const checkKey = `${startsAt}|${endsAt}|${f.all_day}`
  const [ackKey, setAckKey] = useState('')
  const needsCheck = !closed && (!meeting || timeChanged) && (overlaps.length > 0 || conflicts.length > 0)
  const checked = !needsCheck || ackKey === checkKey
  const checkRef = useRef<HTMLDivElement>(null)
  const askCheck = () => { setErr('این زمان با برنامهٔ پایه یا برنامهٔ دیگری هم‌پوشانی دارد؛ در کادر بالای فرم آن را تأیید کنید تا ثبت شود.'); checkRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
  // a meeting of higher priority that this one overlaps (section 7): the office proposes moving the lower one
  const outranked = conflicts.filter((c) => c.kind === 'overlap' && c.id).map((c) => st.meetings.find((m) => m.id === c.id)).filter((m) => m && m.priority_class && f.priority_class
    && PRIORITY_CLASS[m.priority_class].rank !== PRIORITY_CLASS[f.priority_class].rank)
  const pickCommittee = (id: string) => {
    const c = st.committees.find((x) => x.id === id)
    setF((p) => ({ ...p, committee_id: id, ...(c ? { priority_class: p.priority_class || 'committee', title: p.title || c.title, organizer: p.organizer || (c.organizer ?? ''),
      location: p.location || (c.location ?? ''), attendance_need: p.attendance_need || c.attendance_need } : {}) }))
    if (c && !meeting && startsAt) set('end', toLocalInput(new Date(new Date(startsAt).getTime() + c.duration_min * 60000).toISOString()))
  }

  const pick = (s: number, e: number) => { setF((p) => ({ ...p, start: toLocalInput(new Date(s).toISOString()), end: toLocalInput(new Date(e).toISOString()) })) }
  const setDuration = (m: number) => { if (startsAt) set('end', toLocalInput(new Date(new Date(startsAt).getTime() + m * 60000).toISOString())) }

  const row = (): Partial<OfcMeeting> => ({
    title: f.title.trim(), kind: f.kind as OfcMeeting['kind'], location: f.location.trim() || null, online_link: f.online_link.trim() || null,
    starts_at: f.all_day ? new Date(new Date(startsAt).setHours(0, 0, 0, 0)).toISOString() : startsAt,
    ends_at: f.all_day ? new Date(new Date(startsAt).setHours(23, 59, 0, 0)).toISOString() : endsAt,
    all_day: f.all_day, confidential: f.confidential, free_in_mission: f.free_in_mission,
    chair: f.chair.trim() || null, secretary: f.secretary.trim() || null, chair_id: f.chair_id, secretary_id: f.secretary_id, agenda: f.agenda.trim() || null, notes: f.notes.trim() || null, outcome: f.outcome.trim() || null,
    attachment_path: f.attachment_path,
    priority_class: f.priority_class || null, organizer: f.organizer.trim() || null, attendance_need: f.attendance_need || null,
    project_id: f.project_id || null, committee_id: f.committee_id || null, brief_needed: f.brief_needed, brief_received: f.brief_received,
  })

  const run = async (fn: () => Promise<unknown>, done: string, close = true) => {
    setBusy(true); setErr(null); setOk(null)
    try { await fn(); setOk(done); if (close) setTimeout(onClose, 450) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  const valid = f.title.trim().length >= 2 && !!startsAt && (f.all_day || durMin > 0)

  const save = (refer = false) => {
    if (!valid) { setErr(durMin <= 0 ? 'پایان جلسه باید بعد از شروع آن باشد' : 'عنوان جلسه را بنویسید'); return }
    if (!checked) { askCheck(); return }
    const invErr = inviteeProblem(inv.map((r) => ({ ...r, phone: normPhone(r.phone) })))
    if (invErr) { setErr(invErr); return }
    // the invitees are saved after the meeting itself; the bot sends their invitations once the meeting is confirmed
    // each invitee's card is made before the bot is asked to send (it goes out with the invitation)
    const withInvites = async (ids: string[]) => { if (invChanged && ids.length) await st.saveInvites(ids, invList(), (x) => issueCards(x).then(() => undefined)) }
    const status = canConfirm && !refer ? 'confirmed' : 'pending'
    const sentNote = inv.length ? (status === 'confirmed' || meeting?.status === 'confirmed' ? '؛ کارت‌های دعوت در بله فرستاده می‌شود' : '؛ کارت‌های دعوت پس از تأیید فرستاده می‌شود') : ''
    if (!meeting) {
      if (rec.on) {
        if (rec.mode === 'until' && !rec.rule.until) { setErr('تاریخ پایان تکرار را انتخاب کنید'); return }
        return run(async () => withInvites((await st.addMeetingSeries({ ...row(), status }, rec.mode === 'count' ? { ...rec.rule, until: undefined } : { ...rec.rule, count: undefined })).map((m) => m.id)), 'جلسات تکراری ثبت شد' + sentNote)
      }
      return run(async () => withInvites([(await st.saveMeeting({ ...row(), status })).id]), (status === 'confirmed' ? 'جلسه ثبت و تأیید شد' : 'جلسه ثبت شد و برای تأیید به مجری طرح ارجاع شد') + sentNote)
    }
    if (timeChanged && meeting.status === 'confirmed' && !f.change_reason.trim()) { setErr('برای جابه‌جایی جلسهٔ تأییدشده دلیل را بنویسید'); return }
    return run(async () => { await st.saveMeeting({ id: meeting.id, ...row(), ...(timeChanged && meeting.status === 'confirmed' ? { change_reason: f.change_reason.trim() } : {}) }); await withInvites([meeting.id]) }, 'ذخیره شد' + (invChanged ? sentNote : ''))
  }
  const confirm = () => {
    if (!meeting) return
    if (isSession && (!f.chair_id || !f.secretary_id)) { setErr('پیش از تأیید، رئیس جلسه و دبیر جلسه را از کاربران سامانه انتخاب کنید'); return }
    if (!checked) { askCheck(); return }
    const invErr = inviteeProblem(inv.map((r) => ({ ...r, phone: normPhone(r.phone) })))
    if (invErr) { setErr(invErr); return }
    // what the office set in the form (time, chair, secretary, invitees) is saved with the confirmation
    // the details first, then the cards (made for what will be confirmed), then the confirmation — the bot sends at once
    return run(async () => {
      await st.saveMeeting({ id: meeting.id, ...row() })
      if (invChanged) await st.saveInvites([meeting.id], invList(), (x) => issueCards(x).then(() => undefined))
      else await issueCards([meeting.id], true).catch(() => 0)
      await st.saveMeeting({ id: meeting.id, status: 'confirmed' })
    }, 'جلسه تأیید شد' + (inv.length ? '؛ کارت‌های دعوت در بله فرستاده می‌شود' : ''))
  }
  const setStatus = (status: OfcMeeting['status'], reason?: string) => meeting && run(() => st.saveMeeting({ id: meeting.id, status, ...(reason ? { change_reason: reason } : {}), ...(status === 'done' ? { outcome: f.outcome.trim() || null } : {}) }),
    status === 'confirmed' ? 'جلسه تأیید شد' : status === 'cancelled' ? 'جلسه لغو شد' : 'ثبت شد')

  const pc = meeting?.pending_change
  const fromReq = meeting?.request_id ? st.requests.find((q) => q.id === meeting.request_id) : undefined
  const seriesPending = meeting?.series_id ? st.meetings.filter((m) => m.series_id === meeting.series_id && m.status === 'pending').length : 0
  return (
    <Sheet title={meeting ? meeting.title : 'جلسه یا تعهد تازه'} sub={meeting ? `${meeting.code} · ${MEETING_STATUS[meeting.status].fa}${meeting.series_id ? ' · جلسهٔ تکراری' : ''}` : canConfirm ? 'با «ثبت و تأیید» جلسه تأییدشده است؛ یا آن را برای تأیید به مجری طرح ارجاع دهید' : 'پس از ثبت، منتظر تأیید مجری طرح می‌ماند'} onClose={onClose}
      aside={!meeting && !f.all_day && st.settings ? <DayPlanner start={startsAt} minutes={Math.max(15, durMin)} cls={f.priority_class || null} inMission={f.free_in_mission} onPick={(iso) => { const s = new Date(iso).getTime(); pick(s, s + Math.max(15, durMin) * 60000) }} /> : undefined}
      footer={!closed && (
        <div className="ofc-foot-row">
          <button type="button" className="ofc-btn is-primary" disabled={busy} onClick={() => void save()}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}{meeting ? 'ذخیرهٔ تغییرات' : rec.on ? (canConfirm ? 'ثبت و تأیید جلسات تکراری' : 'ثبت جلسات تکراری') : canConfirm ? 'ثبت و تأیید جلسه' : 'ثبت جلسه'}</button>
          {!meeting && !boss && canConfirm && <button type="button" className="ofc-btn" disabled={busy} onClick={() => void save(true)}><Send size={15} /> ثبت و ارجاع به مجری برای تأیید</button>}
          {meeting && canConfirm && meeting.status === 'pending' && <button type="button" className="ofc-btn is-ok" disabled={busy} onClick={() => void confirm()}><CheckCircle2 size={15} /> تأیید جلسه</button>}
          {meeting && canConfirm && meeting.status === 'pending' && meeting.series_id && seriesPending > 1 && <button type="button" className="ofc-btn is-ok" disabled={busy} onClick={() => void run(() => st.confirmSeries(meeting.series_id!), 'همهٔ نوبت‌ها تأیید شد')}><CheckCircle2 size={15} /> تأیید {numFa(seriesPending)} نوبت</button>}
          {meeting && meeting.status === 'confirmed' && new Date(meeting.ends_at).getTime() < Date.now() + 3600000 && <button type="button" className="ofc-btn" disabled={busy} onClick={() => void setStatus('done')}>برگزار شد</button>}
          {meeting && (boss || meeting.status === 'pending') && <button type="button" className="ofc-btn is-danger" disabled={busy} onClick={() => {
            const r = meeting.status === 'confirmed' ? window.prompt('دلیل لغو جلسه:')?.trim() : 'لغو پیش از تأیید'
            if (r) void setStatus('cancelled', r)
          }}><XCircle size={15} /> لغو</button>}
          {meeting && lockedTime && !pc && <>
            <button type="button" className="ofc-btn" onClick={() => setPropose('move')}><CalendarClock size={15} /> درخواست جابه‌جایی</button>
            <button type="button" className="ofc-btn is-ghost" onClick={() => setPropose('cancel')}>درخواست لغو</button>
          </>}
        </div>
      )}>
      <div ref={checkRef}>{needsCheck && <PlanCheck overlaps={overlaps} clashes={conflicts} ok={ackKey === checkKey} onOk={(v) => { setAckKey(v ? checkKey : ''); if (v) setErr(null) }} note={advice.note} />}</div>
      <Note ok={ok} err={err} />
      {meeting && meeting.status !== 'cancelled' && (
        <div className="ofc-meet-docs">
          <button type="button" className="ofc-doc-btn" onClick={() => setInviteOpen(true)}><FileSignature size={18} aria-hidden /><span><b>دعوت‌نامه</b><small>نامهٔ رسمی و کارت تصویری برای مدعوین</small></span></button>
          {onMinutes && <button type="button" className="ofc-doc-btn" onClick={() => onMinutes(meeting.id)}><Gavel size={18} aria-hidden /><span><b>صورت‌جلسه</b><small>با اطلاعات همین جلسه: مدعوین، رئیس، دبیر و دستور جلسه</small></span></button>}
        </div>
      )}
      {inviteOpen && meeting && <InvitationSheet meeting={{ ...meeting, ...row(), id: meeting.id, code: meeting.code } as OfcMeeting} onClose={() => setInviteOpen(false)} />}
      {pc && (
        <div className="ofc-callout is-warn">
          <b>{pc.action === 'cancel' ? 'درخواست لغو این جلسه' : 'درخواست جابه‌جایی این جلسه'}</b>
          {pc.action === 'move' && pc.starts_at && pc.ends_at && <span>زمان پیشنهادی: {spanFa(pc.starts_at, pc.ends_at)}</span>}
          <span>دلیل: {pc.reason} · {dateTimeFa(pc.at)}</span>
          {boss ? (
            <div className="ofc-row">
              <button type="button" className="ofc-btn is-ok" disabled={busy} onClick={() => void run(() => st.decideChange(meeting!.id, true), 'تغییر اعمال شد')}>موافقت</button>
              <button type="button" className="ofc-btn is-ghost" disabled={busy} onClick={() => void run(() => st.decideChange(meeting!.id, false, window.prompt('یادداشت (اختیاری):') ?? undefined), 'درخواست رد شد')}>رد درخواست</button>
            </div>
          ) : <small>منتظر نظر مجری طرح</small>}
        </div>
      )}
      {propose && meeting && <ProposeBox meeting={meeting} action={propose} onDone={() => { setPropose(null); setOk('درخواست برای مجری طرح فرستاده شد') }} onCancel={() => setPropose(null)} />}
      {fromReq && <p className="ofc-hint">{REQ_KIND[fromReq.kind]} {fromReq.code} از {fromReq.requester_name}{fromReq.proposed_at ? ` · زمان درخواستی: ${dateTimeFa(fromReq.proposed_at)}` : ''}{meeting?.status === 'pending' ? ' · پیش از تأیید، روز و ساعت را می‌توانید اصلاح کنید' : ''}</p>}
      {meeting?.original_starts_at && <p className="ofc-hint">زمان اولیه: {spanFa(meeting.original_starts_at, meeting.original_ends_at ?? meeting.original_starts_at)}{meeting.change_reason ? `، دلیل تغییر: ${meeting.change_reason}` : ''}</p>}

      <div className="ofc-form">
        <Field label="عنوان" required wide><input className="ofc-input" value={f.title} maxLength={300} disabled={closed} onChange={(e) => set('title', e.target.value)} /></Field>
        <Field label="اولویت (دستورالعمل)" hint={f.priority_class ? `ردهٔ ${numFa(PRIORITY_CLASS[f.priority_class].rank)} از ۸` : 'برای حل تداخل‌ها و گزارش مصرف وقت'}>
          <select className="ofc-input" value={f.priority_class} disabled={closed} onChange={(e) => set('priority_class', e.target.value)}>
            <option value="">تعیین نشده</option>{Object.entries(PRIORITY_CLASS).map(([k, v]) => <option key={k} value={k}>{numFa(v.rank)}. {v.fa}</option>)}
          </select></Field>
        <Field label="نوع"><select className="ofc-input" value={f.kind} disabled={closed} onChange={(e) => set('kind', e.target.value as OfcMeeting['kind'])}>{Object.entries(MEETING_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Toggle label="تمام روز" hint="رویداد یا تعهد بدون ساعت" checked={f.all_day} disabled={closed || lockedTime} onChange={(v) => set('all_day', v)} />
        <Field label="شروع" required wide><JalaliDateTimeInput label="شروع" value={f.start} onChange={(v) => {
          const keep = durMin > 0 ? durMin : 60
          setF((p) => ({ ...p, start: v, end: v ? toLocalInput(new Date(new Date(fromLocalInput(v)).getTime() + keep * 60000).toISOString()) : p.end }))
        }} /></Field>
        {!f.all_day && <>
          <Field label="مدت"><select className="ofc-input" value={DURATIONS.includes(durMin) ? durMin : ''} disabled={closed || lockedTime} onChange={(e) => setDuration(Number(e.target.value))}>
            {!DURATIONS.includes(durMin) && <option value="">{durMin > 0 ? `${numFa(durMin)} دقیقه` : '-'}</option>}
            {DURATIONS.map((m) => <option key={m} value={m}>{m < 60 ? `${numFa(m)} دقیقه` : `${numFa(m / 60)} ساعت`}</option>)}
          </select></Field>
          <Field label="پایان"><JalaliDateTimeInput label="پایان" value={f.end} onChange={(v) => set('end', v)} /></Field>
        </>}
        {!closed && !needsCheck && advice.note && <p className="ofc-hint is-wide">{advice.note}</p>}
        {!closed && outranked.length > 0 && <p className="ofc-hint is-wide">ترتیب اولویت: {outranked.map((m) => `«${m!.title}» (${PRIORITY_CLASS[m!.priority_class!].fa})`).join('، ')} در برابر این جلسه ({PRIORITY_CLASS[f.priority_class].fa}). جلسهٔ کم‌اولویت‌تر با هماهنگی طرف مقابل جابه‌جا و علت آن ثبت شود؛ هیچ جلسهٔ رسمی بدون هماهنگی لغو نشود.</p>}
        {lockedTime && <p className="ofc-hint is-wide">زمان جلسهٔ تأییدشده را فقط مجری طرح تغییر می‌دهد؛ از «درخواست جابه‌جایی» استفاده کنید.</p>}
        {timeChanged && meeting?.status === 'confirmed' && boss && <Field label="دلیل جابه‌جایی" required wide><input className="ofc-input" value={f.change_reason} onChange={(e) => set('change_reason', e.target.value)} /></Field>}

        {!closed && conflicts.length > 0 && (
          <div className={`ofc-callout is-wide ${hard ? 'is-bad' : 'is-warn'}`} role="status">
            <b><AlertTriangle size={15} aria-hidden /> {hard ? 'این زمان تداخل دارد' : 'به این نکته‌ها توجه کنید'}</b>
            {!needsCheck && <ul>{conflicts.map((c, i) => <li key={i}><em>{CONFLICT_FA[c.kind]}:</em> {c.title}</li>)}</ul>}
            {needsCheck && <span>جزئیات تداخل در کادر بالای فرم آمده است؛ یکی از وقت‌های آزاد زیر را انتخاب کنید یا زمان را تأیید کنید.</span>}
            {slots.length > 0 && !lockedTime && <div className="ofc-slots"><span><Sparkles size={13} aria-hidden /> وقت‌های آزاد:</span>{slots.map((s) => (
              <button key={s.start} type="button" className="ofc-slot" onClick={() => pick(s.start, s.end)}>{dateFa(s.start)} <b>{timeFa(s.start)}</b></button>
            ))}</div>}
          </div>
        )}

        {(f.priority_class === 'ceo_ministry' || f.priority_class === 'committee' || f.committee_id || f.organizer) && <>
          <Field label="برگزارکننده / دعوت‌کننده"><input className="ofc-input" value={f.organizer} maxLength={200} disabled={closed} onChange={(e) => set('organizer', e.target.value)} /></Field>
          <Field label="ضرورت حضور مجری"><select className="ofc-input" value={f.attendance_need} disabled={closed} onChange={(e) => set('attendance_need', e.target.value)}>
            <option value="">تعیین نشده</option>{Object.entries(ATTENDANCE_NEED).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></Field>
        </>}
        {(f.priority_class === 'committee' || f.committee_id) && <Field label="کارگروه / کمیته"><select className="ofc-input" value={f.committee_id} disabled={closed} onChange={(e) => pickCommittee(e.target.value)}>
          <option value="">انتخاب کنید</option>{st.committees.filter((c) => c.active || c.id === f.committee_id).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select></Field>}
        <Field label="پروژه"><select className="ofc-input" value={f.project_id} disabled={closed} onChange={(e) => set('project_id', e.target.value)}>
          <option value="">بدون پروژه / عمومی</option>{st.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select></Field>
        <Field label="محل"><input className="ofc-input" value={f.location} disabled={closed} onChange={(e) => set('location', e.target.value)} /></Field>
        <Field label="پیوند جلسهٔ برخط" hint="با https:// شروع شود"><input className="ofc-input" dir="ltr" value={f.online_link} disabled={closed} onChange={(e) => set('online_link', e.target.value)} /></Field>
        <Field label="رئیس جلسه" required={isSession} hint={!f.chair_id && f.chair ? `ثبت پیشین: ${f.chair} — از کاربران انتخاب کنید` : isSession ? 'از کاربران سامانه؛ پیش از تأیید لازم است' : 'از کاربران سامانه'}>
          <PersonPick label="رئیس جلسه" value={f.chair_id} disabled={closed} onChange={(id, name) => setF((p) => ({ ...p, chair_id: id, chair: name ?? '' }))} /></Field>
        <Field label="دبیر جلسه" required={isSession} hint={!f.secretary_id && f.secretary ? `ثبت پیشین: ${f.secretary} — از کاربران انتخاب کنید` : 'از کاربران سامانه'}>
          <PersonPick label="دبیر جلسه" value={f.secretary_id} disabled={closed} onChange={(id, name) => setF((p) => ({ ...p, secretary_id: id, secretary: name ?? '' }))} /></Field>
        {meeting?.participants && <p className="ofc-hint is-wide">شرکت‌کنندگان (یادداشت پیشین): {meeting.participants}</p>}
        <Invitees projectId={f.project_id || null} meetingId={meeting?.id} rows={inv} onChange={setInv} disabled={closed} confirmed={boss || meeting?.status === 'confirmed'} />
        <Field label="دستور جلسه" wide>
          <textarea className="ofc-input" rows={f.agenda.split('\n').length > 3 ? 6 : 2} value={f.agenda} disabled={closed} onChange={(e) => set('agenda', e.target.value)} />
          {f.priority_class === 'project_review' && !closed && <button type="button" className="ofc-link" onClick={() => set('agenda', [f.agenda.trim(), ...REVIEW_AGENDA.map((x, i) => `${numFa(i + 1)}. ${x}`)].filter(Boolean).join('\n'))}>افزودن دستور جلسهٔ استاندارد پایش پروژه</button>}
        </Field>
        <Toggle label="خلاصه و مستندات پیش از جلسه لازم است" hint={`دفتر تا ${numFa(st.settings?.brief_hours ?? 2)} ساعت پیش از جلسه پیگیری می‌کند`} checked={f.brief_needed} disabled={closed} onChange={(v) => set('brief_needed', v)} />
        {f.brief_needed && <Toggle label="خلاصه و مستندات دریافت شد" checked={f.brief_received} disabled={closed} onChange={(v) => set('brief_received', v)} />}
        <Toggle label="محرمانه" hint="دیگران فقط «وقت محرمانه» می‌بینند" checked={f.confidential} disabled={closed} onChange={(v) => set('confidential', v)} />
        <Toggle label="ممکن در مأموریت" hint="مثلاً جلسهٔ برخط هنگام سفر" checked={f.free_in_mission} disabled={closed} onChange={(v) => set('free_in_mission', v)} />

        {!meeting && (
          <div className="ofc-rec is-wide">
            <Toggle label="جلسهٔ تکراری" hint="روزانه، هفتگی یا ماهانه" checked={rec.on} onChange={(v) => setRec((p) => ({ ...p, on: v }))} />
            {rec.on && <div className="ofc-row is-wrap">
              <select className="ofc-input" aria-label="تکرار" value={rec.rule.freq} onChange={(e) => setRec((p) => ({ ...p, rule: { ...p.rule, freq: e.target.value as Recurrence['freq'] } }))}>
                <option value="daily">روزانه</option><option value="weekly">هفتگی</option><option value="monthly">ماهانه (همان روز شمسی)</option>
              </select>
              <span>هر</span><input className="ofc-input ofc-n" type="number" min={1} max={12} aria-label="فاصلهٔ تکرار" value={rec.rule.interval} onChange={(e) => setRec((p) => ({ ...p, rule: { ...p.rule, interval: Number(e.target.value) || 1 } }))} />
              <select className="ofc-input" aria-label="پایان تکرار" value={rec.mode} onChange={(e) => setRec((p) => ({ ...p, mode: e.target.value as 'count' | 'until' }))}><option value="count">تعداد دفعات</option><option value="until">تا تاریخ</option></select>
              {rec.mode === 'count'
                ? <input className="ofc-input ofc-n" type="number" min={2} max={60} aria-label="تعداد" value={rec.rule.count ?? 4} onChange={(e) => setRec((p) => ({ ...p, rule: { ...p.rule, count: Number(e.target.value) || 2 } }))} />
                : <JalaliDateTimeInput label="تا" value={rec.rule.until ? `${rec.rule.until}T23:59` : ''} onChange={(v) => setRec((p) => ({ ...p, rule: { ...p.rule, until: v.slice(0, 10) } }))} />}
            </div>}
            {rec.on && <small>هر نوبت یک جلسهٔ جدا است و جداگانه جابه‌جا یا لغو می‌شود؛ تداخل هر نوبت در تقویم نشان داده می‌شود.</small>}
          </div>
        )}

        <Field label="دعوت‌نامه / پیوست" wide><Attachment path={f.attachment_path} onChange={(p) => set('attachment_path', p)} /></Field>
        <Field label="یادداشت" wide><textarea className="ofc-input" rows={2} value={f.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
        {meeting && (meeting.status === 'done' || new Date(meeting.starts_at).getTime() < Date.now()) && <Field label="نتیجهٔ جلسه" wide><textarea className="ofc-input" rows={2} value={f.outcome} onChange={(e) => set('outcome', e.target.value)} /></Field>}
      </div>
      {meeting && <><p className="ofc-hint">وضعیت: <Chip label={MEETING_STATUS[meeting.status].fa} c={MEETING_STATUS[meeting.status].c} /></p><HistoryList recordId={meeting.id} /></>}
    </Sheet>
  )
}

function ProposeBox({ meeting, action, onDone, onCancel }: { meeting: OfcMeeting; action: 'move' | 'cancel'; onDone: () => void; onCancel: () => void }) {
  const st = useOfficeStore()
  const [s, setS] = useState(toLocalInput(meeting.starts_at))
  const [e, setE] = useState(toLocalInput(meeting.ends_at))
  const [reason, setReason] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const conflicts = useMemo(() => (action === 'move' && st.settings && s && e ? findConflicts({ id: meeting.id, starts_at: fromLocalInput(s), ends_at: fromLocalInput(e) }, st.meetings, st.missions, st.settings) : []), [action, s, e, st.settings, st.meetings, st.missions, meeting.id])
  return (
    <div className="ofc-callout is-info">
      <b>{action === 'move' ? 'درخواست جابه‌جایی برای مجری طرح' : 'درخواست لغو برای مجری طرح'}</b>
      {action === 'move' && <div className="ofc-form">
        <Field label="شروع پیشنهادی" wide><JalaliDateTimeInput value={s} onChange={setS} /></Field>
        <Field label="پایان پیشنهادی" wide><JalaliDateTimeInput value={e} onChange={setE} /></Field>
        {conflicts.length > 0 && <p className="ofc-err is-wide">{conflicts.map((c) => c.title).join('؛ ')}</p>}
      </div>}
      <Field label="دلیل" required><input className="ofc-input" value={reason} onChange={(x) => setReason(x.target.value)} /></Field>
      {err && <p className="ofc-err">{err}</p>}
      <div className="ofc-row">
        <button type="button" className="ofc-btn is-primary" disabled={busy || !reason.trim()} onClick={async () => {
          setBusy(true); setErr(null)
          try { await st.proposeChange(meeting.id, action, action === 'move' ? fromLocalInput(s) : null, action === 'move' ? fromLocalInput(e) : null, reason.trim()); onDone() } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
        }}>فرستادن درخواست</button>
        <button type="button" className="ofc-btn is-ghost" onClick={onCancel}>انصراف</button>
      </div>
    </div>
  )
}
