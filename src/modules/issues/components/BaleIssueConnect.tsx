import { useEffect, useRef, useState } from 'react'
import { Check, Link2, Loader2, MessageCircle, Send, Unlink } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { openOnClick } from '../../../lib/openOnClick'

interface BaleState { configured: boolean; bot: string; linked: boolean; baleName: string }

async function call(action: 'bale_status' | 'bale_link' | 'bale_test'): Promise<BaleState & { sent?: boolean; sample?: number; project?: string }> {
  const r = await supabase.functions.invoke('im-notify', { body: { action } })
  if (r.error) {
    let detail = ''
    try { detail = ((await (r.error as { context?: Response }).context?.json()) as { error?: string })?.error ?? '' } catch { /* not json */ }
    throw new Error(detail === 'not_linked' ? 'هنوز حساب بله وصل نشده است.' : detail.startsWith('bale_') ? 'پیام‌رسان بله پاسخ نداد؛ کمی بعد دوباره امتحان کنید.' : 'ارتباط با سرور اعلان‌ها برقرار نشد.')
  }
  return r.data as BaleState & { sent?: boolean; sample?: number; project?: string }
}

/**
 * «پیام‌رسان» = the Bale bot «Issue Tracker». The person links their Bale account once: a one-time code opens the bot
 * (ble.ir/<bot>?start=<code>); after «شروع» in Bale the link is picked up (by this card, which keeps checking for a few
 * minutes, or by the next delivery round). From then on alerts of open actions, overdue items and pending decisions go there.
 */
export function BaleIssueConnect({ onLinked }: { onLinked?: () => void }) {
  const [st, setSt] = useState<BaleState | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const poll = useRef<number | null>(null)
  const [openUrl, setOpenUrl] = useState('')
  useEffect(() => { call('bale_status').then(setSt).catch(() => setSt({ configured: false, bot: '', linked: false, baleName: '' })) }, [])
  useEffect(() => () => { if (poll.current) window.clearInterval(poll.current) }, [])

  const run = async (fn: () => Promise<void>) => { setBusy(true); setMsg(null); try { await fn() } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }) } finally { setBusy(false) } }
  const linked = (s: BaleState) => {
    if (poll.current) { window.clearInterval(poll.current); poll.current = null }
    setSt(s); setCode(''); setOpenUrl(''); setMsg({ ok: true, text: 'حساب بله وصل شد؛ هشدارها از این پس در بله هم فرستاده می‌شود.' }); onLinked?.()
  }
  const start = () => run(async () => {
    // the tab opens during the click (a tab opened after the server answers is blocked by the browser), then goes to Bale
    const tab = openOnClick('در حال باز کردن بله…')
    const { data, error } = await supabase.rpc('im_bale_new_code')
    if (error || !data) { tab.cancel(); throw new Error('کد اتصال ساخته نشد.') }
    const c = String(data)
    setCode(c)
    const url = `https://ble.ir/${st!.bot}?start=${c}`
    setOpenUrl(tab.go(url) ? '' : url)
    // keep checking for three minutes, so the card turns green by itself after «شروع»
    let n = 0
    if (poll.current) window.clearInterval(poll.current)
    poll.current = window.setInterval(async () => {
      if (++n > 36) { window.clearInterval(poll.current!); poll.current = null; return }
      try { const s = await call('bale_link'); if (s.linked) linked(s) } catch { /* try again */ }
    }, 5000)
  })
  const check = () => run(async () => {
    const s = await call('bale_link')
    if (s.linked) linked(s)
    else setMsg({ ok: false, text: 'هنوز پیامی از شما در ربات نرسیده است. در بله «شروع» را بزنید (یا پیام زیر را بفرستید) و دوباره بررسی کنید.' })
  })

  if (!st) return <div className="im-helper"><Loader2 size={13} className="animate-spin" aria-hidden /> بررسی اتصال بله…</div>
  if (!st.configured) return <div className="im-helper">ربات بله «Issue Tracker» هنوز روی سرور فعال نشده است (مدیر سیستم باید توکن ربات را روی سرور ثبت کند).</div>
  return (
    <div className="im-bale">
      <div className="im-bale-row">
        <MessageCircle size={17} aria-hidden className="im-bale-ico" />
        <span className="im-bale-text">
          {st.linked
            ? <>پیام‌رسان بله وصل است{st.baleName ? <> (<b>{st.baleName}</b>)</> : null}؛ هشدارهای اقدام‌های باز، سررسیدهای گذشته و تصمیم‌های معوق برای شما در بله فرستاده می‌شود.</>
            : <>برای دریافت هشدارها در <b>بله</b>، حساب بله خود را یک بار به ربات <b dir="ltr">@{st.bot}</b> وصل کنید.</>}
        </span>
        {st.linked ? (
          <span className="im-actions">
            <button className="im-btn im-btn-sm" disabled={busy} onClick={() => run(async () => { const t = await call('bale_test'); setMsg({ ok: true, text: t.sample ? `پیام آزمایشی همراه ${t.sample} نمونه از هشدارهای واقعی پروژهٔ «${t.project}» در بله فرستاده شد.` : 'پیام آزمایشی در بله فرستاده شد (هشداری برای نمونه نداشتید).' }) })}><Send size={13} aria-hidden /> پیام آزمایشی</button>
            <button className="im-btn im-btn-sm" disabled={busy} onClick={() => run(async () => { const { error } = await supabase.rpc('im_bale_unlink'); if (error) throw new Error('قطع اتصال انجام نشد.'); setSt({ ...st, linked: false, baleName: '' }); onLinked?.() })}><Unlink size={13} aria-hidden /> قطع اتصال</button>
          </span>
        ) : code ? (
          <button className="im-btn im-btn-primary im-btn-sm" disabled={busy} onClick={check}>{busy ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <Check size={13} aria-hidden />} «شروع» را زدم — بررسی اتصال</button>
        ) : (
          <button className="im-btn im-btn-primary im-btn-sm" disabled={busy || !st.bot} onClick={start}><Link2 size={13} aria-hidden /> اتصال به بله</button>
        )}
      </div>
      {openUrl && !st.linked && <a className="im-btn im-btn-primary im-btn-sm" style={{ alignSelf: 'flex-start' }} href={openUrl} target="_blank" rel="noopener noreferrer"><MessageCircle size={13} aria-hidden /> باز کردن بله و زدن «شروع»</a>}
      {code && !st.linked && <div className="im-helper">پس از زدن «شروع» در بله، اتصال خودکار بررسی می‌شود. اگر بله باز نشد، در بله ربات <b dir="ltr">@{st.bot}</b> را پیدا کنید و این پیام را بفرستید: <b dir="ltr" style={{ userSelect: 'all' }}>/start {code}</b> (تا ۳۰ دقیقه معتبر است)</div>}
      {msg && <div role={msg.ok ? 'status' : 'alert'} className="im-helper" style={{ color: msg.ok ? 'var(--im-mint)' : 'var(--im-coral)' }}>{msg.text}</div>}
    </div>
  )
}
