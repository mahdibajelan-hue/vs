import { useEffect, useRef, useState } from 'react'
import { Check, Link2, Loader2, MessageCircle, Send, Unlink, X } from 'lucide-react'
import { baleLink, baleNewCode, baleStatus, baleTest, baleUnlink, type BaleStatus } from '../../repo/travelRepo'
import { useMissionStore } from '../../store/useMissionStore'
import { openOnClick } from '../../../../lib/openOnClick'

/**
 * Link the signed-in user's Bale account to the missions module, once: a one-time code opens the bot
 * (ble.ir/<bot>?start=<code>); after «شروع» in Bale, «بررسی اتصال» stores the chat. Travel cards then reach them in Bale.
 * `compact` is the one-line reminder for applicants who have not linked yet.
 */
export function BaleConnect({ compact, onChange }: { compact?: boolean; onChange?: (linked: boolean) => void }) {
  const user = useMissionStore((s) => s.user)
  const [st, setSt] = useState<BaleStatus | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  // the Bale link, when the browser did not let us open it by itself: shown as a button to tap
  const [openUrl, setOpenUrl] = useState('')
  const poll = useRef<number | null>(null)
  useEffect(() => () => { if (poll.current) window.clearInterval(poll.current) }, [])
  // without the function on the server (or before an update reaches it) the full card says so; the reminder stays hidden
  useEffect(() => { baleStatus().then(setSt).catch(() => setSt(compact ? null : { configured: false, bot: 'igedc_mission_bot', linked: false, baleName: '' })) }, [compact])
  if (!st || (!st.configured && compact) || (compact && st.linked)) return null

  const run = async (fn: () => Promise<void>) => { setBusy(true); setMsg(null); try { await fn() } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }) } finally { setBusy(false) } }
  const done = (baleName: string) => {
    if (poll.current) { window.clearInterval(poll.current); poll.current = null }
    setSt((s) => (s ? { ...s, linked: true, baleName } : s)); setCode(''); setOpenUrl(''); setMsg({ ok: true, text: 'حساب بله وصل شد.' }); onChange?.(true)
  }
  // the tab opens during the click (a tab opened after the server answers is blocked by the browser), then goes to Bale
  const start = () => run(async () => {
    const tab = openOnClick('در حال باز کردن بله…')
    let c = ''
    try { c = await baleNewCode() } catch (e) { tab.cancel(); throw e }
    setCode(c)
    const url = `https://ble.ir/${st.bot}?start=${c}`
    setOpenUrl(tab.go(url) ? '' : url)
    // keep checking for three minutes, so the card turns green by itself after «شروع» in Bale
    let n = 0
    if (poll.current) window.clearInterval(poll.current)
    poll.current = window.setInterval(async () => {
      if (++n > 36) { window.clearInterval(poll.current!); poll.current = null; return }
      try { const r = await baleLink(); if (r.linked) done(r.baleName) } catch { /* try again */ }
    }, 5000)
  })
  const check = () => run(async () => {
    const r = await baleLink()
    if (r.linked) done(r.baleName)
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
            {!compact && user && <button className="ms-btn ms-btn-ghost ms-btn-sm" disabled={busy} onClick={() => run(async () => { await baleUnlink(user.id); setSt({ ...st, linked: false, baleName: '' }); onChange?.(false) })}><Unlink size={13} aria-hidden /> قطع اتصال</button>}
          </>
        ) : code ? (
          <button className="ms-btn ms-btn-primary ms-btn-sm" disabled={busy} onClick={check}>{busy ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <Check size={13} aria-hidden />} «شروع» را زدم — بررسی اتصال</button>
        ) : (
          <button className="ms-btn ms-btn-primary ms-btn-sm" disabled={busy} onClick={start}><Link2 size={13} aria-hidden /> اتصال به بله</button>
        )}
      </div>
      {openUrl && !st.linked && <a className="ms-btn ms-btn-primary ms-btn-sm self-start" href={openUrl} target="_blank" rel="noopener noreferrer"><MessageCircle size={13} aria-hidden /> باز کردن بله و زدن «شروع»</a>}
      {code && !st.linked && <p className="ms-muted text-[11.5px] leading-6">پس از زدن «شروع» در بله، اتصال خودکار بررسی می‌شود. اگر بله باز نشد، در بله ربات <b dir="ltr">@{st.bot}</b> را پیدا کنید و این پیام را بفرستید: <b dir="ltr" className="select-all">/start {code}</b> (تا ۳۰ دقیقه معتبر است)</p>}
      {msg && <p role={msg.ok ? 'status' : 'alert'} className="text-[12px]" style={{ color: msg.ok ? 'var(--ms-good)' : 'var(--ms-bad)' }}>{msg.text}</p>}
    </div>
  )
}

/**
 * «بلهٔ من» in the module header, for every user (the roles page is the admin's): a dot shows whether the account is
 * linked, and the panel links, tests or unlinks it. Applicants, supporters and managers all get their messages in Bale.
 */
export function BaleHeaderButton() {
  const [open, setOpen] = useState(false)
  const [linked, setLinked] = useState<boolean | null>(null)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { baleStatus().then((s) => setLinked(s.configured ? s.linked : null)).catch(() => setLinked(null)) }, [])
  useEffect(() => {
    if (!open) return
    const out = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', out); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', out); document.removeEventListener('keydown', esc) }
  }, [open])
  return (
    <div ref={box} className="relative">
      <button className="ms-btn ms-btn-ghost ms-btn-sm" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((v) => !v)}
        title={linked ? 'حساب بلهٔ شما وصل است' : 'اتصال حساب بله برای دریافت پیام‌های مأموریت'}>
        <span className="relative inline-flex">
          <MessageCircle size={15} aria-hidden />
          {linked !== null && <span aria-hidden className="absolute -top-0.5 -left-0.5 h-2 w-2 rounded-full" style={{ background: linked ? 'var(--ms-good)' : 'var(--ms-warn, #f59e0b)', boxShadow: '0 0 0 2px var(--ms-panel)' }} />}
        </span>
        بلهٔ من
      </button>
      {open && (
        <div role="dialog" aria-label="اتصال به بله" className="ms-card-flat absolute left-0 top-full z-50 mt-2 flex w-[min(24rem,calc(100vw-1.5rem))] flex-col gap-2 p-3.5" style={{ background: 'var(--ms-panel)', boxShadow: '0 18px 40px -12px rgba(15,23,42,.45)' }}>
          <div className="flex items-center justify-between gap-2">
            <b className="text-[13px]">ربات بلهٔ مأموریت‌ها</b>
            <button className="ms-btn ms-btn-ghost ms-btn-sm" aria-label="بستن" onClick={() => setOpen(false)}><X size={14} aria-hidden /></button>
          </div>
          <p className="ms-muted text-[11.5px] leading-6">کارت سفر، اطلاعات بلیت، یادآوری‌های روزانهٔ سفر و کارهای کارتابل شما در بله فرستاده می‌شود. هر کاربر یک بار حساب بلهٔ خودش را وصل می‌کند.</p>
          <BaleConnect onChange={setLinked} />
        </div>
      )}
    </div>
  )
}
