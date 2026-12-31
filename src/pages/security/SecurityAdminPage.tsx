import { useEffect, useState } from 'react'
import { CheckCircle2, Copy, KeyRound, Loader2, MessageSquareText, PenLine, Send, ShieldCheck, TriangleAlert, UserCheck } from 'lucide-react'
import { AccountChannels } from './AccountChannels'
import { smsTemplates, type TemplateKind } from './smsTemplates'
import { siteUrl } from '../../lib/esign'
import { supabase } from '../../lib/supabaseClient'
import { explain } from '../../lib/twoStep'
import '../../components/Auth/twostep/twostep.css'
import './security.css'

interface Settings {
  login_2fa: 'off' | 'optional' | 'required'; login_methods: string[]; sign_2fa: boolean; sign_methods: string[]; step_up_minutes: number
  sms_enabled: boolean; sms_provider: 'kavenegar' | 'smsir' | 'melipayamak' | 'ghasedak'; sms_sender: string; sms_monthly_cap: number
  sms_uses: { login_otp?: boolean; sign_otp?: boolean; meeting_confirmed?: boolean; meeting_reminder?: boolean; issue_alerts?: boolean; account_otp?: boolean; /** missing: on */ letters?: boolean }; sms_reminder_minutes: number
  /** account verification and password recovery (security/007; missing before it) */
  otp_bale?: boolean; otp_email?: boolean; require_identity?: boolean; require_contact?: boolean
  /** security/009: the password reset asks for the national id and birth date too */
  reset_identity?: boolean
  sms_templates?: Partial<Record<TemplateKind, number>>
}
interface LogRow { id: number; at: string; phone: string; kind: string; body: string; provider: string; ok: boolean; error: string | null; via: string | null; provider_ref: string | null; delivery: number | null; line: string | null; resent_at: string | null }
/** SMS.ir delivery states (گزارش تحویل) */
const DELIVERY: Record<number, [string, 'ok' | 'bad' | 'wait']> = { 1: ['رسیده به گوشی', 'ok'], 2: ['نرسیده به گوشی', 'bad'], 3: ['در پردازش مخابرات', 'wait'], 4: ['نرسیده به مخابرات', 'bad'], 5: ['رسیده به اپراتور', 'wait'], 6: ['ناموفق', 'bad'], 7: ['لیست سیاه (دریافت پیامک تبلیغاتی بسته است)', 'bad'] }
const PROVIDERS: [Settings['sms_provider'], string][] = [['kavenegar', 'کاوه‌نگار'], ['smsir', 'SMS.ir (اس‌ام‌اس دات آی‌آر)'], ['melipayamak', 'ملی‌پیامک'], ['ghasedak', 'قاصدک']]
const KIND_FA: Record<string, string> = { otp: 'کد یک‌بارمصرف', test: 'آزمایشی', issue_alert: 'هشدار موانع و اقدامات', account: 'مشخصات ورود', greeting: 'تبریک', meeting_confirmed: 'هماهنگی جلسه', meeting_reminder: 'یادآوری جلسه', letter: 'لینک نامه' }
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
  const [checking, setChecking] = useState(false)
  const [copied, setCopied] = useState<TemplateKind | null>(null)
  const copy = async (k: TemplateKind, text: string) => { try { await navigator.clipboard.writeText(text); setCopied(k) } catch { setMsg({ ok: false, t: 'مرورگر اجازهٔ کپی نداد؛ متن را انتخاب و دستی کپی کنید.' }) } }

  const load = async () => {
    const { data } = await supabase.from('sec_settings').select('*').eq('id', 1).maybeSingle()
    if (data) { setS(data as Settings); setSaved(data as Settings) }
    const { data: l } = await supabase.from('sms_log').select('id, at, phone, kind, body, provider, ok, error, via, provider_ref, delivery, line, resent_at').order('at', { ascending: false }).limit(40)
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
  const checkDelivery = async () => {
    setChecking(true); setMsg(null)
    const { data, error } = await supabase.functions.invoke('sms', { body: { action: 'delivery' } })
    let code = (data as { error?: string } | null)?.error
    if (!code && error) { try { code = ((await (error as { context?: Response }).context?.json()) as { error?: string })?.error } catch { code = 'request_failed' } }
    setChecking(false)
    const d = data as { checked?: number; unsupported?: boolean } | null
    setMsg(code ? { ok: false, t: explain(code) } : d?.unsupported ? { ok: false, t: 'گزارش تحویل فعلاً فقط برای SMS.ir گرفته می‌شود.' } : { ok: true, t: `وضعیت تحویل ${fa(d?.checked ?? 0)} پیامک از پنل گرفته شد.` })
    void load()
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
        <label className="sec-switch"><input type="checkbox" checked={s.sign_2fa} onChange={(e) => set('sign_2fa', e.target.checked)} /><span>برای همهٔ امضاها کد پرسیده شود (گزارش روزانه، فرم مأموریت و بلیت، فرم‌های کیفیت و …)</span></label>
        <p className="sec-hint">این کلید خاموش هم باشد، کد همیشه پرسیده می‌شود برای: صورت‌وضعیت و سندهای مالی، هزینهٔ مأموریت، صورت‌جلسهٔ جلسات، صورت‌جلسه‌های کارگاهی، اعلام وصول نامه و توافقنامه، تثبیت طراحی، ترانسمیتال و سندهای انبار.</p>
        <Methods value={s.sign_methods} onToggle={(m) => toggle('sign_methods', m)} disabled={!s.sign_2fa} smsOn={s.sms_enabled && !!s.sms_uses.sign_otp} />
        <label className="sec-field">پس از هر تأیید، تا چند دقیقه امضاهای بعدی بدون پرسش دوباره انجام شود؟
          <input type="number" min={1} max={240} value={s.step_up_minutes} disabled={!s.sign_2fa} onChange={(e) => set('step_up_minutes', Math.max(1, Math.min(240, Number(e.target.value) || 10)))} /> دقیقه</label>
      </section>

      {s.otp_bale !== undefined && (
        <section className="sec-card">
          <h3><UserCheck size={16} aria-hidden /> تأیید حساب کاربران و بازیابی رمز</h3>
          <label className="sec-switch"><input type="checkbox" checked={!!s.require_identity} onChange={(e) => set('require_identity', e.target.checked)} /><span>بدون کد ملی و تاریخ تولد، کسی وارد سامانه نشود</span></label>
          <label className="sec-switch"><input type="checkbox" checked={!!s.require_contact} onChange={(e) => set('require_contact', e.target.checked)} /><span>بدون تأیید دست‌کم یک راه ارتباطی (از راه‌های روشن زیر) کسی وارد سامانه نشود</span></label>
          {s.reset_identity !== undefined && <label className="sec-switch"><input type="checkbox" checked={!!s.reset_identity} onChange={(e) => set('reset_identity', e.target.checked)} /><span>برای بازیابی رمز، کد ملی و تاریخ تولد هم پرسیده و با حساب سنجیده شود</span></label>}
          <p className="sec-hint">راه‌های فرستادن کد یک‌بارمصرف (هر کد همان راهی را تأیید می‌کند که با آن رسیده؛ رمز فراموش‌شده هم از راه‌های تأییدشده بازیابی می‌شود):</p>
          <div className="sec-uses">
            <label><input type="checkbox" checked={!!s.otp_bale} onChange={(e) => set('otp_bale', e.target.checked)} /> پیام‌رسان بله (ربات سامانه)</label>
            <label><input type="checkbox" checked={!!s.sms_uses.account_otp} onChange={(e) => use('account_otp', e.target.checked)} /> پیامک به تلفن همراه (پنل پیامک پایین همین صفحه هم باید روشن باشد)</label>
            <label><input type="checkbox" checked={!!s.otp_email} onChange={(e) => set('otp_email', e.target.checked)} /> ایمیل (نیازمند تنظیم SMTP روی سرور)</label>
          </div>
          <AccountChannels />
        </section>
      )}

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
          <label><input type="checkbox" checked={s.sms_uses.letters !== false} onChange={(e) => use('letters', e.target.checked)} /> لینک نامه و کد دیدن آن برای گیرندهٔ بیرون از سامانه</label>
          <label><input type="checkbox" checked={!!s.sms_uses.meeting_confirmed} onChange={(e) => use('meeting_confirmed', e.target.checked)} /> خبر کوتاه «جلسه هماهنگ شد؛ جزئیات در بله» به دعوت‌شدگان</label>
          <label><input type="checkbox" checked={!!s.sms_uses.issue_alerts} onChange={(e) => use('issue_alerts', e.target.checked)} /> هشدارهای «مدیریت موانع و اقدامات» (برای قاعده‌هایی که کانال «پیامک» دارند و کسانی که پیامک را در ترجیحاتشان روشن کرده‌اند)</label>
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
        {s.sms_provider === 'smsir' && (
          <div className={`sec-tpl ${s.sms_enabled ? '' : 'is-off'}`}>
            <b>ارسال سریع با قالب (پیشنهادی برای SMS.ir)</b>
            <p className="sec-hint">پیامکی که از خط عمومی ۳۰۰۰/۵۰۰۰ به‌صورت متن آزاد فرستاده شود، به شماره‌هایی که دریافت پیامک تبلیغاتی را بسته‌اند نمی‌رسد. ساده‌ترین راه «خدماتی سازی» خط در پنل SMS.ir (شماره‌های من) است. راه دیگر: در بخش «ارسال سریع»، برای هر کاربرد متن زیر را عیناً (با همان نام‌های میان دو #) ثبت کنید و پس از تأیید، شناسهٔ قالب را اینجا وارد و تنظیمات را ذخیره کنید. اگر خالی بماند، همان متن آزاد فرستاده می‌شود.</p>
            <p className="sec-hint">در خانهٔ «لینک وب‌سایت» قالب، این نشانی را بنویسید؛ بدون ورود باز می‌شود و کارشناس پنل کاربرد سامانه و پیامک‌ها را در آن می‌بیند: <code dir="ltr">{siteUrl()}about.html</code></p>
            <div className="sec-grid">
              {smsTemplates(siteUrl()).map(({ kind: k, label, text }) => (
                <div key={k} className="sec-field"><span className="sec-tplhead">{label}
                  <button type="button" className="ts-btn is-ghost" onClick={() => void copy(k, text)}><Copy size={13} aria-hidden /> {copied === k ? 'کپی شد' : 'کپی متن'}</button></span>
                  <pre>{text}</pre>
                  <input dir="ltr" inputMode="numeric" placeholder="شناسهٔ قالب" aria-label={`شناسهٔ قالب ${label}`} value={s.sms_templates?.[k] ?? ''} onChange={(e) => { const n = Number(e.target.value.replace(/\D/g, '')); set('sms_templates', { ...(s.sms_templates ?? {}), [k]: n || undefined }) }} /></div>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="sec-card">
        <div className="sec-loghead"><h3>سابقهٔ پیامک‌ها</h3>
          {s.sms_provider === 'smsir' && log.some((r) => r.ok) && <button type="button" className="ts-btn is-ghost" disabled={checking} onClick={checkDelivery}>{checking ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />} گرفتن گزارش تحویل از پنل</button>}</div>
        <p className="sec-hint">«پذیرفته شد» یعنی پنل پیامک را تحویل گرفته است، نه اینکه به گوشی رسیده باشد؛ رسیدن به گوشی در ستون «تحویل» دیده می‌شود.</p>
        {log.length === 0 ? <p className="sec-hint">هنوز پیامکی فرستاده نشده است.</p> : (
          <div className="sec-log"><table><thead><tr><th>زمان</th><th>گیرنده</th><th>نوع</th><th>متن</th><th>نتیجه</th><th>تحویل</th></tr></thead>
            <tbody>{log.map((r) => (
              <tr key={r.id}><td>{new Date(r.at).toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' })}</td><td dir="ltr">{r.phone.slice(0, 4)}***{r.phone.slice(-3)}</td><td>{KIND_FA[r.kind] ?? r.kind}</td><td className="sec-body">{r.body}</td>
                <td>{r.ok ? <span className="ok">پذیرفته شد{r.via === 'template' ? ' (قالب)' : ''}{r.line && <small> از خط <bdi dir="ltr">{r.line}</bdi></small>}</span> : <span className="bad" title={r.error ?? ''}>ناموفق: {r.error?.slice(0, 60)}</span>}</td>
                <td>{r.delivery != null ? <span className={DELIVERY[r.delivery]?.[1] ?? 'wait'} title={`کد ${r.delivery}`}>{DELIVERY[r.delivery]?.[0] ?? `وضعیت ${fa(r.delivery)}`}{r.resent_at && <><br /><small>دوباره از خط اصلی فرستاده شد</small></>}</span> : r.ok && !r.provider_ref ? <span className="wait">بدون شناسه</span> : '—'}</td></tr>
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
