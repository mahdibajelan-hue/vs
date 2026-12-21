import { useEffect, useState } from 'react'
import { BadgeCheck, Loader2, MessageCircle, Send, Unlink } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { baleState } from '../../../lib/account'
import { useAuthStore } from '../../../store/useAuthStore'
import { BaleLink } from './ContactVerify'

/**
 * «ندا»: the one Farin bot in Bale. Linked once here, it brings travel cards and mission reminders, meeting invitations,
 * the office's reminders, the alerts of issues and actions, and the one-time codes of the account.
 */
export function NedaLink() {
  const refreshAccount = useAuthStore((s) => s.refreshAccount)
  const me = useAuthStore((s) => s.profile?.id)
  const [st, setSt] = useState<{ configured: boolean; bot: string; linked: boolean; baleName: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const load = () => baleState().then(setSt)
  useEffect(() => { void load() }, [])
  const run = async (fn: () => Promise<string>) => { setBusy(true); setMsg(null); try { setMsg({ ok: true, text: await fn() }) } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }) } finally { setBusy(false) } }
  const test = () => run(async () => {
    const { error } = await supabase.functions.invoke('bale-bot', { body: { action: 'test' } })
    if (error) throw new Error('پیام فرستاده نشد؛ کمی بعد دوباره امتحان کنید.')
    return 'پیام آزمایشی در بله فرستاده شد.'
  })
  const unlink = () => run(async () => {
    if (!me) throw new Error('ورود شما شناخته نشد.')
    const { error } = await supabase.from('ms_bale_links').delete().eq('user_id', me)
    if (error) throw new Error(error.message)
    await load(); await refreshAccount()
    return 'اتصال بله قطع شد.'
  })

  return (
    <div className="space-y-3">
      <div className={`acv-row ${st?.linked ? 'is-ok' : ''}`}>
        <div className="acv-head">
          <span className="acv-ico" aria-hidden><MessageCircle size={16} /></span>
          <span className="acv-name"><b>ربات «ندا» در بله</b><small>{!st ? '…' : st.linked ? `وصل است${st.baleName ? ` (${st.baleName})` : ''}` : 'هنوز وصل نیست'}</small></span>
          {st?.linked && <em className="acv-state"><BadgeCheck size={13} aria-hidden />وصل</em>}
        </div>
        {!st ? <p className="acv-hint"><Loader2 size={13} className="inline animate-spin" /></p>
          : !st.configured ? <p className="acv-hint">ربات بلهٔ سامانه هنوز روی سرور فعال نشده است.</p>
          : st.linked ? (
            <div className="acv-code-row">
              <button type="button" className="acv-btn" disabled={busy} onClick={test}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} aria-hidden />} پیام آزمایشی</button>
              <button type="button" className="acv-btn" disabled={busy} onClick={unlink}><Unlink size={14} aria-hidden /> قطع اتصال</button>
            </div>
          ) : <BaleLink onLinked={() => { void load(); void refreshAccount() }} />}
        {msg && <p role={msg.ok ? 'status' : 'alert'} className={`acv-msg ${msg.ok ? 'is-ok' : 'is-bad'}`}>{msg.text}</p>}
      </div>
      <p className="acv-hint">«ندا» پیام‌رسان یکپارچهٔ فرین است. با یک بار اتصال، این‌ها در بله به شما می‌رسد: کارت سفر و یادآوری‌های مأموریت، دعوت‌نامهٔ جلسات و پاسخ به آن، یادآوری‌های دفتر مجری طرح، هشدارهای موانع و اقدامات، و کد یک‌بارمصرف بازیابی رمز.</p>
    </div>
  )
}
