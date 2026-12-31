import { useCallback, useEffect, useState } from 'react'
import { BrainCircuit, Loader2, PlugZap } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { AssistantMembers } from './AssistantMembers'
import { AiAccess } from './AiAccess'
import { AiLimits } from './AiLimits'
import { AiVoiceSpeed } from './AiVoiceSpeed'
import '../security/security.css'
import './ai.css'

type Verdict = 'ok' | 'key' | 'credit' | 'busy' | 'model' | 'region' | 'network' | 'other'
interface Route { id: string; fns: string[]; provider: 'gemini' | 'openai'; host: string; model: string; key: boolean; ready: boolean; use?: Choice; via?: string[] }
type Choice = 'auto' | 'light' | 'strong' | 'off'
interface Look { routes: Route[]; models?: { id: string; host: string; model: string }[]; idle: string[] }
interface Test { verdict: Verdict; status: number; ms: number; detail: string }
interface Use { fn: string; host: string; model: string; calls: number; failed: number; tokens_in: number; tokens_out: number; last_at: string; last_status: number }
const fa = (n: number) => Number(n).toLocaleString('fa-IR')
const PART: Record<string, [string, string]> = {
  letters: ['مکاتبات', 'بررسی نگارش، بازنویسی، پیش‌نویس پاسخ، نسخهٔ انگلیسی'], films: ['رادیوگرافی جوش', 'خواندن گزارش کاغذی اسکن‌شده در آموزش موتور؛ فقط صفحه‌هایی که کاربر می‌فرستد'], review: ['بازبینی مدارک طراحی', 'کامنت‌ها، بررسی پاسخ، نامهٔ پوششی'], issues: ['موانع و اقدامات، ریسک', 'پیشنهاد، خلاصه، استخراج از متن'],
  missions: ['مأموریت‌ها و تبدیل صدا', 'تحلیل گزارش بازدید، تبدیل صدا به متن در همهٔ سامانه'], minutes: ['دستیار جلسه', 'نوشتن گفتار جلسه، شرح رسمی و پیشنهاد مصوبات صورت‌جلسه'], assistant: ['دستیار مدیریتی فرین', 'فهمیدن پرسش و نوشتن گفتار؛ عددها فرستاده نمی‌شود'], reports: ['گزارش‌ساز', 'روایت گزارش‌ها'], execution: ['دستیار اجرا', 'روان‌سازی پاسخ دستیار'], competency: ['ارزیابی شایستگی و شخصیت', 'تحلیل نتایج ارزیابی'],
}
const FN: Record<string, string> = { 'cor-ai': 'letters', 'bd-ai': 'review', 'wq-ai': 'films', 'im-ai': 'issues', 'mission-ai': 'missions', 'office-voice': 'minutes', 'farin-assistant': 'assistant', 'rp-narrate': 'reports', 'ex-assistant': 'execution', 'comp-gemini-analysis': 'competency', 'comp-candidate-ai-analysis': 'competency', 'personality-gemini-analysis': 'competency' }
const SAY: Record<Verdict, string> = {
  ok: 'وصل است و پاسخ می‌دهد', key: 'کلید پذیرفته نشد؛ کلید تازه لازم است', credit: 'اعتبار یا سهمیه تمام شده است؛ شارژ لازم است', busy: 'سرویس شلوغ است یا به سقف درخواست در دقیقه رسیده؛ کمی بعد دوباره بیازمایید', model: 'مدل پیدا نشد؛ نام مدل درست نیست',
  region: 'این سرویس از نشانی سرور شما (ایران) درخواست نمی‌پذیرد؛ شارژ کردن مشکل را حل نمی‌کند', network: 'سرور به این سرویس نمی‌رسد (قطع یا مسدود)', other: 'سرویس خطا داد',
}
const MODEL: Record<string, [string, string]> = { light: ['مدل سبک', 'کارهای روزمره: نگارش، خلاصه، دسته‌بندی'], strong: ['مدل قوی', 'پیش‌نویس و بازنویسی نامه، نسخهٔ انگلیسی، تحلیل‌های مهم'], voice: ['مدل صدا', 'تبدیل صدا به متن'] }
const USE: [Choice, string][] = [['auto', 'خودکار (بر پایهٔ نوع کار)'], ['light', 'همیشه مدل سبک'], ['strong', 'همیشه مدل قوی'], ['off', 'خاموش؛ فقط موتور داخلی']]
export const serviceName = (host: string): string => (/googleapis\.com$/.test(host) ? 'Google Gemini' : /arvan/i.test(host) ? 'هوش مصنوعی آروان' : /openai\.com$/.test(host) ? 'OpenAI' : host)

/** «هوش مصنوعی» (system admin): which service each part of the app is connected to, a live try, and what was used. */
export function AiStatusPage() {
  const [x, setX] = useState<Look | null>(null), [tests, setTests] = useState<Record<string, Test> | null>(null), [heard, setHeard] = useState<Test | null | undefined>(undefined), [use, setUse] = useState<Use[] | null>(null)
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [days, setDays] = useState(30)
  const ask = useCallback(async (task: 'look' | 'test') => {
    setErr(''); if (task === 'test') setBusy(true)
    const { data, error } = await supabase.functions.invoke('ai-status', { body: { task } })
    if (error || !data?.routes) setErr('وضعیت سرویس‌ها خوانده نشد. اگر سامانه تازه به‌روز شده است چند دقیقه بعد دوباره امتحان کنید.')
    else { setX(data as Look); if (data.tests) { setTests(data.tests as Record<string, Test>); setHeard((data.heard as Test | null | undefined) ?? null) } }
    setBusy(false)
  }, [])
  const choose = async (part: string, use: Choice) => {
    setErr('')
    const { error } = await supabase.rpc('ai_choice_set', { p_part: part, p_use: use })
    if (error) setErr('انتخاب ذخیره نشد؛ دوباره امتحان کنید.'); else await ask('look')
  }
  useEffect(() => { void ask('look') }, [ask])
  useEffect(() => { let on = true; void supabase.rpc('ai_usage_look', { p_days: days }).then(({ data }) => { if (on) setUse(Array.isArray(data) ? data as Use[] : []) }); return () => { on = false } }, [days])
  const models = x?.models ?? []
  const hosts = x ? [...new Set(x.routes.filter((r) => r.ready && !r.via?.length).map((r) => r.host))] : []
  const total = (h: string) => (use ?? []).filter((u) => u.host === h).reduce((a, u) => ({ calls: a.calls + u.calls, t: a.t + Number(u.tokens_in) + Number(u.tokens_out) }), { calls: 0, t: 0 })
  return (
    <div className="sec" dir="rtl">
      <header className="sec-head"><div><h2><BrainCircuit size={19} aria-hidden /> هوش مصنوعی</h2><p>هر بخش سامانه به کدام سرویس وصل است و چقدر از آن استفاده شده است.</p></div>
        <button type="button" className="ai-try" disabled={busy || !x} onClick={() => void ask('test')}>{busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <PlugZap size={15} aria-hidden />} {busy ? 'در حال آزمایش…' : 'آزمایش اتصال و اعتبار'}</button></header>
      {err && <p className="sec-msg is-bad" role="alert">{err}</p>}
      {!x ? !err && <div className="sec-wait"><Loader2 size={22} className="animate-spin" /></div> : <>
        {x.models && <section className="sec-card">
          <h3>مدل‌های وصل‌شده</h3>
          <ul className="ai-hosts">{(['light', 'strong', 'voice'] as const).map((id) => { const m = models.find((k) => k.id === id), t = tests?.[id]; return (
            <li key={id} className={m ? '' : 'is-empty'}><b>{MODEL[id][0]}</b>{m ? <><bdi dir="ltr">{m.model}</bdi><span>{serviceName(m.host)}</span></> : <span>وصل نیست{id === 'strong' && models.some((k) => k.id === 'light') ? '؛ مدل سبک کار آن را انجام می‌دهد' : ''}</span>}<small>{MODEL[id][1]}</small>{m && t && <small className={t.verdict === 'ok' ? 'ok' : 'bad'}>{SAY[t.verdict]}{t.verdict !== 'ok' && <bdi dir="ltr"> {t.status || ''} {t.detail}</bdi>}</small>}</li>) })}</ul>
          {heard !== undefined && <p className={`sec-msg ${heard?.verdict === 'ok' ? 'is-ok' : 'is-bad'}`} role="status"><b>تایپ صوتی: </b>{heard?.verdict === 'ok' ? 'مدل صدا را می‌پذیرد؛ گفتار با مدل سرور نوشته می‌شود.' : heard ? <>مدل <bdi dir="ltr">{heard.detail}</bdi> صدا را نپذیرفت (<bdi dir="ltr">{heard.status || 'بی‌پاسخ'}</bdi>)؛ تایپ صوتی با تشخیص گفتار مرورگر کار می‌کند. برای کیفیت بهتر یک مدل صدا وصل کنید.</> : 'مدلی که صدا بپذیرد وصل نیست؛ تایپ صوتی با تشخیص گفتار مرورگر کار می‌کند.'}</p>}
          <AiVoiceSpeed />
          <p className="sec-hint">برای وصل کردن یا عوض کردن هر مدل، این دستور را روی سرور اجرا کنید. سه مقدار پنل آروان (نشانی، نام مدل، کلید) را می‌پرسد و پیش از ذخیره آن‌ها را می‌آزماید:</p>
          <code className="ai-cmd" dir="ltr">bash /opt/farin-src/deploy/server/ai-setup.sh light</code>
          <p className="sec-hint">برای مدل قوی به جای <bdi dir="ltr">light</bdi> بنویسید <bdi dir="ltr">strong</bdi> و برای صدا <bdi dir="ltr">voice</bdi>.</p>
        </section>}
        {(!models.length || hosts.length > 0) && <section className="sec-card">
          <h3>سرویس‌های در حال استفاده</h3>
          {!hosts.length ? <p className="sec-hint">هیچ سرویسی تنظیم نشده است؛ سامانه با قواعد داخلی کار می‌کند.</p> : <ul className="ai-hosts">{hosts.map((h) => { const mine = x.routes.filter((r) => r.ready && r.host === h), t = total(h); return (
            <li key={h}><b>{serviceName(h)}</b><bdi dir="ltr">{h}</bdi><span>{mine.map((r) => PART[r.id][0]).join('، ')}</span><small>{t.calls ? `${fa(t.calls)} درخواست و ${fa(t.t)} توکن در ${fa(days)} روز گذشته` : 'هنوز استفاده‌ای ثبت نشده است'}</small></li>) })}</ul>}
          {x.idle.length > 0 && <p className="sec-msg is-bad">این تنظیم‌ها روی سرور ثبت شده ولی هیچ بخشی از آن‌ها استفاده نمی‌کند: <bdi dir="ltr">{x.idle.join(', ')}</bdi>{x.idle.some((n) => /_AI_(API_KEY|BASE_URL)$/.test(n)) && <>. کلید دوم تا وقتی <bdi dir="ltr">MISSION_AI_PROVIDER</bdi> برابر <bdi dir="ltr">openai</bdi> نباشد کنار گذاشته می‌شود.</>}</p>}
        </section>}
        <section className="sec-card">
          <h3>بخش به بخش</h3>
          <ul className="ai-parts" aria-live="polite">{x.routes.map((r) => { const own = r.via?.length ? r.via : null, t = own ? undefined : tests?.[r.id]; return (
            <li key={r.id}><span><b>{PART[r.id]?.[0] ?? r.id}</b><small>{PART[r.id]?.[1]}</small></span>
              <span>{own ? <><b>{own.map((v) => MODEL[v]?.[0]).join(' و ')}</b><small><bdi dir="ltr">{r.model}</bdi></small></> : r.ready ? <><b>{serviceName(r.host)}</b><small><bdi dir="ltr">{r.model}</bdi></small></> : <small>{r.use === 'off' ? 'خاموش؛ با موتور داخلی کار می‌کند' : 'وصل نیست؛ با موتور داخلی کار می‌کند'}</small>}</span>
              <span className={!t ? '' : t.verdict === 'ok' ? 'ok' : 'bad'}>{r.use && (models.length > 0 || r.use === 'off' || r.ready) && <select aria-label={`مدل بخش ${PART[r.id]?.[0]}`} value={r.use} onChange={(e) => void choose(r.id, e.target.value as Choice)}>{USE.filter(([u]) => models.length > 0 || u === 'auto' || u === 'off' || u === r.use).map(([u, k]) => <option key={u} value={u}>{k}</option>)}</select>}{!r.ready || own ? '' : !t ? <small>آزمایش نشده</small> : <>{SAY[t.verdict]}{t.verdict !== 'ok' && <small dir="ltr">{t.status || ''} {t.detail}</small>}</>}</span></li>) })}</ul>
          <p className="sec-hint">«خاموش» یعنی متن آن بخش به هیچ سرویسی بیرون از سرور فرستاده نمی‌شود. نامهٔ محرمانه در هیچ حالتی فرستاده نمی‌شود. آزمایش، یک پرسش یک‌کلمه‌ای به هر سرویس می‌فرستد. ماندهٔ اعتبار را خود سرویس نشان می‌دهد (پنل آروان یا Google AI Studio)؛ اینجا فقط کار کردن یا تمام شدن آن معلوم می‌شود.</p>
        </section>
        <AiAccess parts={x.routes.map((r) => [r.id, PART[r.id]?.[0] ?? r.id])} />
        <AiLimits models={models.map((m) => m.model)} />
        <AssistantMembers />
        <section className="sec-card">
          <div className="sec-loghead"><h3>مصرف</h3><select aria-label="بازهٔ مصرف" value={days} onChange={(e) => setDays(Number(e.target.value))}>{[1, 7, 30, 90].map((n) => <option key={n} value={n}>{n === 1 ? 'امروز' : `${fa(n)} روز گذشته`}</option>)}</select></div>
          {!use?.length ? <p className="sec-hint">در این بازه درخواستی ثبت نشده است. شمارش از همین نسخهٔ سامانه آغاز می‌شود و گذشته را نشان نمی‌دهد.</p> : <div className="sec-log"><table><thead><tr><th>بخش</th><th>سرویس</th><th>مدل</th><th>درخواست</th><th>ناموفق</th><th>توکن ورودی</th><th>توکن خروجی</th><th>آخرین</th></tr></thead>
            <tbody>{use.map((u) => <tr key={u.fn + u.host + u.model}><td>{PART[FN[u.fn]]?.[0] ?? u.fn}</td><td>{serviceName(u.host)}</td><td><bdi dir="ltr">{u.model}</bdi></td><td>{fa(u.calls)}</td><td className={u.failed ? 'bad' : ''}>{fa(u.failed)}</td><td>{fa(u.tokens_in)}</td><td>{fa(u.tokens_out)}</td><td>{new Date(u.last_at).toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' })}</td></tr>)}</tbody></table></div>}
          <p className="sec-hint">متن درخواست‌ها نگه داشته نمی‌شود؛ برای هر شخص فقط تعداد و هزینه شمرده می‌شود.</p>
        </section>
      </>}
    </div>
  )
}
