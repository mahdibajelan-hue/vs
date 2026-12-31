import { useCallback, useEffect, useState } from 'react'
import { Loader2, Pencil, RefreshCw, UserPlus, X } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { formatJalaliFa } from '../../lib/jalali'
import { todayTehran, tehranDateTime } from '../../lib/today'
import { JalaliDateInput } from '../../components/common/JalaliDateInput'
import { MEMBER_DOMAIN_FA, type MemberDomain } from '../../modules/assistant/lib/metrics'

interface Member { id: string; name: string; title: string; domains: MemberDomain[]; channels: string[]; day_max: number; until: string | null; reason: string; by: string | null; at: string }
interface Look { members: Member[]; people: { id: string; name: string; title: string }[]; log: { name: string | null; action: 'added' | 'changed' | 'removed'; by: string | null; at: string }[] }
interface Night { id: string; name: string; day: string | null; state: 'running' | 'done' | 'partial' | 'failed' | null; at: string | null; note: string | null; days: number }
interface Draft { id: string; name: string; domains: MemberDomain[]; channels: string[]; day_max: number; until: string; reason: string }
const fa = (n: number) => n.toLocaleString('fa-IR')
const plain = (s: string) => s.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\u200c\s]+/g, ' ').trim()
/** how much each member asked; what was asked is shown to nobody else */
interface Use { id: string; calls: number; voice: number; lost: number; today: number }
const DOMAINS = Object.entries(MEMBER_DOMAIN_FA) as [MemberDomain, string][]
const CHANNELS: [string, string][] = [['text', 'نوشتن'], ['voice', 'صدا'], ['neda', 'پیام‌رسان «ندا»']]
const ACT = { added: 'اضافه شد', changed: 'تغییر کرد', removed: 'برداشته شد' }
const WHY: Record<string, string> = { reason_required: 'دلیل عضویت را بنویسید.', domain_required: 'دست‌کم یک حوزه را انتخاب کنید.', channel_required: 'دست‌کم یک راه استفاده را انتخاب کنید.', until_is_past: 'تاریخ پایان گذشته است.' }
const STATE = { done: 'کامل', partial: 'ناقص', failed: 'ثبت نشد', running: 'در حال ثبت' }

/** «دستیار مدیریتی فرین»: who may use it, name by name, and how the nightly record of the projects went */
export function AssistantMembers() {
  const [x, setX] = useState<Look | null>(null), [nights, setNights] = useState<Night[]>([]), [q, setQ] = useState(''), [d, setD] = useState<Draft | null>(null)
  const [uses, setUses] = useState<Use[]>([]), [err, setErr] = useState(''), [busy, setBusy] = useState(''), [gone, setGone] = useState<string | null>(null)
  const load = useCallback(async () => {
    const [m, n, u] = await Promise.all([supabase.rpc('asst_members_look'), supabase.rpc('asst_nights_look'), supabase.rpc('asst_use_look')])
    if (m.error) setErr('فهرست اعضا خوانده نشد؛ صفحه را دوباره باز کنید.'); else setX(m.data as Look)
    if (!n.error) setNights(n.data as Night[]); if (!u.error) setUses((u.data ?? []) as Use[])
  }, [])
  useEffect(() => { void load() }, [load])
  const call = async (key: string, fn: string, args: Record<string, unknown>, done?: () => void) => {
    setErr(''); setBusy(key)
    const { error } = await supabase.rpc(fn, args)
    if (error) setErr(Object.entries(WHY).find(([k]) => error.message.includes(k))?.[1] ?? 'ذخیره نشد؛ دوباره امتحان کنید.'); else { done?.(); await load() }
    setBusy('')
  }
  const save = () => { if (d) void call('save', 'asst_member_save', { p_user: d.id, p_domains: d.domains, p_channels: d.channels, p_day_max: d.day_max, p_until: d.until || null, p_reason: d.reason }, () => setD(null)) }
  const now = async (id: string) => {
    setErr(''); setBusy(id)
    const { data, error } = await supabase.functions.invoke('farin-night', { body: { action: 'now', project: id } })
    if (error || data?.error) setErr('ثبت انجام نشد. اگر سامانه تازه به‌روز شده است چند دقیقه بعد دوباره امتحان کنید.')
    await load(); setBusy('')
  }
  const flip = <T extends string>(list: T[], v: T) => (list.includes(v) ? list.filter((k) => k !== v) : [...list, v])
  if (!x) return err ? <section className="sec-card"><h3>دستیار مدیریتی فرین</h3><p className="sec-msg is-bad" role="alert">{err}</p></section> : null
  const found = plain(q) ? x.people.filter((p) => plain(`${p.name} ${p.title}`).includes(plain(q))).slice(0, 8) : [], today = todayTehran()
  return (
    <section className="sec-card">
      <h3>دستیار مدیریتی فرین</h3>
      <p className="sec-hint">فقط افراد این فهرست دستیار را می‌بینند؛ مدیر سامانه هم اگر در فهرست نباشد آن را نمی‌بیند. عضویت دسترسی تازه‌ای نمی‌دهد: دستیار به هر کس فقط چیزی را می‌گوید که خودش در صفحه‌های سامانه می‌بیند.</p>
      {x.members.length > 0 && <ul className="as-members" aria-label="اعضای دستیار">{x.members.map((m) => { const over = !!m.until && m.until < today, u = uses.find((v) => v.id === m.id); return (
        <li key={m.id} className={over ? 'is-over' : ''}>
          <span><b>{m.name}</b><small>{[m.title, m.reason].filter(Boolean).join('، ')}</small></span>
          <span><small>{m.domains.map((k) => MEMBER_DOMAIN_FA[k]).join('، ')}</small><small>{CHANNELS.filter(([k]) => m.channels.includes(k)).map(([, n]) => n).join('، ')}، روزی {fa(m.day_max)} پرسش{m.until ? `، ${over ? 'پایان یافت در' : 'تا'} ${formatJalaliFa(m.until)}` : ''}</small>{u && <small>۳۰ روز گذشته {fa(u.calls)} پرسش{u.voice ? `، ${fa(u.voice)} با صدا` : ''}{u.lost ? `، ${fa(u.lost)} بی‌پاسخ` : ''}؛ امروز {fa(u.today)}</small>}</span>
          <span className="as-acts">{gone === m.id
            ? <><button type="button" className="ai-link" disabled={!!busy} onClick={() => void call('gone', 'asst_member_remove', { p_user: m.id }, () => setGone(null))}>برداشتن از فهرست</button><button type="button" className="ai-link" onClick={() => setGone(null)}>انصراف</button></>
            : <><button type="button" aria-label={`ویرایش عضویت ${m.name}`} onClick={() => { setErr(''); setD({ id: m.id, name: m.name, domains: m.domains, channels: m.channels, day_max: m.day_max, until: m.until ?? '', reason: m.reason }) }}><Pencil size={15} aria-hidden /></button><button type="button" aria-label={`برداشتن ${m.name} از فهرست`} onClick={() => setGone(m.id)}><X size={16} aria-hidden /></button></>}</span>
        </li>) })}</ul>}
      {!d && <><div className="ai-cap"><label>افزودن عضو<input type="search" value={q} placeholder="نام یا سمت را بنویسید" onChange={(e) => setQ(e.target.value)} /></label></div>
        {plain(q) && (found.length ? <ul className="ai-found">{found.map((p) => <li key={p.id}><button type="button" onClick={() => { setQ(''); setErr(''); setD({ id: p.id, name: p.name, domains: ['project', 'risk'], channels: ['text', 'voice'], day_max: 40, until: '', reason: '' }) }}><UserPlus size={14} aria-hidden /><b>{p.name}</b><small>{p.title}</small></button></li>)}</ul> : <p className="sec-hint">کسی با این نام پیدا نشد.</p>)}</>}
      {d && <div className="as-form" role="group" aria-label={`عضویت ${d.name}`}>
        <b>{d.name}</b>
        <fieldset className="ai-only"><legend>دربارهٔ چه چیزهایی بپرسد:</legend>{DOMAINS.map(([k, n]) => <label key={k}><input type="checkbox" checked={d.domains.includes(k)} onChange={() => setD({ ...d, domains: flip(d.domains, k) })} />{n}</label>)}</fieldset>
        <fieldset className="ai-only"><legend>از چه راهی:</legend>{CHANNELS.map(([k, n]) => <label key={k}><input type="checkbox" checked={d.channels.includes(k)} onChange={() => setD({ ...d, channels: flip(d.channels, k) })} />{n}</label>)}</fieldset>
        <div className="ai-cap">
          <label>بیشترین پرسش در روز<input type="number" min={1} max={500} value={d.day_max} onChange={(e) => setD({ ...d, day_max: Math.max(1, Math.min(500, Number(e.target.value) || 1)) })} /></label>
          <label>تا تاریخ (خالی: بدون پایان)<JalaliDateInput value={d.until} onChange={(v) => setD({ ...d, until: v })} /></label>
          <label className="as-why">دلیل عضویت<input value={d.reason} maxLength={200} placeholder="مثلاً: مدیرعامل، مرور هفتگی پروژه‌ها" onChange={(e) => setD({ ...d, reason: e.target.value })} /></label>
        </div>
        <div className="as-acts"><button type="button" className="ai-try" disabled={!!busy} onClick={save}>{busy === 'save' && <Loader2 size={15} className="animate-spin" aria-hidden />} ذخیرهٔ عضویت</button><button type="button" className="ai-link" onClick={() => { setD(null); setErr('') }}>انصراف</button></div>
      </div>}
      {err && <p className="sec-msg is-bad" role="alert">{err}</p>}
      {x.log.length > 0 && <details className="ai-more"><summary>تغییرهای این فهرست</summary><ul className="as-log">{x.log.map((l, i) => <li key={i}>{l.name ?? 'کاربر حذف‌شده'} {ACT[l.action]}<small>{l.by ? `${l.by}، ` : ''}{tehranDateTime(l.at)}</small></li>)}</ul></details>}
      <h3>ثبت شبانهٔ وضعیت پروژه‌ها</h3>
      <p className="sec-hint">سرور هر شب از ساعت یک بامداد عددهای همان روز هر پروژه را با همان محاسبهٔ صفحه‌های گزارش ثبت می‌کند تا روند و مقایسه ممکن شود.</p>
      <ul className="as-nights">{nights.map((n) => <li key={n.id}>
        <span>{n.name}</span>
        <span className={n.state === 'done' ? 'ok' : n.state ? 'bad' : ''}>{n.state && n.day ? <>{STATE[n.state]}، {formatJalaliFa(n.day)}</> : 'هنوز ثبت نشده'}{n.note && <small>{n.note}</small>}</span>
        <span>{fa(n.days)} روز از ۳۰ روز گذشته</span>
        <button type="button" disabled={!!busy || (n.day === today && n.state === 'done')} aria-label={`ثبت امروز ${n.name}`} title="ثبت امروز، همین حالا" onClick={() => void now(n.id)}><RefreshCw size={15} className={busy === n.id ? 'animate-spin' : ''} aria-hidden /></button>
      </li>)}</ul>
    </section>
  )
}
