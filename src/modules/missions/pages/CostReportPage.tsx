import { useEffect, useMemo, useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import { useMissionStore } from '../store/useMissionStore'
import { jalaliMonth, jalaliYear, rial } from '../lib/claim'
import { todayIso } from '../lib/fa'
import { loadCostReport, type CostRow } from '../repo/travelRepo'
import { Card, SectionHead } from '../components/ui'
import { CostCharts } from '../components/CostCharts'

const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند']
const fa = (s: string | number) => String(s).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const days = (n: number) => fa(Math.round(n * 10) / 10)
type Money = 'meals' | 'lodging' | 'transfer' | 'tickets' | 'penalty' | 'total'

interface PersonRow { key: string; name: string; missions: Set<string>; days: number; byMonth: number[]; money: Record<Money, number>; unpriced: number }

/**
 * «گزارش هزینه‌ها»: per person, for a Jalali year (and optionally one month) — how many missions and calendar days,
 * the days of each month, and what the mission allowances cost (meals, lodging, intra-city transfers, tickets), from the
 * amounts each claim was saved with, and the penalties of tickets given back. A mission's days count in the month it started.
 */
export function CostReportPage() {
  const people = useMissionStore((s) => s.people)
  const [rows, setRows] = useState<CostRow[] | null>(null)
  const [error, setError] = useState('')
  const [year, setYear] = useState<number>(() => jalaliYear(todayIso()) ?? 1405)
  const [month, setMonth] = useState<number>(0)
  const [onlyApproved, setOnlyApproved] = useState(true)
  useEffect(() => {
    const names = new Map(people.map((p) => [p.id, p.name]))
    loadCostReport((id) => names.get(id)).then(setRows).catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }, [people])

  const years = useMemo(() => [...new Set([...(rows ?? []).map((r) => jalaliYear(r.startDate)).filter((y): y is number => !!y), year])].sort((a, b) => b - a), [rows, year])
  const shown = useMemo(() => (rows ?? []).filter((r) => jalaliYear(r.startDate) === year && (!onlyApproved || r.approved) && (!month || (jalaliMonth(r.startDate) ?? 1) === month)), [rows, year, month, onlyApproved])
  const persons = useMemo(() => {
    const map = new Map<string, PersonRow>()
    for (const r of shown) {
      const mo = jalaliMonth(r.startDate) ?? 1
      const key = r.userId ?? `p:${r.name}`
      const p = map.get(key) ?? { key, name: r.name, missions: new Set(), days: 0, byMonth: Array(12).fill(0), money: { meals: 0, lodging: 0, transfer: 0, tickets: 0, penalty: 0, total: 0 }, unpriced: 0 }
      // a penalty is money only: the mission and its days are counted by the claim
      if (r.penalty) { p.money.penalty += r.penalty; p.money.total += r.penalty; map.set(key, p); continue }
      p.missions.add(r.missionId)
      p.days += r.days
      p.byMonth[mo - 1] += r.days
      if (r.amounts) {
        p.money.meals += r.amounts.breakfast + r.amounts.lunch + r.amounts.dinner
        p.money.lodging += r.amounts.lodging; p.money.transfer += r.amounts.transfer; p.money.tickets += r.amounts.tickets
        p.money.total += r.total ?? r.amounts.total
      } else p.unpriced++
      map.set(key, p)
    }
    return [...map.values()].sort((a, b) => b.money.total - a.money.total || b.days - a.days)
  }, [shown])
  const sum = (f: (p: PersonRow) => number) => persons.reduce((s, p) => s + f(p), 0)
  const total = sum((p) => p.money.total), allDays = sum((p) => p.days)

  function csv() {
    const head = ['نام', 'تعداد مأموریت', 'روز مأموریت', ...MONTHS, 'غذا', 'اسکان', 'ایاب‌وذهاب', 'بلیت', 'جریمهٔ لغو بلیت', 'جمع (ریال)']
    const lines = persons.map((p) => [p.name, p.missions.size, p.days, ...p.byMonth, p.money.meals, p.money.lodging, p.money.transfer, p.money.tickets, p.money.penalty, p.money.total])
    const text = '﻿' + [head, ...lines].map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })); a.download = `mission-costs-${year}${month ? `-${month}` : ''}.csv`
    document.body.appendChild(a); a.click(); a.remove()
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <div>
        <p className="ms-eyebrow mb-1">گزارش</p>
        <h1 className="text-[22px] font-black leading-9">روزهای مأموریت و هزینهٔ هر نفر</h1>
        <p className="ms-ink2 text-[12.5px] leading-7">از روی کلیم هزینه‌های مأموریت اداری؛ روزهای هر مأموریت در ماهِ شروع آن حساب می‌شود.</p>
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-[11.5px] font-bold">سال
            <select className="ms-select" value={year} onChange={(e) => setYear(Number(e.target.value))}>{years.map((y) => <option key={y} value={y}>{fa(y)}</option>)}</select>
          </label>
          <label className="flex flex-col gap-1 text-[11.5px] font-bold">ماه
            <select className="ms-select" value={month} onChange={(e) => setMonth(Number(e.target.value))}><option value={0}>همهٔ سال</option>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
          </label>
          <label className="flex items-center gap-2 text-[12px] font-bold"><input type="checkbox" checked={onlyApproved} onChange={(e) => setOnlyApproved(e.target.checked)} /> فقط کلیم‌های تأییدشده</label>
          <button className="ms-btn ms-btn-sm ms-auto" disabled={!persons.length} onClick={csv}><Download size={13} aria-hidden /> دریافت برای اکسل</button>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          {[['جمع هزینه (ریال)', rial(total)], ['روزهای مأموریت', days(allDays)], ['تعداد افراد', fa(persons.length)], ['سرانهٔ هر نفر (ریال)', rial(persons.length ? total / persons.length : 0)]].map(([k, v]) => (
            <div key={k} className="ms-card-flat p-3"><p className="ms-muted text-[11px] font-bold">{k}</p><p className="text-[19px] font-black">{v}</p></div>
          ))}
        </div>
      </Card>

      {shown.length > 0 && <CostCharts rows={shown} month={month} />}

      <Card className="p-4">
        <SectionHead eyebrow={month ? MONTHS[month - 1] : `سال ${fa(year)}`} title="به تفکیک افراد" />
        {error ? <p role="alert" className="text-[12.5px]" style={{ color: 'var(--ms-bad)' }}>{error}</p>
          : !rows ? <Loader2 className="animate-spin" aria-label="در حال بارگذاری" />
          : !persons.length ? <p className="ms-muted text-[12.5px]">برای این بازه کلیمی ثبت نشده است.</p> : (
            <div className="ms-scroll-x">
              <table className="ms-ttable" style={{ minWidth: month ? 840 : 1260 }}>
                <thead>
                  <tr>
                    <th>نام</th><th className="ms-c">مأموریت</th><th className="ms-c">روز</th>
                    {!month && MONTHS.map((m) => <th key={m} className="ms-c" style={{ fontSize: 10 }}>{m}</th>)}
                    <th className="ms-c">غذا</th><th className="ms-c">اسکان</th><th className="ms-c">ایاب‌وذهاب</th><th className="ms-c">بلیت</th><th className="ms-c">جریمهٔ لغو</th><th className="ms-c">جمع (ریال)</th>
                  </tr>
                </thead>
                <tbody>
                  {persons.map((p) => (
                    <tr key={p.key}>
                      <td><b>{p.name}</b>{p.unpriced > 0 && <span className="ms-muted text-[10.5px]"> · {fa(p.unpriced)} کلیم بدون مبلغ</span>}</td>
                      <td className="ms-c">{fa(p.missions.size)}</td><td className="ms-c font-bold">{days(p.days)}</td>
                      {!month && p.byMonth.map((d, i) => <td key={i} className="ms-c" style={{ color: d ? undefined : 'var(--ms-muted)' }}>{d ? days(d) : '·'}</td>)}
                      <td className="ms-c">{rial(p.money.meals)}</td><td className="ms-c">{rial(p.money.lodging)}</td><td className="ms-c">{rial(p.money.transfer)}</td><td className="ms-c">{rial(p.money.tickets)}</td><td className="ms-c">{rial(p.money.penalty)}</td>
                      <td className="ms-c font-black">{rial(p.money.total)}</td>
                    </tr>
                  ))}
                  <tr>
                    <td><b>جمع</b></td><td className="ms-c font-bold">{fa(new Set(persons.flatMap((p) => [...p.missions])).size)}</td><td className="ms-c font-black">{days(allDays)}</td>
                    {!month && MONTHS.map((_, i) => <td key={i} className="ms-c font-bold">{days(sum((p) => p.byMonth[i]))}</td>)}
                    <td className="ms-c font-bold">{rial(sum((p) => p.money.meals))}</td><td className="ms-c font-bold">{rial(sum((p) => p.money.lodging))}</td><td className="ms-c font-bold">{rial(sum((p) => p.money.transfer))}</td><td className="ms-c font-bold">{rial(sum((p) => p.money.tickets))}</td><td className="ms-c font-bold">{rial(sum((p) => p.money.penalty))}</td>
                    <td className="ms-c font-black">{rial(total)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        <p className="ms-muted mt-2 text-[11.5px] leading-6">«کلیم بدون مبلغ» یعنی کلیمی که پیش از تعریف نرخ‌ها ذخیره شده است؛ با «امضا و تأیید کلیم» یا ذخیرهٔ دوبارهٔ اقلام، مبلغ آن محاسبه و ذخیره می‌شود. «جریمهٔ لغو» از فرم‌های لغو، تغییر و تمدیدِ انجام‌شده می‌آید؛ به کلیم وابسته نیست و برای مأموریت لغوشده هم، در ماه شروع آن، حساب می‌شود.</p>
      </Card>
    </div>
  )
}
