import { useMemo } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Award, CalendarDays, MapPin, Wallet } from 'lucide-react'
import { jalaliMonth, rial } from '../lib/claim'
import { VISIT_TYPE_LABEL, type VisitType } from '../types'
import type { CostRow } from '../repo/travelRepo'

const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند']
const fa = (s: string | number) => String(s).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const one = (n: number) => fa(Math.round(n * 10) / 10)
/** short money for axes: میلیون / میلیارد ریال */
function short(n: number): string {
  const a = Math.abs(n)
  if (a >= 1e9) return `${one(n / 1e9)} میلیارد`
  if (a >= 1e6) return `${one(n / 1e6)} میلیون`
  if (a >= 1e3) return `${one(n / 1e3)} هزار`
  return fa(Math.round(n))
}
const pct = (part: number, whole: number) => (whole ? `${fa(Math.round((part / whole) * 100))}٪` : '—')

/** one fixed series palette, readable on light and dark panels */
const SERIES = ['#6366f1', '#14b8a6', '#f59e0b', '#f43f5e', '#0ea5e9', '#a855f7', '#84cc16', '#94a3b8']
const CATS = [
  { key: 'meals', label: 'غذا', color: '#f59e0b' },
  { key: 'lodging', label: 'اسکان', color: '#6366f1' },
  { key: 'transfer', label: 'ایاب‌وذهاب', color: '#14b8a6' },
  { key: 'tickets', label: 'بلیت', color: '#f43f5e' },
  { key: 'penalty', label: 'جریمهٔ لغو بلیت', color: '#a855f7' },
] as const
type Cat = (typeof CATS)[number]['key']

const axisTick = { fontSize: 11, fill: 'var(--ms-muted)' }
const tipStyle = { contentStyle: { background: 'var(--ms-panel)', border: '1px solid var(--ms-line-2)', borderRadius: 10, fontSize: 12, direction: 'rtl' as const }, labelStyle: { fontWeight: 800, color: 'var(--ms-ink)' }, itemStyle: { color: 'var(--ms-ink)' } }

interface Agg { name: string; missions: Set<string>; days: number; total: number; cat: Record<Cat, number> }

/**
 * Power BI style picture of mission costs: headline insights, cost mix by category, who cost and travelled most,
 * each person's share of the organisation's missions, the month-by-month trend and the costliest destinations.
 * Uses exactly the rows the table below shows (same year, month and approval filter).
 */
export function CostCharts({ rows, month }: { rows: CostRow[]; month: number }) {
  const d = useMemo(() => {
    const people = new Map<string, Agg>()
    const dest = new Map<string, { missions: Set<string>; total: number }>()
    const vtype = new Map<string, { missions: Set<string>; total: number }>()
    const byMonth = MONTHS.map((m) => ({ m, meals: 0, lodging: 0, transfer: 0, tickets: 0, penalty: 0, missions: new Set<string>() }))
    const cat: Record<Cat, number> = { meals: 0, lodging: 0, transfer: 0, tickets: 0, penalty: 0 }
    const allMissions = new Set<string>()
    for (const r of rows) {
      // a penalty is money only: it adds no trip
      const trip = !r.penalty
      if (trip) allMissions.add(r.missionId)
      const key = r.userId ?? `p:${r.name}`
      const p = people.get(key) ?? { name: r.name, missions: new Set(), days: 0, total: 0, cat: { meals: 0, lodging: 0, transfer: 0, tickets: 0, penalty: 0 } }
      if (trip) p.missions.add(r.missionId); p.days += r.days
      const a = r.amounts
      const c: Record<Cat, number> = a ? { meals: a.breakfast + a.lunch + a.dinner, lodging: a.lodging, transfer: a.transfer, tickets: a.tickets, penalty: 0 } : { meals: 0, lodging: 0, transfer: 0, tickets: 0, penalty: r.penalty }
      const t = (a ? (r.total ?? a.total) : 0) + r.penalty
      p.total += t
      for (const k of Object.keys(c) as Cat[]) { p.cat[k] += c[k]; cat[k] += c[k] }
      people.set(key, p)
      const dk = r.destination || '—'
      const dv = dest.get(dk) ?? { missions: new Set(), total: 0 }; if (trip) dv.missions.add(r.missionId); dv.total += t; dest.set(dk, dv)
      const vk = VISIT_TYPE_LABEL[r.visitType as VisitType] ?? (r.visitType || 'نامشخص')
      const vv = vtype.get(vk) ?? { missions: new Set(), total: 0 }; if (trip) vv.missions.add(r.missionId); vv.total += t; vtype.set(vk, vv)
      const mo = jalaliMonth(r.startDate) ?? 1
      const bm = byMonth[mo - 1]; bm.meals += c.meals; bm.lodging += c.lodging; bm.transfer += c.transfer; bm.tickets += c.tickets; bm.penalty += c.penalty; if (trip) bm.missions.add(r.missionId)
    }
    const list = [...people.values()]
    const total = list.reduce((s, p) => s + p.total, 0)
    const byCost = [...list].sort((a, b) => b.total - a.total)
    const byTrips = [...list].sort((a, b) => b.missions.size - a.missions.size || b.days - a.days)
    // a person's share counts each mission they took part in (a team mission counts for each member)
    const seats = list.reduce((s, p) => s + p.missions.size, 0)
    const shareTop = byTrips.filter((p) => p.missions.size).slice(0, 7).map((p) => ({ name: p.name, value: p.missions.size }))
    const rest = byTrips.slice(7).reduce((s, p) => s + p.missions.size, 0)
    if (rest) shareTop.push({ name: 'سایر افراد', value: rest })
    const topCat = CATS.map((c) => ({ ...c, value: cat[c.key] })).sort((a, b) => b.value - a.value)
    const dests = [...dest.entries()].map(([name, v]) => ({ name, missions: v.missions.size, total: v.total })).sort((a, b) => b.total - a.total || b.missions - a.missions).slice(0, 8)
    const types = [...vtype.entries()].map(([name, v]) => ({ name, missions: v.missions.size, total: v.total })).sort((a, b) => b.missions - a.missions).slice(0, 8)
    return {
      total, seats, missions: allMissions.size, byCost, byTrips, shareTop, topCat, dests, types,
      costBars: byCost.slice(0, 10).map((p) => ({ name: p.name, ...p.cat, total: p.total })),
      tripBars: byTrips.filter((p) => p.missions.size).slice(0, 10).map((p) => ({ name: p.name, missions: p.missions.size, days: Math.round(p.days * 10) / 10 })),
      months: byMonth.map((b) => ({ m: b.m, meals: b.meals, lodging: b.lodging, transfer: b.transfer, tickets: b.tickets, penalty: b.penalty, missions: b.missions.size })),
    }
  }, [rows])

  if (!rows.length) return null
  const topCost = d.byCost[0], topTrip = d.byTrips[0], topCat = d.topCat[0], topDest = d.dests[0]
  const barH = (n: number) => Math.max(180, n * 34 + 40)

  return (
    <div className="ms-bi">
      <div className="ms-bi-insights">
        <Insight icon={Wallet} tone="#f43f5e" label="بیشترین هزینه" value={topCost?.name ?? '—'} note={topCost ? `${rial(topCost.total)} ریال · ${pct(topCost.total, d.total)} کل هزینه` : ''} />
        <Insight icon={Award} tone="#6366f1" label="بیشترین مأموریت" value={topTrip?.name ?? '—'} note={topTrip ? `${fa(topTrip.missions.size)} مأموریت · ${one(topTrip.days)} روز` : ''} />
        <Insight icon={CalendarDays} tone={topCat.color} label="پرهزینه‌ترین بخش" value={topCat.value ? topCat.label : '—'} note={topCat.value ? `${pct(topCat.value, d.total)} کل هزینه` : 'هنوز مبلغی ثبت نشده'} />
        <Insight icon={MapPin} tone="#14b8a6" label="پرهزینه‌ترین مقصد" value={topDest?.name ?? '—'} note={topDest ? `${fa(topDest.missions)} مأموریت · ${short(topDest.total)} ریال` : ''} />
      </div>

      <div className="ms-bi-grid">
        <Tile title="ترکیب هزینه‌ها" sub={`سهم هر بخش از ${rial(d.total)} ریال`}>
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie data={d.topCat.filter((c) => c.value > 0)} dataKey="value" nameKey="label" innerRadius="55%" outerRadius="85%" paddingAngle={2} stroke="var(--ms-panel)" strokeWidth={2} isAnimationActive animationDuration={700}>
                {d.topCat.filter((c) => c.value > 0).map((c) => <Cell key={c.key} fill={c.color} />)}
              </Pie>
              <Tooltip {...tipStyle} formatter={(v) => [`${rial(Number(v))} ریال (${pct(Number(v), d.total)})`, '']} />
              <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} formatter={(v: string) => <span style={{ color: 'var(--ms-ink-2)' }}>{v}</span>} />
            </PieChart>
          </ResponsiveContainer>
        </Tile>

        <Tile title="سهم هر نفر از مأموریت‌ها" sub={`از ${fa(d.missions)} مأموریت · مأموریت تیمی برای هر عضو شمرده می‌شود`}>
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie data={d.shareTop} dataKey="value" nameKey="name" outerRadius="85%" paddingAngle={1} stroke="var(--ms-panel)" strokeWidth={2} animationDuration={700}>
                {d.shareTop.map((_, i) => <Cell key={i} fill={SERIES[i % SERIES.length]} />)}
              </Pie>
              <Tooltip {...tipStyle} formatter={(v) => [`${fa(Number(v))} مأموریت (${pct(Number(v), d.seats)})`, '']} />
              <Legend iconType="circle" layout="vertical" align="left" verticalAlign="middle" wrapperStyle={{ fontSize: 11.5, maxWidth: '45%' }} formatter={(v: string) => <span style={{ color: 'var(--ms-ink-2)' }}>{v}</span>} />
            </PieChart>
          </ResponsiveContainer>
        </Tile>

        <Tile title="هزینهٔ هر نفر" sub="به تفکیک بخش‌ها · ده نفر اول" wide>
          <ResponsiveContainer width="100%" height={barH(d.costBars.length)}>
            <BarChart data={d.costBars} layout="vertical" margin={{ top: 4, right: 8, left: 8, bottom: 4 }} barCategoryGap={8}>
              <CartesianGrid stroke="var(--ms-line-2)" horizontal={false} />
              <XAxis type="number" tick={axisTick} tickFormatter={short} reversed />
              <YAxis type="category" dataKey="name" orientation="right" width={120} tick={{ ...axisTick, fill: 'var(--ms-ink)' }} />
              <Tooltip {...tipStyle} cursor={{ fill: 'var(--ms-panel-2)' }} formatter={(v, n) => [`${rial(Number(v))} ریال`, String(n)]} />
              <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} formatter={(v: string) => <span style={{ color: 'var(--ms-ink-2)' }}>{v}</span>} />
              {CATS.map((c, i) => <Bar key={c.key} dataKey={c.key} name={c.label} stackId="c" fill={c.color} radius={i === CATS.length - 1 ? [6, 0, 0, 6] : 0} animationDuration={700} />)}
            </BarChart>
          </ResponsiveContainer>
        </Tile>

        <Tile title="چه کسی بیشتر به مأموریت رفته؟" sub="تعداد مأموریت و روزهای مأموریت · ده نفر اول" wide>
          <ResponsiveContainer width="100%" height={barH(d.tripBars.length)}>
            <BarChart data={d.tripBars} layout="vertical" margin={{ top: 4, right: 8, left: 8, bottom: 4 }} barCategoryGap={8} barGap={2}>
              <CartesianGrid stroke="var(--ms-line-2)" horizontal={false} />
              <XAxis type="number" tick={axisTick} tickFormatter={(v) => fa(v)} reversed allowDecimals={false} />
              <YAxis type="category" dataKey="name" orientation="right" width={120} tick={{ ...axisTick, fill: 'var(--ms-ink)' }} />
              <Tooltip {...tipStyle} cursor={{ fill: 'var(--ms-panel-2)' }} formatter={(v, n) => [fa(Number(v)), String(n)]} />
              <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} formatter={(v: string) => <span style={{ color: 'var(--ms-ink-2)' }}>{v}</span>} />
              <Bar dataKey="missions" name="مأموریت" fill="#6366f1" radius={[6, 0, 0, 6]} maxBarSize={22} animationDuration={700} />
              <Bar dataKey="days" name="روز مأموریت" fill="#0ea5e9" radius={[6, 0, 0, 6]} maxBarSize={22} animationDuration={700} />
            </BarChart>
          </ResponsiveContainer>
        </Tile>

        {!month && (
          <Tile title="روند ماهانهٔ هزینه" sub="ماهِ شروع هر مأموریت" wide full>
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={d.months} margin={{ top: 8, right: 8, left: 8, bottom: 4 }}>
                <CartesianGrid stroke="var(--ms-line-2)" vertical={false} />
                <XAxis dataKey="m" tick={axisTick} reversed interval={0} />
                <YAxis tick={axisTick} tickFormatter={short} orientation="right" width={64} />
                <Tooltip {...tipStyle} cursor={{ fill: 'var(--ms-panel-2)' }} formatter={(v, n) => [`${rial(Number(v))} ریال`, String(n)]} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} formatter={(v: string) => <span style={{ color: 'var(--ms-ink-2)' }}>{v}</span>} />
                {CATS.map((c, i) => <Bar key={c.key} dataKey={c.key} name={c.label} stackId="m" fill={c.color} radius={i === CATS.length - 1 ? [6, 6, 0, 0] : 0} animationDuration={700} />)}
              </BarChart>
            </ResponsiveContainer>
          </Tile>
        )}

        <Tile title="مقصدها" sub="هزینهٔ مأموریت‌های هر مقصد">
          <ResponsiveContainer width="100%" height={barH(d.dests.length)}>
            <BarChart data={d.dests} layout="vertical" margin={{ top: 4, right: 8, left: 8, bottom: 4 }}>
              <CartesianGrid stroke="var(--ms-line-2)" horizontal={false} />
              <XAxis type="number" tick={axisTick} tickFormatter={short} reversed />
              <YAxis type="category" dataKey="name" orientation="right" width={96} tick={{ ...axisTick, fill: 'var(--ms-ink)' }} />
              <Tooltip {...tipStyle} cursor={{ fill: 'var(--ms-panel-2)' }} formatter={(v) => [`${rial(Number(v))} ریال`, 'هزینه']} />
              <Bar dataKey="total" name="هزینه" fill="#14b8a6" radius={[6, 0, 0, 6]} maxBarSize={22} animationDuration={700} />
            </BarChart>
          </ResponsiveContainer>
        </Tile>

        <Tile title="نوع بازدید" sub="تعداد مأموریت هر نوع">
          <ResponsiveContainer width="100%" height={barH(d.types.length)}>
            <BarChart data={d.types} layout="vertical" margin={{ top: 4, right: 8, left: 8, bottom: 4 }}>
              <CartesianGrid stroke="var(--ms-line-2)" horizontal={false} />
              <XAxis type="number" tick={axisTick} tickFormatter={(v) => fa(v)} reversed allowDecimals={false} />
              <YAxis type="category" dataKey="name" orientation="right" width={130} tick={{ ...axisTick, fill: 'var(--ms-ink)' }} />
              <Tooltip {...tipStyle} cursor={{ fill: 'var(--ms-panel-2)' }} formatter={(v) => [fa(Number(v)), 'مأموریت']} />
              <Bar dataKey="missions" name="مأموریت" fill="#a855f7" radius={[6, 0, 0, 6]} maxBarSize={22} animationDuration={700} />
            </BarChart>
          </ResponsiveContainer>
        </Tile>
      </div>
    </div>
  )
}

function Insight({ icon: Icon, tone, label, value, note }: { icon: typeof Wallet; tone: string; label: string; value: string; note: string }) {
  return (
    <div className="ms-bi-insight" style={{ ['--tone' as string]: tone }}>
      <span className="ms-bi-insight-ic"><Icon size={16} aria-hidden /></span>
      <div className="min-w-0">
        <p className="ms-muted text-[11px] font-bold">{label}</p>
        <p className="truncate text-[15px] font-black">{value}</p>
        <p className="ms-ink2 text-[11px]">{note}</p>
      </div>
    </div>
  )
}

function Tile({ title, sub, wide, full, children }: { title: string; sub?: string; wide?: boolean; full?: boolean; children: React.ReactNode }) {
  return (
    <section className={`ms-bi-tile${wide ? ' is-wide' : ''}${full ? ' is-full' : ''}`}>
      <header className="mb-2">
        <h3 className="text-[13.5px] font-black">{title}</h3>
        {sub && <p className="ms-muted text-[11px]">{sub}</p>}
      </header>
      {/* SVG text anchors flip under rtl, which pushes axis labels into the bars: charts lay out ltr, Persian text still shapes right */}
      <div className="relative" dir="ltr">{children}</div>
    </section>
  )
}
