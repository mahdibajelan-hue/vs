import { useEffect, useState } from 'react'
import { CheckCircle2, KeyRound, Loader2, MessageSquareText, PenLine, Send, ShieldCheck, TriangleAlert } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { explain } from '../../lib/twoStep'
import '../../components/Auth/twostep/twostep.css'
import './security.css'

interface Settings {
  login_2fa: 'off' | 'optional' | 'required'; login_methods: string[]; sign_2fa: boolean; sign_methods: string[]; step_up_minutes: number
  sms_enabled: boolean; sms_provider: 'kavenegar' | 'smsir' | 'melipayamak' | 'ghasedak'; sms_sender: string; sms_monthly_cap: number
  sms_uses: { login_otp?: boolean; sign_otp?: boolean; meeting_confirmed?: boolean; meeting_reminder?: boolean }; sms_reminder_minutes: number
}
interface LogRow { id: number; at: string; phone: string; kind: string; body: string; provider: string; ok: boolean; error: string | null }
const PROVIDERS: [Settings['sms_provider'], string][] = [['kavenegar', 'کاوه‌نگار'], ['smsir', 'SMS.ir (اس‌ام‌اس دات آی‌آر)'], ['melipayamak', 'ملی‌پیامک'], ['ghasedak', 'قاصدک']]
const KIND_FA: Record<string, string> = { otp: 'کد یک‌بارمصرف', test: 'آزمایشی', meeting_confirmed: 'هماهنگی جلسه', meeting_reminder: 'یادآوری جلسه' }
const fa = (n: number) => n.toLocaleString('fa-IR')

/**
 * «امنیت و پیامک» (system admin): when the second step is asked — at sign-in (off / optional / required) and before
 * signing documents — with which methods (Google Authenticator is free; SMS uses the panel), and the SMS panel itself:
 * provider, sender line, monthly cap, which notices go by SMS, a test message and the log. The panel's key is set on the
 * server only (function-secret.sh SMS_API_KEY); this page shows whether it is there, never its value.
 */
export function SecurityAdminPage() {
  const [s, setS] = useState<Settings | null>(null)
  const [saved, setSaved] = useState<Settings | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const [status, setStatus] = useState<{ keySet: boolean; sent: number; cap: number } | null>(null)
  const [log, setLog] = useState<LogRow[]>([])
  const [testPhone, setTestPhone] = useState('')
  const [testing, setTesting] = useState(false)

  const load = async () => {
    const { data } = await supabase.from('sec_settings').select('*').eq('id', 1).maybeSingle()
    if (data) { setS(data as Settings); setSaved(data as Settings) }
    const { data: l } = await supabase.from('sms_log').select('id, at, phone, kind, body, provider, ok, error').order('at', { ascending: false }).limit(40)
    setLog((l ?? []) as LogRow[])
    const r = await supabase.functions.invoke('sms', { body: { action: 'status' } }).catch(() => null)
    const d = r?.data as { keySet?: boolean; sent?: number; cap?: number } | null
    setStatus(d && typeof d.keySet === 'boolean' ? { keySet: d.keySet, sent: d.sent ?? 0, cap: d.cap ?? 0 } : null)
  }
  useEffect(() => { void load() }, [])

  if (!s) return <div className="sec-wait"><Loader2 size={22} className="animate-spin" /></div>
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS({ ...s, [k]: v })
  const toggle = (k: 'login_methods' | 'sign_methods', m: string) => set(k, s[k].includes(m) ? s[k].filter((x) => x !== m) : [...s[k], m])
  const use = (k: keyof Settings['sms_uses'], v: boolean) => set('sms_uses', { ...s.sms_uses, [k]: v })
  const dirty = JSON.stringify(s) !== JSON.stringify(saved)
  const smsInMethods = s.login_methods.includes('sms') || s.sign_methods.includes('sms')

  const save = async () => {
    if (s.login_2fa !== 'off' && !s.login_methods.length) { setMsg({ ok: false, t: 'برای ورود دومرحله‌ای دست‌کم یک روش را انتخاب کنید.' }); return }
    if (s.sign_2fa && !s.sign_methods.length) { setMsg({ ok: false, t: 'برای تأیید امضا دست‌کم یک روش را انتخاب کنید.' }); return }
    setBusy(true); setMsg(null)
    const { error } = await supabase.from('sec_settings').update({ ...s, updated_at: new Date().toISOString() }).eq('id', 1)
    setBusy(false)
    if (error) { setMsg({ ok: false, t: 'ذخیره نشد: دسترسی ادمین لازم است.' }); return }
    setSaved(s); setMsg({ ok: true, t: 'تنظیمات ذخیره شد و از ورود یا امضای بعدی اعمال می‌شود.' })
  }
  const test = async () => {
    setTesting(true); setMsg(null)
    const { data, error } = await supabase.functions.invoke('sms', { body: { action: 'test', phone: testPhone } })
    let code = (data as { error?: string } | null)?.error
    if (!code && error) { try { code = ((await (error as { context?: Response }).context?.json()) as { error?: string })?.error } catch { code = 'request_failed' } }
    setTesting(false)
    setMsg(code ? { ok: false, t: explain(code) } : { ok: true, t: 'پیامک آزمایشی فرستاده شد.' })
    void load()
  }

  return (
    <div className="sec" dir="rtl">
      <header className="sec-head">
        <div><h2><ShieldCheck size={20} aria-hidden /> امنیت و پیامک</h2><p>ورود دومرحله‌ای، تأیید امضای مدارک و پنل پیامک سامانه</p></div>
        <button type="button" className="ts-btn" disabled={busy || !dirty} onClick={save}>{busy ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />} ذخیرهٔ تنظیمات</button>
      </header>
      {msg && <p className={`sec-msg ${msg.ok ? 'is-ok' : 'is-bad'}`} role="status">{msg.t}</p>}

      <section className="sec-card">
        <h3><KeyRound size={16} aria-hidden /> ورود دومرحله‌ای</h3>
        <div className="sec-choice">
          {([['off', 'خاموش', 'فقط با رمز عبور'], ['optional', 'اختیاری', 'هر کس Google Authenticator را فعال کند، کد از او پرسیده می‌شود'], ['required', 'اجباری', 'همه باید مرحلهٔ دوم را بگذرانند؛ کسی که روشی ندارد، در اولین ورود آن را راه می‌اندازد']] as const).map(([k, l, h]) => (
            <button key={k} type="button" className={s.login_2fa === k ? 'on' : ''} aria-pressed={s.login_2fa === k} onClick={() => set('login_2fa', k)}><b>{l}</b><small>{h}</small></button>
          ))}
        </div>
        <Methods value={s.login_methods} onToggle={(m) => toggle('login_methods', m)} disabled={s.login_2fa === 'off'} smsOn={s.sms_enabled && !!s.sms_uses.login_otp} />
      </section>

      <section className="sec-card">
        <h3><PenLine size={16} aria-hidden /> تأیید دومرحله‌ای برای امضای مدارک</h3>
        <label className="sec-switch"><input type="checkbox" checked={s.sign_2fa} onChange={(e) => set('sign_2fa', e.target.checked)} /><span>پیش از امضا، کد Google Authenticator یا پیامک پرسیده شود</span></label>
        <Methods value={s.sign_methods} onToggle={(m) => toggle('sign_methods', m)} disabled={!s.sign_2fa} smsOn={s.sms_enabled && !!s.sms_uses.sign_otp} />
        <label className="sec-field">پس از هر تأیید، تا چند دقیقه امضاهای بعدی بدون پرسش دوباره انجام شود؟
          <input type="number" min={1} max={240} value={s.step_up_minutes} disabled={!s.sign_2fa} onChange={(e) => set('step_up_minutes', Math.max(1, Math.min(240, Number(e.target.value) || 10)))} /> دقیقه</label>
      </section>

      <section className="sec-card">
        <h3><MessageSquareText size={16} aria-hidden /> پنل پیامک</h3>
        <label className="sec-switch"><input type="checkbox" checked={s.sms_enabled} onChange={(e) => set('sms_enabled', e.target.checked)} /><span>ارسال پیامک روشن باشد</span></label>
        <div className={`sec-grid ${s.sms_enabled ? '' : 'is-off'}`}>
          <label className="sec-field">ارائه‌دهندهٔ پنل
            <select value={s.sms_provider} onChange={(e) => set('sms_provider', e.target.value as Settings['sms_provider'])}>{PROVIDERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="sec-field">شمارهٔ خط ارسال
            <input dir="ltr" value={s.sms_sender} onChange={(e) => set('sms_sender', e.target.value.trim())} placeholder="مثلاً 3000xxxx" /></label>
          <label className="sec-field">سقف پیامک در هر ماه
            <input type="number" min={0} value={s.sms_monthly_cap} onChange={(e) => set('sms_monthly_cap', Math.max(0, Number(e.target.value) || 0))} /></label>
        </div>
        <div className={`sec-uses ${s.sms_enabled ? '' : 'is-off'}`}>
          <b>پیامک برای چه کارهایی فرستاده شود؟</b>
          <label><input type="checkbox" checked={!!s.sms_uses.login_otp} onChange={(e) => use('login_otp', e.target.checked)} /> کد یک‌بارمصرف ورود</label>
          <label><input type="checkbox" checked={!!s.sms_uses.sign_otp} onChange={(e) => use('sign_otp', e.target.checked)} /> کد یک‌بارمصرف تأیید امضا</label>
          <label><input type="checkbox" checked={!!s.sms_uses.meeting_confirmed} onChange={(e) => use('meeting_confirmed', e.target.checked)} /> خبر کوتاه «جلسه هماهنگ شد؛ جزئیات در بله» به دعوت‌شدگان</label>
          <label><input type="checkbox" checked={!!s.sms_uses.meeting_reminder} onChange={(e) => use('meeting_reminder', e.target.checked)} /> یادآوری پیش از جلسه، <input type="number" min={10} max={1440} value={s.sms_reminder_minutes} onChange={(e) => set('sms_reminder_minutes', Math.max(10, Math.min(1440, Number(e.target.value) || 120)))} /> دقیقه قبل</label>
        </div>
        {!smsInMethods && (s.sms_uses.login_otp || s.sms_uses.sign_otp) && <p className="sec-hint"><TriangleAlert size={13} aria-hidden /> برای استفاده از کد پیامکی، «پیامک» را در روش‌های ورود یا امضا هم تیک بزنید.</p>}
        <div className="sec-status">
          {status ? <>
            <span className={status.keySet ? 'ok' : 'bad'}>{status.keySet ? <CheckCircle2 size={14} aria-hidden /> : <TriangleAlert size={14} aria-hidden />} کلید پنل روی سرور {status.keySet ? 'ثبت شده است' : 'ثبت نشده است'}</span>
            <span>این ماه: <b>{fa(status.sent)}</b> از <b>{fa(status.cap)}</b> پیامک</span>
            <span className="sec-bar"><i style={{ width: `${Math.min(100, status.cap ? (status.sent / status.cap) * 100 : 0)}%` }} /></span>
          </> : <span className="bad"><TriangleAlert size={14} aria-hidden /> سرویس پیامک روی سرور در دسترس نیست (تابع sms هنوز نصب نشده)</span>}
        </div>
        {status && !status.keySet && <p className="sec-hint">کلید API پنل را فقط روی سرور ثبت کنید (نه اینجا و نه در گفتگو): <code dir="ltr">bash /opt/farin-src/deploy/server/function-secret.sh SMS_API_KEY</code></p>}
        <div className="sec-test">
          <input dir="ltr" inputMode="tel" placeholder="09xxxxxxxxx" value={testPhone} onChange={(e) => setTestPhone(e.target.value)} aria-label="شمارهٔ همراه برای پیامک آزمایشی" />
          <button type="button" className="ts-btn is-ghost" disabled={testing || dirty || !s.sms_enabled || testPhone.replace(/\D/g, '').length < 10} onClick={test} title={dirty ? 'ابتدا تنظیمات را ذخیره کنید' : undefined}>{testing ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} ارسال پیامک آزمایشی</button>
        </div>
      </section>

      <section className="sec-card">
        <h3>سابقهٔ پیامک‌ها</h3>
        {log.length === 0 ? <p className="sec-hint">هنوز پیامکی فرستاده نشده است.</p> : (
          <div className="sec-log"><table><thead><tr><th>زمان</th><th>گیرنده</th><th>نوع</th><th>متن</th><th>نتیجه</th></tr></thead>
            <tbody>{log.map((r) => (
              <tr key={r.id}><td>{new Date(r.at).toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' })}</td><td dir="ltr">{r.phone.slice(0, 4)}***{r.phone.slice(-3)}</td><td>{KIND_FA[r.kind] ?? r.kind}</td><td className="sec-body">{r.body}</td>
                <td>{r.ok ? <span className="ok">ارسال شد</span> : <span className="bad" title={r.error ?? ''}>ناموفق</span>}</td></tr>
            ))}</tbody></table></div>
        )}
      </section>
    </div>
  )
}

function Methods({ value, onToggle, disabled, smsOn }: { value: string[]; onToggle: (m: string) => void; disabled: boolean; smsOn: boolean }) {
  return (
    <div className={`sec-methods ${disabled ? 'is-off' : ''}`}>
      <label><input type="checkbox" checked={value.includes('totp')} disabled={disabled} onChange={() => onToggle('totp')} /> <b>Google Authenticator</b><small>رایگان؛ کد شش‌رقمی از برنامهٔ گوشی</small></label>
      <label><input type="checkbox" checked={value.includes('sms')} disabled={disabled} onChange={() => onToggle('sms')} /> <b>پیامک (کد یک‌بارمصرف)</b><small>{smsOn ? 'با پنل پیامک؛ هزینهٔ هر پیامک' : 'پنل پیامک یا این کاربرد آن هنوز روشن نیست'}</small></label>
    </div>
  )
}
