import { useMemo, useState } from 'react'
import { CalendarPlus, Check, Link2, Loader2, Plus, Trash2, UsersRound } from 'lucide-react'
import { useOfficeStore, type OfcCommittee } from '../store/useOfficeStore'
import { ATTENDANCE_NEED, COMMITTEE_FREQ, WEEKDAY_FA, dateFa, dateTimeFa, numFa } from '../lib/labels'
import { at, dayKey, type Recurrence } from '../lib/schedule'
import { Chip, EmptyArt, Field, Note, Sheet, Toggle } from '../components/ui'
import { JalaliDateTimeInput } from '../../../components/common/JalaliDateTimeInput'

const norm = (t: string) => t.replace(/[\s‌‌]+/g, ' ').replace(/[يی]/g, 'ی').replace(/[كک]/g, 'ک').trim()

/**
 * «کارگروه‌ها و کمیته‌ها» (directive, section 3-4): the standing commitments of the executive, each with its organiser,
 * role, rhythm, usual day and time, place and how necessary the executive's presence is. Their meetings are planned
 * from here (a series in the calendar), and invitations that look like one of them are linked to it, so a session is
 * neither recorded twice nor forgotten.
 */
export function CommitteesPage({ onOpenMeeting }: { onOpenMeeting: (id: string) => void }) {
  const st = useOfficeStore()
  const [edit, setEdit] = useState<OfcCommittee | 'new' | null>(null)
  const [show, setShow] = useState<'active' | 'all'>('active')
  const rows = st.committees.filter((c) => show === 'all' || c.active)
  const now = Date.now()
  const stats = useMemo(() => new Map(st.committees.map((c) => {
    const ms = st.meetings.filter((m) => m.committee_id === c.id && m.status !== 'cancelled')
    const next = ms.filter((m) => new Date(m.starts_at).getTime() > now).sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0]
    const held = ms.filter((m) => m.status === 'done').length
    // invitations not yet linked whose title names this committee
    const loose = st.meetings.filter((m) => !m.committee_id && m.status !== 'cancelled' && new Date(m.starts_at).getTime() > now - 30 * 86400000 && norm(m.title).includes(norm(c.title)))
    return [c.id, { next, held, total: ms.length, loose }]
  })), [st.committees, st.meetings, now])

  return (
    <section className="ofc-stack">
      <div className="ofc-toolbar">
        <div className="ofc-row is-wrap">
          <select className="ofc-input" aria-label="نمایش" value={show} onChange={(e) => setShow(e.target.value as 'active' | 'all')}>
            <option value="active">کارگروه‌های فعال</option><option value="all">همه (با غیرفعال‌ها)</option>
          </select>
          <span className="ofc-hint">دعوت‌نامه‌های تازه با این فهرست تطبیق داده می‌شوند تا جلسه‌ای دو بار ثبت یا فراموش نشود.</span>
        </div>
        <div className="ofc-row is-wrap ofc-toolbar-end">
          <button type="button" className="ofc-btn is-primary" onClick={() => setEdit('new')}><Plus size={15} /> کارگروه تازه</button>
        </div>
      </div>
      {rows.length === 0 ? (
        <div className="ofc-empty"><EmptyArt icon={UsersRound} /><b>هنوز کارگروه یا کمیته‌ای ثبت نشده</b>
          <p>کارگروه‌ها و کمیته‌هایی که مجری طرح عضو آن‌هاست (مثلاً کارگروه بخشنامه‌ها) را با تناوب، روز و ساعت معمول ثبت کنید تا جلساتشان به‌عنوان تعهد مستمر در برنامه بیاید.</p>
          <button type="button" className="ofc-btn is-primary" onClick={() => setEdit('new')}><Plus size={15} /> ثبت نخستین کارگروه</button></div>
      ) : (
        <div className="ofc-table-wrap">
          <table className="ofc-table">
            <thead><tr><th>کارگروه</th><th>تناوب و زمان معمول</th><th className="ofc-hide-sm">نقش مجری</th><th>ضرورت حضور</th><th>جلسهٔ بعدی</th><th className="ofc-hide-sm">برگزارشده</th></tr></thead>
            <tbody>{rows.map((c) => {
              const x = stats.get(c.id)!
              return (
                <tr key={c.id} tabIndex={0} onClick={() => setEdit(c)} onKeyDown={(e) => { if (e.key === 'Enter') setEdit(c) }} className={c.active ? '' : 'is-faded'}>
                  <td><b>{c.title}</b><small>{c.code}{c.organizer ? ` · ${c.organizer}` : ''}{!c.active ? ' · غیرفعال' : ''}</small>
                    {x.loose.length > 0 && <small className="ofc-warn-t">{numFa(x.loose.length)} جلسهٔ هم‌نام هنوز به این کارگروه پیوند نخورده</small>}</td>
                  <td>{COMMITTEE_FREQ[c.frequency]}<small>{c.weekday != null ? WEEKDAY_FA[c.weekday] : ''}{c.usual_time ? ` ساعت ${numFa(c.usual_time.slice(0, 5))}` : ''} · {numFa(c.duration_min)} دقیقه</small></td>
                  <td className="ofc-hide-sm">{c.exec_role || '-'}</td>
                  <td><Chip label={ATTENDANCE_NEED[c.attendance_need]} c={c.attendance_need === 'required' ? '#b45309' : c.attendance_need === 'delegate' ? '#64748b' : '#0e7490'} /></td>
                  <td className="ofc-num">{x.next ? <button type="button" className="ofc-link" onClick={(e) => { e.stopPropagation(); onOpenMeeting(x.next!.id) }}>{dateTimeFa(x.next.starts_at)}</button> : c.active ? <span className="ofc-warn-t">برنامه‌ریزی نشده</span> : '-'}</td>
                  <td className="ofc-hide-sm ofc-num">{numFa(x.held)} از {numFa(x.total)}</td>
                </tr>
              )
            })}</tbody>
          </table>
        </div>
      )}
      {edit && <CommitteeForm committee={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} onOpenMeeting={onOpenMeeting} />}
    </section>
  )
}

/** the next date (on or after `from`) that falls on a weekday */
function nextWeekday(from: Date, weekday: number): string {
  const d = new Date(from); d.setHours(0, 0, 0, 0)
  while (d.getDay() !== weekday) d.setDate(d.getDate() + 1)
  return dayKey(d)
}

function CommitteeForm({ committee, onClose, onOpenMeeting }: { committee?: OfcCommittee; onClose: () => void; onOpenMeeting: (id: string) => void }) {
  const st = useOfficeStore()
  const boss = st.role === 'executive' || st.role === 'admin'
  const c = committee
  const [f, setF] = useState({
    title: c?.title ?? '', organizer: c?.organizer ?? '', exec_role: c?.exec_role ?? 'عضو', frequency: c?.frequency ?? 'monthly',
    weekday: c?.weekday ?? 6, usual_time: (c?.usual_time ?? '10:00').slice(0, 5), duration_min: c?.duration_min ?? 90, location: c?.location ?? '',
    attendance_need: c?.attendance_need ?? 'required', start_date: c?.start_date ?? '', end_date: c?.end_date ?? '', active: c?.active ?? true, notes: c?.notes ?? '',
  })
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }))
  const [busy, setBusy] = useState(false)
  const [ok, setOk] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [count, setCount] = useState(6)
  const run = async (fn: () => Promise<unknown>, done: string, close = false) => {
    setBusy(true); setErr(null); setOk(null)
    try { await fn(); setOk(done); if (close) setTimeout(onClose, 450) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  const row = (): Partial<OfcCommittee> => ({
    title: f.title.trim(), organizer: f.organizer.trim() || null, exec_role: f.exec_role.trim() || null, frequency: f.frequency as OfcCommittee['frequency'],
    weekday: f.frequency === 'irregular' ? null : f.weekday, usual_time: f.usual_time || null, duration_min: f.duration_min, location: f.location.trim() || null,
    attendance_need: f.attendance_need as OfcCommittee['attendance_need'], start_date: f.start_date || null, end_date: f.end_date || null, active: f.active, notes: f.notes.trim() || null,
  })
  const save = () => {
    if (f.title.trim().length < 2) { setErr('عنوان کارگروه را بنویسید'); return }
    if (f.start_date && f.end_date && f.end_date < f.start_date) { setErr('پایان عضویت پیش از آغاز آن است'); return }
    return run(() => st.saveCommittee({ ...(c ? { id: c.id } : {}), ...row() }), 'ذخیره شد', !c)
  }
  const future = c ? st.meetings.filter((m) => m.committee_id === c.id && m.status !== 'cancelled' && new Date(m.starts_at).getTime() > Date.now()) : []
  const next = future.slice().sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0]
  const loose = c ? st.meetings.filter((m) => !m.committee_id && m.status !== 'cancelled' && new Date(m.starts_at).getTime() > Date.now() - 30 * 86400000 && norm(m.title).includes(norm(c.title))) : []
  // plan the sessions: a series in the calendar from the usual day and time
  const plan = () => {
    if (!c || f.frequency === 'irregular' || !f.usual_time) return
    const first = nextWeekday(new Date(Math.max(Date.now() + 86400000, f.start_date ? new Date(f.start_date).getTime() : 0)), f.weekday)
    const [h, mi] = f.usual_time.split(':').map(Number)
    const s = at(first, h * 60 + mi), e = s + f.duration_min * 60000
    const rule: Recurrence = f.frequency === 'weekly' ? { freq: 'weekly', interval: 1 } : f.frequency === 'biweekly' ? { freq: 'weekly', interval: 2 }
      : f.frequency === 'quarterly' ? { freq: 'monthly', interval: 3 } : { freq: 'monthly', interval: 1 }
    const until = f.end_date || undefined
    return run(() => st.addMeetingSeries({
      title: c.title, kind: 'external', location: f.location.trim() || null, starts_at: new Date(s).toISOString(), ends_at: new Date(e).toISOString(),
      status: boss ? 'confirmed' : 'pending', priority_class: 'committee', committee_id: c.id, organizer: f.organizer.trim() || null, attendance_need: f.attendance_need,
    }, until ? { ...rule, until } : { ...rule, count }), `${until ? 'نوبت‌ها تا پایان عضویت' : `${numFa(count)} نوبت`} در تقویم ثبت شد${boss ? '' : ' و منتظر تأیید مجری طرح است'}`)
  }
  return (
    <Sheet title={c ? c.title : 'کارگروه یا کمیتهٔ تازه'} sub={c ? `${c.code} · ${COMMITTEE_FREQ[c.frequency]}` : 'تعهد مستمر مجری طرح'} onClose={onClose}
      footer={<div className="ofc-foot-row">
        <button type="button" className="ofc-btn is-primary" disabled={busy} onClick={() => void save()}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} {c ? 'ذخیره' : 'ثبت'}</button>
        {c && <button type="button" className="ofc-btn is-ghost" disabled={busy} onClick={() => { if (window.confirm('این کارگروه حذف شود؟ (اگر جلسه‌ای به آن پیوند خورده باشد، فقط غیرفعال‌کردن ممکن است)')) void run(() => st.deleteCommittee(c.id), 'حذف شد', true) }}><Trash2 size={15} /> حذف</button>}
      </div>}>
      <Note ok={ok} err={err} />
      <div className="ofc-form">
        <Field label="عنوان کارگروه یا کمیته" required wide><input className="ofc-input" value={f.title} maxLength={200} onChange={(e) => set('title', e.target.value)} /></Field>
        <Field label="سازمان برگزارکننده"><input className="ofc-input" value={f.organizer} onChange={(e) => set('organizer', e.target.value)} /></Field>
        <Field label="نقش مجری طرح"><input className="ofc-input" value={f.exec_role} placeholder="عضو، رئیس، دبیر…" onChange={(e) => set('exec_role', e.target.value)} /></Field>
        <Field label="تناوب برگزاری"><select className="ofc-input" value={f.frequency} onChange={(e) => set('frequency', e.target.value as typeof f.frequency)}>{Object.entries(COMMITTEE_FREQ).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        {f.frequency !== 'irregular' && <Field label="روز معمول"><select className="ofc-input" value={f.weekday} onChange={(e) => set('weekday', Number(e.target.value))}>{[6, 0, 1, 2, 3, 4, 5].map((d) => <option key={d} value={d}>{WEEKDAY_FA[d]}</option>)}</select></Field>}
        <Field label="ساعت معمول"><input className="ofc-input" type="time" dir="ltr" value={f.usual_time} onChange={(e) => set('usual_time', e.target.value)} /></Field>
        <Field label="مدت جلسه"><select className="ofc-input" value={f.duration_min} onChange={(e) => set('duration_min', Number(e.target.value))}>{[30, 45, 60, 90, 120, 150, 180, 240].map((m) => <option key={m} value={m}>{numFa(m)} دقیقه</option>)}</select></Field>
        <Field label="محل برگزاری"><input className="ofc-input" value={f.location} onChange={(e) => set('location', e.target.value)} /></Field>
        <Field label="میزان ضرورت حضور"><select className="ofc-input" value={f.attendance_need} onChange={(e) => set('attendance_need', e.target.value as typeof f.attendance_need)}>{Object.entries(ATTENDANCE_NEED).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="آغاز عضویت"><JalaliDateTimeInput label="آغاز عضویت" value={f.start_date ? `${f.start_date}T00:00` : ''} onChange={(v) => set('start_date', v.slice(0, 10))} /></Field>
        <Field label="پایان عضویت"><JalaliDateTimeInput label="پایان عضویت" value={f.end_date ? `${f.end_date}T00:00` : ''} onChange={(v) => set('end_date', v.slice(0, 10))} /></Field>
        <Toggle label="فعال" hint="کارگروه پایان‌یافته را غیرفعال کنید؛ سوابقش می‌ماند" checked={f.active} onChange={(v) => set('active', v)} />
        <Field label="یادداشت" wide><textarea className="ofc-input" rows={2} value={f.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
      </div>
      {c && <div className="ofc-callout is-info">
        <b><CalendarPlus size={15} aria-hidden /> جلسات در تقویم</b>
        {future.length > 0
          ? <span>{numFa(future.length)} جلسهٔ آینده ثبت شده است؛ نخستین: <button type="button" className="ofc-link" onClick={() => onOpenMeeting(next!.id)}>{dateTimeFa(next!.starts_at)}</button></span>
          : <span>هنوز جلسهٔ آینده‌ای برای این کارگروه در تقویم نیست.</span>}
        {f.frequency !== 'irregular' && f.active && <div className="ofc-row is-wrap">
          {!f.end_date && <><span>تعداد نوبت‌ها</span><input className="ofc-input ofc-n" type="number" min={1} max={24} aria-label="تعداد نوبت‌ها" value={count} onChange={(e) => setCount(Math.max(1, Math.min(24, Number(e.target.value) || 1)))} /></>}
          <button type="button" className="ofc-btn" disabled={busy} onClick={() => { if (future.length && !window.confirm('برای این کارگروه جلسهٔ آینده ثبت شده است؛ نوبت‌های تازه هم افزوده شود؟')) return; void plan() }}>
            <CalendarPlus size={15} /> ثبت نوبت‌ها در تقویم ({COMMITTEE_FREQ[f.frequency]}، {WEEKDAY_FA[f.weekday]} {numFa(f.usual_time)})</button>
        </div>}
        {f.end_date && <small>تا پایان عضویت ({dateFa(f.end_date)})</small>}
      </div>}
      {loose.length > 0 && <div className="ofc-callout is-warn">
        <b><Link2 size={15} aria-hidden /> جلسه‌های هم‌نام بدون پیوند</b>
        <ul>{loose.map((m) => <li key={m.id}>{m.code} · {m.title} · {dateTimeFa(m.starts_at)}{' '}
          <button type="button" className="ofc-link" disabled={busy} onClick={() => void run(() => st.saveMeeting({ id: m.id, committee_id: c!.id, priority_class: m.priority_class ?? 'committee' }), 'پیوند خورد')}>پیوند به این کارگروه</button></li>)}</ul>
      </div>}
    </Sheet>
  )
}
