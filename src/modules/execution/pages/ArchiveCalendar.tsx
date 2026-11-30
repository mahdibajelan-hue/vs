import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, ClipboardList, FileText, PenLine, Clock } from 'lucide-react'
import { JALALI_MONTHS, JALALI_WEEKDAYS, isoToJalali, jalaliMonthLength, jalaliToIso, jalaliWeekday, todayJalali } from '../../../lib/jalali'
import { supabase } from '../../../lib/supabaseClient'
import { useAuthStore } from '../../../store/useAuthStore'
import { FORM_BY_KEY } from '../lib/formCatalog'
import { REPORT_STATUS_LABEL_FA, type Report } from '../types'
import { ReportStatusChip, fa } from '../components/common'
import { ReportEditor } from '../components/ReportEditor'
import { useEpcStore } from '../store/useEpcStore'
import { fmtD } from '../../finance/components/fn'
import type { ExecutionModel } from '../lib/useExecutionModel'

const titleOf = (r: Report) => (r.formKey === 'work' ? 'گزارش وضعیت کارگاه' : FORM_BY_KEY[r.formKey]?.title ?? r.formKey)

/** which slots of every report of the project are signed (slot keys only, no images): read once and after each paper is closed */
function useSignedIndex(projectId: string, tick: number) {
  const [idx, setIdx] = useState<Map<string, Set<string>>>(new Map())
  useEffect(() => {
    let off = false
    void (async () => {
      const out = new Map<string, Set<string>>()
      for (let from = 0; from < 50000; from += 1000) {
        const { data, error } = await supabase.from('ex_report_signatures').select('report_id, slot_key').eq('project_id', projectId).range(from, from + 999)
        if (error || !data) break
        for (const r of data as { report_id: string; slot_key: string }[]) { const s = out.get(r.report_id) ?? new Set<string>(); s.add(r.slot_key); out.set(r.report_id, s) }
        if (data.length < 1000) break
      }
      if (!off) setIdx(out)
    })()
    return () => { off = true }
  }, [projectId, tick])
  return idx
}

/**
 * The archive of the daily reports as a calendar: every day shows its reports — the minutes written on the line
 * workbench too, while they are drafts — with how far their signatures have come. A report opens on its paper, built
 * from the live data at that moment (so it always carries the signatures given so far), with the signatures beside it:
 * whoever's turn it is signs (and the last contractor signature sends it) right there, without the entry tables.
 * «My turn» and «unsigned» list every report waiting, whatever its day.
 */
export function ArchiveCalendar({ model: m }: { model: ExecutionModel }) {
  const t = todayJalali()
  const today = jalaliToIso(t.jy, t.jm, t.jd)
  const [ym, setYm] = useState({ y: t.jy, m: t.jm })
  const [day, setDay] = useState<string>(today)
  const [front, setFront] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [view, setView] = useState<'day' | 'mine' | 'unsigned'>('day')
  const [tick, setTick] = useState(0)
  const me = useAuthStore((s) => s.session?.user.id)
  const allSlots = useEpcStore((s) => s.signSlots)
  const signed = useSignedIndex(m.projectId, tick)
  const close = useCallback(() => { setOpen(null); setTick((x) => x + 1) }, [])

  const shown = useMemo(() => m.reports.filter((r) => !front || (r.front ?? '') === front), [m.reports, front])
  const fronts = useMemo(() => [...new Set(m.reports.map((r) => r.front ?? '').filter(Boolean))].sort(), [m.reports])
  // where each report's signatures stand: required slots signed, and whose turn it is
  const sign = useMemo(() => {
    const out = new Map<string, { need: number; done: number; next: { label: string; userId: string | null } | null; mine: boolean }>()
    for (const r of shown) {
      const slots = allSlots.filter((x) => x.projectId === r.projectId && x.formKey === r.formKey && x.active).sort((a, b) => a.sort - b.sort)
      const req = slots.filter((x) => x.required), got = signed.get(r.id) ?? new Set<string>()
      const next = req.find((x) => !got.has(x.slotKey)) ?? null
      out.set(r.id, { need: req.length, done: req.filter((x) => got.has(x.slotKey)).length, next: next ? { label: next.label, userId: next.userId } : null, mine: !!next && !!me && next.userId === me })
    }
    return out
  }, [shown, allSlots, signed, me])
  const unsignedOf = (r: Report) => { const s = sign.get(r.id); return s ? (s.need ? s.done < s.need : r.status !== 'approved') : false }
  const mineList = useMemo(() => shown.filter((r) => sign.get(r.id)?.mine).sort((a, b) => a.reportDate.localeCompare(b.reportDate)), [shown, sign])
  const unsignedList = useMemo(() => shown.filter((r) => unsignedOf(r) && r.reportDate < today).sort((a, b) => a.reportDate.localeCompare(b.reportDate)), [shown, sign, today]) // eslint-disable-line react-hooks/exhaustive-deps

  const byDay = useMemo(() => { const x = new Map<string, Report[]>(); for (const r of shown) { const a = x.get(r.reportDate); if (a) a.push(r); else x.set(r.reportDate, [r]) } return x }, [shown])
  const len = jalaliMonthLength(ym.y, ym.m), first = jalaliWeekday(ym.y, ym.m, 1)
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: len }, (_, i) => i + 1)]
  const move = (d: number) => setYm(({ y, m: mm }) => { const n = mm + d; return n < 1 ? { y: y - 1, m: 12 } : n > 12 ? { y: y + 1, m: 1 } : { y, m: n } })
  const dayList = (byDay.get(day) ?? []).slice().sort((a, b) => (a.formKey === 'work' ? -1 : b.formKey === 'work' ? 1 : titleOf(a).localeCompare(titleOf(b))))
  const dj = isoToJalali(day)
  const monthTotal = cells.reduce<number>((s, d) => s + (d ? byDay.get(jalaliToIso(ym.y, ym.m, d))?.length ?? 0 : 0), 0)
  const list = view === 'mine' ? mineList : view === 'unsigned' ? unsignedList : dayList

  if (open) return <ReportEditor reportId={open} model={m} onClose={close} paperOnly />
  return (
    <div className="arc">
      <div className="arc-queues" role="tablist" aria-label="صف امضا">
        <button type="button" role="tab" aria-selected={view === 'mine'} className={`arc-q mine${view === 'mine' ? ' on' : ''}`} onClick={() => setView(view === 'mine' ? 'day' : 'mine')}>
          <PenLine size={17} aria-hidden /><span><b>نوبت امضای من</b><small>صورتجلسه‌هایی که امضای بعدی‌شان با شماست</small></span><em>{fa(mineList.length)}</em></button>
        <button type="button" role="tab" aria-selected={view === 'unsigned'} className={`arc-q late${view === 'unsigned' ? ' on' : ''}`} onClick={() => setView(view === 'unsigned' ? 'day' : 'unsigned')}>
          <Clock size={17} aria-hidden /><span><b>امضانشده‌های روزهای گذشته</b><small>تاریخشان گذشته و هنوز همهٔ امضاها را ندارند</small></span><em>{fa(unsignedList.length)}</em></button>
      </div>
      <section className="im-card arc-cal">
        <div className="arc-head">
          <button type="button" className="im-btn im-btn-sm" onClick={() => move(-1)} aria-label="ماه قبل"><ChevronRight size={15} /></button>
          <b>{JALALI_MONTHS[ym.m - 1]} {ym.y.toLocaleString('fa-IR', { useGrouping: false })}</b>
          <button type="button" className="im-btn im-btn-sm" onClick={() => move(1)} aria-label="ماه بعد"><ChevronLeft size={15} /></button>
          <small>{fa(monthTotal)} گزارش در این ماه</small>
          {fronts.length > 1 && <select value={front} onChange={(e) => setFront(e.target.value)} aria-label="جبهه"><option value="">همهٔ جبهه‌ها</option>{fronts.map((f) => <option key={f} value={f}>{f}</option>)}</select>}
        </div>
        <div className="arc-grid" role="grid" aria-label="تقویم بایگانی">
          {JALALI_WEEKDAYS.map((w) => <span key={w} className="arc-wd">{w}</span>)}
          {cells.map((d, i) => { if (!d) return <span key={`e${i}`} />
            const iso = jalaliToIso(ym.y, ym.m, d), rs = byDay.get(iso) ?? [], n = rs.length, on = view === 'day' && iso === day, isToday = iso === today
            const open = rs.filter(unsignedOf).length
            return (
              <button key={iso} type="button" className={`arc-day${on ? ' on' : ''}${n ? ' has' : ''}${isToday ? ' today' : ''}`} onClick={() => { setDay(iso); setView('day') }} aria-pressed={on} aria-label={`${d} ${JALALI_MONTHS[ym.m - 1]}: ${n} گزارش${open ? `، ${open} بدون امضای کامل` : ''}`}>
                <span>{d.toLocaleString('fa-IR')}</span>{n > 0 && <em>{fa(n)}</em>}{open > 0 && <i className="arc-dot" title={`${fa(open)} گزارش هنوز همهٔ امضاها را ندارد`} />}
              </button>
            ) })}
        </div>
      </section>
      <section className="im-card arc-list">
        <h3>{view === 'mine' ? 'نوبت امضای من' : view === 'unsigned' ? 'امضانشده‌های روزهای گذشته' : dj ? `${dj.jd.toLocaleString('fa-IR')} ${JALALI_MONTHS[dj.jm - 1]} ${dj.jy.toLocaleString('fa-IR', { useGrouping: false })}` : ''}</h3>
        {list.length === 0 ? <p className="im-helper">{view === 'mine' ? 'صورتجلسه‌ای منتظر امضای شما نیست.' : view === 'unsigned' ? 'همهٔ صورتجلسه‌های روزهای گذشته امضا شده‌اند.' : 'برای این روز گزارشی نیست.'}</p> : (
          <ul>
            {list.map((r) => { const s = sign.get(r.id); const full = !unsignedOf(r); return (
              <li key={r.id}>
                <button type="button" className={s?.mine ? 'mine' : undefined} onClick={() => setOpen(r.id)} title={`باز کردن فرم و امضاها — ${REPORT_STATUS_LABEL_FA[r.status]}`}>
                  {r.formKey === 'work' ? <ClipboardList size={18} aria-hidden /> : <FileText size={18} aria-hidden />}
                  <span><b>{titleOf(r)}</b>
                    <small><bdi className="fn-code">{r.reportNo}</bdi>{view !== 'day' ? ` · ${fmtD(r.reportDate)}` : ''}{r.front ? ` · ${r.front}` : ''}</small>
                    {s && s.need > 0 && <small className={`arc-sig${full ? ' ok' : ''}`}><span className="arc-sigbar" aria-hidden><i style={{ width: `${Math.round((s.done / s.need) * 100)}%` }} /></span>
                      {full ? 'همهٔ امضاها کامل' : `${fa(s.done)} از ${fa(s.need)} امضا · بعدی: ${s.mine ? 'شما' : s.next?.label ?? '—'}`}</small>}
                  </span>
                  {s?.mine && <span className="arc-turn">نوبت شما</span>}
                  <ReportStatusChip status={r.status} />
                </button>
              </li>
            ) })}
          </ul>
        )}
      </section>
    </div>
  )
}
