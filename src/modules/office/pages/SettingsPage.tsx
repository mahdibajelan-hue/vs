import { UnitHeads } from '../components/UnitHeads'
import { useState } from 'react'
import { Check, LayoutList, Loader2, Plus, RotateCcw, ShieldCheck, Trash2, X } from 'lucide-react'
import { useOfficeStore, type OfcSettings } from '../store/useOfficeStore'
import { BLOCK_KIND, numFa } from '../lib/labels'
import { hm, type DayBlock } from '../lib/schedule'
import { PlanStrip } from '../components/Directive'
import { Field, Note } from '../components/ui'
import { Connections } from '../components/Connections'
import { BotContacts } from '../components/BotContacts'
import { BaleHistory } from '../../../components/bale/BaleHistory'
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
  const name = (id: string | null) => st.people.find((p) => p.id === id)?.full_name ?? '-'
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
  const blocksProblem = (b: DayBlock[]) => {
    const x = [...b].sort((p, q) => hm(p.from) - hm(q.from))
    for (const k of x) if (!(hm(k.to) > hm(k.from))) return `بازهٔ «${k.label || BLOCK_KIND[k.kind]?.fa}»: پایان باید بعد از آغاز باشد`
    for (let i = 1; i < x.length; i++) if (hm(x[i].from) < hm(x[i - 1].to)) return `بازه‌های «${x[i - 1].label}» و «${x[i].label}» روی هم افتاده‌اند`
    return null
  }
  const savePlan = async () => {
    const bad = blocksProblem(f.day_blocks)
    if (bad) { setErr(bad); setOk(null); return }
    setBusy(true); setOk(null); setErr(null)
    try {
      await st.saveSettings({ day_blocks: [...f.day_blocks].sort((p, q) => hm(p.from) - hm(q.from)).map((b) => ({ ...b, label: b.label.trim() || BLOCK_KIND[b.kind]?.fa || b.kind })),
        review_projects: f.review_projects, review_per_month: f.review_per_month, brief_hours: f.brief_hours, bale_brief: f.bale_brief })
      setOk('برنامهٔ پایه و قواعد دستورالعمل ذخیره شد')
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  const setBlock = (i: number, patch: Partial<DayBlock>) => setF((p) => ({ ...p, day_blocks: p.day_blocks.map((b, j) => (j === i ? { ...b, ...patch } : b)) }))
  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v])

  return (
    <div className="ofc-settings">
      <section className="ofc-card">
        <div className="ofc-card-head"><b><ShieldCheck size={16} aria-hidden /> افراد دفتر</b></div>
        {!canNames && <p className="ofc-hint">تعیین مجری طرح و مسئولان دفتر با مدیر سامانه است.</p>}
        <div className="ofc-form">
          <Field label="مجری طرح" wide>
            {canNames ? <select className="ofc-input" value={f.executive_id ?? ''} onChange={(e) => setF((p) => ({ ...p, executive_id: e.target.value || null }))}>
              <option value="">انتخاب نشده</option>{st.people.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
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

      <UnitHeads />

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

      {Array.isArray(f.day_blocks) && <section className="ofc-card">
        <div className="ofc-card-head"><b><LayoutList size={16} aria-hidden /> برنامهٔ پایهٔ روزانه و قواعد دستورالعمل</b></div>
        <p className="ofc-hint">فقط مبنای تنظیم تقویم مجری طرح (بند ۴ دستورالعمل). پیشنهاد وقت آزاد، بازهٔ مناسب هر گروه مراجعه‌کننده را اول می‌آورد و ثبت جلسه در بازهٔ کار متمرکز یا استراحت هشدار می‌گیرد. جلسه‌هایی که مسئولان واحد در «جلسات من» می‌گذارند تابع این برنامه نیستند و هر ساعتی که بخواهند ثبت می‌شوند.</p>
        <PlanStrip blocks={f.day_blocks} />
        <div className="ofc-blocks">{f.day_blocks.map((b, i) => (
          <div key={i}>
            <input className="ofc-input" type="time" dir="ltr" aria-label="آغاز" value={b.from} onChange={(e) => setBlock(i, { from: e.target.value })} />
            <input className="ofc-input" type="time" dir="ltr" aria-label="پایان" value={b.to} onChange={(e) => setBlock(i, { to: e.target.value })} />
            <select className="ofc-input" aria-label="نوع بازه" value={b.kind} onChange={(e) => setBlock(i, { kind: e.target.value })}>{Object.entries(BLOCK_KIND).map(([k, v]) => <option key={k} value={k}>{v.fa}</option>)}</select>
            <input className="ofc-input" aria-label="عنوان بازه" value={b.label} onChange={(e) => setBlock(i, { label: e.target.value })} />
            <button type="button" className="ofc-btn is-ghost" aria-label={`حذف بازهٔ ${b.label}`} onClick={() => setF((p) => ({ ...p, day_blocks: p.day_blocks.filter((_, j) => j !== i) }))}><Trash2 size={14} /></button>
          </div>
        ))}</div>
        <div className="ofc-row is-wrap">
          <button type="button" className="ofc-btn" disabled={f.day_blocks.length >= 24} onClick={() => setF((p) => ({ ...p, day_blocks: [...p.day_blocks, { from: p.day_blocks.at(-1)?.to ?? '08:00', to: p.day_blocks.at(-1)?.to ?? '09:00', kind: 'admin', label: '' }] }))}><Plus size={14} /> افزودن بازه</button>
          <button type="button" className="ofc-btn is-ghost" onClick={() => setF((p) => ({ ...p, day_blocks: s.day_blocks }))}><RotateCcw size={14} /> بازگشت به ذخیره‌شده</button>
        </div>
        <div className="ofc-form">
          <Field label="پروژه‌های فعال برای جلسهٔ پایش" wide hint="برای هر پروژهٔ فعال دست‌کم ماهی یک جلسهٔ تخصصی، ترجیحاً در سه هفتهٔ اول ماه">
            <div className="ofc-row is-wrap">{st.projects.length === 0 ? <span className="ofc-hint">پروژه‌ای در سامانه ثبت نشده است</span> : st.projects.map((p) => (
              <label key={p.id} className={`ofc-pill ${f.review_projects.includes(p.id) ? 'is-on' : ''}`}><input type="checkbox" checked={f.review_projects.includes(p.id)} onChange={() => setF((x) => ({ ...x, review_projects: toggle(x.review_projects, p.id) }))} />{p.name}</label>
            ))}</div>
          </Field>
          <Field label="حداقل جلسهٔ پایش هر پروژه در ماه"><select className="ofc-input" value={f.review_per_month} onChange={(e) => setF((p) => ({ ...p, review_per_month: Number(e.target.value) }))}>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{numFa(n)}</option>)}</select></Field>
          <Field label="دریافت خلاصه و مستندات" hint="چند ساعت پیش از جلسه"><select className="ofc-input" value={f.brief_hours} onChange={(e) => setF((p) => ({ ...p, brief_hours: Number(e.target.value) }))}>{[1, 2, 4, 24, 48].map((n) => <option key={n} value={n}>{numFa(n)} ساعت</option>)}</select></Field>
          <Field label="پیام روزانه در بله" wide><span className="ofc-switch"><input type="checkbox" checked={f.bale_brief} onChange={(e) => setF((p) => ({ ...p, bale_brief: e.target.checked }))} /> برنامهٔ روز در ابتدای روز برای مجری طرح و مسئولان دفتر، و جمع‌بندی پایان روز برای مسئولان دفتر</span></Field>
        </div>
        <div className="ofc-row"><button type="button" className="ofc-btn is-primary" disabled={busy} onClick={() => void savePlan()}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} ذخیرهٔ برنامهٔ پایه</button></div>
      </section>}

      <Connections />
      <BotContacts />
      <BaleHistory />
    </div>
  )
}
