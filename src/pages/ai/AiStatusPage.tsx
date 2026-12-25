import { useCallback, useEffect, useState } from 'react'
import { BrainCircuit, Loader2, PlugZap } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import '../security/security.css'
import './ai.css'

type Verdict = 'ok' | 'key' | 'credit' | 'busy' | 'model' | 'region' | 'network' | 'other'
interface Route { id: string; fns: string[]; provider: 'gemini' | 'openai'; host: string; model: string; key: boolean; ready: boolean }
interface Test { verdict: Verdict; status: number; ms: number; detail: string }
interface Use { fn: string; host: string; model: string; calls: number; failed: number; tokens_in: number; tokens_out: number; last_at: string; last_status: number }
const fa = (n: number) => Number(n).toLocaleString('fa-IR')
const PART: Record<string, [string, string]> = {
  letters: ['مکاتبات', 'بررسی نگارش، بازنویسی، پیش‌نویس پاسخ، نسخهٔ انگلیسی'], review: ['بازبینی مدارک طراحی', 'کامنت‌ها، بررسی پاسخ، نامهٔ پوششی'], issues: ['موانع و اقدامات، ریسک', 'پیشنهاد، خلاصه، استخراج از متن'],
  missions: ['مأموریت‌ها و تبدیل صدا', 'تحلیل گزارش بازدید، تبدیل صدا به متن در همهٔ سامانه'], reports: ['گزارش‌ساز', 'روایت گزارش‌ها'], execution: ['دستیار اجرا', 'روان‌سازی پاسخ دستیار'], competency: ['ارزیابی شایستگی و شخصیت', 'تحلیل نتایج؛ فقط با Gemini کار می‌کند'],
}
const FN: Record<string, string> = { 'cor-ai': 'letters', 'bd-ai': 'review', 'im-ai': 'issues', 'mission-ai': 'missions', 'rp-narrate': 'reports', 'ex-assistant': 'execution', 'comp-gemini-analysis': 'competency', 'comp-candidate-ai-analysis': 'competency', 'personality-gemini-analysis': 'competency' }
const SAY: Record<Verdict, string> = {
  ok: 'وصل است و پاسخ می‌دهد', key: 'کلید پذیرفته نشد؛ کلید تازه لازم است', credit: 'اعتبار یا سهمیه تمام شده است؛ شارژ لازم است', busy: 'سرویس شلوغ است یا به سقف درخواست در دقیقه رسیده؛ کمی بعد دوباره بیازمایید', model: 'مدل پیدا نشد؛ نام مدل درست نیست',
  region: 'این سرویس از نشانی سرور شما (ایران) درخواست نمی‌پذیرد؛ شارژ کردن مشکل را حل نمی‌کند', network: 'سرور به این سرویس نمی‌رسد (قطع یا مسدود)', other: 'سرویس خطا داد',
}
export const serviceName = (host: string): string => (/googleapis\.com$/.test(host) ? 'Google Gemini' : /arvan/i.test(host) ? 'هوش مصنوعی آروان' : /openai\.com$/.test(host) ? 'OpenAI' : host)

/** «هوش مصنوعی» (system admin): which service each part of the app is connected to, a live try, and what was used. */
export function AiStatusPage() {
  const [x, setX] = useState<{ routes: Route[]; idle: string[] } | null>(null), [tests, setTests] = useState<Record<string, Test> | null>(null), [use, setUse] = useState<Use[] | null>(null)
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [days, setDays] = useState(30)
  const ask = useCallback(async (task: 'look' | 'test') => {
    setErr(''); if (task === 'test') setBusy(true)
    const { data, error } = await supabase.functions.invoke('ai-status', { body: { task } })
    if (error || !data?.routes) setErr('وضعیت سرویس‌ها خوانده نشد. اگر سامانه تازه به‌روز شده است چند دقیقه بعد دوباره امتحان کنید.')
    else { setX(data as { routes: Route[]; idle: string[] }); if (data.tests) setTests(data.tests as Record<string, Test>) }
    setBusy(false)
  }, [])
  useEffect(() => { void ask('look') }, [ask])
  useEffect(() => { let on = true; void supabase.rpc('ai_usage_look', { p_days: days }).then(({ data }) => { if (on) setUse(Array.isArray(data) ? data as Use[] : []) }); return () => { on = false } }, [days])
  const hosts = x ? [...new Set(x.routes.filter((r) => r.ready).map((r) => r.host))] : []
  const total = (h: string) => (use ?? []).filter((u) => u.host === h).reduce((a, u) => ({ calls: a.calls + u.calls, t: a.t + Number(u.tokens_in) + Number(u.tokens_out) }), { calls: 0, t: 0 })
  return (
    <div className="sec" dir="rtl">
      <header className="sec-head"><div><h2><BrainCircuit size={19} aria-hidden /> هوش مصنوعی</h2><p>هر بخش سامانه به کدام سرویس وصل است و چقدر از آن استفاده شده است.</p></div>
        <button type="button" className="ai-try" disabled={busy || !x} onClick={() => void ask('test')}>{busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <PlugZap size={15} aria-hidden />} {busy ? 'در حال آزمایش…' : 'آزمایش اتصال و اعتبار'}</button></header>
      {err && <p className="sec-msg is-bad" role="alert">{err}</p>}
      {!x ? !err && <div className="sec-wait"><Loader2 size={22} className="animate-spin" /></div> : <>
        <section className="sec-card">
          <h3>سرویس‌های در حال استفاده</h3>
          {!hosts.length ? <p className="sec-hint">هیچ سرویسی تنظیم نشده است؛ سامانه با قواعد داخلی کار می‌کند.</p> : <ul className="ai-hosts">{hosts.map((h) => { const mine = x.routes.filter((r) => r.ready && r.host === h), t = total(h); return (
            <li key={h}><b>{serviceName(h)}</b><bdi dir="ltr">{h}</bdi><span>{mine.map((r) => PART[r.id][0]).join('، ')}</span><small>{t.calls ? `${fa(t.calls)} درخواست و ${fa(t.t)} توکن در ${fa(days)} روز گذشته` : 'هنوز استفاده‌ای ثبت نشده است'}</small></li>) })}</ul>}
          {x.idle.length > 0 && <p className="sec-msg is-bad">این تنظیم‌ها روی سرور ثبت شده ولی هیچ بخشی از آن‌ها استفاده نمی‌کند: <bdi dir="ltr">{x.idle.join(', ')}</bdi>{x.idle.some((n) => /_AI_(API_KEY|BASE_URL)$/.test(n)) && <>. کلید دوم تا وقتی <bdi dir="ltr">MISSION_AI_PROVIDER</bdi> برابر <bdi dir="ltr">openai</bdi> نباشد کنار گذاشته می‌شود.</>}</p>}
        </section>
        <section className="sec-card">
          <h3>بخش به بخش</h3>
          <ul className="ai-parts" aria-live="polite">{x.routes.map((r) => { const t = tests?.[r.id]; return (
            <li key={r.id}><span><b>{PART[r.id]?.[0] ?? r.id}</b><small>{PART[r.id]?.[1]}</small></span>
              <span>{r.ready ? <><b>{serviceName(r.host)}</b><small><bdi dir="ltr">{r.model}</bdi></small></> : <small>وصل نیست؛ با قواعد داخلی کار می‌کند</small>}</span>
              <span className={!t ? '' : t.verdict === 'ok' ? 'ok' : 'bad'}>{!r.ready ? '' : !t ? <small>آزمایش نشده</small> : <>{SAY[t.verdict]}{t.verdict !== 'ok' && <small dir="ltr">{t.status || ''} {t.detail}</small>}</>}</span></li>) })}</ul>
          <p className="sec-hint">آزمایش، یک پرسش یک‌کلمه‌ای به هر سرویس می‌فرستد. ماندهٔ اعتبار را خود سرویس نشان می‌دهد (پنل آروان یا Google AI Studio)؛ اینجا فقط کار کردن یا تمام شدن آن معلوم می‌شود.</p>
        </section>
        <section className="sec-card">
          <div className="sec-loghead"><h3>مصرف</h3><select aria-label="بازهٔ مصرف" value={days} onChange={(e) => setDays(Number(e.target.value))}>{[1, 7, 30, 90].map((n) => <option key={n} value={n}>{n === 1 ? 'امروز' : `${fa(n)} روز گذشته`}</option>)}</select></div>
          {!use?.length ? <p className="sec-hint">در این بازه درخواستی ثبت نشده است. شمارش از همین نسخهٔ سامانه آغاز می‌شود و گذشته را نشان نمی‌دهد.</p> : <div className="sec-log"><table><thead><tr><th>بخش</th><th>سرویس</th><th>مدل</th><th>درخواست</th><th>ناموفق</th><th>توکن ورودی</th><th>توکن خروجی</th><th>آخرین</th></tr></thead>
            <tbody>{use.map((u) => <tr key={u.fn + u.host + u.model}><td>{PART[FN[u.fn]]?.[0] ?? u.fn}</td><td>{serviceName(u.host)}</td><td><bdi dir="ltr">{u.model}</bdi></td><td>{fa(u.calls)}</td><td className={u.failed ? 'bad' : ''}>{fa(u.failed)}</td><td>{fa(u.tokens_in)}</td><td>{fa(u.tokens_out)}</td><td>{new Date(u.last_at).toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' })}</td></tr>)}</tbody></table></div>}
          <p className="sec-hint">فقط تعداد شمرده می‌شود؛ متن و نام کاربر نگه داشته نمی‌شود.</p>
        </section>
      </>}
    </div>
  )
}
