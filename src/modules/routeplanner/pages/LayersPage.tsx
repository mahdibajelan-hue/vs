import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, CircleDashed, FileUp, Loader2, MapPinned, Mountain, Save, ShieldAlert, Trash2, X } from 'lucide-react'
import { useRplStore, type RplProject } from '../store/useRplStore'
import { CATEGORIES, CATEGORY, GROUP_FA, bboxOf, parseLayerFile, type LayerCategory, type LayerFeature, type LayerGroup } from '../lib/layers'
import { readDemInfo, serverDemMeta } from '../lib/dem'
import { RouteMap, type MapOverlay, type MapRoute } from '../components/RouteMap'
import { fa } from '../../../lib/faNum'
import { Empty, Field, jd, latestOf, routesOf } from './shared'

type Draft = { fileName: string; bytes: Uint8Array; format: 'geojson' | 'kml' | 'kmz' | 'gpx' | 'shp'; crs: string; features: LayerFeature[] }
const REL_FA = { high: 'زیاد', medium: 'متوسط', low: 'کم' } as const

/**
 * «لایه‌های اطلاعات مکانی»: the project's layers with where their data came from, the elevation models, and what is
 * still missing. Analyses use only what is listed here; a topic without a layer is reported as not analysed.
 */
export function LayersPage({ project }: { project: RplProject | null }) {
  const st = useRplStore()
  const [meta, setMeta] = useState<{ built?: string } | null | undefined>(undefined)
  const [dem, setDem] = useState<{ built?: string } | null | undefined>(undefined)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    fetch(new URL('/tiles/meta.json', window.location.origin).href, { cache: 'no-cache' }).then(async (r) => setMeta(r.ok && /json/.test(r.headers.get('content-type') ?? '') ? await r.json() : null)).catch(() => setMeta(null))
    serverDemMeta().then(setDem)
  }, [])
  useEffect(() => { if (project) void st.loadFeatures(project.id) /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [project?.id])

  const layers = useMemo(() => st.layers.filter((l) => project && l.project_id === project.id && !l.removed_at), [st.layers, project])
  const feats = project ? st.features[project.id] ?? [] : []
  const overlays: MapOverlay[] = useMemo(() => {
    const active = new Map(layers.map((l) => [l.id, l]))
    return feats.filter((f) => active.has(f.layer_id)).slice(0, 8000).map((f) => {
      const l = active.get(f.layer_id)!
      return { id: f.id, label: `${CATEGORY[l.category].fa} · ${l.name}${f.name ? ` · ${f.name}` : ''}`, color: CATEGORY[l.category].color, geometry: f.geometry }
    })
  }, [feats, layers])

  if (!project) return <Empty title="یک پروژه انتخاب کنید" text="لایه‌های مکانی (رودخانه، گسل، کاربری اراضی، جاده و …) برای هر پروژهٔ مسیریابی جداگانه ثبت می‌شوند." />
  const routes: MapRoute[] = routesOf(st.routes, project.id).map((r) => ({ r, v: latestOf(st.versions, r.id) })).filter((x) => x.v).map(({ r, v }) => ({ id: v!.id, label: r.name, color: r.color, coords: v!.geometry.coordinates, turns: [] }))
  const dems = st.dems.filter((d) => d.project_id === project.id && !d.removed_at)
  const byGroup = (g: LayerGroup) => CATEGORIES.filter((c) => CATEGORY[c].group === g)
  const missing = CATEGORIES.filter((c) => c !== 'other' && c !== 'catchment' && !layers.some((l) => l.category === c))

  const onFile = async (file: File) => {
    setErr(null)
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const r = await parseLayerFile(file.name, bytes)
      setDraft({ fileName: file.name, bytes, format: r.format, crs: r.crs, features: r.features })
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)) }
  }

  return (
    <div className="rpl-split">
      <aside className="rpl-stack">
        <section className="rpl-card">
          <div className="rpl-card-head">
            <b><MapPinned size={15} /> لایه‌های {project.name}</b>
            {st.perm.create && <label className="rpl-btn is-primary"><FileUp size={14} /> افزودن لایه<input type="file" hidden accept=".geojson,.json,.kml,.kmz,.gpx,.zip" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = '' }} /></label>}
          </div>
          <p className="rpl-hint">قالب‌ها: GeoJSON، KML، KMZ، GPX و شیپ‌فایل فشرده (ZIP با ‎.shp/.dbf/.prj؛ WGS84 یا UTM شمالی). برای هر لایه منبع، تاریخ، دقت و اعتبار ثبت می‌شود.</p>
          {err && <p className="rpl-err" role="alert">{err}</p>}
          {draft && <LayerForm project={project} draft={draft} onClose={() => setDraft(null)} />}
          {(['hydro', 'geo', 'landuse', 'infra', 'other'] as LayerGroup[]).map((g) => {
            const ls = layers.filter((l) => byGroup(g).includes(l.category))
            if (!ls.length) return null
            return (
              <div key={g} className="rpl-route">
                <b className="rpl-meta">{GROUP_FA[g]}</b>
                <ul>
                  {ls.map((l) => (
                    <li key={l.id}>
                      <span className="rpl-legend"><i style={{ background: CATEGORY[l.category].color }} /></span>
                      <span className="rpl-ver" style={{ cursor: 'default' }}>
                        <b>{l.name} {l.legal_hard && <span className="rpl-tag"><ShieldAlert size={10} /> قید قطعی</span>}</b>
                        <span>{CATEGORY[l.category].fa} · {fa(l.feature_count)} عارضه · {l.source_org || 'منبع ثبت نشده'}{l.source_date ? ` · ${jd(l.source_date)}` : ''}{l.accuracy_m ? ` · دقت ${fa(l.accuracy_m)} m` : ''} · اعتبار {REL_FA[l.reliability]} · {l.crs}</span>
                      </span>
                      {st.perm.edit && <button type="button" className="rpl-x" title="کنار گذاشتن لایه (حذف نمی‌شود؛ از تحلیل‌های بعدی کنار می‌رود)" onClick={() => { if (confirm(`لایهٔ «${l.name}» از تحلیل‌های بعدی کنار گذاشته شود؟`)) void st.removeLayer(l.id) }}><Trash2 size={14} /></button>}
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
          {!layers.length && !draft && <p className="rpl-meta">هنوز لایه‌ای بارگذاری نشده است؛ تحلیل‌ها فقط توپوگرافی را پوشش می‌دهند.</p>}
        </section>

        <DemCard project={project} />

        <section className="rpl-card">
          <div className="rpl-card-head"><b>وضعیت داده‌ها</b></div>
          <ul className="rpl-layers">
            <li className={meta ? 'is-ok' : ''}>{meta ? <CheckCircle2 size={15} /> : <CircleDashed size={15} />}<span><b>نقشهٔ پایهٔ ایران</b><small>{meta ? `OpenStreetMap روی سرور فرین · ساخت ${meta.built ?? '—'}` : meta === undefined ? 'در حال بررسی…' : 'نصب نشده (deploy/server/basemap-iran.sh)'}</small></span></li>
            <li className={dem || dems.length ? 'is-ok' : ''}>{dem || dems.length ? <CheckCircle2 size={15} /> : <CircleDashed size={15} />}<span><b>مدل رقومی ارتفاع</b><small>{dems.length ? `${fa(dems.length)} مدل بارگذاری‌شدهٔ پروژه` : ''}{dems.length && dem ? ' · ' : ''}{dem ? `Copernicus GLO-90 روی سرور · ساخت ${dem.built ?? '—'}` : dem === undefined ? '' : dems.length ? '' : 'Open-Meteo (Copernicus GLO-90) از اینترنت؛ برای میزبانی روی سرور: deploy/server/dem-iran.sh'}</small></span></li>
          </ul>
          {missing.length > 0 && <p className="rpl-meta">لایه‌های بارگذاری‌نشده (تحلیل آن‌ها «انجام نشد» اعلام می‌شود): {missing.map((c) => CATEGORY[c].fa).join('، ')}</p>}
        </section>
      </aside>
      <section className="rpl-stack">
        <RouteMap routes={routes} overlays={overlays} height={560} fitKey={`layers-${project.id}-${layers.length}`} />
        {feats.length > 8000 && <p className="rpl-meta">برای روانی نقشه، ۸٬۰۰۰ عارضهٔ اول نمایش داده شد؛ تحلیل‌ها همهٔ عوارض را روی سرور بررسی می‌کنند.</p>}
      </section>
    </div>
  )
}

function LayerForm({ project, draft, onClose }: { project: RplProject; draft: Draft; onClose: () => void }) {
  const st = useRplStore()
  const kinds = new Set(draft.features.map((f) => f.geometry.type.replace('Multi', '')))
  const guess: LayerCategory = /river|رود/i.test(draft.fileName) ? 'river' : /fault|گسل/i.test(draft.fileName) ? 'fault' : /road|جاده|راه/i.test(draft.fileName) ? 'road' : kinds.has('Polygon') ? 'flood' : 'other'
  const [category, setCategory] = useState<LayerCategory>(guess)
  const [name, setName] = useState(draft.fileName.replace(/\.[^.]+$/, ''))
  const [org, setOrg] = useState('')
  const [date, setDate] = useState('')
  const [acc, setAcc] = useState('')
  const [rel, setRel] = useState<'high' | 'medium' | 'low'>('medium')
  const [hard, setHard] = useState(!!CATEGORY[guess].hard)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const box = bboxOf(draft.features)
  const save = async () => {
    setErr(null); setBusy('در حال بارگذاری…')
    try {
      await st.addLayer({ projectId: project.id, category, name: name.trim() || CATEGORY[category].fa, sourceOrg: org.trim(), sourceDate: date || null, accuracyM: Number(acc) > 0 ? Number(acc) : null, reliability: rel, legalHard: hard, note, crs: draft.crs,
        file: { name: draft.fileName, bytes: draft.bytes, format: draft.format }, features: draft.features, onProgress: (d, t) => setBusy(`ثبت عوارض… ${fa(d)} از ${fa(t)}`) })
      await st.loadFeatures(project.id, true)
      onClose()
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(null) }
  }
  return (
    <div className="rpl-card rpl-form">
      <div className="rpl-card-head"><b>لایهٔ تازه: {draft.fileName}</b><button type="button" className="rpl-x" onClick={onClose} aria-label="انصراف"><X size={16} /></button></div>
      <div className="rpl-facts">
        <span>عوارض <b>{fa(draft.features.length)}</b></span>
        <span>هندسه <b>{[...kinds].map((k) => (k === 'Polygon' ? 'محدوده' : k === 'LineString' ? 'خط' : 'نقطه')).join('، ')}</b></span>
        <span>مختصات فایل <b>{draft.crs}</b> → WGS84</span>
        {box && <span dir="ltr">{box.map((x) => x.toFixed(3)).join(', ')}</span>}
      </div>
      <div className="rpl-grid">
        <Field label="نوع لایه">
          <select className="rpl-input" value={category} onChange={(e) => { const c = e.target.value as LayerCategory; setCategory(c); setHard(!!CATEGORY[c].hard) }}>
            {(['hydro', 'geo', 'landuse', 'infra', 'other'] as LayerGroup[]).map((g) => <optgroup key={g} label={GROUP_FA[g]}>{CATEGORIES.filter((c) => CATEGORY[c].group === g).map((c) => <option key={c} value={c}>{CATEGORY[c].fa}</option>)}</optgroup>)}
          </select>
        </Field>
        <Field label="نام لایه"><input className="rpl-input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="منبع داده (سازمان)" hint="مثلاً سازمان زمین‌شناسی، آب منطقه‌ای، OSM"><input className="rpl-input" value={org} onChange={(e) => setOrg(e.target.value)} /></Field>
        <Field label="تاریخ به‌روزرسانی داده"><input type="date" className="rpl-input" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="دقت مکانی (متر)"><input className="rpl-input" inputMode="decimal" value={acc} onChange={(e) => setAcc(e.target.value)} placeholder="مثلاً 25" /></Field>
        <Field label="اعتبار اطلاعات"><select className="rpl-input" value={rel} onChange={(e) => setRel(e.target.value as 'high' | 'medium' | 'low')}><option value="high">زیاد</option><option value="medium">متوسط</option><option value="low">کم</option></select></Field>
        <label className="rpl-check rpl-field is-wide"><input type="checkbox" checked={hard} onChange={(e) => setHard(e.target.checked)} /> قید قطعی قانونی/فنی (عبور ممنوع؛ با امتیاز جبران نمی‌شود)</label>
        <Field label="توضیح" wide><input className="rpl-input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
      {err && <p className="rpl-err" role="alert">{err}</p>}
      <div className="rpl-row">
        <button type="button" className="rpl-btn is-primary" disabled={!!busy} onClick={() => void save()}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} ثبت لایه</button>
        {busy && <span className="rpl-hint">{busy}</span>}
      </div>
    </div>
  )
}

function DemCard({ project }: { project: RplProject }) {
  const st = useRplStore()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const dems = st.dems.filter((d) => d.project_id === project.id && !d.removed_at)
  const onFile = async (file: File) => {
    setErr(null); setBusy(true)
    try {
      const buf = await file.arrayBuffer()
      const info = await readDemInfo(buf)
      await st.addDem({ projectId: project.id, label: file.name, file: { name: file.name, bytes: new Uint8Array(buf) }, info })
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  return (
    <section className="rpl-card">
      <div className="rpl-card-head">
        <b><Mountain size={15} /> مدل رقومی ارتفاع پروژه</b>
        {st.perm.create && <label className="rpl-btn">{busy ? <Loader2 size={14} className="animate-spin" /> : <FileUp size={14} />} GeoTIFF<input type="file" hidden accept=".tif,.tiff" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = '' }} /></label>}
      </div>
      <p className="rpl-hint">یک باند ارتفاع، در WGS84 یا UTM شمالی، حداکثر ۶۰ میلیون پیکسل. اگر محدودهٔ تحلیل را بپوشاند، بر منابع دیگر مقدم است.</p>
      {err && <p className="rpl-err" role="alert">{err}</p>}
      {dems.length ? (
        <ul className="rpl-cons">
          {dems.map((d) => (
            <li key={d.id}><Mountain size={14} /><span>{d.label} <small className="rpl-meta">{d.crs} · {fa(d.width)}×{fa(d.height)} پیکسل · {d.resolution_m ? `${fa(d.resolution_m)} m` : ''} · {jd(d.created_at)}</small></span>
              {st.perm.edit && <button type="button" className="rpl-x" onClick={() => void st.removeDem(d.id)} aria-label="کنار گذاشتن"><Trash2 size={14} /></button>}</li>
          ))}
        </ul>
      ) : <p className="rpl-meta">مدلی بارگذاری نشده است.</p>}
    </section>
  )
}
