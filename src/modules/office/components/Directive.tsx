import { useMemo } from 'react'
import { useOfficeStore } from '../store/useOfficeStore'
import { BLOCK_KIND, numFa } from '../lib/labels'
import { dayAdherence, dayKey, hm, type DayBlock } from '../lib/schedule'
import { toJalali } from '../../../lib/jalali'

/** the base daily plan as a strip of bands; the band of the present moment is outlined */
export function PlanStrip({ blocks, now }: { blocks: DayBlock[]; now?: number }) {
  const sorted = [...blocks].sort((a, b) => hm(a.from) - hm(b.from))
  const m = now ? new Date(now).getHours() * 60 + new Date(now).getMinutes() : -1
  const kinds = [...new Set(sorted.map((b) => b.kind))]
  return (
    <div>
      <div className="ofc-plan" role="img" aria-label={`برنامهٔ پایه: ${sorted.map((b) => `${b.from} تا ${b.to} ${b.label}`).join('، ')}`}>
        {sorted.map((b, i) => {
          const s = hm(b.from), e = hm(b.to), on = m >= s && m < e
          return <span key={i} className={on ? 'is-now' : ''} title={`${b.from}–${b.to} · ${b.label}`} style={{ ['--w' as string]: Math.max(1, e - s), ['--c' as string]: BLOCK_KIND[b.kind]?.c ?? '#94a3b8' }}>
            {on && <i style={{ width: `${((m - s) / (e - s)) * 100}%` }} />}
          </span>
        })}
      </div>
      <div className="ofc-plan-legend">{kinds.map((k) => <span key={k} style={{ ['--c' as string]: BLOCK_KIND[k]?.c ?? '#94a3b8' }}>{BLOCK_KIND[k]?.fa ?? k}</span>)}</div>
    </div>
  )
}

/** Jalali month (year, month) of a local day */
const jMonth = (d: Date) => { const j = toJalali(d.getFullYear(), d.getMonth() + 1, d.getDate()); return { jy: j.jy, jm: j.jm, jd: j.jd } }

/**
 * Section 9 of the directive: each active project has at least `review_per_month` review meetings a month, preferably
 * in the first three weeks (the fourth stays free for make-up sessions and following up resolutions).
 */
export function useReviewCoverage() {
  const st = useOfficeStore()
  return useMemo(() => {
    const s = st.settings
    const today = new Date(), cur = jMonth(today)
    const ids = s?.review_projects?.length ? s.review_projects : []
    const per = s?.review_per_month ?? 1
    const rows = ids.map((id) => {
      const p = st.projects.find((x) => x.id === id)
      const ms = st.meetings.filter((m) => m.project_id === id && m.priority_class === 'project_review' && m.status !== 'cancelled').filter((m) => {
        const j = jMonth(new Date(m.starts_at)); return j.jy === cur.jy && j.jm === cur.jm
      })
      const late = ms.filter((m) => jMonth(new Date(m.starts_at)).jd > 21).length
      return { id, name: p?.name ?? 'پروژهٔ نامشخص', count: ms.length, held: ms.filter((m) => m.status === 'done').length, late, ok: ms.length >= per, next: ms.filter((m) => new Date(m.starts_at) > today).sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0] }
    })
    return { rows, per, covered: rows.filter((r) => r.ok).length, monthDay: cur.jd }
  }, [st.settings, st.projects, st.meetings])
}

/** focused-work minutes of the last working days kept free of meetings */
export function useFocusKept(days = 10) {
  const st = useOfficeStore()
  return useMemo(() => {
    const s = st.settings
    if (!s?.day_blocks?.length) return null
    let planned = 0, kept = 0
    const d = new Date(); d.setHours(0, 0, 0, 0)
    for (let i = 0, n = 0; n < days && i < days * 3; i++) {
      const day = new Date(d); day.setDate(d.getDate() - i)
      if (!s.work_days.includes(day.getDay())) continue
      if (st.missions.some((m) => m.start_date <= dayKey(day) && dayKey(day) <= m.end_date)) continue
      const a = dayAdherence(dayKey(day), st.meetings, s.day_blocks)
      planned += a.focusPlanned; kept += a.focusKept; n++
    }
    return planned ? { planned, kept, pct: Math.round((kept / planned) * 100) } : null
  }, [st.settings, st.meetings, st.missions, days])
}

export const pctFa = (n: number) => `${numFa(n)}٪`
