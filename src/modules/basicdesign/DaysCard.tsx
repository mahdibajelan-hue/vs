import { useState } from 'react'
import { X } from 'lucide-react'
import { JalaliDateInput } from '../../components/common/JalaliDateInput'
import { fa } from '../execution/components/common'
import { jalaliText } from '../execution/lib/periods'
import { useExecutionStore } from '../execution/store/useExecutionStore'
import type { ExSettings } from '../execution/types'
import { ruleOf } from './turnCore'
import './basicdesign.css'
import { W, streamPatch, streamSettings } from './words'

const WEEK = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه']
/** the two parties' deadlines and how their days are counted, in «کارهای من» and every time report */
export function DaysCard({ projectId, can }: { projectId: string; can: boolean }) {
  const ex = useExecutionStore(), { rule, lim } = ruleOf(ex.settings(projectId))
  const [day, setDay] = useState(''), [msg, setMsg] = useState('')
  const save = async (p: Partial<ExSettings>) => setMsg(await ex.saveSettings(projectId, streamPatch(p)) ? 'ذخیره شد.' : 'ذخیره نشد.')
  const expert = streamSettings(ex.settings(projectId)).bdExpertDays ?? 10
  const num = (k: 'bdReviewDays' | 'bdReplyDays' | 'bdExpertDays', label: string, v: number) => <label className="ex-lab">{label}<input type="number" min={0} disabled={!can} defaultValue={v} key={v} style={{ width: 90 }} onBlur={(e) => { const x = Math.round(Number(e.target.value)); if (e.target.value !== '' && Number.isFinite(x) && x >= 0 && x !== v) void save({ [k]: x }) }} /></label>
  return (
    <div className="im-card bd-days">
      <h2>مهلت‌ها و شمارش روز</h2>
      <div className="bd-row">
        {num('bdReviewDays', W('مهلت کامنت‌گذاری کارفرما (روز)'), lim.employer)}{num('bdReplyDays', W('مهلت رفع کامنت مشاور (روز)'), lim.designer)}
        {num('bdExpertDays', W('مهلت هر کارشناس کارفرما (روز)'), expert)}
        <label className="ex-lab">مبنای شمارش<select value={rule.mode} disabled={!can} onChange={(e) => void save({ bdDayMode: e.target.value as 'work' | 'calendar' })}><option value="work">روز کاری</option><option value="calendar">روز تقویمی</option></select></label>
      </div>
      {rule.mode === 'work' && <>
        <fieldset className="bd-week" disabled={!can}><legend>روزهای کاری هفته</legend>{WEEK.map((w, i) => <label key={w} className="bd-check"><input type="checkbox" checked={rule.week.includes(i)} onChange={(e) => { const next = e.target.checked ? [...rule.week, i].sort() : rule.week.filter((x) => x !== i); if (next.length) void save({ bdWeek: next }) }} /> {w}</label>)}</fieldset>
        <div className="bd-offs"><b>تعطیلات دیگر:</b>{rule.off.map((d) => <span key={d}>{jalaliText(d)}{can && <button type="button" aria-label={`حذف ${jalaliText(d)}`} onClick={() => void save({ bdHolidays: rule.off.filter((x) => x !== d) })}><X size={12} /></button>}</span>)}{!rule.off.length && 'ثبت نشده'}
          {can && <><JalaliDateInput value={day} onChange={setDay} /><button type="button" className="im-btn im-btn-sm" disabled={!day || rule.off.includes(day)} onClick={() => { void save({ bdHolidays: [...rule.off, day].sort() }); setDay('') }}>افزودن</button></>}</div>
      </>}
      <p className="im-helper" role="status" style={{ margin: 0 }}>{msg || W`${rule.mode === 'work' ? `تعطیلات ثابت شمسی (نوروز، ۱۲ و ۱۳ فروردین، ۱۴ و ۱۵ خرداد، ۲۲ بهمن، ۲۹ اسفند) خودکار کنار گذاشته می‌شوند؛ تعطیلات قمری هر سال را اینجا بیفزایید. ` : ''}روز آغاز نوبت شمرده نمی‌شود. نوبت کارفرما از تاریخ صدور ترانسمیتال و نوبت مشاور از تاریخ پاسخ کارفرما آغاز می‌شود. مهلت فعلی: کارفرما ${fa(lim.employer)} و مشاور ${fa(lim.designer)} روز.`}</p>
    </div>
  )
}
