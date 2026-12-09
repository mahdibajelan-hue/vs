import { useEffect, useState } from 'react'
import { RotateCcw, Save } from 'lucide-react'
import { loadRules, saveRules } from '../repo/travelRepo'
import { calculate, DEFAULT_RULES, readRules, type AllowanceRules, type MealWindow } from '../lib/travel'
import { faNum } from '../lib/fa'
import { Card, Field, SectionHead } from '../components/ui'
import { TimeInput } from '../components/travel/inputs'
import { CostRates } from '../components/travel/CostRates'

const MEALS: [keyof Pick<AllowanceRules, 'breakfast' | 'lunch' | 'dinner'>, string][] = [['breakfast', 'صبحانه'], ['lunch', 'ناهار'], ['dinner', 'شام']]

/** System admin: the rules the mission allowances are calculated with (ms_allowance_rules). */
export function AllowanceRulesPage() {
  const [rules, setRules] = useState<AllowanceRules | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  useEffect(() => { loadRules().then(setRules) }, [])
  if (!rules) return null

  const setMeal = (k: (typeof MEALS)[number][0], p: Partial<MealWindow>) => setRules({ ...rules, [k]: { ...rules[k], ...p } })
  const clean = readRules(rules)
  const invalid = MEALS.some(([k]) => clean[k].from !== rules[k].from || clean[k].to !== rules[k].to)
  // a worked example, so the effect of a change is visible before saving
  const sample = calculate({ date: '2026-01-10', time: '19:30', source: 'proposed' }, { date: '2026-01-12', time: '01:30', source: 'proposed' }, clean)

  async function save() {
    setBusy(true); setMsg(null)
    try { await saveRules(clean); setMsg({ ok: true, text: 'قواعد ذخیره شد. محاسبه‌های جدید با این قواعد انجام می‌شود؛ ردیف‌های ذخیره‌شدهٔ قبلی تغییر نمی‌کنند.' }) }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }) }
    setBusy(false)
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <div>
        <p className="ms-eyebrow mb-1">مأموریت و بازدید پروژه</p>
        <h1 className="text-[22px] font-black leading-9">تنظیمات</h1>
      </div>
      <Card className="p-5">
        <SectionHead eyebrow="هزینه‌ها" title="نرخ‌های سالانهٔ هزینهٔ مأموریت" sub="کلیم هزینه‌های مأموریت اداری با نرخ‌های سالِ شروع مأموریت محاسبه می‌شود." />
        <CostRates />
      </Card>
      <div>
        <h2 className="text-[16px] font-black leading-8">قواعد شمارش اقلام مشمول هزینه</h2>
        <p className="ms-ink2 text-[12.5px] leading-7">ساعت‌ها ۲۴ ساعته‌اند. هر وعده برای هر روزی که بازهٔ آن با زمان مأموریت هم‌پوشانی داشته باشد یک بار شمرده می‌شود.</p>
      </div>
      <Card className="p-5">
        <SectionHead title="بازهٔ وعده‌های غذا" />
        <div className="grid gap-3 sm:grid-cols-3">
          {MEALS.map(([k, label]) => (
            <div key={k} className="ms-card-flat p-3">
              <p className="mb-2 text-[12.5px] font-extrabold">{label}</p>
              <div className="flex items-end gap-2">
                <Field label="از"><TimeInput value={rules[k].from} onChange={(v) => setMeal(k, { from: v ?? '' })} /></Field>
                <Field label="تا"><TimeInput value={rules[k].to} onChange={(v) => setMeal(k, { to: v ?? '' })} /></Field>
              </div>
            </div>
          ))}
        </div>
        {invalid && <p className="mt-2 text-[12px]" style={{ color: 'var(--ms-bad)' }}>شروع هر بازه باید پیش از پایان آن باشد؛ بازهٔ نادرست با مقدار پیش‌فرض ذخیره می‌شود.</p>}
      </Card>
      <Card className="p-5">
        <SectionHead title="روز و اسکان" />
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="ساعت سنجش اسکان" hint="هر بار که این ساعت در بازهٔ مأموریت باشد، یک عامل اسکان"><TimeInput value={rules.lodgingCheck} onChange={(v) => setRules({ ...rules, lodgingCheck: v ?? '' })} /></Field>
          <Field label="شمارش روز">
            <select className="ms-select" value={rules.dayMode} onChange={(e) => setRules({ ...rules, dayMode: e.target.value as AllowanceRules['dayMode'] })}>
              <option value="calendar">روزهای تقویمی از شروع تا پایان (روز اول و آخر هر دو)</option>
              <option value="ceil">هر ۲۴ ساعتِ آغازشده = یک روز</option>
              <option value="half">باقی‌ماندهٔ تا ۱۲ ساعت = نیم‌روز</option>
            </select>
          </Field>
          <Field label="پایان مأموریت">
            <select className="ms-select" value={rules.endBasis} onChange={(e) => setRules({ ...rules, endBasis: e.target.value as AllowanceRules['endBasis'] })}>
              <option value="departure">زمان حرکت برگشت</option>
              <option value="arrival">زمان رسیدن برگشت (در صورت ثبت در بلیت)</option>
            </select>
          </Field>
        </div>
      </Card>
      <Card className="p-5">
        <SectionHead title="نمونهٔ محاسبه" sub="حرکت رفت ۱۹:۳۰ روز اول، حرکت برگشت ۰۱:۳۰ بامداد روز سوم" />
        <p className="text-[13px] leading-8">
          {faNum(sample.hours)} ساعت → روز {faNum(sample.counts.days)} · صبحانه {faNum(sample.counts.breakfast)} · ناهار {faNum(sample.counts.lunch)} · شام {faNum(sample.counts.dinner)} · اسکان {faNum(sample.counts.lodging)}
        </p>
      </Card>
      {msg && <p role="status" className="text-[12.5px] leading-7" style={{ color: msg.ok ? 'var(--ms-good)' : 'var(--ms-bad)' }}>{msg.text}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="ms-btn ms-btn-primary" disabled={busy} onClick={save}><Save size={14} aria-hidden /> ذخیرهٔ قواعد</button>
        <button className="ms-btn ms-btn-ghost" onClick={() => setRules({ ...DEFAULT_RULES })}><RotateCcw size={14} aria-hidden /> مقادیر پیش‌فرض</button>
      </div>
    </div>
  )
}
