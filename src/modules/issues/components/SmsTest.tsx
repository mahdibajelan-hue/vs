import { useState } from 'react'
import { Loader2, MessageSquareText } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'

const WHY: Record<string, string> = {
  no_phone: 'شمارهٔ موبایلی برای شما ثبت نشده است؛ آن را در کادر بالا بنویسید.',
  sms_disabled: 'پنل پیامک سامانه خاموش است (مدیریت کاربران ← امنیت و پیامک).',
  sms_key_missing: 'کلید پنل پیامک روی سرور ثبت نشده است.',
  sms_cap_reached: 'سقف پیامک این ماه پر شده است.',
  too_many: 'در هر ساعت حداکثر ۳ پیامک آزمایشی؛ کمی بعد دوباره امتحان کنید.',
}

/** «پیامک آزمایشی»: one SMS through the system's SMS panel to the number above, to see the connection works. */
export function SmsTest() {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const run = async () => {
    setBusy(true); setMsg(null)
    const r = await supabase.functions.invoke('im-notify', { body: { action: 'sms_test' } })
    let d = r.data as { ok?: boolean; phone?: string; alertsBySms?: boolean; error?: string } | null
    if (r.error) { try { d = (await (r.error as { context?: Response }).context?.json()) as typeof d } catch { d = { error: 'request_failed' } } }
    setBusy(false)
    if (d?.ok) setMsg({ ok: true, text: `پیامک آزمایشی به ${d.phone} فرستاده شد؛ اگر تا یکی دو دقیقه نرسید، وضعیت تحویل را در «امنیت و پیامک» ببینید.${d.alertsBySms ? '' : ' (ارسال هشدارهای این ماژول با پیامک هنوز در «امنیت و پیامک» روشن نشده است.)'}` })
    else {
      const e = d?.error ?? 'request_failed'
      setMsg({ ok: false, text: WHY[e] ?? (e === 'request_failed' ? 'ارتباط با سرور اعلان‌ها برقرار نشد.' : `پنل پیامک نپذیرفت: ${e}`) })
    }
  }
  return (
    <div style={{ marginTop: 6 }}>
      <button type="button" className="im-btn im-btn-sm" disabled={busy} onClick={run}>{busy ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <MessageSquareText size={13} aria-hidden />} پیامک آزمایشی</button>
      {msg && <div role={msg.ok ? 'status' : 'alert'} className="im-helper" style={{ color: msg.ok ? 'var(--im-mint)' : 'var(--im-coral)' }}>{msg.text}</div>}
    </div>
  )
}
