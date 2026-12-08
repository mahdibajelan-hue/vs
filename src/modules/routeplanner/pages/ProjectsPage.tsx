import { useEffect, useMemo, useState } from 'react'
import { Ban, FileUp, MapPin, Plus, Route as RouteIcon, Save, Trash2 } from 'lucide-react'
import { ShamsiDate } from '../../../components/common/ShamsiField'
import { useMasterDataStore } from '../../masterdata/store/useMasterDataStore'
import { useRplStore, type RplProject } from '../store/useRplStore'
import { RouteMap, type MapPoint } from '../components/RouteMap'
import { parseRouteFile, IRAN_BOX, type FileFeature } from '../lib/routeCore'
import { Empty, Field, latestOf, routesOf } from './shared'
import { fa } from '../../../lib/faNum'

type Draft = Partial<RplProject>
const EMPTY: Draft = { name: '', code: '', client: '', consultant: '', contractor: '', province: '', description: '', material_grade: '', fluid: 'گاز طبیعی', coating: '', design_code: 'ASME B31.8', origin_name: '', dest_name: '', is_demo: false, master_project_id: null, start_date: null, end_date: null }
const NUMS = ['diameter_in', 'wall_thickness_mm', 'design_pressure_bar', 'maop_bar', 'design_temp_c', 'origin_lon', 'origin_lat', 'dest_lon', 'dest_lat'] as const
type Pick = 'origin' | 'dest' | 'waypoint' | null

export function ProjectsPage({ project, onSelect, onRoutes }: { project: RplProject | null; onSelect: (id: string | null) => void; onRoutes: (id: string) => void }) {
  const st = useRplStore()
  const masters = useMasterDataStore((s) => s.projects)
  const [d, setD] = useState<Draft>(project ?? EMPTY)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [pick, setPick] = useState<Pick>(null)
  const [fileFeats, setFileFeats] = useState<{ feats: FileFeature[]; target: 'od' | 'constraints' } | null>(null)
  useEffect(() => { setD(project ?? EMPTY); setMsg(null); setPick(null) }, [project])
  const canWrite = project ? st.perm.edit : st.perm.create
  const set = (k: keyof RplProject, v: unknown) => setD((x) => ({ ...x, [k]: v }))
  const num = (k: (typeof NUMS)[number]) => (d[k] == null ? '' : String(d[k]))

  const save = async () => {
    if (!d.name?.trim()) { setMsg({ ok: false, text: 'نام پروژه لازم است.' }); return }
    if ((d.start_date && d.end_date) && d.end_date < d.start_date) { setMsg({ ok: false, text: 'تاریخ پایان پیش از تاریخ شروع است.' }); return }
    // number fields are typed as text (so «35.» can be typed); they become numbers here
    const out: Draft = { ...d }
    for (const k of NUMS) {
      const raw = d[k] as unknown
      const n = raw == null || raw === '' ? null : numOrNull(String(raw))
      if (raw != null && raw !== '' && n == null) { setMsg({ ok: false, text: 'یکی از فیلدهای عددی عدد معتبر نیست.' }); return }
      ;(out as Record<string, unknown>)[k] = n
    }
    const coordBad = (lon: number | null | undefined, lat: number | null | undefined) => lon != null && lat != null && (lon < IRAN_BOX.lonMin || lon > IRAN_BOX.lonMax || lat < IRAN_BOX.latMin || lat > IRAN_BOX.latMax)
    if (coordBad(out.origin_lon, out.origin_lat) || coordBad(out.dest_lon, out.dest_lat)) { setMsg({ ok: false, text: 'مختصات مبدأ یا مقصد خارج از محدودهٔ ایران است (جای طول و عرض را بررسی کنید).' }); return }
    setBusy(true); setMsg(null)
    try {
      const id = await st.saveProject(out)
      onSelect(id)
      setMsg({ ok: true, text: 'ذخیره شد.' })
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }) } finally { setBusy(false) }
  }

  const onMapPick = async (lon: number, lat: number) => {
    if (pick === 'origin') setD((x) => ({ ...x, origin_lon: +lon.toFixed(7), origin_lat: +lat.toFixed(7) }))
    else if (pick === 'dest') setD((x) => ({ ...x, dest_lon: +lon.toFixed(7), dest_lat: +lat.toFixed(7) }))
    else if (pick === 'waypoint' && project) {
      const name = window.prompt('نام نقطهٔ میانی اجباری (اختیاری)') ?? ''
      try { await st.addConstraint({ projectId: project.id, kind: 'waypoint', name, geometry: { type: 'Point', coordinates: [+lon.toFixed(7), +lat.toFixed(7)] }, note: '' }) } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }) }
    }
    setPick(null)
  }

  const readFile = async (file: File, target: 'od' | 'constraints') => {
    try {
      const { features } = await parseRouteFile(file.name, new Uint8Array(await file.arrayBuffer()))
      const usable = features.filter((f) => (target === 'od' ? f.kind === 'point' : f.kind === 'point' || f.kind === 'polygon'))
      if (!usable.length) { setMsg({ ok: false, text: target === 'od' ? 'در این فایل نقطه‌ای پیدا نشد.' : 'در این فایل نقطه یا محدوده‌ای پیدا نشد.' }); return }
      setFileFeats({ feats: usable, target })
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }) }
  }

  const cons = useMemo(() => (project ? st.constraints.filter((c) => c.project_id === project.id && !c.removed_at) : []), [st.constraints, project])
  const nv = (k: (typeof NUMS)[number]) => (d[k] == null || (d[k] as unknown) === '' ? null : numOrNull(String(d[k])))
  const [oLon, oLat, dLon, dLat] = [nv('origin_lon'), nv('origin_lat'), nv('dest_lon'), nv('dest_lat')]
  const mapPoints: MapPoint[] = [
    ...(oLon != null && oLat != null ? [{ id: 'o', label: d.origin_name || 'مبدأ', lon: oLon, lat: oLat, color: '#16a34a' }] : []),
    ...(dLon != null && dLat != null ? [{ id: 'd', label: d.dest_name || 'مقصد', lon: dLon, lat: dLat, color: '#dc2626' }] : []),
  ]
  const mapRoutes = project ? routesOf(st.routes, project.id).map((r) => ({ r, v: latestOf(st.versions, r.id) })).filter((x) => x.v).map(({ r, v }) => ({ id: r.id, label: r.name, color: r.color, coords: v!.geometry.coordinates, turns: [] })) : []

  return (
    <div className="rpl-split">
      <aside className="rpl-card rpl-list">
        <div className="rpl-card-head"><b>پروژه‌ها</b>{st.perm.create && <button type="button" className="rpl-btn" onClick={() => onSelect(null)}><Plus size={14} /> جدید</button>}</div>
        {!st.projects.length && <p className="rpl-hint">هنوز پروژه‌ای ثبت نشده است.</p>}
        {st.projects.map((p) => (
          <button key={p.id} type="button" className={`rpl-item ${project?.id === p.id ? 'is-on' : ''}`} onClick={() => onSelect(p.id)}>
            <b>{p.name}</b><small>{p.code || '—'} · {fa(routesOf(st.routes, p.id).length)} مسیر{p.is_demo ? ' · آزمایشی' : ''}</small>
          </button>
        ))}
      </aside>

      <section className="rpl-stack">
        {!project && !st.perm.create ? <Empty title="پروژه‌ای انتخاب نشده است" text="از فهرست یک پروژه را انتخاب کنید." /> : (
          <form className="rpl-card" onSubmit={(e) => { e.preventDefault(); void save() }}>
            <div className="rpl-card-head">
              <b>{project ? `پروژهٔ ${project.name}` : 'تعریف پروژهٔ مسیریابی جدید'}</b>
              <div className="rpl-row">
                {project && <button type="button" className="rpl-btn" onClick={() => onRoutes(project.id)}><RouteIcon size={14} /> مسیرها</button>}
                {canWrite && <button type="submit" className="rpl-btn is-primary" disabled={busy}><Save size={14} /> ذخیره</button>}
              </div>
            </div>
            {msg && <p className={msg.ok ? 'rpl-ok' : 'rpl-err'} role="status">{msg.text}</p>}
            <fieldset disabled={!canWrite} className="rpl-fieldset">
              <legend>اطلاعات عمومی</legend>
              <div className="rpl-grid">
                <Field label="نام پروژه *"><input className="rpl-input" value={d.name ?? ''} onChange={(e) => set('name', e.target.value)} required /></Field>
                <Field label="کد پروژه"><input className="rpl-input" value={d.code ?? ''} onChange={(e) => set('code', e.target.value)} dir="ltr" /></Field>
                <Field label="کارفرما"><input className="rpl-input" value={d.client ?? ''} onChange={(e) => set('client', e.target.value)} /></Field>
                <Field label="مشاور"><input className="rpl-input" value={d.consultant ?? ''} onChange={(e) => set('consultant', e.target.value)} /></Field>
                <Field label="پیمانکار"><input className="rpl-input" value={d.contractor ?? ''} onChange={(e) => set('contractor', e.target.value)} /></Field>
                <Field label="استان / محدوده"><input className="rpl-input" value={d.province ?? ''} onChange={(e) => set('province', e.target.value)} /></Field>
                <Field label="تاریخ شروع"><ShamsiDate value={d.start_date ?? ''} onChange={(v) => set('start_date', v || null)} clearable /></Field>
                <Field label="تاریخ پایان"><ShamsiDate value={d.end_date ?? ''} onChange={(v) => set('end_date', v || null)} clearable /></Field>
                <Field label="اتصال به پروژهٔ «اطلاعات پایه»" hint="اختیاری؛ در این صورت فقط اعضای همان پروژه آن را می‌بینند">
                  <select className="rpl-input" value={d.master_project_id ?? ''} onChange={(e) => set('master_project_id', e.target.value || null)}>
                    <option value="">— بدون اتصال —</option>
                    {masters.map((m) => <option key={m.id} value={m.id}>{m.officialName || m.shortName}</option>)}
                  </select>
                </Field>
                <Field label="شرح" wide><textarea className="rpl-input" rows={2} value={d.description ?? ''} onChange={(e) => set('description', e.target.value)} /></Field>
                <label className="rpl-check"><input type="checkbox" checked={!!d.is_demo} onChange={(e) => set('is_demo', e.target.checked)} /> دادهٔ آزمایشی (در همه‌جا با برچسب «آزمایشی» نمایش داده می‌شود)</label>
              </div>
            </fieldset>
            <fieldset disabled={!canWrite} className="rpl-fieldset">
              <legend>مشخصات فنی خط</legend>
              <div className="rpl-grid">
                <Field label="قطر (اینچ)"><input className="rpl-input" inputMode="decimal" value={num('diameter_in')} onChange={(e) => set('diameter_in', e.target.value)} dir="ltr" /></Field>
                <Field label="ضخامت دیواره (میلی‌متر)"><input className="rpl-input" inputMode="decimal" value={num('wall_thickness_mm')} onChange={(e) => set('wall_thickness_mm', e.target.value)} dir="ltr" /></Field>
                <Field label="گرید متریال"><input className="rpl-input" value={d.material_grade ?? ''} onChange={(e) => set('material_grade', e.target.value)} placeholder="API 5L X70" dir="ltr" /></Field>
                <Field label="فشار طراحی (bar)"><input className="rpl-input" inputMode="decimal" value={num('design_pressure_bar')} onChange={(e) => set('design_pressure_bar', e.target.value)} dir="ltr" /></Field>
                <Field label="MAOP (bar)"><input className="rpl-input" inputMode="decimal" value={num('maop_bar')} onChange={(e) => set('maop_bar', e.target.value)} dir="ltr" /></Field>
                <Field label="دمای طراحی (°C)"><input className="rpl-input" inputMode="decimal" value={num('design_temp_c')} onChange={(e) => set('design_temp_c', e.target.value)} dir="ltr" /></Field>
                <Field label="سیال"><input className="rpl-input" value={d.fluid ?? ''} onChange={(e) => set('fluid', e.target.value)} /></Field>
                <Field label="پوشش"><input className="rpl-input" value={d.coating ?? ''} onChange={(e) => set('coating', e.target.value)} placeholder="3LPE" /></Field>
                <Field label="استاندارد طراحی"><input className="rpl-input" value={d.design_code ?? ''} onChange={(e) => set('design_code', e.target.value)} dir="ltr" /></Field>
              </div>
            </fieldset>
            <fieldset disabled={!canWrite} className="rpl-fieldset">
              <legend>مبدأ و مقصد (WGS84)</legend>
              <div className="rpl-grid">
                <Field label="نام مبدأ"><input className="rpl-input" value={d.origin_name ?? ''} onChange={(e) => set('origin_name', e.target.value)} /></Field>
                <Field label="عرض جغرافیایی مبدأ"><input className="rpl-input" inputMode="decimal" value={num('origin_lat')} onChange={(e) => set('origin_lat', e.target.value)} dir="ltr" placeholder="35.6892" /></Field>
                <Field label="طول جغرافیایی مبدأ"><input className="rpl-input" inputMode="decimal" value={num('origin_lon')} onChange={(e) => set('origin_lon', e.target.value)} dir="ltr" placeholder="51.3890" /></Field>
                <Field label="نام مقصد"><input className="rpl-input" value={d.dest_name ?? ''} onChange={(e) => set('dest_name', e.target.value)} /></Field>
                <Field label="عرض جغرافیایی مقصد"><input className="rpl-input" inputMode="decimal" value={num('dest_lat')} onChange={(e) => set('dest_lat', e.target.value)} dir="ltr" /></Field>
                <Field label="طول جغرافیایی مقصد"><input className="rpl-input" inputMode="decimal" value={num('dest_lon')} onChange={(e) => set('dest_lon', e.target.value)} dir="ltr" /></Field>
              </div>
              <div className="rpl-row">
                <button type="button" className={`rpl-btn ${pick === 'origin' ? 'is-on' : ''}`} onClick={() => setPick(pick === 'origin' ? null : 'origin')}><MapPin size={14} /> مبدأ روی نقشه</button>
                <button type="button" className={`rpl-btn ${pick === 'dest' ? 'is-on' : ''}`} onClick={() => setPick(pick === 'dest' ? null : 'dest')}><MapPin size={14} /> مقصد روی نقشه</button>
                <label className="rpl-btn"><FileUp size={14} /> از فایل (نقطه)<input type="file" hidden accept=".kml,.kmz,.geojson,.json,.gpx" onChange={(e) => { const f = e.target.files?.[0]; if (f) void readFile(f, 'od'); e.target.value = '' }} /></label>
              </div>
            </fieldset>
            {fileFeats?.target === 'od' && (
              <div className="rpl-pickfile">
                <b>نقطه‌های فایل:</b>
                {fileFeats.feats.map((f, i) => (
                  <span key={i} className="rpl-row">
                    <span>{f.name} <small className="rpl-meta">{f.coords[0][1].toFixed(5)}، {f.coords[0][0].toFixed(5)}</small></span>
                    <button type="button" className="rpl-btn" onClick={() => { setD((x) => ({ ...x, origin_lon: f.coords[0][0], origin_lat: f.coords[0][1], origin_name: x.origin_name || f.name })); setFileFeats(null) }}>مبدأ</button>
                    <button type="button" className="rpl-btn" onClick={() => { setD((x) => ({ ...x, dest_lon: f.coords[0][0], dest_lat: f.coords[0][1], dest_name: x.dest_name || f.name })); setFileFeats(null) }}>مقصد</button>
                  </span>
                ))}
                <button type="button" className="rpl-btn is-ghost" onClick={() => setFileFeats(null)}>بستن</button>
              </div>
            )}
          </form>
        )}

        <RouteMap routes={mapRoutes} points={mapPoints} height={420} fitKey={project?.id ?? 'new'}
          constraints={cons.map((c) => ({ id: c.id, kind: c.kind, name: c.name, geometry: c.geometry }))}
          onPick={pick ? (lon, lat) => void onMapPick(lon, lat) : undefined}
          pickLabel={pick === 'origin' ? 'برای تعیین مبدأ روی نقشه کلیک کنید' : pick === 'dest' ? 'برای تعیین مقصد روی نقشه کلیک کنید' : 'برای افزودن نقطهٔ میانی اجباری روی نقشه کلیک کنید'} />

        {project && (
          <section className="rpl-card">
            <div className="rpl-card-head">
              <b>قیود مسیر</b>
              {st.perm.create && (
                <div className="rpl-row">
                  <button type="button" className={`rpl-btn ${pick === 'waypoint' ? 'is-on' : ''}`} onClick={() => setPick(pick === 'waypoint' ? null : 'waypoint')}><MapPin size={14} /> نقطهٔ اجباری روی نقشه</button>
                  <label className="rpl-btn"><FileUp size={14} /> از فایل<input type="file" hidden accept=".kml,.kmz,.geojson,.json,.gpx" onChange={(e) => { const f = e.target.files?.[0]; if (f) void readFile(f, 'constraints'); e.target.value = '' }} /></label>
                </div>
              )}
            </div>
            <p className="rpl-hint">نقاط میانی اجباری و محدوده‌های ممنوعه در این فاز ثبت و روی نقشه نشان داده می‌شوند؛ «مسیرهای جایگزین» از آن‌ها استفاده می‌کند: نقطهٔ اجباری حتماً پیموده می‌شود و محدودهٔ ممنوعه عبورناپذیر است.</p>
            {fileFeats?.target === 'constraints' && (
              <div className="rpl-pickfile">
                {fileFeats.feats.map((f, i) => (
                  <span key={i} className="rpl-row">
                    <span>{f.name} <small className="rpl-meta">{f.kind === 'point' ? 'نقطه' : `محدوده · ${fa(f.coords.length)} رأس`}</small></span>
                    <button type="button" className="rpl-btn" onClick={() => void st.addConstraint({ projectId: project.id, kind: f.kind === 'point' ? 'waypoint' : 'no_go', name: f.name, note: '',
                      geometry: f.kind === 'point' ? { type: 'Point', coordinates: [f.coords[0][0], f.coords[0][1]] } : { type: 'Polygon', coordinates: [closeRing(f.coords.map((c) => [c[0], c[1]]))] } })
                      .catch((e) => setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }))}>
                      {f.kind === 'point' ? 'افزودن نقطهٔ اجباری' : 'افزودن محدودهٔ ممنوعه'}
                    </button>
                  </span>
                ))}
                <button type="button" className="rpl-btn is-ghost" onClick={() => setFileFeats(null)}>بستن</button>
              </div>
            )}
            {!cons.length ? <p className="rpl-meta">قیدی ثبت نشده است.</p> : (
              <ul className="rpl-cons">
                {cons.map((c) => (
                  <li key={c.id}>
                    {c.kind === 'waypoint' ? <MapPin size={14} color="#a855f7" /> : <Ban size={14} color="#ef4444" />}
                    <span>{c.kind === 'waypoint' ? 'نقطهٔ اجباری' : 'محدودهٔ ممنوعه'}{c.name ? ` · ${c.name}` : ''}</span>
                    {st.perm.edit && <button type="button" className="rpl-x" title="کنار گذاشتن (حذف نمی‌شود؛ در تاریخچه می‌ماند)" onClick={() => void st.removeConstraint(c.id)}><Trash2 size={14} /></button>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </section>
    </div>
  )
}

function numOrNull(v: string): number | null {
  const t = v.replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٫،,]/g, '.').trim()
  if (!t) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}
const closeRing = (r: number[][]) => (r.length && (r[0][0] !== r.at(-1)![0] || r[0][1] !== r.at(-1)![1]) ? [...r, r[0]] : r)
