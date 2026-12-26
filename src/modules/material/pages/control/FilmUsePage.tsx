import { useEffect, useMemo, useState } from 'react'
import { Film } from 'lucide-react'
import { supabase } from '../../../../lib/supabaseClient'
import { useModuleStore } from '../../../../store/useModuleStore'
import { useProjectContextStore } from '../../../../store/useProjectContextStore'
import { DataTable, KpiCard, Section } from '../../../finance/components/fn'
import { repeatRate, type UseFilm } from '../../../weldqc/lib/filmuse'
import { fa } from '../../components/control/common'
import { jalaliMonthLabel } from '../../lib/control/consumption'
import { byMetre, filmBalance, isFilm, type FilmMonth } from '../../lib/control/filmUse'
import { useMaterialControlStore } from '../../store/useMaterialControlStore'
import { useMaterialModel } from '../../lib/control/useMaterialModel'

const PAGE = 1000
async function readFilms(projectId: string): Promise<UseFilm[] | null> {
  const out: UseFilm[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from('wq_films').select('id, round, quality_status, len_mm, shot_at, created_at').eq('project_id', projectId).order('id').range(from, from + PAGE - 1)
    if (error) return null
    for (const r of data ?? []) out.push({ round: Number(r.round ?? 0), quality: r.quality_status, lenMm: r.len_mm == null ? null : Number(r.len_mm), date: String(r.shot_at ?? r.created_at).slice(0, 10), odMm: null })
    if ((data ?? []).length < PAGE) return out
  }
}

/** Radiography film: what the store issued beside what was exposed. Films are recorded in quality control, on their weld; here the two are only compared. */
export function FilmUsePage({ projectId }: { projectId: string }) {
  const m = useMaterialModel(projectId)
  const all = useMaterialControlStore((s) => s.txns)
  const [films, setFilms] = useState<UseFilm[] | null | undefined>(undefined)
  useEffect(() => { let on = true; setFilms(undefined); void readFilms(projectId).then((x) => { if (on) setFilms(x) }); return () => { on = false } }, [projectId])
  const items = useMemo(() => m.materials.filter(isFilm), [m.materials])
  // metres and pieces are not added together: the unit most of the film items carry decides which figure is compared
  const metre = items.length > 0 && items.filter((x) => byMetre(x.unit)).length * 2 > items.length
  const b = useMemo(() => {
    const ids = new Set(items.filter((x) => byMetre(x.unit) === metre).map((x) => x.id))
    const issues = all.filter((t) => t.masterProjectId === projectId && t.status === 'posted' && ids.has(t.materialId) && (t.kind === 'issue' || t.kind === 'return')).map((t) => ({ date: t.txnDate, qty: t.kind === 'issue' ? t.qty : -t.qty }))
    return filmBalance(films ?? [], issues)
  }, [films, items, all, metre, projectId])
  if (films === undefined) return <div className="im-skeleton" style={{ height: 240 }} />
  const unit = metre ? 'متر' : 'برگ', used = (x: FilmMonth['use']) => (x ? (metre ? x.metres : x.films) : 0), gap = b.issued - used(b.total), rate = repeatRate(b.total)
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {films === null && <p className="im-helper" role="alert" style={{ margin: 0, color: 'var(--im-coral)' }}>ثبت فیلم‌های کنترل کیفیت خوانده نشد؛ فقط حواله‌های انبار نمایش داده می‌شود.</p>}
      <div className="fn-kpis">
        <KpiCard i={0} label="خروج از انبار" value={fa(b.issued, 1)} unit={unit} sub={items.length ? `${fa(items.length)} قلم فیلم در بانک متریال` : 'قلم فیلم در بانک متریال نیست'} tone={items.length ? undefined : 'warn'} />
        <KpiCard i={1} label="پرتودهی‌شده" value={fa(used(b.total), 1)} unit={unit} sub={metre ? `${fa(b.total.films)} برگ` : `${fa(b.total.metres, 1)} متر`} />
        <KpiCard i={2} label="خارج‌شده و مصرف‌نشده" value={fa(gap, 1)} unit={unit} tone={gap < 0 ? 'bad' : gap > 0 ? 'warn' : 'good'} sub={gap < 0 ? 'پرتودهی بیش از حواله؛ حواله‌ای ثبت نشده است' : 'نزد پیمانکار RT، ضایعات یا ثبت‌نشده'} />
        <KpiCard i={3} label="نرخ تکرار" value={rate == null ? '—' : `${fa(rate * 100, 1)}٪`} sub="ریتیک، ریشوت و پس از تعمیر (RS)" tone={rate != null && rate > 0.1 ? 'warn' : undefined} />
      </div>
      <Section title="فیلم رادیوگرافی در هر ماه" hint="ستون «خروج از انبار» از حواله‌ها و بقیه از ثبت فیلم‌ها در «کنترل کیفیت» خوانده می‌شود. هزینهٔ ریتیک با کارفرما، ریشوت با پیمانکار RT و RS با پیمانکار جوش است." flush
        action={<button className="im-btn im-btn-sm" onClick={() => { useProjectContextStore.getState().setProject(projectId); useModuleStore.getState().enterModule('weldqc', undefined, 'filmuse') }}><Film size={14} /> تفکیک مقطع و قطر در کنترل کیفیت</button>}>
        <DataTable rows={b.months} rowKey={(r) => r.key} empty="نه حواله‌ای برای فیلم ثبت شده و نه فیلمی." cols={[
          { key: 'm', label: 'ماه', render: (r) => jalaliMonthLabel(r.key) }, { key: 'i', label: `خروج از انبار (${unit})`, num: true, render: (r) => fa(r.issued, 1) },
          { key: 'u', label: `پرتودهی‌شده (${unit})`, num: true, render: (r) => fa(used(r.use), 1) }, { key: 'f', label: 'اولیه', num: true, render: (r) => fa(r.use?.first ?? 0) },
          { key: 's', label: 'RS', num: true, render: (r) => fa(r.use?.rs ?? 0) }, { key: 't', label: 'ریتیک', num: true, render: (r) => fa(r.use?.retake ?? 0) }, { key: 'x', label: 'ریشوت', num: true, render: (r) => fa(r.use?.reshoot ?? 0) },
        ]} />
      </Section>
    </div>
  )
}
