import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeftRight, Check, CircleSlash, Clock, Loader2, Plus, RotateCcw, Trash2, X } from 'lucide-react'
import { daysOf, hhmm, ITEM_STATUS_LABEL, lanesOf, moveItem, noteWith, toMin, type ItemStatus, type PlanItem } from '../../lib/visitPlan'
import { loadPlan, savePlan, saveItemResult } from '../../repo/planRepo'
import { faNum, shamsi } from '../../lib/fa'
import { MsModal } from '../MsModal'
import { StationReportSheet } from './StationReportSheet'
import { isReported, stationIssues } from '../../lib/stationReport'

const HOUR = 64 // px per hour
const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240]
const WEEKDAY = new Intl.DateTimeFormat('fa-IR', { weekday: 'long', timeZone: 'UTC' })
const dayName = (d: string) => { try { return WEEKDAY.format(new Date(`${d}T12:00:00Z`)) } catch { return '' } }
const dayLabel = (d: string) => `${dayName(d)} ${shamsi(d)}`
const faT = (t: string) => faNum(t)
const durLabel = (m: number) => (m % 60 === 0 ? `${faNum(m / 60)} ساعت` : m > 60 ? `${faNum(Math.floor(m / 60))} ساعت و ${faNum(m % 60)} دقیقه` : `${faNum(m)} دقیقه`)

type Dialog =
  | { kind: 'item'; idx: number }
  | { kind: 'report'; idx: number }
  | { kind: 'move'; idx: number; day: string; time: string; minutes: number; reason: string }
  | { kind: 'remove'; idx: number; reason: string }
  | { kind: 'add'; day: string; time: string; minutes: number; title: string; reason: string }

/**
 * The visit plan during the trip, as a calendar: one column per day, stations placed by their hour. The plan agreed
 * before the trip is the reference, so changes are deliberate: moving or dropping a station asks for a reason (kept in
 * its note and shown in the nightly report), a dropped station stays visible struck through, and a free slot can take a
 * new station. Done / partial / not done is marked from the same card.
 */
export function PlanCalendar({ missionId, start, end, editable }: { missionId: string; start: string; end: string; editable: boolean }) {
  const [items, setItems] = useState<PlanItem[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [dlg, setDlg] = useState<Dialog | null>(null)
  const days = useMemo(() => daysOf(start, end), [start, end])
  // a phone shows one day: today's, when the trip covers it
  const [dayTab, setDayTab] = useState(() => Math.max(0, days.indexOf(new Date(Date.now() + 210 * 60_000).toISOString().slice(0, 10))))

  const reload = useCallback(() => loadPlan(missionId).then(setItems).catch((e) => setError(e instanceof Error ? e.message : String(e))), [missionId])
  useEffect(() => { reload() }, [reload])

  const range = useMemo(() => {
    let lo = 7 * 60, hi = 19 * 60
    for (const it of items ?? []) { const s = toMin(it.startTime); if (s == null) continue; lo = Math.min(lo, Math.floor(s / 60) * 60); hi = Math.max(hi, Math.ceil((s + it.minutes) / 60) * 60) }
    return { lo, hi }
  }, [items])

  async function run(f: () => Promise<void>) {
    setBusy(true); setError('')
    try { await f(); await reload(); setDlg(null) } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  const setStatus = (idx: number, status: ItemStatus, note?: string) => run(() => saveItemResult(items![idx].id!, status, note))
  const saveAll = (next: PlanItem[]) => run(() => savePlan(missionId, next))

  if (error && !items) return <p role="alert" className="text-[12.5px]" style={{ color: 'var(--ms-bad)' }}>{error}</p>
  if (!items) return <Loader2 className="animate-spin" aria-label="در حال بارگذاری" />

  const hours: number[] = []
  for (let h = range.lo; h < range.hi; h += 60) hours.push(h)
  const height = ((range.hi - range.lo) / 60) * HOUR
  const done = items.filter((x) => x.status === 'done').length, live = items.filter((x) => x.status !== 'skipped').length

  /** a click on an empty part of a day column: a new station at that quarter hour */
  const onColumn = (day: string, e: React.MouseEvent<HTMLDivElement>) => {
    if (!editable || (e.target as HTMLElement).closest('.ms-cal-item')) return
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top
    const at = Math.min(range.hi - 15, Math.max(range.lo, range.lo + Math.round(((y / HOUR) * 60) / 15) * 15))
    setDlg({ kind: 'add', day, time: hhmm(at), minutes: 60, title: '', reason: '' })
  }

  const column = (day: string) => {
    const mine = items.map((it, idx) => ({ it, idx })).filter((x) => x.it.day === day && toMin(x.it.startTime) != null)
    const lanes = lanesOf(mine.map(({ it }) => { const s = toMin(it.startTime)!; return { start: s, end: s + it.minutes } }))
    return (
      <div className={`ms-cal-col${editable ? ' is-editable' : ''}`} style={{ height }} onClick={(e) => onColumn(day, e)} role="presentation">
        {hours.map((h) => <span key={h} className="ms-cal-line" style={{ top: ((h - range.lo) / 60) * HOUR }} />)}
        {mine.map(({ it, idx }, k) => {
          const s = toMin(it.startTime)!
          const { lane, of } = lanes[k]
          return (
            <button key={it.id ?? idx} type="button" className={`ms-cal-item is-${it.status}${it.addedOnTrip ? ' is-added' : ''}`}
              style={{ top: ((s - range.lo) / 60) * HOUR + 1, height: Math.max(26, (it.minutes / 60) * HOUR - 3), insetInlineStart: `calc(${(lane / of) * 100}% + 3px)`, width: `calc(${100 / of}% - 6px)` }}
              onClick={() => setDlg({ kind: it.status === 'skipped' ? 'item' : 'report', idx })} aria-label={`${it.title}، ${faT(it.startTime)}، ${ITEM_STATUS_LABEL[it.status]}`}>
              <span className="ms-cal-time">{faT(it.startTime)}–{faT(hhmm(s + it.minutes))}</span>
              <span className="ms-cal-title">{it.title}</span>
              {it.status !== 'skipped' && (isReported(it)
                ? <span className="ms-cal-badge" title={stationIssues(it).length ? `${faNum(stationIssues(it).length)} مشکل ثبت شده` : 'گزارش ثبت شده'}>✓{stationIssues(it).length ? ` ${faNum(stationIssues(it).length)} مشکل` : ''}</span>
                : editable && <span className="ms-cal-badge is-todo">بدون گزارش</span>)}
            </button>
          )
        })}
      </div>
    )
  }

  const item = dlg && 'idx' in dlg ? items[dlg.idx] : null

  return (
    <div className="ms-cal">
      <div className="ms-cal-bar">
        <span className="text-[12.5px] font-bold">{faNum(done)} از {faNum(live)} ایستگاه انجام شد</span>
        <span className="ms-cal-legend">{(['planned', 'done', 'partial', 'not_done', 'skipped'] as ItemStatus[]).map((s) => <span key={s} className={`is-${s}`}><i />{ITEM_STATUS_LABEL[s]}</span>)}</span>
        {editable && <span className="ms-muted text-[11px]">برای ثبت گزارش، روی هر ایستگاه بزنید؛ برای ایستگاه تازه، روی یک ساعت خالی.</span>}
      </div>
      {error && <p role="alert" className="mb-2 text-[12px]" style={{ color: 'var(--ms-bad)' }}>{error}</p>}

      {days.length > 1 && (
        <div className="ms-cal-tabs" role="tablist" aria-label="روزها">
          {days.map((d, i) => <button key={d} role="tab" aria-selected={dayTab === i} className={`ms-chip${dayTab === i ? ' is-on' : ''}`} onClick={() => setDayTab(i)}>روز {faNum(i + 1)}</button>)}
        </div>
      )}

      <div className="ms-cal-grid" style={{ ['--cal-days' as string]: days.length }} data-tab={dayTab}>
        <div className="ms-cal-corner" />
        {days.map((d, i) => <div key={d} className={`ms-cal-dayhead${i === dayTab ? ' is-tab' : ''}`}><b>روز {faNum(i + 1)}</b><span>{dayLabel(d)}</span></div>)}
        <div className="ms-cal-hours" style={{ height }}>{hours.map((h) => <span key={h} style={{ top: ((h - range.lo) / 60) * HOUR }}>{faT(hhmm(h))}</span>)}</div>
        {days.map((d, i) => <div key={d} className={`ms-cal-day${i === dayTab ? ' is-tab' : ''}`}>{column(d)}</div>)}
      </div>

      {/* ------------------------------------------------------------------ the report of a station */}
      {dlg?.kind === 'report' && item && (
        <StationReportSheet missionId={missionId} item={item} editable={editable} onClose={() => setDlg(null)} onSaved={() => { setDlg(null); reload() }}
          onMove={() => setDlg({ kind: 'move', idx: dlg.idx, day: item.day, time: item.startTime, minutes: item.minutes, reason: '' })}
          onRemove={() => setDlg({ kind: 'remove', idx: dlg.idx, reason: '' })} />
      )}

      {/* ------------------------------------------------------------------ a dropped station */}
      {dlg?.kind === 'item' && item && (
        <MsModal title={item.title} subtitle={`${dayLabel(item.day)} · \u2068${faT(item.startTime)}\u2069 · ${durLabel(item.minutes)} · ${ITEM_STATUS_LABEL[item.status]}`} onClose={() => setDlg(null)} width="max-w-lg">
          <div className="ms-root flex flex-col gap-3" dir="rtl" style={{ background: 'transparent' }}>
            {item.guidance && <p className="ms-ink2 text-[12.5px] leading-7">{item.guidance}</p>}
            {item.checklist.length > 0 && (
              <ul className="flex flex-col gap-1 text-[12.5px] leading-7">{item.checklist.map((c, i) => <li key={i} className="flex gap-2"><Check size={14} className="mt-1.5 shrink-0" style={{ color: c.result === 'ok' ? 'var(--ms-good)' : 'var(--ms-muted)' }} aria-hidden />{c.text}</li>)}</ul>
            )}
            {item.evidence.length > 0 && <p className="ms-muted text-[11.5px]">مدرک یا عکس لازم: {item.evidence.join('، ')}</p>}
            {item.note && <p className="ms-cal-note">{faNum(item.note)}</p>}
            {editable && item.status !== 'skipped' && (
              <>
                <div className="flex flex-wrap gap-2">
                  <button className="ms-btn ms-btn-sm" style={{ color: 'var(--ms-good)' }} disabled={busy} onClick={() => setStatus(dlg.idx, 'done')}><Check size={14} aria-hidden /> انجام شد</button>
                  <button className="ms-btn ms-btn-sm" style={{ color: 'var(--ms-warn)' }} disabled={busy} onClick={() => setStatus(dlg.idx, 'partial')}>ناقص</button>
                  <button className="ms-btn ms-btn-sm" style={{ color: 'var(--ms-bad)' }} disabled={busy} onClick={() => setStatus(dlg.idx, 'not_done')}><X size={14} aria-hidden /> انجام نشد</button>
                  {item.status !== 'planned' && <button className="ms-btn ms-btn-ghost ms-btn-sm" disabled={busy} onClick={() => setStatus(dlg.idx, 'planned')}><RotateCcw size={13} aria-hidden /> برگشت به «در برنامه»</button>}
                </div>
                <div className="flex flex-wrap gap-2 border-t pt-3" style={{ borderColor: 'var(--ms-line)' }}>
                  <button className="ms-btn ms-btn-sm" onClick={() => setDlg({ kind: 'move', idx: dlg.idx, day: item.day, time: item.startTime, minutes: item.minutes, reason: '' })}><ArrowLeftRight size={14} aria-hidden /> جابجایی یا تغییر مدت</button>
                  <button className="ms-btn ms-btn-sm" style={{ color: 'var(--ms-bad)' }} onClick={() => setDlg({ kind: 'remove', idx: dlg.idx, reason: '' })}><Trash2 size={14} aria-hidden /> حذف از برنامه</button>
                </div>
              </>
            )}
            {editable && item.status === 'skipped' && <button className="ms-btn ms-btn-sm self-start" disabled={busy} onClick={() => setStatus(dlg.idx, 'planned', noteWith(item.note, 'بازگشت به برنامه'))}><RotateCcw size={13} aria-hidden /> بازگرداندن به برنامه</button>}
          </div>
        </MsModal>
      )}

      {/* ------------------------------------------------------------------ move */}
      {dlg?.kind === 'move' && item && (
        <MsModal title="جابجایی ایستگاه" subtitle={item.title} onClose={() => setDlg(null)} width="max-w-md">
          <div className="ms-root flex flex-col gap-3" dir="rtl" style={{ background: 'transparent' }}>
            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-1 text-[11.5px] font-bold">روز<select className="ms-select" value={dlg.day} onChange={(e) => setDlg({ ...dlg, day: e.target.value })}>{days.map((d, i) => <option key={d} value={d}>روز {faNum(i + 1)}</option>)}</select></label>
              <label className="flex flex-col gap-1 text-[11.5px] font-bold">ساعت<input className="ms-input" type="time" step={300} value={dlg.time} onChange={(e) => setDlg({ ...dlg, time: e.target.value })} /></label>
              <label className="flex flex-col gap-1 text-[11.5px] font-bold">مدت<select className="ms-select" value={dlg.minutes} onChange={(e) => setDlg({ ...dlg, minutes: Number(e.target.value) })}>{[...new Set([...DURATIONS, dlg.minutes])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{durLabel(m)}</option>)}</select></label>
            </div>
            <label className="flex flex-col gap-1 text-[11.5px] font-bold">دلیل جابجایی (لازم)<input className="ms-input" value={dlg.reason} placeholder="مثلاً: جلسه با کارفرما به عصر موکول شد" onChange={(e) => setDlg({ ...dlg, reason: e.target.value })} /></label>
            <div className="flex justify-end gap-2">
              <button className="ms-btn" onClick={() => setDlg({ kind: 'report', idx: dlg.idx })}>انصراف</button>
              <button className="ms-btn ms-btn-primary" disabled={busy || !dlg.reason.trim() || toMin(dlg.time) == null || (dlg.day === item.day && dlg.time === item.startTime && dlg.minutes === item.minutes)}
                onClick={() => saveAll(items.map((x, i) => (i === dlg.idx ? moveItem(x, dlg.day, dlg.time, dlg.minutes, dlg.reason.trim(), dayLabel) : x)))}>
                {busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <ArrowLeftRight size={14} aria-hidden />} ثبت جابجایی
              </button>
            </div>
          </div>
        </MsModal>
      )}

      {/* ------------------------------------------------------------------ remove */}
      {dlg?.kind === 'remove' && item && (
        <MsModal title="حذف از برنامه" subtitle={item.title} onClose={() => setDlg(null)} width="max-w-md">
          <div className="ms-root flex flex-col gap-3" dir="rtl" style={{ background: 'transparent' }}>
            <p className="ms-ink2 text-[12.5px] leading-7">ایستگاه پاک نمی‌شود؛ با خط‌خوردگی و دلیل شما در برنامه و گزارش شبانه می‌ماند.</p>
            <label className="flex flex-col gap-1 text-[11.5px] font-bold">دلیل حذف (لازم)<input className="ms-input" value={dlg.reason} placeholder="مثلاً: کارگاه به دلیل بارندگی تعطیل بود" onChange={(e) => setDlg({ ...dlg, reason: e.target.value })} /></label>
            <div className="flex justify-end gap-2">
              <button className="ms-btn" onClick={() => setDlg({ kind: 'report', idx: dlg.idx })}>انصراف</button>
              <button className="ms-btn ms-btn-primary" style={{ background: 'var(--ms-bad)', borderColor: 'var(--ms-bad)' }} disabled={busy || !dlg.reason.trim()} onClick={() => setStatus(dlg.idx, 'skipped', noteWith(item.note, `حذف از برنامه — ${dlg.reason.trim()}`))}>
                <CircleSlash size={14} aria-hidden /> حذف از برنامه
              </button>
            </div>
          </div>
        </MsModal>
      )}

      {/* ------------------------------------------------------------------ add */}
      {dlg?.kind === 'add' && (
        <MsModal title="ایستگاه تازه" subtitle={`${dayLabel(dlg.day)} · ${faT(dlg.time)}`} onClose={() => setDlg(null)} width="max-w-md">
          <div className="ms-root flex flex-col gap-3" dir="rtl" style={{ background: 'transparent' }}>
            <label className="flex flex-col gap-1 text-[11.5px] font-bold">عنوان<input className="ms-input" autoFocus value={dlg.title} placeholder="مثلاً: بازدید از انبار تجهیزات" onChange={(e) => setDlg({ ...dlg, title: e.target.value })} /></label>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-[11.5px] font-bold"><span className="inline-flex items-center gap-1"><Clock size={12} aria-hidden /> ساعت</span><input className="ms-input" type="time" step={300} value={dlg.time} onChange={(e) => setDlg({ ...dlg, time: e.target.value })} /></label>
              <label className="flex flex-col gap-1 text-[11.5px] font-bold">مدت<select className="ms-select" value={dlg.minutes} onChange={(e) => setDlg({ ...dlg, minutes: Number(e.target.value) })}>{DURATIONS.map((m) => <option key={m} value={m}>{durLabel(m)}</option>)}</select></label>
            </div>
            <label className="flex flex-col gap-1 text-[11.5px] font-bold">چرا اضافه شد؟ (اختیاری)<input className="ms-input" value={dlg.reason} placeholder="مثلاً: درخواست مدیر پروژه" onChange={(e) => setDlg({ ...dlg, reason: e.target.value })} /></label>
            <div className="flex justify-end gap-2">
              <button className="ms-btn" onClick={() => setDlg(null)}>انصراف</button>
              <button className="ms-btn ms-btn-primary" disabled={busy || !dlg.title.trim() || toMin(dlg.time) == null}
                onClick={() => saveAll([...items, { day: dlg.day, startTime: dlg.time, minutes: dlg.minutes, title: dlg.title.trim(), stationKey: '', templateKey: '', guidance: '', checklist: [], evidence: [], status: 'planned', note: dlg.reason.trim() ? `افزوده در سفر — ${dlg.reason.trim()}` : 'افزوده در سفر', addedOnTrip: true }])}>
                {busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Plus size={14} aria-hidden />} افزودن به برنامه
              </button>
            </div>
          </div>
        </MsModal>
      )}
    </div>
  )
}
