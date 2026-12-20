import { useEffect, useState } from 'react'
import { CheckCircle2, CircleDashed } from 'lucide-react'
import { account, CHANNEL_FA, type Channel } from '../../lib/account'

/** which channels can deliver a code right now (switched on here and their secret set on the server) */
export function AccountChannels() {
  const [on, setOn] = useState<Record<Channel, boolean> | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => { account<{ channels: Record<Channel, boolean> }>({ action: 'status' }).then((r) => setOn(r.channels)).catch((e) => setErr(e instanceof Error ? e.message : String(e))) }, [])
  if (err) return <p className="sec-hint">وضعیت راه‌ها از سرور گرفته نشد ({err}).</p>
  if (!on) return null
  const need: Record<Channel, string> = { bale: 'BALE_BOT_TOKEN', sms: 'SMS_API_KEY و روشن بودن پنل پیامک', email: 'SMTP_HOST، SMTP_PORT، SMTP_USER، SMTP_PASS و SMTP_FROM' }
  return (
    <ul className="sec-ready">
      {(['bale', 'sms', 'email'] as Channel[]).map((c) => (
        <li key={c} className={on[c] ? 'is-ok' : ''}>{on[c] ? <CheckCircle2 size={14} aria-hidden /> : <CircleDashed size={14} aria-hidden />}
          <b>{CHANNEL_FA[c]}</b><span>{on[c] ? 'آماده' : `خاموش یا تنظیم‌نشده روی سرور (${need[c]})`}</span></li>
      ))}
    </ul>
  )
}
