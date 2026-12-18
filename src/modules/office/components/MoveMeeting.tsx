import { useMemo, useState } from 'react'
import { ArrowLeft, Loader2, Send } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { useOfficeStore, type OfcMeeting } from '../store/useOfficeStore'
import { findConflicts, planOverlaps } from '../lib/schedule'
import { numFa, spanFa } from '../lib/labels'
import { PlanCheck } from './PlanCheck'
import { Field, Sheet } from './ui'

const WANT: Record<string, string> = { staff: 'internal', contractor: 'external', project_review: 'projects' }

/**
 * A meeting dropped on a new time in the calendar: the old and new times, what the new time takes from the base plan
 * or clashes with (confirmed first), the reason for a confirmed meeting, then one save that also tells everyone in Bale
 * (the invitees and requester through their invitations, the office staff and the executive through the staff notice).
 * The office manager cannot move a confirmed meeting himself: his move goes to the executive as a request.
 */
export function MoveMeeting({ meeting, startsAt, endsAt, onClose }: { meeting: OfcMeeting; startsAt: string; endsAt: string; onClose: (moved: boolean) => void }) {
  const st = useOfficeStore()
  const boss = st.role === 'executive' || st.role === 'admin'
  const confirmed = meeting.status === 'confirmed'
  const asRequest = confirmed && !boss
  const s = new Date(startsAt).getTime(), e = new Date(endsAt).getTime()
  const overlaps = useMemo(() => planOverlaps(s, e, st.settings?.day_blocks ?? [], WANT[meeting.priority_class ?? ''] ?? null), [s, e, st.settings, meeting.priority_class])
  const clashes = useMemo(() => (st.settings ? findConflicts({ id: meeting.id, starts_at: startsAt, ends_at: endsAt, free_in_mission: meeting.free_in_mission }, st.meetings, st.missions, st.settings) : []),
    [st.settings, st.meetings, st.missions, meeting.id, meeting.free_in_mission, startsAt, endsAt])
  const needsCheck = overlaps.length > 0 || clashes.length > 0
  const [ok, setOk] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const invited = st.invites.filter((i) => i.meeting_id === meeting.id).length

  const save = async () => {
    if (needsCheck && !ok) { setErr('ابتدا در کادر بالا تأیید کنید که جلسه در این زمان گذاشته شود.'); return }
    if (confirmed && !reason.trim()) { setErr('دلیل جابه‌جایی را بنویسید؛ همین دلیل در پیام بله برای همه فرستاده می‌شود.'); return }
    setBusy(true); setErr(null)
    try {
      if (asRequest) await st.proposeChange(meeting.id, 'move', startsAt, endsAt, reason.trim())
      else await st.saveMeeting({ id: meeting.id, starts_at: startsAt, ends_at: endsAt, ...(confirmed ? { change_reason: reason.trim() } : {}) })
      // the office bot sends the Bale notices now instead of at its next minute
      void supabase.functions.invoke('office-bot', { body: { action: 'invites' } }).then(() => st.loadInvites()).catch(() => undefined)
      onClose(true)
    } catch (x) { setErr((x as Error).message); setBusy(false) }
  }

  return (
    <Sheet title="جابه‌جایی جلسه" sub={`${meeting.code ?? ''} · ${meeting.confidential ? 'وقت محرمانه' : meeting.title}`} onClose={() => onClose(false)}
      footer={<>
        <button type="button" className="ofc-btn is-primary" disabled={busy || (needsCheck && !ok)} onClick={save}>
          {busy ? <Loader2 size={15} className="ofc-spin" /> : <Send size={15} />} {asRequest ? 'ارسال درخواست جابه‌جایی برای مجری طرح' : 'ثبت و اطلاع‌رسانی در بله'}
        </button>
        <button type="button" className="ofc-btn is-ghost" onClick={() => onClose(false)}>انصراف</button>
      </>}>
      {needsCheck && <PlanCheck overlaps={overlaps} clashes={clashes} ok={ok} onOk={(v) => { setOk(v); if (v) setErr(null) }} />}
      <div className="ofc-move">
        <div><small>زمان فعلی</small><b>{spanFa(meeting.starts_at, meeting.ends_at)}</b></div>
        <ArrowLeft size={18} aria-hidden />
        <div className="is-new"><small>زمان تازه</small><b>{spanFa(startsAt, endsAt)}</b></div>
      </div>
      {!needsCheck && <p className="ofc-hint">این زمان با برنامهٔ پایه و برنامه‌های دیگر تداخلی ندارد.</p>}
      {confirmed && <Field label="دلیل جابه‌جایی" required hint="این دلیل در پیام بله هم نوشته می‌شود">
        <textarea className="ofc-input" rows={2} value={reason} onChange={(x) => setReason(x.target.value)} placeholder="مثلاً هم‌زمانی با بازدید از کارگاه" /></Field>}
      <p className="ofc-hint">
        {asRequest ? 'جلسه تأییدشده است؛ جابه‌جایی پس از تأیید مجری طرح انجام و سپس در بله اعلام می‌شود.'
          : meeting.status === 'pending' ? 'جلسه هنوز منتظر تأیید است؛ کارکنان دفتر و مجری طرح در بله از زمان تازه باخبر می‌شوند.'
          : `پس از ثبت، زمان تازه در بله برای ${invited ? `${numFa(invited)} دعوت‌شده، ` : ''}${meeting.request_id ? 'درخواست‌کننده، ' : ''}کارکنان دفتر و مجری طرح فرستاده می‌شود.`}
      </p>
      {err && <p className="ofc-err" role="alert">{err}</p>}
    </Sheet>
  )
}
