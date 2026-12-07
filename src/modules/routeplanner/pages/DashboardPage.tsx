import { useMemo } from 'react'
import { Plus } from 'lucide-react'
import { useRplStore, KIND_FA, STATUS_FA } from '../store/useRplStore'
import { fa } from '../../../lib/faNum'
import { Empty, jd, latestOf, profileOf, routesOf } from './shared'

/** Only computed numbers: projects, routes, versions, the length of each route's latest version, the latest analyses. */
export function DashboardPage({ onOpen, onNew }: { onOpen: (projectId: string, tab: 'projects' | 'routes') => void; onNew: () => void }) {
  const st = useRplStore()
  const rows = useMemo(() => st.projects.map((p) => {
    const routes = routesOf(st.routes, p.id)
    const latest = routes.map((r) => ({ r, v: latestOf(st.versions, r.id) }))
    const versions = st.versions.filter((v) => routes.some((r) => r.id === v.route_id))
    const profiles = st.profiles.filter((pr) => versions.some((v) => v.id === pr.version_id))
    const last = [...versions.map((v) => v.created_at), ...profiles.map((x) => x.created_at)].sort().at(-1) ?? null
    return { p, routes, latest, versions: versions.length, profiles: profiles.length, last }
  }), [st.projects, st.routes, st.versions, st.profiles])

  if (!st.projects.length) {
    return (
      <Empty title="هنوز پروژهٔ مسیریابی ثبت نشده است" text="برای شروع، پروژه را تعریف کنید (مبدأ، مقصد و مشخصات خط) و سپس فایل مسیر اولیه را بارگذاری کنید.">
        {st.perm.create && <button type="button" className="rpl-btn is-primary" onClick={onNew}><Plus size={15} /> تعریف پروژهٔ جدید</button>}
      </Empty>
    )
  }
  const totalRoutes = rows.reduce((n, r) => n + r.routes.length, 0)
  const totalVersions = rows.reduce((n, r) => n + r.versions, 0)
  const totalProfiles = rows.reduce((n, r) => n + r.profiles, 0)

  return (
    <>
      <section className="rpl-kpis">
        <div className="rpl-kpi" style={{ '--c': '#0ea5e9' } as React.CSSProperties}><small>پروژه‌ها</small><b>{fa(st.projects.length)}</b><span>{fa(st.projects.filter((p) => p.is_demo).length)} آزمایشی</span></div>
        <div className="rpl-kpi" style={{ '--c': '#22c55e' } as React.CSSProperties}><small>مسیرها</small><b>{fa(totalRoutes)}</b><span>{fa(totalVersions)} نسخه</span></div>
        <div className="rpl-kpi" style={{ '--c': '#f59e0b' } as React.CSSProperties}><small>پروفیل‌های ارتفاعی</small><b>{fa(totalProfiles)}</b><span>از {fa(totalVersions)} نسخه</span></div>
        <div className="rpl-kpi" style={{ '--c': '#a855f7' } as React.CSSProperties}><small>قیود ثبت‌شده</small><b>{fa(st.constraints.filter((c) => !c.removed_at).length)}</b><span>نقطهٔ اجباری و محدودهٔ ممنوعه</span></div>
      </section>
      <section className="rpl-card">
        <div className="rpl-card-head"><b>پروژه‌ها</b>{st.perm.create && <button type="button" className="rpl-btn" onClick={onNew}><Plus size={14} /> پروژهٔ جدید</button>}</div>
        <div className="rpl-table-wrap">
          <table className="rpl-table">
            <thead><tr><th>پروژه</th><th>مسیر</th><th>نوع / وضعیت</th><th>آخرین نسخه</th><th>طول ژئودزیک (کیلومتر)</th><th>پروفیل</th><th>آخرین تحلیل</th></tr></thead>
            <tbody>
              {rows.map(({ p, latest, last }) => (latest.length ? latest : [{ r: null, v: null }]).map(({ r, v }, i) => (
                <tr key={`${p.id}-${r?.id ?? 'none'}`}>
                  {i === 0 && <td rowSpan={Math.max(1, latest.length)}><button type="button" className="rpl-link" onClick={() => onOpen(p.id, 'routes')}>{p.name}</button>{p.is_demo && <span className="rpl-tag">آزمایشی</span>}<small className="rpl-meta">{p.code || '—'}</small></td>}
                  <td>{r ? <span className="rpl-legend"><i style={{ background: r.color }} />{r.name}</span> : <span className="rpl-meta">بدون مسیر</span>}</td>
                  <td>{r ? `${KIND_FA[r.kind]} · ${STATUS_FA[r.status]}` : '—'}</td>
                  <td>{v ? `نسخهٔ ${fa(v.version)} · ${jd(v.created_at)}` : '—'}</td>
                  <td className="rpl-num">{v ? fa(v.length_m / 1000, 3) : '—'}</td>
                  <td>{v ? (profileOf(st.profiles, v.id) ? 'دارد' : 'ندارد') : '—'}</td>
                  {i === 0 && <td rowSpan={Math.max(1, latest.length)}>{jd(last)}</td>}
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  )
}
