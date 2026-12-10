import { useState } from 'react'
import { BellRing, Loader2, Send } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'

const ERR: Record<string, string> = {
  not_allowed: 'یادآوری را مدیر پروژه، مالک، پیگیر یا تأییدکنندهٔ مسئله می‌فرستد.',
  no_pursuer: 'این مسئله مسئول انجام ندارد؛ اول مسئول انجام را تعیین کنید.',
  self: 'مسئول انجام این مسئله خود شما هستید.',
}

/**
 * «یادآوری به مسئول»: sends the issue's pursuer a reminder now — in their bell and, when they linked Bale, in Bale —
 * with an optional short note. It is logged on the issue and listed in «سابقهٔ ارسال هشدارها».
 */
export function RemindButton({ issueId, pursuerName, compact }: { issueId: string; pursuerName?: string; compact?: boolean }) {
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const send = async () => {
    setBusy(true); setMsg(null)
    const { data, error } = await supabase.rpc('im_remind', { p_issue: issueId, p_note: note.trim() })
    setBusy(false)
    if (error) { const k = Object.keys(ERR).find((x) => error.message.includes(x)); setMsg({ ok: false, text: k ? ERR[k] : 'یادآوری فرستاده نشد.' }); return }
    const r = data as { sent: boolean; bale: boolean; already: boolean }
    setMsg(r.already
      ? { ok: true, text: 'در این ساعت یک یادآوری فرستاده شده است؛ دوباره فرستاده نشد.' }
      : { ok: true, text: `یادآوری به ${pursuerName || 'مسئول انجام'} فرستاده شد${r.bale ? ' (در سامانه و بله)' : ' (در سامانه؛ بلهٔ او وصل نیست)'}.` })
    setOpen(false); setNote('')
  }

  return (
    <span className="im-remind" onClick={(e) => e.stopPropagation()}>
      {!open
        ? <button type="button" className={`im-btn im-btn-ghost ${compact ? 'im-btn-sm' : ''}`} onClick={() => { setOpen(true); setMsg(null) }}><BellRing size={13} aria-hidden /> یادآوری به مسئول</button>
        : <span className="im-remind-box">
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="یادداشت کوتاه (اختیاری)" aria-label="یادداشت یادآوری" onKeyDown={(e) => e.key === 'Enter' && send()} autoFocus />
            <button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={busy} onClick={send}>{busy ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <Send size={13} aria-hidden />} بفرست</button>
            <button type="button" className="im-btn im-btn-ghost im-btn-sm" onClick={() => setOpen(false)}>انصراف</button>
          </span>}
      {msg && <span role={msg.ok ? 'status' : 'alert'} className="im-helper" style={{ color: msg.ok ? 'var(--im-mint)' : 'var(--im-coral)' }}>{msg.text}</span>}
    </span>
  )
}
