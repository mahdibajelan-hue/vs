import { useEffect, useState } from 'react'
import { Check, Link2, Loader2, MessageCircle, Send, Unlink } from 'lucide-react'
import { baleLink, baleNewCode, baleStatus, baleTest, baleUnlink, type BaleStatus } from '../../repo/travelRepo'
import { useMissionStore } from '../../store/useMissionStore'

/**
 * Link the signed-in user's Bale account to the missions module, once: a one-time code opens the bot
 * (ble.ir/<bot>?start=<code>); after «شروع» in Bale, «بررسی اتصال» stores the chat. Travel cards then reach them in Bale.
 * `compact` is the one-line reminder for applicants who have not linked yet.
 */
export function BaleConnect({ compact }: { compact?: boolean }) {
  const user = useMissionStore((s) => s.user)
  const [st, setSt] = useState<BaleStatus | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  // without the function on the server (or before an update reaches it) the full card says so; the reminder stays hidden
  useEffect(() => { baleStatus().then(setSt).catch(() => setSt(compact ? null : { configured: false, bot: 'igedc_mission_bot', linked: false, baleName: '' })) }, [compact])
  if (!st || (!st.configured && compact) || (compact && st.linked)) return null

  const run = async (fn: () => Promise<void>) => { setBusy(true); setMsg(null); try { await fn() } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }) } finally { setBusy(false) } }
  const start = () => run(async () => {
    const c = await baleNewCode()
    setCode(c)
    window.open(`https://ble.ir/${st.bot}?start=${c}`, '_blank', 'noopener')
  })
  const check = () => run(async () => {
    const r = await baleLink()
    if (r.linked) { setSt({ ...st, linked: true, baleName: r.baleName }); setCode(''); setMsg({ ok: true, text: 'حساب بله وصل شد.' }) }
    else setMsg({ ok: false, text: 'هنوز پیامی از شما در ربات نرسیده است. در بله «شروع» را بزنید (یا پیام زیر را بفرستید) و دوباره بررسی کنید.' })
  })

  if (!st.configured) return <p className="ms-muted text-[12px]">ربات بله ({st.bot}) هنوز روی سرور فعال نشده است.</p>
  return (
    <div className={compact ? 'ms-card-flat flex flex-col gap-2 p-3 text-[12.5px]' : 'flex flex-col gap-2 text-[12.5px]'}>
      <div className="flex flex-wrap items-center gap-2">
        <MessageCircle size={16} style={{ color: 'var(--ms-accent)' }} aria-hidden />
        <span className="min-w-0 flex-1">
          {st.linked ? <>حساب بله وصل است{st.baleName ? ` (${st.baleName})` : ''}؛ کارت سفر و اطلاعات بلیت در بله برای شما فرستاده می‌شود.</> : <>برای دریافت کارت سفر و بلیت در <b>بله</b>، حساب بله خود را یک بار وصل کنید.</>}
        </span>
        {st.linked ? (
          <>
            <button className="ms-btn ms-btn-sm" disabled={busy} onClick={() => run(async () => { await baleTest(); setMsg({ ok: true, text: 'پیام آزمایشی در بله فرستاده شد.' }) })}><Send size={13} aria-hidden /> پیام آزمایشی</button>
            {!compact && user && <button className="ms-btn ms-btn-ghost ms-btn-sm" disabled={busy} onClick={() => run(async () => { await baleUnlink(user.id); setSt({ ...st, linked: false, baleName: '' }) })}><Unlink size={13} aria-hidden /> قطع اتصال</button>}
          </>
        ) : code ? (
          <button className="ms-btn ms-btn-primary ms-btn-sm" disabled={busy} onClick={check}>{busy ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <Check size={13} aria-hidden />} «شروع» را زدم — بررسی اتصال</button>
        ) : (
          <button className="ms-btn ms-btn-primary ms-btn-sm" disabled={busy} onClick={start}><Link2 size={13} aria-hidden /> اتصال به بله</button>
        )}
      </div>
      {code && !st.linked && <p className="ms-muted text-[11.5px] leading-6">اگر بله باز نشد، در بله ربات <b dir="ltr">@{st.bot}</b> را پیدا کنید و این پیام را بفرستید: <b dir="ltr" className="select-all">/start {code}</b> (تا ۳۰ دقیقه معتبر است)</p>}
      {msg && <p role={msg.ok ? 'status' : 'alert'} className="text-[12px]" style={{ color: msg.ok ? 'var(--ms-good)' : 'var(--ms-bad)' }}>{msg.text}</p>}
    </div>
  )
}
