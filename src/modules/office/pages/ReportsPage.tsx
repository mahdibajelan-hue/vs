import { useMemo, useState } from 'react'
import { ArrowDownRight, ArrowUpRight, BarChart3, CheckCircle2, ChevronLeft, ChevronRight, ClipboardList, FileSpreadsheet, Flame, Inbox, Info, Lightbulb, Minus, PieChart, Printer, Shuffle, TriangleAlert, Users, Compass } from 'lucide-react'
import { useOfficeStore } from '../store/useOfficeStore'
import { buildReport, directiveReport, periodOf, type DirectiveReport, type Kpi, type OfficeReport, type PeriodKind } from '../lib/officeReport'
import { CHANNEL, ITEM_CATEGORY, MEETING_KIND, PRIORITY_CLASS, dateFa, kindColor, numFa } from '../lib/labels'
import { at } from '../lib/schedule'
import { openPrintDocument } from '../../../lib/printWindow'
import { downloadWorkbook } from '../../scheduling/lib/exportXlsx'

const WEEKDAY = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه']
const WEEKDAY_SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج']

const fmt = (v: number, unit: Kpi['unit']) => {
  const n = unit === 'h' || unit === 'd' ? (Math.round(v * 10) / 10).toString().replace('.', '٫') : String(Math.round(v))
  return numFa(n) + (unit === '%' ? '٪' : '')
}
const KPI_HUE: Record<string, string> = { held: 'blue', hours: 'sky', util: 'violet', received: 'amber', approval: 'green', response: 'rose', itemsClosed: 'teal', onTime: 'green' }
const unitWord = (u: Kpi['unit']) => (u === 'h' ? 'ساعت' : u === 'd' ? 'روز' : '')

/** «گزارش‌ها»: the office's weekly and monthly analysis, with the previous period beside it */
export function ReportsPage() {
  const st = useOfficeStore()
  const [kind, setKind] = useState<PeriodKind>('week')
  const [shift, setShift] = useState(0)
  // the period itself is Jalali: its first day anchors it, so moving back never skips or repeats a month
  const rep = useMemo(() => {
    const t = at(periodOf(kind, Date.now(), shift).from, 12 * 60)
    return buildReport(kind, t, st.meetings, st.requests, st.items, st.missions, st.settings!)
  }, [kind, shift, st.meetings, st.requests, st.items, st.missions, st.settings])
  const prevWord = kind === 'week' ? 'هفتهٔ قبل' : 'ماه قبل'
  const dir = useMemo(() => directiveReport(rep.period, st.meetings, st.requests, st.missions, st.settings!, Array.isArray(st.settings?.day_blocks) ? st.settings!.day_blocks : []),
    [rep.period, st.meetings, st.requests, st.missions, st.settings])

  return (
    <section className="ofc-stack ofc-rep" aria-label="گزارش‌ها">
      <div className="ofc-toolbar">
        <div className="ofc-seg" role="tablist" aria-label="دورهٔ گزارش">
          {([['week', 'هفتگی'], ['month', 'ماهانه']] as [PeriodKind, string][]).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={kind === k} className={kind === k ? 'is-on' : ''} onClick={() => { setKind(k); setShift(0) }}>{l}</button>
          ))}
        </div>
        <div className="ofc-nav">
          <button type="button" className="ofc-x" aria-label="دورهٔ قبل" onClick={() => setShift((s) => s - 1)}><ChevronRight size={18} /></button>
          <b>{rep.period.label}</b>
          <button type="button" className="ofc-x" aria-label="دورهٔ بعد" disabled={shift >= 0} onClick={() => setShift((s) => Math.min(0, s + 1))}><ChevronLeft size={18} /></button>
          {shift !== 0 && <button type="button" className="ofc-btn is-ghost" onClick={() => setShift(0)}>دورهٔ جاری</button>}
        </div>
        <div className="ofc-row is-wrap ofc-toolbar-end">
          <button type="button" className="ofc-btn" onClick={() => void exportReport(rep)}><FileSpreadsheet size={15} /> اکسل</button>
          <button type="button" className="ofc-btn" onClick={() => printReport(rep, prevWord)}><Printer size={15} /> چاپ گزارش</button>
        </div>
      </div>

      <div className="ofc-kpis is-report">
        {rep.kpis.map((k, i) => <KpiCard key={k.key} k={k} prevWord={prevWord} i={i} />)}
      </div>

      <div className="ofc-rep-grid">
        <article className="ofc-card ofc-rep-insights" style={{ ['--i' as string]: 0 }}>
          <div className="ofc-card-head"><b><span className="ofc-head-ico" data-h="amber"><Lightbulb size={15} aria-hidden /></span>برداشت‌های این دوره</b></div>
          {rep.insights.length === 0 ? <p className="ofc-hint">برای این دوره داده‌ای ثبت نشده است.</p> : (
            <ul className="ofc-insights">{rep.insights.map((x, i) => (
              <li key={i} className={`is-${x.tone}`}>{x.tone === 'good' ? <CheckCircle2 size={16} aria-hidden /> : x.tone === 'warn' ? <TriangleAlert size={16} aria-hidden /> : <Info size={16} aria-hidden />}<span>{x.text}</span></li>
            ))}</ul>
          )}
        </article>

        <article className="ofc-card ofc-rep-wide">
          <div className="ofc-card-head"><b><span className="ofc-head-ico" data-h="blue"><BarChart3 size={15} aria-hidden /></span>بار روزانهٔ جلسات</b><small className="ofc-hint">ستون: ساعت جلسه · خط: ظرفیت روز کاری</small></div>
          <DailyChart rep={rep} />
        </article>

        <article className="ofc-card">
          <div className="ofc-card-head"><b><span className="ofc-head-ico" data-h="violet"><PieChart size={15} aria-hidden /></span>وقت به تفکیک نوع جلسه</b></div>
          <KindBars rep={rep} />
        </article>

        <DirectiveBlock d={dir} />

        <article className="ofc-card">
          <div className="ofc-card-head"><b><span className="ofc-head-ico" data-h="rose"><Flame size={15} aria-hidden /></span>ساعت‌های پرکار هفته</b></div>
          <Heatmap rep={rep} />
        </article>

        <article className="ofc-card">
          <div className="ofc-card-head"><b><span className="ofc-head-ico" data-h="amber"><Inbox size={15} aria-hidden /></span>درخواست‌های ملاقات</b></div>
          <RequestsBlock rep={rep} />
        </article>

        <article className="ofc-card">
          <div className="ofc-card-head"><b><span className="ofc-head-ico" data-h="sky"><Shuffle size={15} aria-hidden /></span>ثبات برنامه</b></div>
          <div className="ofc-mini-stats">
            <div><b>{numFa(rep.changes.moved)}</b><small>جابه‌جایی</small></div>
            <div><b>{numFa(rep.changes.cancelled)}</b><small>لغو</small></div>
            <div><b>{numFa(rep.changes.fromGoogle)}</b><small>تغییر از تقویم گوگل</small></div>
          </div>
          {rep.changes.reasons.length > 0 ? (
            <ul className="ofc-rank">{rep.changes.reasons.map((r) => <li key={r.text}><span>{r.text}</span><b>{numFa(r.count)}</b></li>)}</ul>
          ) : <p className="ofc-hint">در این دوره جلسه‌ای جابه‌جا یا لغو نشد.</p>}
        </article>

        <article className="ofc-card">
          <div className="ofc-card-head"><b><span className="ofc-head-ico" data-h="teal"><ClipboardList size={15} aria-hidden /></span>امور مهم و پیگیری‌ها</b></div>
          <ItemsBlock rep={rep} />
        </article>

        <article className="ofc-card">
          <div className="ofc-card-head"><b><span className="ofc-head-ico" data-h="violet"><Users size={15} aria-hidden /></span>بیشترین درخواست‌کنندگان</b></div>
          {rep.topRequesters.length ? (
            <ul className="ofc-rank">{rep.topRequesters.map((r) => <li key={r.name}><span>{r.name}</span><b>{numFa(r.count)}</b></li>)}</ul>
          ) : <p className="ofc-hint">درخواستی در این دوره ثبت نشده است.</p>}
        </article>
      </div>
    </section>
  )
}

/** the directive's view of the period: where the executive's time went by priority, the base plan kept, the office's indicators */
function DirectiveBlock({ d }: { d: DirectiveReport }) {
  const max = Math.max(1, ...d.byClass.map((x) => x.hours))
  const tone = (p: number | null) => (p == null ? '' : p >= 85 ? 'is-good' : p >= 60 ? '' : 'is-bad')
  return (
    <article className="ofc-card ofc-rep-wide" data-h="green">
      <div className="ofc-card-head"><b><span className="ofc-head-ico" data-h="green"><Compass size={15} aria-hidden /></span>مصرف وقت مجری طرح و شاخص‌های دستورالعمل</b>
        <small className="ofc-hint">جلسات مدیرعامل، وزارتخانه و کارگروه‌ها: {numFa(String(d.externalHours).replace('.', '٫'))} ساعت</small></div>
      <div className="ofc-mini-stats">
        <div><b>{d.focus.pct == null ? '—' : `${numFa(d.focus.pct)}٪`}</b><small>کار متمرکز حفظ‌شده ({numFa(Math.round(d.focus.kept / 60))} از {numFa(Math.round(d.focus.planned / 60))} ساعت)</small></div>
        <div><b>{d.inBand.pct == null ? '—' : `${numFa(d.inBand.pct)}٪`}</b><small>ملاقات‌ها در بازهٔ مخصوص خود (برنامهٔ پایه)</small></div>
      </div>
      {d.byClass.length > 0 ? <ul className="ofc-hbars">{d.byClass.map((x) => {
        const c = PRIORITY_CLASS[x.key]
        return <li key={x.key}><span>{c ? `${numFa(c.rank)}. ${c.fa}` : 'بدون اولویت'}</span><i style={{ width: `${(x.hours / max) * 100}%`, background: c?.c ?? '#94a3b8' }} /><b>{numFa(String(x.hours).replace('.', '٫'))} ساعت ({numFa(x.count)} جلسه)</b></li>
      })}</ul> : <p className="ofc-hint">در این دوره جلسهٔ برگزارشده‌ای نیست.</p>}
      <ul className="ofc-rank">{d.indicators.map((x) => <li key={x.key} className={tone(x.pct)}><span>{x.label}{x.n ? <small className="ofc-hint"> (از {numFa(x.n)})</small> : null}</span><b>{x.pct == null ? 'موردی نبود' : `${numFa(x.pct)}٪`}</b></li>)}</ul>
    </article>
  )
}

function KpiCard({ k, prevWord, i }: { k: Kpi; prevWord: string; i: number }) {
  const delta = k.prev === null ? null : Math.round((k.value - k.prev) * 10) / 10
  const good = delta === null || delta === 0 || k.better === 'none' ? null : (delta > 0) === (k.better === 'up')
  return (
    <div className="ofc-kpi is-stat" data-h={KPI_HUE[k.key] ?? 'blue'} style={{ ['--i' as string]: i }}>
      <small>{k.label}</small>
      <b className="ofc-num">{fmt(k.value, k.unit)}{unitWord(k.unit) && <em>{unitWord(k.unit)}</em>}</b>
      {delta !== null && (
        <span className={`ofc-delta ${good === null ? '' : good ? 'is-good' : 'is-bad'}`}>
          {delta > 0 ? <ArrowUpRight size={13} aria-hidden /> : delta < 0 ? <ArrowDownRight size={13} aria-hidden /> : <Minus size={13} aria-hidden />}
          {delta === 0 ? `مثل ${prevWord}` : `${fmt(Math.abs(delta), k.unit)} ${delta > 0 ? 'بیشتر' : 'کمتر'} از ${prevWord}`}
        </span>
      )}
    </div>
  )
}

function DailyChart({ rep }: { rep: OfficeReport }) {
  const max = Math.max(9, ...rep.daily.map((d) => Math.max(d.hours, d.capacity)))
  const month = rep.period.kind === 'month'
  return (
    <div className={`ofc-bars ${month ? 'is-month' : ''}`} role="img" aria-label={`بار روزانه: ${rep.daily.map((d) => `${dateFa(d.day)} ${numFa(d.hours)} ساعت`).join('، ')}`}>
      {rep.daily.map((d, i) => {
        const wd = (new Date(at(d.day, 12 * 60)).getDay() + 1) % 7
        const over = d.capacity > 0 && d.hours > d.capacity * 0.75
        return (
          <div key={d.day} className={`ofc-bar ${d.off ? 'is-off' : ''} ${d.mission ? 'is-mission' : ''}`} title={`${WEEKDAY[wd]} ${dateFa(d.day)}: ${numFa(d.hours)} ساعت جلسه، ${numFa(d.count)} جلسه${d.mission ? '، مأموریت' : ''}`}>
            <div className="ofc-bar-track">
              {d.capacity > 0 && <i className="ofc-bar-cap" style={{ bottom: `${(d.capacity / max) * 100}%` }} />}
              <span className={`ofc-bar-fill ${over ? 'is-over' : ''}`} style={{ height: `${(d.hours / max) * 100}%`, ['--i' as string]: i }}>
                {d.kinds.map((k) => <i key={k.key} style={{ flexGrow: k.hours, background: kindColor(k.key) }} />)}
              </span>
            </div>
            {!month && d.hours > 0 && <em className="ofc-num">{numFa(String(Math.round(d.hours * 10) / 10).replace('.', '٫'))}</em>}
            <small>{month ? numFa(Number(dateFa(d.day).slice(-2).replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))))) : WEEKDAY_SHORT[wd]}</small>
          </div>
        )
      })}
    </div>
  )
}

function KindBars({ rep }: { rep: OfficeReport }) {
  const total = rep.byKind.reduce((n, k) => n + k.hours, 0)
  if (!total) return <p className="ofc-hint">جلسه‌ای در این دوره ثبت نشده است.</p>
  return (
    <>
      <div className="ofc-stack-bar" aria-hidden>{rep.byKind.map((k) => <span key={k.key} style={{ flexGrow: k.hours, background: kindColor(k.key) }} />)}</div>
      <ul className="ofc-rank">{rep.byKind.map((k) => (
        <li key={k.key}><span><i className="ofc-swatch" style={{ background: kindColor(k.key) }} />{MEETING_KIND[k.key] ?? k.key}</span>
          <b className="ofc-num">{numFa(String(k.hours).replace('.', '٫'))} ساعت · {numFa(Math.round((k.hours / total) * 100))}٪</b></li>
      ))}</ul>
    </>
  )
}

function Heatmap({ rep }: { rep: OfficeReport }) {
  const max = Math.max(1, ...rep.heat.map((h) => h.minutes))
  if (max <= 1) return <p className="ofc-hint">جلسه‌ای در این دوره ثبت نشده است.</p>
  return (
    <div className="ofc-heat" style={{ ['--cols' as string]: rep.heatHours.length }}>
      <span />
      {rep.heatHours.map((h) => <small key={h} className="ofc-num">{numFa(h)}</small>)}
      {WEEKDAY.map((w, wd) => [
        <small key={`l${wd}`}>{w}</small>,
        ...rep.heatHours.map((h, hi) => {
          const m = rep.heat.find((x) => x.weekday === wd && x.hour === h)?.minutes ?? 0
          return <i key={`${wd}-${h}`} style={{ ['--a' as string]: m / max, ['--i' as string]: wd * rep.heatHours.length + hi }} title={`${w} ساعت ${numFa(h)}: ${numFa(m)} دقیقه جلسه`} />
        }),
      ])}
    </div>
  )
}

function RequestsBlock({ rep }: { rep: OfficeReport }) {
  const r = rep.requests
  if (!r.received) return <p className="ofc-hint">درخواستی در این دوره ثبت نشده است.</p>
  const parts = [
    { k: 'approved', l: 'پذیرفته', n: r.approved, c: '#16a34a' }, { k: 'rejected', l: 'رد شده', n: r.rejected, c: '#dc2626' },
    { k: 'referred', l: 'ارجاع', n: r.referred, c: '#7a5af5' }, { k: 'closed', l: 'بسته', n: r.closed, c: '#64748b' }, { k: 'open', l: 'باز', n: r.open, c: '#d97706' },
  ].filter((x) => x.n > 0)
  return (
    <>
      <div className="ofc-mini-stats">
        <div><b>{numFa(r.received)}</b><small>دریافتی</small></div>
        <div><b>{numFa(r.urgent)}</b><small>فوری</small></div>
        <div><b>{r.medianResponseDays === null ? '-' : numFa(String(r.medianResponseDays).replace('.', '٫'))}</b><small>روز تا پاسخ (میانه)</small></div>
      </div>
      <div className="ofc-stack-bar" aria-hidden>{parts.map((p) => <span key={p.k} style={{ flexGrow: p.n, background: p.c }} />)}</div>
      <ul className="ofc-legend-row">{parts.map((p) => <li key={p.k}><i style={{ background: p.c }} />{p.l} {numFa(p.n)}</li>)}</ul>
      <ul className="ofc-rank">{r.byChannel.map((c) => <li key={c.key}><span>{CHANNEL[c.key] ?? c.key}</span><b>{numFa(c.count)}</b></li>)}</ul>
    </>
  )
}

function ItemsBlock({ rep }: { rep: OfficeReport }) {
  const it = rep.items
  return (
    <>
      <div className="ofc-mini-stats">
        <div><b>{numFa(it.opened)}</b><small>ثبت‌شده</small></div>
        <div><b>{numFa(it.closed)}</b><small>بسته‌شده</small></div>
        <div className={it.overdueNow ? 'is-bad' : ''}><b>{numFa(it.overdueNow)}</b><small>مهلت‌گذشتهٔ باز</small></div>
      </div>
      {it.closed > 0 && <>
        <div className="ofc-stack-bar" aria-hidden><span style={{ flexGrow: it.onTime, background: '#16a34a' }} /><span style={{ flexGrow: it.late, background: '#dc2626' }} /></div>
        <ul className="ofc-legend-row"><li><i style={{ background: '#16a34a' }} />در مهلت {numFa(it.onTime)}</li><li><i style={{ background: '#dc2626' }} />با تأخیر {numFa(it.late)}</li></ul>
      </>}
      {it.owners.length > 0 && (
        <table className="ofc-table is-compact">
          <thead><tr><th>مسئول</th><th>بسته</th><th>در مهلت</th><th>باز</th></tr></thead>
          <tbody>{it.owners.map((o) => <tr key={o.name}><td>{o.name}</td><td className="ofc-num">{numFa(o.closed)}</td><td className="ofc-num">{o.closed ? `${numFa(Math.round((o.onTime / o.closed) * 100))}٪` : '-'}</td><td className="ofc-num">{numFa(o.open)}</td></tr>)}</tbody>
        </table>
      )}
      {it.byCategory.length > 0 && <ul className="ofc-legend-row">{it.byCategory.map((c) => <li key={c.key}>{ITEM_CATEGORY[c.key] ?? c.key} {numFa(c.count)}</li>)}</ul>}
    </>
  )
}

// ---------------------------------------------------------------- print & Excel
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

function printReport(rep: OfficeReport, prevWord: string) {
  const max = Math.max(9, ...rep.daily.map((d) => Math.max(d.hours, d.capacity)))
  const html = `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>گزارش دفتر مجری طرح، ${esc(rep.period.label)}</title>
<style>@page{size:A4;margin:13mm}body{font-family:Vazirmatn,Tahoma,sans-serif;color:#111;font-size:11px;margin:0}
h1{font-size:17px;margin:0}h2{font-size:12.5px;margin:16px 0 6px;border-bottom:1px solid #ccd;padding-bottom:3px}p.s{color:#555;margin:2px 0 10px}
.k{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}.k div{border:1px solid #ccd;border-radius:6px;padding:6px 8px}.k b{display:block;font-size:16px}.k small{color:#555}
ul{margin:0;padding-inline-start:16px;line-height:1.9}table{width:100%;border-collapse:collapse}td,th{border:1px solid #ccd;padding:3px 5px;text-align:right}th{background:#eef1f6}
.bars{display:flex;align-items:flex-end;gap:3px;height:90px;border-bottom:1px solid #999}.bars span{flex:1;background:#2f5bd3;min-height:1px}</style></head><body>
<h1>گزارش ${rep.period.kind === 'week' ? 'هفتگی' : 'ماهانه'} دفتر مجری طرح</h1><p class="s">${esc(rep.period.label)}، چاپ ${esc(dateFa(Date.now()))}</p>
<div class="k">${rep.kpis.map((k) => `<div><small>${esc(k.label)}</small><b>${esc(fmt(k.value, k.unit))} ${esc(unitWord(k.unit))}</b><small>${k.prev === null ? '' : `${esc(prevWord)}: ${esc(fmt(k.prev, k.unit))}`}</small></div>`).join('')}</div>
<h2>برداشت‌ها</h2><ul>${rep.insights.map((x) => `<li>${esc(x.text)}</li>`).join('')}</ul>
<h2>بار روزانهٔ جلسات (ساعت)</h2><div class="bars">${rep.daily.map((d) => `<span title="${esc(dateFa(d.day))}" style="height:${(d.hours / max) * 100}%"></span>`).join('')}</div>
<h2>وقت به تفکیک نوع جلسه</h2><table><tr><th>نوع</th><th>ساعت</th><th>تعداد</th></tr>${rep.byKind.map((k) => `<tr><td>${esc(MEETING_KIND[k.key] ?? k.key)}</td><td>${esc(numFa(k.hours))}</td><td>${esc(numFa(k.count))}</td></tr>`).join('')}</table>
<h2>درخواست‌های ملاقات</h2><p>دریافتی ${esc(numFa(rep.requests.received))}، پذیرفته ${esc(numFa(rep.requests.approved))}، رد ${esc(numFa(rep.requests.rejected))}، ارجاع ${esc(numFa(rep.requests.referred))}، باز ${esc(numFa(rep.requests.open))}</p>
<h2>امور مهم</h2><p>ثبت‌شده ${esc(numFa(rep.items.opened))}، بسته‌شده ${esc(numFa(rep.items.closed))} (در مهلت ${esc(numFa(rep.items.onTime))})، مهلت‌گذشتهٔ باز ${esc(numFa(rep.items.overdueNow))}</p>
${rep.items.owners.length ? `<table><tr><th>مسئول</th><th>بسته</th><th>در مهلت</th><th>باز</th></tr>${rep.items.owners.map((o) => `<tr><td>${esc(o.name)}</td><td>${esc(numFa(o.closed))}</td><td>${esc(numFa(o.onTime))}</td><td>${esc(numFa(o.open))}</td></tr>`).join('')}</table>` : ''}
<h2>ثبات برنامه</h2><p>جابه‌جایی ${esc(numFa(rep.changes.moved))}، لغو ${esc(numFa(rep.changes.cancelled))}</p>${rep.changes.reasons.length ? `<ul>${rep.changes.reasons.map((r) => `<li>${esc(r.text)} (${esc(numFa(r.count))})</li>`).join('')}</ul>` : ''}
</body></html>`
  openPrintDocument(html, { print: true })
}

async function exportReport(rep: OfficeReport) {
  await downloadWorkbook(`گزارش دفتر مجری طرح - ${rep.period.label}.xlsx`, {
    'شاخص‌ها': [['شاخص', 'این دوره', 'دورهٔ قبل'], ...rep.kpis.map((k) => [k.label, k.value, k.prev])],
    'برداشت‌ها': [['برداشت'], ...rep.insights.map((x) => [x.text])],
    'بار روزانه': [['روز', 'ساعت جلسه', 'ظرفیت', 'تعداد', 'مأموریت', 'تعطیل'], ...rep.daily.map((d) => [d.day, d.hours, d.capacity, d.count, d.mission ? 'بله' : '', d.off ? 'بله' : ''])],
    'نوع جلسه': [['نوع', 'ساعت', 'تعداد'], ...rep.byKind.map((k) => [MEETING_KIND[k.key] ?? k.key, k.hours, k.count])],
    'مسئولان': [['مسئول', 'بسته', 'در مهلت', 'باز'], ...rep.items.owners.map((o) => [o.name, o.closed, o.onTime, o.open])],
  })
}
