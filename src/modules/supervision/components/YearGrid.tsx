import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { JALALI_MONTHS } from '../../../lib/jalali'
import { useSupervisionStore, attKey } from '../store/useSupervisionStore'
import { STATUS_FA, STATUS_MARK, STATUS_ORDER } from '../lib/svCalc'
import { fa, faNum, monthDays, todayLocal, type Ym } from '../lib/svMonth'
import type { SvPerson, SvStatus } from '../types'

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1)

/**
 * کارکرد سالانه — one person's whole Jalali year: a row per month, a cell per day (status mark in its colour), and the
 * month's totals at the end of the row. A supervisor sees their own year; those who run the project pick the person.
 */
export function YearGrid({ people, month }: { people: SvPerson[]; month: Ym }) {
  const att = useSupervisionStore((s) => s.att)
  const loadRange = useSupervisionStore((s) => s.loadRange)
  const rangeLoading = useSupervisionStore((s) => s.rangeLoading)
  const [jy, setJy] = useState(month.jy)
  const [pid, setPid] = useState(people[0]?.id ?? '')
  useEffect(() => { if (!people.some((p) => p.id === pid)) setPid(people[0]?.id ?? '') }, [people, pid])
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => monthDays({ jy, jm: i + 1 })), [jy])
  useEffect(() => { void loadRange(months[0][0].iso, months[11][months[11].length - 1].iso) }, [months, loadRange])
  const today = todayLocal()
  const person = people.find((p) => p.id === pid)

  const rows = months.map((days, i) => {
    const cells = days.map((d) => ({ d, row: att[attKey(pid, d.iso)] }))
    const count = (s: SvStatus[]) => cells.filter((c) => c.row && s.includes(c.row.status)).length
    const overtime = cells.reduce((a, c) => a + (c.row?.overtime ?? 0), 0)
    return { jm: i + 1, cells, present: count(['present']), mission: count(['mission']), off: count(['rest', 'leave', 'sick']), absent: count(['absent']), overtime }
  })
  const total = rows.reduce((a, r) => ({ present: a.present + r.present, mission: a.mission + r.mission, off: a.off + r.off, absent: a.absent + r.absent, overtime: a.overtime + r.overtime }), { present: 0, mission: 0, off: 0, absent: 0, overtime: 0 })

  if (!people.length) return <p className="sv-note">نفری برای نمایش نیست.</p>
  return (
    <section className="im-card sv-year" aria-label="کارکرد سالانه">
      <div className="sv-year-bar">
        <div className="sv-year-nav">
          <button className="im-btn im-btn-ghost im-btn-sm" onClick={() => setJy(jy - 1)} aria-label="سال قبل"><ChevronRight size={15} /></button>
          <b>سال {fa(jy)}</b>
          <button className="im-btn im-btn-ghost im-btn-sm" onClick={() => setJy(jy + 1)} aria-label="سال بعد"><ChevronLeft size={15} /></button>
        </div>
        {people.length > 1
          ? <select className="im-select-pill" value={pid} onChange={(e) => setPid(e.target.value)} aria-label="نفر">{people.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}</select>
          : <b className="sv-year-who">{person?.fullName}</b>}
        {rangeLoading && <span className="sv-note">در حال بارگذاری…</span>}
      </div>
      <div className="sv-year-wrap">
        <table className="sv-year-table">
          <thead>
            <tr>
              <th className="m">ماه</th>
              {DAYS.map((d) => <th key={d}>{fa(d)}</th>)}
              <th className="t" title="حاضر">ح</th><th className="t" title="مأموریت">م</th><th className="t" title="استراحت، مرخصی، استعلاجی">ا/ر</th><th className="t" title="غایب">غ</th><th className="t" title="اضافه‌کار (ساعت)">اضافه‌کار</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.jm}>
                <th className="m">{JALALI_MONTHS[r.jm - 1]}</th>
                {DAYS.map((d) => {
                  const c = r.cells[d - 1]
                  if (!c) return <td key={d} className="none" aria-hidden />
                  const s = c.row?.status
                  // future days and days outside the person's period on the project are neutral, not «ثبت نشده»
                  const future = c.d.iso > today || (!!person?.startDate && c.d.iso < person.startDate) || (!!person?.endDate && c.d.iso > person.endDate)
                  return (
                    <td key={d} className={`${s ? `sv-c-${s} on` : future ? 'future' : 'empty'}${c.row?.source === 'auto' ? ' auto' : ''}${c.d.iso === today ? ' today' : ''}`}
                      title={`${fa(d)} ${JALALI_MONTHS[r.jm - 1]}: ${s ? STATUS_FA[s] : future ? '—' : 'ثبت نشده'}${c.row?.overtime ? `، اضافه‌کار ${faNum(c.row.overtime)} ساعت` : ''}`}>
                      {s ? STATUS_MARK[s] : ''}
                    </td>
                  )
                })}
                <td className="t">{r.present ? fa(r.present) : ''}</td><td className="t">{r.mission ? fa(r.mission) : ''}</td><td className="t">{r.off ? fa(r.off) : ''}</td><td className="t bad">{r.absent ? fa(r.absent) : ''}</td><td className="t">{r.overtime ? faNum(r.overtime) : ''}</td>
              </tr>
            ))}
            <tr className="sum">
              <th className="m">جمع سال</th>
              <td colSpan={31} />
              <td className="t">{fa(total.present)}</td><td className="t">{fa(total.mission)}</td><td className="t">{fa(total.off)}</td><td className="t bad">{fa(total.absent)}</td><td className="t">{faNum(total.overtime)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="sv-legend" style={{ marginTop: 8 }}>
        {STATUS_ORDER.map((s) => <span key={s} className={`sv-c-${s}`}><i className="sv-dot" />{STATUS_MARK[s]} = {STATUS_FA[s]}</span>)}
      </div>
    </section>
  )
}
