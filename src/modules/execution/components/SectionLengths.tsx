import { useMemo } from 'react'
import { Minus, Plus, RotateCcw, Scissors } from 'lucide-react'
import { fa } from './common'
import { KmInput } from './KmInput'
import { chainText } from '../lib/chainage'
import { endAfterPipes, endRoom, lineSections, sectionEnd, snapToPipe, withEnd, type Labelled, type SectionPlan, type StrungPipe } from '../lib/sections'

/**
 * «طول سکشن‌ها»: each section's real end, set on site. A section is about 1000 m on paper, but it holds a whole number
 * of pipes (83 pipes of 11.6 m make 963 m), so once its stringing is done its end is put after its last pipe — or after
 * a given number of pipes, or at a km typed (moved onto the nearest pipe edge). An end can only move where nothing
 * recorded changes section: the room between the last record of the section and the first of the next is shown.
 */
export function SectionLengths({ plan, saved, strung, recorded, canPlan, onChange, open, onClose }: {
  /** the draft plan */ plan: SectionPlan; /** the plan in use (what is recorded follows it) */ saved: SectionPlan
  strung: StrungPipe[]; recorded: Labelled[]; canPlan: boolean; onChange: (p: SectionPlan) => void
  /** the section picked on the ruler (only it is shown) */ open: number | null; onClose: () => void
}) {
  const views = useMemo(() => lineSections(strung, [], plan), [strung, plan])
  const rows = useMemo(() => {
    const withPipes = views.filter((v) => v.pipes.length)
    if (!withPipes.length) return []
    return withPipes.map((v) => {
      const from = sectionEnd(v.sec - 1, plan), to = sectionEnd(v.sec, plan)
      const last = [...v.pipes].sort((a, b) => a.km - b.km).at(-1)!
      const strungEnd = last.km + last.lengthM / 1000
      const room = endRoom(recorded, saved, v.sec)
      const recs = recorded.filter((x) => x.label === String(v.sec)).length
      return { v, from, to, strungEnd, room, recs, moved: plan.bounds?.[String(v.sec)] != null }
    })
  }, [views, plan, saved, recorded])
  // the next section keeps its end when its pipes are already strung (only these two change); at the stringing front the
  // sections after follow the new end
  const setEnd = (sec: number, km: number | null) => onChange(withEnd(plan, sec, km, views.some((v) => v.sec === sec + 1 && v.pipes.length > 0)))
  if (!rows.length) return <p className="lw-note">هنوز لوله‌ای ریسه نشده؛ پس از ریسه، طول واقعی هر سکشن این‌جا تنظیم می‌شود.</p>
  const shown = rows.filter((x) => x.v.sec === open)
  if (!shown.length) return <p className="lw-note sl-pick">برای اصلاح طول یک سکشن، روی آن در نمایش بالا بزنید. سکشن‌هایی که طولشان تنظیم شده «تنظیم‌شده» دارند.</p>
  return (
    <section className="sl" aria-label="طول سکشن‌ها">
      <header className="sl-head"><b>طول واقعی سکشن {fa(open ?? 0)} <button type="button" className="im-link" onClick={onClose}>بستن</button></b>
        <small>پس از تمام‌شدن ریسهٔ یک سکشن، انتهای آن را روی آخرین لوله یا پس از تعداد شاخهٔ آن بگذارید. انتها فقط در بازه‌ای جابه‌جا می‌شود که چیزی از ثبت‌شده‌ها سکشنش عوض نشود.</small></header>
      <div className="sl-list">
        {shown.map(({ v, from, to, strungEnd, room, recs, moved }) => {
          const n = v.pipes.length, lenM = (to - from) * 1000, strungM = v.pipes.reduce((t, p) => t + p.lengthM, 0)
          const byCount = (k: number) => setEnd(v.sec, endAfterPipes(strung, from, k))
          const atStrung = Math.abs(to - strungEnd) < 0.0005
          return (
            <article key={v.sec} className={`sl-row${moved ? ' moved' : ''}`}>
              <div className="sl-id"><b>سکشن {fa(v.sec)}</b><small dir="ltr">{chainText(from)} – {chainText(to)}</small>{moved && <span className="sl-tag">تنظیم‌شده</span>}</div>
              <div className="sl-num"><small>طول سکشن</small><b>{fa(Math.round(lenM))}</b><small>متر</small></div>
              <div className="sl-num"><small>لولهٔ ریسه‌شده</small><b>{fa(n)}</b><small>{fa(Math.round(strungM))} متر</small></div>
              <div className="sl-step" role="group" aria-label={`تعداد شاخهٔ سکشن ${v.sec}`}>
                <small>شاخه‌های سکشن</small>
                <span><button type="button" disabled={!canPlan || n <= 1} onClick={() => byCount(n - 1)} aria-label="یک شاخه کمتر"><Minus size={14} /></button>
                  <input type="number" inputMode="numeric" min={1} value={n} disabled={!canPlan} onChange={(e) => { const k = Math.round(Number(e.target.value)); if (k >= 1) byCount(k) }} aria-label={`تعداد شاخهٔ سکشن ${v.sec}`} />
                  <button type="button" disabled={!canPlan} onClick={() => byCount(n + 1)} aria-label="یک شاخه بیشتر"><Plus size={14} /></button></span>
              </div>
              <label className="sl-end"><small>انتهای سکشن (کیلومتر)</small><KmInput value={to} disabled={!canPlan} onValue={(k) => { if (k != null && k > from) setEnd(v.sec, snapToPipe(strung, k)) }} label={`انتهای سکشن ${v.sec}`} /></label>
              <div className="sl-act">
                {canPlan && !atStrung && <button type="button" className="im-btn im-btn-sm" onClick={() => setEnd(v.sec, strungEnd)}><Scissors size={13} /> پایان روی آخرین لوله</button>}
                {canPlan && moved && <button type="button" className="im-btn im-btn-sm" onClick={() => setEnd(v.sec, null)}><RotateCcw size={13} /> طول عادی</button>}
              </div>
              <p className="sl-room">{recs ? <>{fa(recs)} ثبت با این شماره · </> : null}انتها می‌تواند بین <bdi dir="ltr">{chainText(room.lo)}</bdi> و <bdi dir="ltr">{chainText(room.hi)}</bdi> باشد</p>
            </article>
          )
        })}
      </div>
    </section>
  )
}
