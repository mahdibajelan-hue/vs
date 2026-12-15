import { useCallback, useEffect, useState } from 'react'
import { CalendarRange, Check, ExternalLink, Link2, Loader2, MessageCircle, RefreshCw, Unlink } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { useOfficeStore } from '../store/useOfficeStore'
import { openOnClick } from '../../../lib/openOnClick'
import { dateTimeFa, numFa } from '../lib/labels'

interface BaleState { configured: boolean; bot: string; linked: boolean; bale_name: string | null; staff_linked: number; requests_via_bale: number; last_tick: string | null }
interface SyncResult { at?: string; by?: 'server' | 'app'; pushed?: { created: number; updated: number; deleted: number }; pulled?: { read: number; added: number; changed: number; cancelled: number }; errors?: string[]; failed?: string }
interface GState { connected: boolean; email?: string | null; last_sync_at?: string | null; last_error?: string | null; last_result?: SyncResult | null; pending?: number }

/** «sent 2 (1 new, 1 deleted) · read 3 (1 new meeting)» */
function resultText(r: SyncResult): string {
  const p = r.pushed, q = r.pulled
  const sent = p ? p.created + p.updated + p.deleted : 0
  const parts = [
    `به گوگل: ${numFa(sent)}${sent ? ` (${[p!.created && `${numFa(p!.created)} تازه`, p!.updated && `${numFa(p!.updated)} ویرایش`, p!.deleted && `${numFa(p!.deleted)} حذف`].filter(Boolean).join('، ')})` : ''}`,
    `از گوگل: ${numFa(q ? q.added + q.changed + q.cancelled : 0)}${q && q.added + q.changed + q.cancelled ? ` (${[q.added && `${numFa(q.added)} تازه`, q.changed && `${numFa(q.changed)} تغییر`, q.cancelled && `${numFa(q.cancelled)} لغو`].filter(Boolean).join('، ')})` : ''}`,
  ]
  return parts.join(' · ')
}

/** the function's own error text (a Persian rule message passes through as it is) */
async function invoke<T>(fn: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(fn, { body })
  if (error) {
    let msg = error.message
    try { const j = await (error as { context?: Response }).context?.json(); if (j?.error) msg = j.error } catch { /* keep */ }
    throw new Error(msg)
  }
  return data as T
}
const ERR_FA: Record<string, string> = {
  bot_not_configured: 'توکن ربات بلهٔ دفتر روی سرور ثبت نشده است.',
  google_not_configured: 'کلید Google روی سرور ثبت نشده است.',
  only_executive: 'اتصال تقویم را مجری طرح یا مدیر سامانه انجام می‌دهد.',
  not_linked: 'ابتدا حساب بلهٔ خود را وصل کنید.',
}
const fa = (e: unknown) => { const m = e instanceof Error ? e.message : String(e); return ERR_FA[m] ?? m }

/** «ارتباطات»: the office's Bale bot and the executive's Google Calendar */
export function Connections() {
  const role = useOfficeStore((s) => s.role)
  const boss = role === 'executive' || role === 'admin'
  const [bale, setBale] = useState<BaleState | null>(null)
  const [g, setG] = useState<GState | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ ok?: string; err?: string }>({})

  const load = useCallback(async () => {
    const [bs, gs] = await Promise.all([supabase.rpc('ofc_bale_status'), supabase.rpc('ofc_google_status')])
    let fnState = { configured: false, bot: '' }
    try { fnState = await invoke<{ configured: boolean; bot: string }>('office-bot', { action: 'status', site: window.location.origin }) } catch { /* the function is not on this server */ }
    setBale({ ...(bs.data as Omit<BaleState, 'configured' | 'bot'>), configured: fnState.configured, bot: fnState.bot || ((bs.data as { bot?: string } | null)?.bot ?? '') })
    setG((gs.data as GState | null) ?? { connected: false })
  }, [])
  useEffect(() => { void load() }, [load])

  // back from Google's sign-in (…/office?gcal=ok)
  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get('gcal')
    if (!p) return
    setMsg(p === 'ok' ? { ok: 'تقویم گوگل وصل شد؛ همگام‌سازی نخست چند دقیقه طول می‌کشد.' } : { err: p === 'denied' ? 'اجازهٔ دسترسی در گوگل داده نشد.' : 'اتصال به گوگل کامل نشد؛ دوباره تلاش کنید.' })
    const u = new URL(window.location.href); u.searchParams.delete('gcal'); window.history.replaceState(null, '', u.toString())
    if (p === 'ok') void invoke('office-gcal', { action: 'sync' }).then(load).catch(() => undefined)
  }, [load])

  const run = async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(key); setMsg({})
    try { await fn(); if (ok) setMsg({ ok }); await load() } catch (e) { setMsg({ err: fa(e) }) } finally { setBusy(null) }
  }

  const [openUrl, setOpenUrl] = useState('')
  const linkBale = () => run('bale', async () => {
    if (!bale?.bot) throw new Error('bot_not_configured')
    // the tab opens during the click (a tab opened after the server answers is blocked by the browser), then goes to Bale
    const tab = openOnClick('در حال باز کردن بله…')
    const { data: code, error } = await supabase.rpc('ofc_bale_new_code')
    if (error) { tab.cancel(); throw error }
    const url = `https://ble.ir/${bale.bot}?start=${code}`
    setOpenUrl(tab.go(url) ? '' : url)
    // the bot reads «/start <code>» on its next tick; check a few times
    for (let i = 0; i < 12; i++) {
      await new Promise((r) => setTimeout(r, 5000))
      const r = await invoke<{ linked: boolean }>('office-bot', { action: 'link' }).catch(() => ({ linked: false }))
      if (r.linked) { setOpenUrl(''); setMsg({ ok: 'حساب بلهٔ شما وصل شد ✅' }); return }
    }
    throw new Error('در بله دکمهٔ «شروع» را بزنید و دوباره «بررسی اتصال» را امتحان کنید.')
  })

  const publicLink = bale?.bot ? `https://ble.ir/${bale.bot}` : ''
  return (
    <section className="ofc-card">
      <div className="ofc-card-head"><b><Link2 size={16} aria-hidden /> ارتباطات</b>
        <button type="button" className="ofc-btn is-ghost" onClick={() => void load()} aria-label="به‌روزرسانی وضعیت"><RefreshCw size={14} /></button></div>
      {msg.ok && <p className="ofc-ok" role="status">{msg.ok}</p>}
      {msg.err && <p className="ofc-err" role="alert">{msg.err}</p>}
      {openUrl && <a className="ofc-btn is-primary" style={{ justifySelf: 'start' }} href={openUrl} target="_blank" rel="noopener noreferrer"><MessageCircle size={15} /> باز کردن بله و زدن «شروع»</a>}
      <div className="ofc-conn">
        <div className="ofc-conn-card">
          <div className="ofc-conn-row"><MessageCircle size={18} aria-hidden />
            <span><b>ربات بلهٔ دفتر</b><small>ربات جدا از ربات مأموریت‌ها: مراجعان درخواست ملاقات ثبت می‌کنند و پاسخ را همان‌جا می‌گیرند؛ مجری طرح و مسئولان دفتر یادآوری‌ها و دکمهٔ تأیید را دریافت می‌کنند.</small></span>
            <em className={bale?.configured ? 'is-on' : ''}>{!bale ? '…' : bale.configured ? (bale.last_tick ? 'فعال' : 'در انتظار نخستین اجرا') : 'توکن ثبت نشده'}</em></div>
          {bale && bale.configured && <>
            <p className="ofc-hint">حساب شما: {bale.linked ? <b>وصل است{bale.bale_name ? ` (${bale.bale_name})` : ''}</b> : 'وصل نیست'} · افراد دفترِ وصل‌شده: {numFa(bale.staff_linked)} · درخواست‌های ثبت‌شده از بله: {numFa(bale.requests_via_bale)}</p>
            <div className="ofc-row is-wrap">
              {!bale.linked
                ? <button type="button" className="ofc-btn is-primary" disabled={!!busy} onClick={() => void linkBale()}>{busy === 'bale' ? <Loader2 size={14} className="animate-spin" /> : <Link2 size={14} />} اتصال حساب بلهٔ من</button>
                : <>
                  <button type="button" className="ofc-btn" disabled={!!busy} onClick={() => void run('test', () => invoke('office-bot', { action: 'test' }), 'پیام آزمایشی فرستاده شد.')}><Check size={14} /> پیام آزمایشی</button>
                  <button type="button" className="ofc-btn is-ghost" disabled={!!busy} onClick={() => void run('unlink', async () => { const { error } = await supabase.rpc('ofc_bale_unlink'); if (error) throw error }, 'اتصال بله قطع شد.')}><Unlink size={14} /> قطع اتصال من</button>
                </>}
              {publicLink && <button type="button" className="ofc-btn is-ghost" onClick={() => { void navigator.clipboard?.writeText(publicLink); setMsg({ ok: `نشانی ربات کپی شد: ${publicLink}` }) }}><ExternalLink size={14} /> نشانی ربات برای مراجعان</button>}
            </div>
          </>}
          {bale && !bale.configured && <p className="ofc-hint">مدیر سرور باید توکن را روی سرور ثبت کند: <code dir="ltr">function-secret.sh BALE_OFFICE_BOT_TOKEN</code></p>}
        </div>

        <div className="ofc-conn-card">
          <div className="ofc-conn-row"><CalendarRange size={18} aria-hidden />
            <span><b>Google Calendar مجری طرح</b><small>همگام‌سازی دوطرفه، هر دقیقه و بلافاصله پس از هر تغییر در فرین: جلسات فرین در تقویم گوگل دیده می‌شوند و جابه‌جایی، لغو یا رویداد تازه در گوگل به فرین برمی‌گردد. جلسهٔ منتظر تأیید در گوگل «احتمالی» است و جلسهٔ محرمانه «خصوصی».</small></span>
            <em className={g?.connected ? 'is-on' : ''}>{!g ? '…' : g.connected ? 'متصل' : 'وصل نیست'}</em></div>
          {g?.connected && <p className="ofc-hint">
            حساب: <b dir="ltr">{g.email ?? '-'}</b> · آخرین همگام‌سازی: {g.last_sync_at ? dateTimeFa(g.last_sync_at) : 'هنوز نه'}{g.last_result?.by ? ` (${g.last_result.by === 'server' ? 'خودکار' : 'از برنامه'})` : ''}{g.pending ? ` · ${numFa(g.pending)} جلسه در صف ارسال` : ''}</p>}
          {g?.connected && g.last_result && !g.last_result.failed && <p className="ofc-hint">{resultText(g.last_result)}</p>}
          {g?.last_result?.errors && g.last_result.errors.length > 0 && <ul className="ofc-err ofc-err-list">{g.last_result.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
          {g?.last_error && !g.last_result?.errors?.length && <p className="ofc-err">آخرین خطا: {g.last_error}</p>}
          <div className="ofc-row is-wrap">
            {!g?.connected && boss && <button type="button" className="ofc-btn is-primary" disabled={!!busy} onClick={() => void run('gstart', async () => {
              const r = await invoke<{ url: string }>('office-gcal', { action: 'start', returnUrl: `${window.location.origin}/office` })
              window.location.href = r.url
            })}>{busy === 'gstart' ? <Loader2 size={14} className="animate-spin" /> : <CalendarRange size={14} />} اتصال به Google Calendar</button>}
            {!g?.connected && !boss && <p className="ofc-hint">اتصال را مجری طرح با حساب گوگل خودش انجام می‌دهد.</p>}
            {g?.connected && <button type="button" className="ofc-btn" disabled={!!busy} onClick={() => void run('gsync', async () => {
              const r = await invoke<SyncResult & { skipped?: string }>('office-gcal', { action: 'sync' })
              await useOfficeStore.getState().refresh()
              if (r.skipped === 'busy') throw new Error('همگام‌سازی خودکار همین حالا در جریان است؛ چند ثانیه بعد دوباره بزنید.')
            }, 'همگام‌سازی انجام شد.')}>{busy === 'gsync' ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} همگام‌سازی اکنون</button>}
            {g?.connected && boss && <button type="button" className="ofc-btn is-ghost" disabled={!!busy} onClick={() => { if (window.confirm('اتصال تقویم گوگل قطع شود؟ رویدادهای ساخته‌شده در گوگل باقی می‌مانند.')) void run('gdis', () => invoke('office-gcal', { action: 'disconnect' }), 'اتصال تقویم قطع شد.') }}><Unlink size={14} /> قطع اتصال</button>}
          </div>
          {!g?.connected && boss && <p className="ofc-hint">پس از زدن دکمه، صفحهٔ گوگل باز می‌شود. اگر پیام <bdi dir="ltr">Google hasn’t verified this app</bdi> دیدید، روی <bdi dir="ltr">Advanced</bdi> و سپس <bdi dir="ltr">Go to Farin Office</bdi> بزنید و دسترسی را مجاز کنید.</p>}
        </div>
      </div>
    </section>
  )
}
