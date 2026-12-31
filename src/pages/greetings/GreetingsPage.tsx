import { useCallback, useEffect, useMemo, useState } from 'react'
import { Cake, CalendarHeart, CheckCircle2, CircleDashed, Gift, History, Loader2, Pin, PinOff, Plus, Search, Send, Trash2, Users, X } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { formatJalaliFa, JALALI_MONTHS } from '../../lib/jalali'
import { JalaliDateInput } from '../../components/common/JalaliDateInput'
import { useAuthStore } from '../../store/useAuthStore'
import { baleGreetNow, baleGreetTest } from '../../modules/missions/repo/travelRepo'
import { dayAt, fillText, isBirthday, jalaliOf, tehranIso, upcoming, type GreetText, type Occasion } from '../../../supabase/functions/bale-bot/greet.ts'
import { smsGreeting, smsParts } from '../../../supabase/functions/bale-bot/greetSms.ts'
import '../security/security.css'
import './greetings.css'

interface Settings { enabled: boolean; signature: string; sender_id: string | null; hijri_shift: number; channels: string[]; sms_sender: string; sms_signature: string; sms_fallback: boolean }
interface Person { phone?: boolean; user_id: string; full_name: string | null; call_name: string | null; birth_date: string | null; chat_id: number | null; excluded: boolean }
interface LogRow { id: number; user_id: string; occasion_key: string; on_date: string; channel: string; ok: boolean; error: string | null; preview: string | null; sent_at: string }
interface Pin { occasion_key: string; jyear: number; on_date: string }
type Occ = Occasion & { note: string | null; sort: number; by_sms: boolean }
const SMS_WHY: Record<string, string> = { sms_line_missing: 'شمارهٔ خط پیامک تبریک ثبت نشده است', sms_disabled: 'ارسال پیامک در «امنیت و پیامک» خاموش است', sms_key_missing: 'کلید پنل پیامک روی سرور ثبت نشده است', sms_cap_reached: 'سقف پیامک این ماه پر شده است', no_phone: 'شمارهٔ موبایل معتبری در حساب شما ثبت نیست', no_text: 'متن فعالی برای این مناسبت نیست' }

const fa = (n: number) => n.toLocaleString('fa-IR')
const HOURS = Array.from({ length: 24 }, (_, h) => h)
const SHIFT: [number, string][] = [[0, 'همان تقویم ام‌القری'], [1, 'یک روز بعد (معمول در تقویم رسمی ایران)'], [2, 'دو روز بعد'], [-1, 'یک روز زودتر']]
const DAY = 86_400_000
/** day and month of a birth date (the year is not shown) */
const birthFa = (iso: string) => { const b = jalaliOf(dayAt(iso)); return `${b.d.toLocaleString('fa-IR')} ${JALALI_MONTHS[b.m - 1]}` }

/**
 * «تبریک‌ها» (system admin): birthday and occasion greetings in the executive's name, sent by «ندا» in Bale once per
 * person and day after the occasion's hour. The switch, the signature, the occasions and their hours, the ready texts,
 * how each person is addressed (or left out), the coming dates (lunar ones can be pinned to the official date) and the log.
 */
export function GreetingsPage() {
  const me = useAuthStore((s) => s.session?.user.id ?? null)
  const [s, setS] = useState<Settings | null>(null)
  const [occ, setOcc] = useState<Occ[]>([])
  const [texts, setTexts] = useState<GreetText[]>([])
  const [people, setPeople] = useState<Person[]>([])
  const [pins, setPins] = useState<Pin[]>([])
  const [log, setLog] = useState<LogRow[]>([])
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [pick, setPick] = useState('birthday')
  const [q, setQ] = useState('')

  const load = useCallback(async () => {
    const [a, b, c, d, e, f, g] = await Promise.all([
      supabase.from('neda_greet_settings').select('enabled, signature, sender_id, hijri_shift, channels, sms_sender, sms_signature, sms_fallback').eq('id', 1).maybeSingle(),
      supabase.from('neda_occasions').select('key, title, kind, month, day, send_hour, enabled, sort, note, by_sms').order('sort'),
      supabase.from('neda_greet_texts').select('id, occasion_key, body, active, sort').order('sort'),
      supabase.rpc('neda_greet_people_list'),
      supabase.from('neda_occasion_dates').select('occasion_key, jyear, on_date'),
      supabase.from('neda_greet_log').select('id, user_id, occasion_key, on_date, channel, ok, error, preview, sent_at').order('sent_at', { ascending: false }).limit(60),
      supabase.rpc('neda_greet_sms_ready'),
    ])
    const err = a.error ?? b.error ?? c.error ?? d.error ?? e.error ?? f.error ?? g.error
    if (err) { setMsg({ ok: false, t: `بارگیری نشد: ${err.message}` }); return }
    setS(a.data as Settings); setOcc((b.data ?? []) as Occ[]); setTexts((c.data ?? []) as GreetText[])
    const ready = new Set((g.data ?? []) as string[])
    setPeople(((d.data ?? []) as Person[]).map((p) => ({ ...p, phone: ready.has(p.user_id) }))); setPins((e.data ?? []) as Pin[]); setLog((f.data ?? []) as LogRow[])
  }, [])
  useEffect(() => { void load() }, [load])

  const flash = (ok: boolean, t: string) => { setMsg({ ok, t }); window.setTimeout(() => setMsg(null), 6000) }
  const saveSettings = async (patch: Partial<Settings>) => {
    if (!s) return
    const next = { ...s, ...patch, sender_id: s.sender_id ?? me }
    setS(next)
    const { error } = await supabase.from('neda_greet_settings').update({ ...patch, sender_id: next.sender_id, updated_at: new Date().toISOString(), updated_by: me }).eq('id', 1)
    if (error) flash(false, `ذخیره نشد: ${error.message}`)
  }
  const saveOcc = async (key: string, patch: Partial<Occ>) => {
    setOcc((l) => l.map((o) => (o.key === key ? { ...o, ...patch } : o)))
    const { error } = await supabase.from('neda_occasions').update(patch).eq('key', key)
    if (error) flash(false, `ذخیره نشد: ${error.message}`)
  }
  const savePerson = async (p: Person, patch: { call_name?: string | null; excluded?: boolean }) => {
    setPeople((l) => l.map((x) => (x.user_id === p.user_id ? { ...x, ...patch } : x)))
    const { error } = await supabase.from('neda_greet_people').upsert({ user_id: p.user_id, call_name: patch.call_name !== undefined ? patch.call_name : p.call_name, excluded: patch.excluded ?? p.excluded, updated_at: new Date().toISOString() })
    if (error) flash(false, `ذخیره نشد: ${error.message}`)
  }

  const now = useMemo(() => new Date(), [])
  const pinMap = useMemo(() => {
    const m: Record<string, Record<number, string>> = {}
    for (const p of pins) (m[p.occasion_key] ??= {})[p.jyear] = p.on_date
    return m
  }, [pins])
  const live = people.filter((p) => !p.excluded && p.user_id !== (s?.sender_id ?? me))
  const bySms = !!s?.channels.includes('sms'), reachSms = live.filter((p) => p.phone).length
  const reach = live.filter((p) => p.chat_id).length
  const coming = useMemo(() => {
    if (!s) return []
    const rows: { iso: string; o: Occ; names?: string[] }[] = []
    const byKey = Object.fromEntries(occ.map((o) => [o.key, o]))
    for (const u of upcoming(occ, new Date(now.getTime() - 0), 75, s.hijri_shift, pinMap)) rows.push({ iso: u.iso, o: byKey[u.key] })
    const bd = byKey.birthday
    if (bd) for (let i = 0; i < 45; i++) {
      const day = new Date(now.getTime() + i * DAY)
      const names = live.filter((p) => p.birth_date && isBirthday(p.birth_date, day)).map((p) => p.call_name || p.full_name || '—')
      if (names.length) rows.push({ iso: tehranIso(day), o: bd, names })
    }
    return rows.sort((a, b) => a.iso.localeCompare(b.iso) || a.o.sort - b.o.sort)
  }, [occ, s, now, pinMap, live])

  if (!s) return <div className="sec-wait">{msg ? <p className="sec-msg is-bad">{msg.t}</p> : <Loader2 className="animate-spin" size={22} />}</div>

  const today = tehranIso(now)
  const withBirth = people.filter((p) => p.birth_date).length
  const myName = people.find((p) => p.user_id === me)
  const sample = (body: string) => fillText(body, { full: myName?.full_name ?? 'مهدی باجلان', call: myName?.call_name }, now, s.signature)
  const smsText = (body: string) => smsGreeting(body, { full: myName?.full_name ?? 'مهدی باجلان', call: myName?.call_name }, now, s)
  const nameOf = (id: string) => { const p = people.find((x) => x.user_id === id); return p?.call_name || p?.full_name || '—' }
  const titleOf = (k: string) => occ.find((o) => o.key === k)?.title ?? k

  const run = async (id: string, f: () => Promise<string>) => {
    setBusy(id)
    try { flash(true, await f()) } catch (e) { flash(false, e instanceof Error ? e.message : String(e)) } finally { setBusy(null) }
  }
  const test = (key: string, textId?: string) => run(`t-${textId ?? key}`, async () => { await baleGreetTest(key, textId); return 'نمونهٔ پیام با نام خودتان در بله برایتان فرستاده شد.' })
  const testSms = (key: string, textId?: string) => run(`s-${textId ?? key}`, async () => { const r = await baleGreetTest(key, textId, 'sms'); if (!r.sent) throw new Error(`پیامک فرستاده نشد: ${SMS_WHY[r.error ?? ''] ?? r.error}`); return 'پنل پیامک نمونه را پذیرفت؛ به شمارهٔ موبایل حساب خودتان فرستاده می‌شود.' })
  const sendNow = (o: Occ) => {
    if (!window.confirm(`پیام «${o.title}» همین حالا برای ${o.key === 'birthday' ? 'کسانی که امروز تولدشان است' : `${fa(reach)} نفر`} در بله${bySms && o.by_sms ? ` و با پیامک${o.key === 'birthday' ? '' : ` برای ${fa(reachSms)} نفر`}` : ''} فرستاده شود؟ (کسی که امروز پیامش را گرفته، دوباره نمی‌گیرد.)`)) return
    void run(`n-${o.key}`, async () => { const r = await baleGreetNow(o.key); await load(); return `${fa(r.sent)} پیام فرستاده شد${r.failed ? `؛ ${fa(r.failed)} پیام به بله نرسید (گزارش پایین صفحه)` : ''}${r.sms && (r.sms.sent || r.sms.failed || r.sms.error) ? `؛ ${fa(r.sms.sent)} پیامک پذیرفته شد${r.sms.failed ? ` و ${fa(r.sms.failed)} پیامک ناموفق بود` : ''}${r.sms.error ? ` (${SMS_WHY[r.sms.error] ?? r.sms.error})` : ''}${r.sms.more ? '؛ برای بقیهٔ پیامک‌ها دوباره همین دکمه را بزنید' : ''}` : ''}.` })
  }
  const setPin = async (key: string, iso: string) => {
    const jy = jalaliOf(dayAt(iso)).y
    const { error } = await supabase.from('neda_occasion_dates').upsert({ occasion_key: key, jyear: jy, on_date: iso })
    if (error) flash(false, error.message); else { await load(); flash(true, `تاریخ رسمی ${titleOf(key)} در سال ${fa(jy).replace(/٬/g, '')} ثبت شد.`) }
  }
  const dropPin = async (key: string, iso: string) => {
    const { error } = await supabase.from('neda_occasion_dates').delete().eq('occasion_key', key).eq('jyear', jalaliOf(dayAt(iso)).y)
    if (error) flash(false, error.message); else await load()
  }
  const isPinned = (key: string, iso: string) => pinMap[key]?.[jalaliOf(dayAt(iso)).y] === iso

  const mine = texts.filter((t) => t.occasion_key === pick)
  const saveText = async (t: GreetText, patch: Partial<GreetText>) => {
    setTexts((l) => l.map((x) => (x.id === t.id ? { ...x, ...patch } : x)))
    const { error } = await supabase.from('neda_greet_texts').update(patch).eq('id', t.id)
    if (error) flash(false, `ذخیره نشد: ${error.message}`)
  }
  const addText = async () => {
    const { data, error } = await supabase.from('neda_greet_texts').insert({ occasion_key: pick, body: '{خطاب} گرامی،\n', sort: mine.length + 1 }).select('id, occasion_key, body, active, sort').single()
    if (error) flash(false, error.message); else setTexts((l) => [...l, data as GreetText])
  }
  const delText = async (t: GreetText) => {
    if (!window.confirm('این متن حذف شود؟')) return
    const { error } = await supabase.from('neda_greet_texts').delete().eq('id', t.id)
    if (error) flash(false, error.message); else setTexts((l) => l.filter((x) => x.id !== t.id))
  }
  const shown = people.filter((p) => !q.trim() || `${p.full_name ?? ''} ${p.call_name ?? ''}`.includes(q.trim()))

  return (
    <div className="sec grt">
      <header className="sec-head">
        <div><h2><Gift size={19} aria-hidden /> تبریک‌ها و مناسبت‌ها</h2>
          <p>پیام تولد و تبریک مناسبت‌ها به نام شما، با «ندا» در بله؛ هر کس در هر مناسبت یک بار، از ساعتی که تعیین می‌کنید.</p></div>
        <label className={`grt-master ${s.enabled ? 'is-on' : ''}`}><input type="checkbox" checked={s.enabled} onChange={(e) => void saveSettings({ enabled: e.target.checked })} />
          <span><b>{s.enabled ? 'ارسال خودکار روشن است' : 'ارسال خودکار خاموش است'}</b><small>{s.enabled ? 'پیام‌ها در روز و ساعت هر مناسبت خودکار می‌روند.' : 'تا روشن نکنید، فقط «آزمایش» و «همین حالا» کار می‌کنند.'}</small></span></label>
      </header>
      {msg && <p className={`sec-msg ${msg.ok ? 'is-ok' : 'is-bad'}`} role="status">{msg.t}</p>}

      <div className="grt-stats">
        <span><Users size={14} aria-hidden /> <b>{fa(live.length)}</b> نفر در فهرست</span>
        <span><Send size={14} aria-hidden /> <b>{fa(reach)}</b> نفر به «ندا» در بله وصل‌اند</span>
        <span><Cake size={14} aria-hidden /> <b>{fa(withBirth)}</b> نفر تاریخ تولد ثبت کرده‌اند</span>
      </div>

      <section className="sec-card">
        <h3><CalendarHeart size={16} aria-hidden /> پیش رو</h3>
        <ul className="grt-cal">
          {coming.length === 0 && <li className="grt-empty">در این بازه مناسبتی نیست.</li>}
          {coming.map(({ iso, o, names }) => (
            <li key={`${o.key}-${iso}`} className={`${iso === today ? 'is-today' : ''} ${o.enabled ? '' : 'is-off'}`}>
              <span className="grt-date"><b>{formatJalaliFa(iso)}</b>{iso === today && <i>امروز</i>}</span>
              <span className="grt-what"><b>{o.title}</b>{names ? <small>{names.join('، ')}</small> : <small>{o.kind === 'hijri' ? (isPinned(o.key, iso) ? 'تاریخ رسمی ثبت‌شده' : 'محاسبه‌شده از تقویم قمری؛ با تقویم رسمی تطبیق دهید') : o.note}</small>}</span>
              <span className="grt-acts">
                <span className="grt-hour">ساعت {fa(o.send_hour)}</span>
                {o.kind === 'hijri' && (isPinned(o.key, iso)
                  ? <button type="button" className="grt-btn is-ghost" onClick={() => void dropPin(o.key, iso)}><PinOff size={14} aria-hidden /> برداشتن</button>
                  : <button type="button" className="grt-btn is-ghost" onClick={() => void setPin(o.key, iso)} title="این تاریخ را تاریخ رسمی امسال بگیر"><Pin size={14} aria-hidden /> درست است</button>)}
                <button type="button" className="grt-btn is-ghost" disabled={!!busy} onClick={() => void test(o.key)}>{busy === `t-${o.key}` ? <Loader2 className="animate-spin" size={14} /> : <Send size={14} aria-hidden />} آزمایش برای خودم</button>
                {iso === today && <button type="button" className="grt-btn" disabled={!!busy} onClick={() => sendNow(o)}>{busy === `n-${o.key}` ? <Loader2 className="animate-spin" size={14} /> : <Gift size={14} aria-hidden />} همین حالا بفرست</button>}
              </span>
            </li>
          ))}
        </ul>
        <div className="grt-pin">
          <span>تاریخ رسمی یک مناسبت قمری با محاسبه فرق دارد؟</span>
          <PinForm occ={occ.filter((o) => o.kind === 'hijri')} onPin={setPin} />
        </div>
      </section>

      <section className="sec-card">
        <h3><Gift size={16} aria-hidden /> مناسبت‌ها و متن‌ها</h3>
        <div className="grt-chips" role="tablist">
          {occ.map((o) => (
            <button key={o.key} type="button" role="tab" aria-selected={pick === o.key} className={`${pick === o.key ? 'on' : ''} ${o.enabled ? '' : 'is-off'}`} onClick={() => setPick(o.key)}>
              {o.key === 'birthday' && <Cake size={13} aria-hidden />}{o.title}<small>{fa(texts.filter((t) => t.occasion_key === o.key && t.active).length)}</small></button>
          ))}
        </div>
        {occ.filter((o) => o.key === pick).map((o) => (
          <div key={o.key} className="grt-occ">
            <label className="sec-switch"><input type="checkbox" checked={o.enabled} onChange={(e) => void saveOcc(o.key, { enabled: e.target.checked })} /><span>«{o.title}» فرستاده شود</span></label>
            <label className="sec-field grt-inline">ساعت ارسال (تهران)
              <select value={o.send_hour} onChange={(e) => void saveOcc(o.key, { send_hour: Number(e.target.value) })}>{HOURS.map((h) => <option key={h} value={h}>{fa(h)}:۰۰</option>)}</select></label>
            <label className="sec-switch"><input type="checkbox" checked={o.by_sms} disabled={!bySms} onChange={(e) => void saveOcc(o.key, { by_sms: e.target.checked })} /><span>با پیامک هم فرستاده شود{!bySms && <small> (اول «پیامک» را در «امضا و راه ارسال» روشن کنید)</small>}</span></label>
            {o.note && <span className="sec-hint">{o.note}</span>}
          </div>
        ))}
        <p className="sec-hint">در متن‌ها <code>{'{خطاب}'}</code> عنوانی است که برای هر نفر در فهرست افراد نوشته‌اید (یا نام کامل او)، <code>{'{نام}'}</code> نام کوچک و <code>{'{سال}'}</code> سال شمسی. برای هر نفر یکی از متن‌های فعال (هر سال متنی تازه) انتخاب و امضای شما زیر آن گذاشته می‌شود.</p>
        <div className="grt-texts">
          {mine.map((t) => (
            <article key={t.id} className={`grt-text ${t.active ? '' : 'is-off'}`}>
              <textarea dir="rtl" rows={4} defaultValue={t.body} onBlur={(e) => { if (e.target.value.trim() && e.target.value !== t.body) void saveText(t, { body: e.target.value }) }} aria-label="متن پیام" />
              <div className="grt-preview"><b>پیش‌نمایش با نام شما</b><p>{sample(t.body)}</p>{bySms && <small>پیامک این متن (بدون شکلک): {fa(smsParts(smsText(t.body)))} بخش، {fa(smsText(t.body).length)} نویسه</small>}</div>
              <footer>
                <label className="sec-switch"><input type="checkbox" checked={t.active} onChange={(e) => void saveText(t, { active: e.target.checked })} /><span>فعال</span></label>
                <button type="button" className="grt-btn is-ghost" disabled={!!busy} onClick={() => void test(pick, t.id)}>{busy === `t-${t.id}` ? <Loader2 className="animate-spin" size={14} /> : <Send size={14} aria-hidden />} آزمایش در بله</button>
                {bySms && <button type="button" className="grt-btn is-ghost" disabled={!!busy || !s.sms_sender} onClick={() => void testSms(pick, t.id)}>{busy === `s-${t.id}` ? <Loader2 className="animate-spin" size={14} /> : <Send size={14} aria-hidden />} آزمایش پیامک</button>}
                <button type="button" className="grt-btn is-ghost is-bad" onClick={() => void delText(t)} aria-label="حذف متن"><Trash2 size={14} aria-hidden /></button>
              </footer>
            </article>
          ))}
          <button type="button" className="grt-add" onClick={() => void addText()}><Plus size={15} aria-hidden /> متن تازه برای «{titleOf(pick)}»</button>
        </div>
      </section>

      <section className="sec-card">
        <h3><Send size={16} aria-hidden /> امضا و راه ارسال</h3>
        <label className="sec-field">امضای زیر همهٔ پیام‌ها
          <textarea dir="rtl" rows={3} defaultValue={s.signature} onBlur={(e) => { if (e.target.value !== s.signature) void saveSettings({ signature: e.target.value }) }} /></label>
        <div className="sec-grid">
          <label className="sec-field">تقویم قمری (عید فطر، روز پدر، …)
            <select value={s.hijri_shift} onChange={(e) => void saveSettings({ hijri_shift: Number(e.target.value) })}>{SHIFT.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <div className="sec-field">راه ارسال
            <ul className="sec-ready grt-ch">
              <li className="is-ok"><CheckCircle2 size={14} aria-hidden /><b>بله («ندا»)</b><span>روشن</span></li>
              <li className={bySms ? 'is-ok' : ''}>{bySms ? <CheckCircle2 size={14} aria-hidden /> : <CircleDashed size={14} aria-hidden />}<b>پیامک</b><label className="sec-switch"><input type="checkbox" checked={bySms} onChange={(e) => void saveSettings({ channels: e.target.checked ? [...s.channels, 'sms'] : s.channels.filter((c) => c !== 'sms') })} /><span>{bySms ? 'روشن' : 'خاموش'}</span></label></li>
              <li><CircleDashed size={14} aria-hidden /><b>پیام‌رسان سامانه</b><span>پس از راه‌اندازی پیام‌رسان اضافه می‌شود</span></li>
            </ul></div>
        </div>
        {bySms && <div className="sec-grid">
          <label className="sec-field">شمارهٔ خط پیامک تبریک (خط اختصاصی خودتان)
            <input dir="ltr" inputMode="numeric" defaultValue={s.sms_sender} placeholder="1000xxxxxxxxxxx" onBlur={(e) => { const v = e.target.value.replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/\D/g, ''); if (v !== s.sms_sender) void saveSettings({ sms_sender: v }) }} /></label>
          <label className="sec-field">امضای کوتاه پیامک (خالی: همان امضای بالا)
            <input dir="rtl" defaultValue={s.sms_signature} placeholder="مثلاً نام شما" onBlur={(e) => { if (e.target.value.trim() !== s.sms_signature) void saveSettings({ sms_signature: e.target.value.trim() }) }} /></label>
        </div>}
        {bySms && <label className="sec-switch"><input type="checkbox" checked={s.sms_fallback} onChange={(e) => void saveSettings({ sms_fallback: e.target.checked })} /><span>اگر پیامک به‌خاطر «لیست سیاه» از این خط نرسید، یک بار دیگر از خط اصلی سامانه فرستاده شود</span></label>}
        {bySms && <p className="sec-hint">پیامک از همین خط، جدا از خط عمومی، برای کسانی می‌رود که در حسابشان موبایل ثبت است ({fa(reachSms)} نفر) و از سقف پیامک ماهانه کم می‌شود. تا خط «تبلیغاتی» است، به شماره‌های لیست سیاه نمی‌رسد؛ آن را در پنل پیامک خدماتی کنید.</p>}
        <p className="sec-hint">به خود شما (امضاکنندهٔ پیام‌ها) پیامی فرستاده نمی‌شود.</p>
      </section>

      <section className="sec-card">
        <h3><Users size={16} aria-hidden /> افراد</h3>
        <label className="grt-search"><Search size={14} aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جستجوی نام…" /></label>
        <div className="sec-log">
          <table className="grt-people">
            <thead><tr><th>نام</th><th>خطاب در پیام</th><th>تولد</th><th>بله</th><th>تبریک</th></tr></thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.user_id} className={p.excluded ? 'is-off' : ''}>
                  <td>{p.full_name || '—'}{p.user_id === (s.sender_id ?? me) && <small className="grt-me"> (فرستنده)</small>}</td>
                  <td><input defaultValue={p.call_name ?? ''} placeholder={p.full_name ?? ''} onBlur={(e) => { const v = e.target.value.trim() || null; if (v !== p.call_name) void savePerson(p, { call_name: v }) }} aria-label={`خطاب ${p.full_name ?? ''}`} /></td>
                  <td>{p.birth_date ? birthFa(p.birth_date) : <span className="grt-dim">ثبت نکرده</span>}</td>
                  <td>{p.chat_id ? <CheckCircle2 size={15} className="ok" aria-label="وصل" /> : <span className="grt-dim">وصل نیست</span>}</td>
                  <td><input type="checkbox" className="grt-check" checked={!p.excluded} onChange={(e) => void savePerson(p, { excluded: !e.target.checked })} aria-label={`تبریک برای ${p.full_name ?? ''}`} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="sec-hint">تاریخ تولد را هر کس هنگام تکمیل حساب خود ثبت می‌کند؛ فقط روز و ماه آن اینجا دیده می‌شود.</p>
      </section>

      <section className="sec-card">
        <h3><History size={16} aria-hidden /> گزارش ارسال</h3>
        {log.length === 0 ? <p className="sec-hint">هنوز پیامی فرستاده نشده است.</p> : (
          <div className="sec-log"><table>
            <thead><tr><th>زمان</th><th>مناسبت</th><th>راه</th><th>گیرنده</th><th>نتیجه</th><th>متن</th></tr></thead>
            <tbody>{log.map((r) => (
              <tr key={r.id}><td>{formatJalaliFa(r.sent_at.slice(0, 10))} {new Date(r.sent_at).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' })}</td>
                <td>{titleOf(r.occasion_key)}</td><td>{r.channel === 'sms' ? 'پیامک' : 'بله'}</td><td>{nameOf(r.user_id)}</td>
                <td>{r.ok ? <span className="ok">{r.channel === 'sms' ? 'پذیرفته شد' : 'رسید'}</span> : <span className="bad" title={r.error ?? ''}><X size={12} aria-hidden /> نرسید</span>}</td>
                <td className="sec-body">{r.preview?.split('\n')[0]}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </div>
  )
}

/** pin a lunar occasion to its official date this year */
function PinForm({ occ, onPin }: { occ: Occ[]; onPin: (key: string, iso: string) => void }) {
  const [key, setKey] = useState(occ[0]?.key ?? '')
  const [iso, setIso] = useState('')
  return (
    <span className="grt-pinform">
      <select value={key} onChange={(e) => setKey(e.target.value)} aria-label="مناسبت">{occ.map((o) => <option key={o.key} value={o.key}>{o.title}</option>)}</select>
      <JalaliDateInput value={iso} onChange={setIso} />
      <button type="button" className="grt-btn" disabled={!key || !iso} onClick={() => { onPin(key, iso); setIso('') }}><Pin size={14} aria-hidden /> ثبت تاریخ رسمی</button>
    </span>
  )
}
