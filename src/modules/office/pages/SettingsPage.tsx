import { useState } from 'react'
import { Check, Loader2, MessageCircle, CalendarRange, ShieldCheck, X } from 'lucide-react'
import { useOfficeStore, type OfcSettings } from '../store/useOfficeStore'
import { numFa } from '../lib/labels'
import { Field, Note } from '../components/ui'
import { useAuthStore } from '../../../store/useAuthStore'

const DAYS: [number, string][] = [[6, 'شنبه'], [0, 'یکشنبه'], [1, 'دوشنبه'], [2, 'سه‌شنبه'], [3, 'چهارشنبه'], [4, 'پنجشنبه'], [5, 'جمعه']]
const REMINDERS: [number, string][] = [[1440, 'یک روز قبل'], [180, '۳ ساعت قبل'], [120, '۲ ساعت قبل'], [60, '۱ ساعت قبل'], [30, '۳۰ دقیقه قبل'], [15, '۱۵ دقیقه قبل']]

/**
 * «تنظیمات ارتباطات»: who the executive and the office managers are (system admin only), the working-hours template,
 * the buffer between meetings, reminders, contact retention, and the state of the Bale and Google Calendar links.
 */
export function SettingsPage() {
  const st = useOfficeStore()
  const s = st.settings!
  const [f, setF] = useState<OfcSettings>({ ...s, day_start: s.day_start.slice(0, 5), day_end: s.day_end.slice(0, 5) })
  const [busy, setBusy] = useState(false)
  const [ok, setOk] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [addMgr, setAddMgr] = useState('')
  const name = (id: string | null) => st.people.find((p) => p.id === id)?.full_name ?? '—'
  const canNames = useAuthStore((a) => !!a.profile?.isAdmin)

  const save = async () => {
    setBusy(true); setOk(null); setErr(null)
    try {
      const patch: Partial<OfcSettings> = {
        day_start: f.day_start, day_end: f.day_end, work_days: f.work_days, buffer_min: f.buffer_min, reminder_min: [...f.reminder_min].sort((a, b) => b - a),
        manager_can_confirm: f.manager_can_confirm, contact_retention_days: f.contact_retention_days,
        ...(canNames ? { executive_id: f.executive_id, manager_ids: f.manager_ids } : {}),
      }
      await st.saveSettings(patch)
      setOk('تنظیمات ذخیره شد')
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v])

  return (
    <div className="ofc-settings">
      <section className="ofc-card">
        <div className="ofc-card-head"><b><ShieldCheck size={16} aria-hidden /> افراد دفتر</b></div>
        {!canNames && <p className="ofc-hint">تعیین مجری طرح و مسئولان دفتر با مدیر سامانه است.</p>}
        <div className="ofc-form">
          <Field label="مجری طرح" wide>
            {canNames ? <select className="ofc-input" value={f.executive_id ?? ''} onChange={(e) => setF((p) => ({ ...p, executive_id: e.target.value || null }))}>
              <option value="">— انتخاب نشده —</option>{st.people.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
            </select> : <b>{name(s.executive_id)}</b>}
          </Field>
          <Field label="مسئولان دفتر" wide>
            <div className="ofc-row is-wrap">
              {f.manager_ids.length === 0 && <span className="ofc-hint">هنوز کسی تعیین نشده</span>}
              {f.manager_ids.map((id) => <span key={id} className="ofc-person">{name(id)}{canNames && <button type="button" aria-label={`برداشتن ${name(id)}`} onClick={() => setF((p) => ({ ...p, manager_ids: p.manager_ids.filter((x) => x !== id) }))}><X size={12} /></button>}</span>)}
            </div>
            {canNames && <div className="ofc-row">
              <select className="ofc-input" aria-label="افزودن مسئول دفتر" value={addMgr} onChange={(e) => setAddMgr(e.target.value)}>
                <option value="">افزودن مسئول دفتر…</option>{st.people.filter((p) => p.id !== f.executive_id && !f.manager_ids.includes(p.id)).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
              </select>
              <button type="button" className="ofc-btn" disabled={!addMgr} onClick={() => { setF((p) => ({ ...p, manager_ids: [...p.manager_ids, addMgr] })); setAddMgr('') }}>افزودن</button>
            </div>}
          </Field>
          <Field label="تأیید جلسه" wide><span className="ofc-switch"><input type="checkbox" checked={f.manager_can_confirm} onChange={(e) => setF((p) => ({ ...p, manager_can_confirm: e.target.checked }))} /> مسئول دفتر هم بتواند جلسه را تأیید کند (جابه‌جایی جلسهٔ تأییدشده همچنان با مجری است)</span></Field>
        </div>
      </section>

      <section className="ofc-card">
        <div className="ofc-card-head"><b>زمان کاری و قواعد</b></div>
        <div className="ofc-form">
          <Field label="شروع ساعت کاری"><input className="ofc-input" type="time" dir="ltr" value={f.day_start} onChange={(e) => setF((p) => ({ ...p, day_start: e.target.value }))} /></Field>
          <Field label="پایان ساعت کاری"><input className="ofc-input" type="time" dir="ltr" value={f.day_end} onChange={(e) => setF((p) => ({ ...p, day_end: e.target.value }))} /></Field>
          <Field label="روزهای کاری" wide><div className="ofc-row is-wrap">{DAYS.map(([d, l]) => (
            <label key={d} className={`ofc-pill ${f.work_days.includes(d) ? 'is-on' : ''}`}><input type="checkbox" checked={f.work_days.includes(d)} onChange={() => setF((p) => ({ ...p, work_days: toggle(p.work_days, d) }))} />{l}</label>
          ))}</div></Field>
          <Field label="فاصلهٔ میان جلسات (حاشیهٔ زمانی)" hint="دو جلسه نزدیک‌تر از این، هشدار می‌گیرند">
            <select className="ofc-input" value={f.buffer_min} onChange={(e) => setF((p) => ({ ...p, buffer_min: Number(e.target.value) }))}>{[0, 5, 10, 15, 20, 30].map((m) => <option key={m} value={m}>{m ? `${numFa(m)} دقیقه` : 'بدون فاصله'}</option>)}</select>
          </Field>
          <Field label="نگهداری اطلاعات تماس" hint="پس از بسته شدن درخواست، تلفن پاک می‌شود">
            <select className="ofc-input" value={f.contact_retention_days} onChange={(e) => setF((p) => ({ ...p, contact_retention_days: Number(e.target.value) }))}>{[[90, '۳ ماه'], [180, '۶ ماه'], [365, 'یک سال'], [730, 'دو سال']].map(([d, l]) => <option key={d} value={d}>{l}</option>)}</select>
          </Field>
          <Field label="یادآوری پیش از جلسه" wide hint="در اعلان‌های سامانه؛ هر یادآوری یک بار"><div className="ofc-row is-wrap">{REMINDERS.map(([m, l]) => (
            <label key={m} className={`ofc-pill ${f.reminder_min.includes(m) ? 'is-on' : ''}`}><input type="checkbox" checked={f.reminder_min.includes(m)} onChange={() => setF((p) => ({ ...p, reminder_min: toggle(p.reminder_min, m).length ? toggle(p.reminder_min, m) : p.reminder_min }))} />{l}</label>
          ))}</div></Field>
        </div>
        <Note ok={ok} err={err} />
        <div className="ofc-row"><button type="button" className="ofc-btn is-primary" disabled={busy} onClick={() => void save()}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} ذخیرهٔ تنظیمات</button></div>
      </section>

      <section className="ofc-card">
        <div className="ofc-card-head"><b>ارتباطات</b></div>
        <div className="ofc-conn">
          <div><MessageCircle size={18} aria-hidden /><span><b>ربات بله دفتر</b><small>ربات جدا از ربات مأموریت‌ها. ثبت درخواست ملاقات و یادآوری‌ها از راه بله در مرحلهٔ سوم فعال می‌شود.</small></span><em>{s.bale_enabled ? 'فعال' : 'در انتظار راه‌اندازی'}</em></div>
          <div><CalendarRange size={18} aria-hidden /><span><b>Google Calendar</b><small>همگام‌سازی دوطرفه پس از آزمون دسترسی سرور به سرویس‌های گوگل (مرحلهٔ سوم).</small></span><em>{s.google_state === 'on' ? 'متصل' : 'در انتظار آزمون اتصال'}</em></div>
        </div>
      </section>
    </div>
  )
}
