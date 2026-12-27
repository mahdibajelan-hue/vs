import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CalendarPlus, Check, ClipboardCheck, Forward, Loader2, Send, Sparkles, X } from 'lucide-react'
import { JalaliDateTimeInput } from '../../../components/common/JalaliDateTimeInput'
import { useOfficeStore, type OfcRequest } from '../store/useOfficeStore'
import { blockAdvice, findConflicts, suggestInPlan, suggestSlots } from '../lib/schedule'
import { CHANNEL, CHECKLIST, MODE, REQUESTER_TYPE, REQUEST_STATUS, REQ_KIND, TOPIC_KIND, URGENCY, URGENT_REASON, dateFa, dateTimeFa, fromLocalInput, isMeetingKind, numFa, timeFa, toLocalInput } from '../lib/labels'
import { DayPlanner } from './DayPlanner'
import { Invitees, inviteeProblem, normPhone, type InviteeRow } from './Invitees'
import { PersonPick } from './PersonPick'
import { issueCards } from './Invitation'
import { Chip, Field, HistoryList, Note, Sheet, Toggle } from './ui'

/**
 * A call, a visit request («درخواست ملاقات») or a meeting request («درخواست جلسه», with invitees, a chair and a secretary set by the office). The office manager records it and sends it to the executive for a decision;
 * the executive accepts it (it becomes a meeting with the same details, no typing again), rejects it or refers it.
 */
export function RequestForm({ request, ask, onClose, onOpenMeeting }: { request?: OfcRequest; /** open on «تعیین وقت» */ ask?: boolean; onClose: () => void; onOpenMeeting?: (id: string) => void }) {
  const st = useOfficeStore()
  const boss = st.role === 'executive' || st.role === 'admin'
  // every request reaches the office manager first; he checks it and confirms it himself or refers it to the executive
  const decide = boss || !!st.settings?.manager_can_confirm
  // a request just recorded here stays open when its time is set in the same go
  const [madeId, setMadeId] = useState<string | null>(null)
  const r = request ?? (madeId ? st.requests.find((x) => x.id === madeId) : undefined)
  const [f, setF] = useState({
    channel: r?.channel ?? 'phone', kind: r?.kind ?? 'meeting', requester_name: r?.requester_name ?? '', requester_role: r?.requester_role ?? '',
    requester_org: r?.requester_org ?? '', requester_phone: r?.requester_phone ?? '', subject: r?.subject ?? '', details: r?.details ?? '',
    urgency: r?.urgency ?? 'normal', meeting_mode: r?.meeting_mode ?? 'in_person', proposed: toLocalInput(r?.proposed_at), duration_min: r?.duration_min ?? 30,
    requester_type: r?.requester_type ?? '', topic_kind: r?.topic_kind ?? '', project_id: r?.project_id ?? '',
    urgent_reasons: r?.urgent_reasons ?? [] as string[], brief_received: r?.brief_received ?? false,
  })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const canAsk = !!request && !request.meeting_id && isMeetingKind(request.kind) && !['rejected', 'referred', 'closed'].includes(request.status)
  const [convert, setConvert] = useState(!!ask && canAsk)
  // the time being considered while the meeting is set (the request keeps its own proposed time)
  const [when, setWhen] = useState(() => (ask && canAsk ? firstTime(request!) : ''))
  const [convertAsk, setConvertAsk] = useState(0)
  const convertRef = useRef<HTMLDivElement>(null)
  // the time box opens at the top of the panel: bring it into view every time the button is pressed (on a phone the day comes first)
  useEffect(() => { if (convert && !window.matchMedia('(max-width: 1000px)').matches) convertRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, [convert, convertAsk])
  const [refer, setRefer] = useState(false)
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }))
  const meet = isMeetingKind(f.kind)
  const closed = !!r && ['rejected', 'referred', 'closed'].includes(r.status)
  const phoneOk = !f.requester_phone.trim() || /^[0-9+()\- ۰-۹]{4,20}$/.test(f.requester_phone.trim())
  const valid = f.requester_name.trim().length >= 2 && f.subject.trim().length >= 2 && phoneOk

  const row = (): Partial<OfcRequest> => ({
    channel: f.channel as OfcRequest['channel'], kind: f.kind as OfcRequest['kind'], requester_name: f.requester_name.trim(), requester_role: f.requester_role.trim() || null,
    requester_org: f.requester_org.trim() || null, requester_phone: f.requester_phone.trim().replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))) || null,
    subject: f.subject.trim(), details: f.details.trim() || null, urgency: f.urgency as OfcRequest['urgency'], meeting_mode: f.meeting_mode as OfcRequest['meeting_mode'],
    proposed_at: f.proposed ? fromLocalInput(f.proposed) : null, duration_min: f.duration_min,
    requester_type: f.requester_type || null, topic_kind: f.topic_kind || null, project_id: f.project_id || null,
    urgent_reasons: f.urgency === 'urgent' ? f.urgent_reasons : [], brief_received: f.brief_received,
  })
  const run = async (fn: () => Promise<unknown>, done: string, close = true) => {
    setBusy(true); setErr(null); setOk(null)
    try { await fn(); setOk(done); if (close) setTimeout(onClose, 450) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  const save = (extra: Partial<OfcRequest> = {}, done = 'ذخیره شد', then?: (q: OfcRequest) => void) => {
    if (!valid) { setErr(!phoneOk ? 'شمارهٔ تلفن درست نیست' : 'نام درخواست‌کننده و موضوع را بنویسید'); return }
    // section 10: «urgent» is kept for what the directive calls urgent, and the reason is recorded
    if (f.urgency === 'urgent' && !f.urgent_reasons.length) { setErr('برای درخواست فوری، دست‌کم یکی از دلایل فوریت را انتخاب کنید'); return }
    return run(async () => { const q = await st.saveRequest({ ...(r ? { id: r.id } : {}), ...row(), ...extra }); then?.(q) }, done, !then)
  }

  const openConvert = (q: OfcRequest) => { setWhen(firstTime({ ...q, ...row() } as OfcRequest)); setConvert(true); setConvertAsk((n) => n + 1) }
  const mode = convert && !!r && !r.meeting_id
  // the executive's day stands beside the form while there is a time to decide on
  const planning = meet && !closed && !r?.meeting_id && !!st.settings
  const draft = { ...(r ?? {}), ...row() } as OfcRequest
  const meeting = r?.meeting_id ? st.meetings.find((m) => m.id === r.meeting_id) : null
  return (
    <Sheet title={r ? r.requester_name : 'تماس یا درخواست تازه'} sub={r ? `${r.code} · ${REQUEST_STATUS[r.status].fa} · ${dateTimeFa(r.received_at)}` : 'ثبت سریع؛ بقیهٔ جزئیات را بعداً هم می‌شود افزود'} onClose={onClose}
      aside={planning ? <DayPlanner start={fromLocalInput(mode ? when : f.proposed) || ''} minutes={f.duration_min} cls={classOf(draft)} onPick={(iso) => (mode ? setWhen(toLocalInput(iso)) : set('proposed', toLocalInput(iso)))} onOpenMeeting={onOpenMeeting} /> : undefined} asideOnPhone={mode}
      footer={!closed && (
        <div className="ofc-foot-row">
          <button type="button" className="ofc-btn is-primary" disabled={busy} onClick={() => void save()}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}{r ? 'ذخیره' : 'ثبت'}</button>
          {!boss && (!r || r.status === 'new') && meet && <button type="button" className="ofc-btn" disabled={busy} onClick={() => void save({ status: 'awaiting_decision' }, 'برای تصمیم مجری طرح فرستاده شد')}><Send size={15} /> برای تصمیم مجری</button>}
          {r && !r.meeting_id && meet && <button type="button" className="ofc-btn is-ok" disabled={busy || mode} onClick={() => openConvert(r)}><CalendarPlus size={15} /> {boss ? 'پذیرش و تعیین وقت' : 'بررسی و تعیین وقت'}</button>}
          {!r && meet && <button type="button" className="ofc-btn is-ok" disabled={busy} onClick={() => void save({}, 'ثبت شد؛ حالا وقت و مدعوین را تعیین کنید', (q) => { setMadeId(q.id); openConvert(q) })}><CalendarPlus size={15} /> ثبت و تعیین وقت</button>}
          {r && decide && r.status !== 'approved' && <button type="button" className="ofc-btn is-danger" disabled={busy} onClick={() => { const n = window.prompt('دلیل رد درخواست (برای پاسخ به درخواست‌کننده):'); if (n !== null) void save({ status: 'rejected', decision_note: n.trim() || null }, 'درخواست رد شد') }}><X size={15} /> رد</button>}
          {r && <button type="button" className="ofc-btn is-ghost" disabled={busy} onClick={() => setRefer(true)}><Forward size={15} /> ارجاع</button>}
          {r && !meet && <button type="button" className="ofc-btn is-ghost" disabled={busy} onClick={() => { const n = window.prompt('نتیجه (اختیاری):'); if (n !== null) void save({ status: 'closed', decision_note: n.trim() || null }, 'بسته شد') }}>انجام شد و بسته شود</button>}
        </div>
      )}>
      <Note ok={ok} err={err} />
      {r?.contact_archived_at && <p className="ofc-hint">اطلاعات تماس طبق دورهٔ نگهداری بایگانی و پاک شده است.</p>}
      {meeting && <p className="ofc-hint">جلسهٔ ساخته‌شده: <button type="button" className="ofc-link" onClick={() => onOpenMeeting?.(meeting.id)}>{meeting.code} · {dateTimeFa(meeting.starts_at)}</button></p>}
      {refer && r && <ReferBox onSave={(to, note) => { setRefer(false); void save({ status: 'referred', referred_to: to, decision_note: note || null }, 'ارجاع شد') }} onCancel={() => setRefer(false)} />}
      {mode && <div ref={convertRef}><ConvertBox request={draft} s={when} setS={setWhen} onDone={(id, confirmed) => { setConvert(false); setOk(confirmed ? 'جلسه ساخته و تأیید شد؛ کارت‌های دعوت در بله فرستاده می‌شود' : 'جلسه ساخته شد و برای تأیید به مجری طرح ارجاع شد'); if (id && onOpenMeeting) setTimeout(() => onOpenMeeting(id), 500) }} onCancel={() => setConvert(false)} /></div>}

      <Fold on={mode} title="جزئیات درخواست" sub={[f.requester_name, f.requester_org, f.subject].filter(Boolean).join(' · ')}>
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
        {f.urgency === 'urgent' && <Field label="دلیل فوریت" wide hint="طبق دستورالعمل، فقط این موارد فوری به شمار می‌آیند"><div className="ofc-row is-wrap">{Object.entries(URGENT_REASON).map(([k, v]) => (
          <label key={k} className={`ofc-pill ${f.urgent_reasons.includes(k) ? 'is-on' : ''}`}><input type="checkbox" disabled={closed} checked={f.urgent_reasons.includes(k)} onChange={() => set('urgent_reasons', f.urgent_reasons.includes(k) ? f.urgent_reasons.filter((x) => x !== k) : [...f.urgent_reasons, k])} />{v}</label>
        ))}</div></Field>}
        <Field label="گروه مراجعه‌کننده"><select className="ofc-input" value={f.requester_type} disabled={closed} onChange={(e) => set('requester_type', e.target.value)}>
          <option value="">تعیین نشده</option>{Object.entries(REQUESTER_TYPE).map(([k, v]) => <option key={k} value={k}>{v.fa}</option>)}
        </select></Field>
        <Field label="پروژهٔ مرتبط"><select className="ofc-input" value={f.project_id} disabled={closed} onChange={(e) => set('project_id', e.target.value)}>
          <option value="">بدون پروژه / عمومی</option>{st.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select></Field>
        <TypeAdvice type={f.requester_type} projectId={f.project_id} />
        {meet && <>
          <Field label={f.kind === 'session' ? 'نحوهٔ برگزاری' : 'نحوهٔ ملاقات'}><select className="ofc-input" value={f.meeting_mode} disabled={closed} onChange={(e) => set('meeting_mode', e.target.value as OfcRequest['meeting_mode'])}>{Object.entries(MODE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="روز و ساعت درخواستی" wide hint={closed || r?.meeting_id ? undefined : 'مسئول دفتر یا مجری طرح پیش از تأیید می‌تواند روز و ساعت را اصلاح کند'}>
            {closed || r?.meeting_id ? <input className="ofc-input" readOnly value={f.proposed ? dateTimeFa(fromLocalInput(f.proposed)) : 'تعیین نشده'} />
              : <JalaliDateTimeInput label="روز و ساعت درخواستی" value={f.proposed} onChange={(v) => set('proposed', v)} />}
          </Field>
          {r?.proposed_at && f.proposed && toLocalInput(r.proposed_at) !== f.proposed && <p className="ofc-hint is-wide">زمان پیشین: {dateTimeFa(r.proposed_at)} — با «ذخیره» یا «پذیرش و تعیین وقت» زمان تازه ثبت می‌شود.</p>}
          <Field label="ماهیت موضوع" hint={f.topic_kind ? `مدت پیشنهادی دستورالعمل: ${numFa(TOPIC_KIND[f.topic_kind].min)} تا ${numFa(TOPIC_KIND[f.topic_kind].max)} دقیقه` : undefined}>
            <select className="ofc-input" value={f.topic_kind} disabled={closed} onChange={(e) => { const k = e.target.value; setF((p) => ({ ...p, topic_kind: k, ...(k ? { duration_min: TOPIC_KIND[k].max } : {}) })) }}>
              <option value="">تعیین نشده</option>{Object.entries(TOPIC_KIND).map(([k, v]) => <option key={k} value={k}>{v.fa}</option>)}
            </select></Field>
          <Toggle label="خلاصهٔ موضوع و مستندات دریافت شد" hint="برای موضوعات اجرایی، قراردادی و مالی پیش از جلسه لازم است" checked={f.brief_received} disabled={closed} onChange={(v) => set('brief_received', v)} />
          <Field label="مدت لازم"><select className="ofc-input" value={f.duration_min} disabled={closed} onChange={(e) => set('duration_min', Number(e.target.value))}>{[10, 15, 20, 30, 45, 60, 90, 120, 180].map((m) => <option key={m} value={m}>{m} دقیقه</option>)}</select></Field>
        </>}
      </div>
      </Fold>
      {r && (r.decision_note || r.referred_to) && <p className="ofc-hint">{r.referred_to ? `ارجاع به: ${r.referred_to} · ` : ''}{r.decision_note}</p>}
      {r && <><p className="ofc-hint">وضعیت: <Chip label={REQUEST_STATUS[r.status].fa} c={REQUEST_STATUS[r.status].c} /></p><HistoryList recordId={r.id} /></>}
    </Sheet>
  )
}

/** while the time is being set, the request's own fields fold away under one line (they stay editable) */
function Fold({ on, title, sub, children }: { on: boolean; title: string; sub: string; children: ReactNode }) {
  return on ? <details className="ofc-check ofc-fold"><summary>{title}<small>{sub}</small></summary>{children}</details> : <>{children}</>
}

const wantOf = (q: OfcRequest) => (q.topic_kind === 'review' ? 'projects' : q.requester_type ? REQUESTER_TYPE[q.requester_type]?.block ?? null : null)
/** the priority class the meeting will get (the database gives it the same way) */
const classOf = (q: OfcRequest): string | null => ((q.urgent_reasons ?? []).some((x) => x === 'safety' || x === 'stoppage') ? 'crisis' : q.requester_type === 'senior' ? 'ceo_ministry' : q.requester_type === 'staff' ? 'staff'
  : ['contractor', 'consultant', 'vendor'].includes(q.requester_type ?? '') ? 'contractor' : q.topic_kind === 'review' ? 'project_review' : null)
/** the requested time when there is one; otherwise the first free time, in the requester's band of the base plan if possible */
function firstTime(q: OfcRequest): string {
  const { settings: s, meetings, missions } = useOfficeStore.getState(), dur = q.duration_min || 30
  if (q.proposed_at && new Date(q.proposed_at).getTime() > Date.now()) return toLocalInput(q.proposed_at)
  const x = s ? (suggestInPlan(Date.now(), dur, meetings, missions, s, s.day_blocks ?? [], wantOf(q), 1)[0] ?? suggestSlots(Date.now(), dur, meetings, missions, s, 1)[0]) : undefined
  return toLocalInput(new Date(x?.start ?? Date.now() + 86400000).toISOString())
}

/** what the directive says for this group of visitors (section 3), with the next review meeting of the project */
function TypeAdvice({ type, projectId }: { type: string; projectId: string }) {
  const st = useOfficeStore()
  const next = projectId ? st.meetings.filter((m) => m.project_id === projectId && m.priority_class === 'project_review' && ['pending', 'confirmed'].includes(m.status) && new Date(m.starts_at).getTime() > Date.now())
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0] : undefined
  const text = type === 'staff' ? 'پیش از اختصاص وقت بررسی شود که موضوع در اختیار مدیر واحد یا مدیر پروژه قابل حل نیست. موضوعات روتین ۱۰ تا ۱۵ دقیقه، در بازهٔ ملاقات‌های داخلی.'
    : type === 'contractor' || type === 'consultant' ? 'نام، سمت، شرکت، پروژه، تلفن و هدف دقیق ثبت شود؛ حضور مدیر پروژه یا کارشناس مسئول هماهنگ شود. مدت استاندارد ۲۰ تا ۳۰ دقیقه. ملاقات قراردادی یا مالی بدون خلاصه و مستندات برنامه‌ریزی نشود. دربارهٔ نتیجهٔ مذاکره به مراجعه‌کننده وعده داده نشود.'
    : type === 'vendor' ? 'نمایندگان فروشندگان ابتدا به واحد یا مسئول تخصصی مربوط هدایت شوند، مگر با نظر مجری طرح.'
    : type === 'senior' ? 'اولویت بالا: تاریخ، ساعت، محل، برگزارکننده، دستور جلسه و ضرورت حضور مجری ثبت و تداخل‌ها بی‌درنگ به مجری طرح اعلام شود.'
    : ''
  if (!text && !next) return null
  return <p className="ofc-hint is-wide ofc-advice">{text}{next && <><br /><b>جلسهٔ پایش این پروژه:</b> {next.code} · {dateTimeFa(next.starts_at)} — اگر موضوع در آن جلسه قابل طرح است، وقت جداگانه لازم نیست.</>}</p>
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

/**
 * pick the time (the requested one first, free times are suggested) and turn the request into a meeting with the same
 * details. Others can be invited beside the requester; for a session request the office also names the chair and the secretary.
 */
function ConvertBox({ request, s, setS, onDone, onCancel }: { request: OfcRequest; /** the time being considered, shared with the day beside the form */ s: string; setS: (v: string) => void; onDone: (meetingId: string | null, confirmed: boolean) => void; onCancel: () => void }) {
  const st = useOfficeStore()
  const session = request.kind === 'session'
  const dur = request.duration_min || 30
  const want = wantOf(request)
  const blocks = st.settings?.day_blocks ?? []
  const [location, setLocation] = useState('')
  const [link, setLink] = useState('')
  // the chair and the secretary are users of the system: by default the executive chairs and the office keeps the minutes
  const [chair, setChair] = useState<{ id: string | null; name: string }>({ id: st.settings?.executive_id ?? null, name: st.people.find((p) => p.id === st.settings?.executive_id)?.full_name ?? '' })
  const [secretary, setSecretary] = useState<{ id: string | null; name: string }>({ id: null, name: '' })
  const canConfirm = st.role === 'executive' || st.role === 'admin' || !!st.settings?.manager_can_confirm
  const [inv, setInv] = useState<InviteeRow[]>([])
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const boss = st.role === 'executive' || st.role === 'admin'
  const startIso = fromLocalInput(s), endIso = startIso ? new Date(new Date(startIso).getTime() + dur * 60000).toISOString() : ''
  const conflicts = useMemo(() => (st.settings && startIso ? findConflicts({ starts_at: startIso, ends_at: endIso }, st.meetings, st.missions, st.settings) : []), [st.settings, st.meetings, st.missions, startIso, endIso])
  const slots = useMemo(() => (st.settings ? suggestInPlan(Date.now(), dur, st.meetings, st.missions, st.settings, blocks, want, 4) : []), [st.settings, st.meetings, st.missions, dur, blocks, want])
  const advice = startIso ? blockAdvice(new Date(startIso).getTime(), new Date(endIso).getTime(), blocks, want) : { warn: null, note: null }
  // the ten questions of section 16: the system answers what it can, the office ticks the rest
  const auto: Record<string, boolean> = {
    details: request.requester_name.trim().length >= 2 && request.subject.trim().length >= 2 && (!!request.requester_phone || !!request.requester_org),
    no_mission: !conflicts.some((c) => c.kind === 'mission'), no_focus: !advice.warn,
    duration: !request.topic_kind || (dur >= TOPIC_KIND[request.topic_kind].min && dur <= TOPIC_KIND[request.topic_kind].max),
    buffer: !conflicts.some((c) => c.kind === 'overlap' || c.kind === 'buffer'), calendar: true,
  }
  const [ticks, setTicks] = useState<Record<string, boolean>>({ ...(request.checklist ?? {}), brief: request.brief_received || !!request.checklist?.brief })
  const answer = (k: string) => (k in auto ? auto[k] : !!ticks[k])
  const open = CHECKLIST.filter((c) => !answer(c.k))
  const create = async (confirm: boolean) => {
    if (session && (!chair.id || !secretary.id)) { setErr('رئیس جلسه و دبیر جلسه را از کاربران سامانه انتخاب کنید'); return }
    if (open.length && !window.confirm(`${numFa(open.length)} پرسش از چک‌لیست پیش از تأیید ملاقات پاسخ مثبت ندارد:\n• ${open.map((c) => c.fa).join('\n• ')}\n\nبا این حال جلسه ساخته شود؟`)) return
    // the clash is confirmed by name; the checklist (which only says «no clash») comes after
    const hit = conflicts.filter((c) => c.kind === 'overlap' || c.kind === 'mission')
    if (hit.length && !window.confirm(`این زمان با «${hit.map((c) => c.title).join('» و «')}» تداخل دارد.\n\nبا این حال جلسه در همین زمان گذاشته شود؟`)) return
    const list = inv.map((r) => ({ ...r, phone: normPhone(r.phone), position: r.position?.trim() || null, org: r.org?.trim() || null }))
    const invErr = inviteeProblem(list)
    if (invErr) { setErr(invErr); return }
    setBusy(true); setErr(null)
    try {
      // the request's own edits (the corrected day and time among them) are kept before it becomes a meeting
      await st.saveRequest({ id: request.id, kind: request.kind, proposed_at: request.proposed_at, duration_min: request.duration_min, meeting_mode: request.meeting_mode, subject: request.subject, details: request.details,
        requester_type: request.requester_type, topic_kind: request.topic_kind, project_id: request.project_id, urgent_reasons: request.urgent_reasons, brief_received: request.brief_received || !!ticks.brief,
        checklist: Object.fromEntries(CHECKLIST.map((c) => [c.k, answer(c.k)])) })
      // with invitees the meeting is made unconfirmed first: the cards are ready before the bot sends anything
      const later = confirm && list.length > 0
      const id = await st.requestToMeeting(request.id, startIso, endIso, undefined, location.trim() || undefined, link.trim() || undefined, confirm && !later)
      if (chair.id || secretary.id) await st.saveMeeting({ id, chair: chair.name || null, secretary: secretary.name || null, chair_id: chair.id, secretary_id: secretary.id })
      if (list.length) await st.saveInvites([id], list.map((r) => ({ name: r.name.trim(), phone: r.phone, user_id: r.user_id, honorific: r.honorific ?? null, position: r.position, org: r.org, formal: !!r.formal })), (x) => issueCards(x).then(() => undefined))
      if (later) await st.saveMeeting({ id, status: 'confirmed' })   // confirming the meeting settles the request (database)
      onDone(id, confirm)
    } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="ofc-callout is-info">
      <b>{session ? 'تعیین وقت و ترکیب جلسه' : 'تعیین وقت جلسه'} ({numFa(dur)} دقیقه)</b>
      {request.proposed_at && <small>روز و ساعت درخواستی: {dateTimeFa(request.proposed_at)} — در صورت نیاز اصلاح کنید یا روی برنامهٔ روز، وقت دیگری را بزنید.</small>}
      <Field label="شروع" required><JalaliDateTimeInput value={s} onChange={setS} /></Field>
      {advice.warn && <p className="ofc-err">برنامهٔ پایه: {numFa(advice.warn)}</p>}
      {advice.note && <p className="ofc-hint">{numFa(advice.note)}</p>}
      <div className="ofc-slots"><span><Sparkles size={13} aria-hidden /> وقت‌های آزاد{want ? ' (اول در بازهٔ مناسب برنامهٔ پایه)' : ''}:</span>{slots.map((x) => (
        <button key={x.start} type="button" className={`ofc-slot ${x.fit ? 'is-fit' : ''}`} onClick={() => setS(toLocalInput(new Date(x.start).toISOString()))}>{dateFa(x.start)} <b>{timeFa(x.start)}</b></button>
      ))}</div>
      {request.meeting_mode === 'online'
        ? <Field label="پیوند جلسهٔ برخط"><input className="ofc-input" dir="ltr" value={link} onChange={(e) => setLink(e.target.value)} /></Field>
        : <Field label="محل"><input className="ofc-input" value={location} onChange={(e) => setLocation(e.target.value)} /></Field>}
      {session && <div className="ofc-form">
        <Field label="رئیس جلسه" required hint="از کاربران سامانه"><PersonPick label="رئیس جلسه" value={chair.id} onChange={(id, name) => setChair({ id, name: name ?? '' })} /></Field>
        <Field label="دبیر جلسه" required hint="از کاربران سامانه"><PersonPick label="دبیر جلسه" value={secretary.id} onChange={(id, name) => setSecretary({ id, name: name ?? '' })} /></Field>
      </div>}
      <Invitees rows={inv} onChange={setInv} confirmed={boss} projectId={request.project_id} />
      <details className="ofc-check" open={open.length > 0}>
        <summary><ClipboardCheck size={14} aria-hidden /> چک‌لیست پیش از تأیید ملاقات — {open.length ? `${numFa(open.length)} مورد باز` : 'کامل'}</summary>
        <ul>{CHECKLIST.map((c) => (
          <li key={c.k} className={answer(c.k) ? 'is-ok' : ''}>
            <label><input type="checkbox" checked={answer(c.k)} disabled={c.k in auto} onChange={(e) => setTicks((t) => ({ ...t, [c.k]: e.target.checked }))} />{c.fa}</label>
            {c.k in auto && <small>{auto[c.k] ? 'بررسی خودکار' : 'بررسی خودکار: نیاز به اصلاح'}</small>}
          </li>
        ))}</ul>
      </details>
      {err && <p className="ofc-err">{err}</p>}
      <div className="ofc-row">
        {canConfirm && <button type="button" className="ofc-btn is-primary" disabled={busy || !startIso} onClick={() => void create(true)}>{busy ? <Loader2 size={15} className="animate-spin" /> : <CalendarPlus size={15} />} تأیید و ثبت جلسه</button>}
        {!boss && <button type="button" className={`ofc-btn ${canConfirm ? '' : 'is-primary'}`} disabled={busy || !startIso} onClick={() => void create(false)}><Send size={15} /> ثبت و ارجاع به مجری برای تأیید</button>}
        <button type="button" className="ofc-btn is-ghost" onClick={onCancel}>انصراف</button>
      </div>
    </div>
  )
}
