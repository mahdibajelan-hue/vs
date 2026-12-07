import { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Download, FileUp, Info, Loader2, Mountain, Save, X } from 'lucide-react'
import { useRplStore, KIND_FA, STATUS_FA, type RouteKind, type RouteStatus, type RplProject, type RplVersion } from '../store/useRplStore'
import { RouteMap, type MapRoute } from '../components/RouteMap'
import { ProfileChart } from '../components/ProfileChart'
import {
  cleanCoords, hasRealHeights, joinLines, OPEN_METEO_LABEL, openMeteoHeights, parseRouteFile, profileStats, qcRoute, routeLength, sample,
  toGeoJson, toKml, toKmz, turningPoints, type Coord, type FileFeature, type ProfileStats, type RouteFormat,
} from '../lib/routeCore'
import { download, Empty, Field, jd, profileOf, routesOf, safeName, versionsOf } from './shared'
import { fa } from '../../../lib/faNum'

type Draft = { fileName: string; bytes: Uint8Array; format: RouteFormat; lines: FileFeature[]; chosen: boolean[] }

export function RoutesPage({ project, onPickProject }: { project: RplProject | null; onPickProject: (id: string) => void }) {
  const st = useRplStore()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [shown, setShown] = useState<Set<string>>(new Set())
  const [openVer, setOpenVer] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  if (!project) {
    return (
      <Empty title="یک پروژه انتخاب کنید" text="مسیرها و نسخه‌های آن‌ها زیر هر پروژهٔ مسیریابی ثبت می‌شوند.">
        <div className="rpl-row is-wrap">{st.projects.map((p) => <button key={p.id} type="button" className="rpl-btn" onClick={() => onPickProject(p.id)}>{p.name}</button>)}</div>
      </Empty>
    )
  }
  const routes = routesOf(st.routes, project.id)
  // by default the latest version of every route is on the map; a click on «نمایش» adds or removes any version
  const latestIds = routes.map((r) => versionsOf(st.versions, r.id)[0]?.id).filter(Boolean) as string[]
  const visible = shown.size ? shown : new Set(latestIds)
  const toggle = (id: string) => setShown(() => { const n = new Set(visible); if (n.has(id)) n.delete(id); else n.add(id); return n })

  const mapRoutes: MapRoute[] = routes.flatMap((r) => versionsOf(st.versions, r.id).filter((v) => visible.has(v.id)).map((v) => ({
    id: v.id, label: `${r.name} · نسخهٔ ${fa(v.version)}`, color: r.color, coords: v.geometry.coordinates, turns: v.turn_points, dashed: v.id !== versionsOf(st.versions, r.id)[0]?.id,
  })))
  const preview = draft ? joinLines(draft.lines.filter((_, i) => draft.chosen[i]).map((l) => l.coords)) : []
  if (preview.length >= 2) mapRoutes.push({ id: 'preview', label: 'پیش‌نمایش فایل', color: '#f43f5e', coords: preview, turns: [], dashed: true })
  const cons = st.constraints.filter((c) => c.project_id === project.id && !c.removed_at)
  const odPoints = [
    ...(project.origin_lon != null && project.origin_lat != null ? [{ id: 'o', label: project.origin_name || 'مبدأ', lon: Number(project.origin_lon), lat: Number(project.origin_lat), color: '#16a34a' }] : []),
    ...(project.dest_lon != null && project.dest_lat != null ? [{ id: 'd', label: project.dest_name || 'مقصد', lon: Number(project.dest_lon), lat: Number(project.dest_lat), color: '#dc2626' }] : []),
  ]

  const onFile = async (file: File) => {
    setErr(null)
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const { format, features } = await parseRouteFile(file.name, bytes)
      const lines = features.filter((f) => f.kind === 'line' && f.coords.length >= 2)
      if (!lines.length) { setErr('در این فایل هیچ خطی (مسیر) پیدا نشد؛ فقط نقطه یا محدوده دارد. نقطه‌ها و محدوده‌ها را در «تعریف پروژه ← قیود» وارد کنید.'); return }
      setDraft({ fileName: file.name, bytes, format, lines, chosen: lines.map(() => true) })
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)) }
  }

  return (
    <div className="rpl-split">
      <aside className="rpl-stack">
        <section className="rpl-card">
          <div className="rpl-card-head">
            <b>مسیرهای {project.name}</b>
            {st.perm.create && <label className="rpl-btn is-primary"><FileUp size={14} /> ورود فایل مسیر<input type="file" hidden accept=".kmz,.kml,.geojson,.json,.gpx" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = '' }} /></label>}
          </div>
          <p className="rpl-hint">قالب‌ها: KMZ، KML، GeoJSON و GPX (همه در WGS84). هر ورود یک نسخهٔ تغییرناپذیر می‌سازد و فایل اصلی بدون تغییر نگه داشته می‌شود.</p>
          {err && <p className="rpl-err" role="alert">{err}</p>}
          {!routes.length && !draft && <p className="rpl-meta">هنوز مسیری ثبت نشده است.</p>}
          {routes.map((r) => (
            <div key={r.id} className="rpl-route">
              <RouteHead routeId={r.id} />
              <ul>
                {versionsOf(st.versions, r.id).map((v) => (
                  <li key={v.id} className={openVer === v.id ? 'is-on' : ''}>
                    <button type="button" className="rpl-ver" onClick={() => setOpenVer(openVer === v.id ? null : v.id)}>
                      <b>نسخهٔ {fa(v.version)}</b><span>{fa(v.length_m / 1000, 3)} کیلومتر · {fa(v.point_count)} نقطه · {jd(v.created_at)}</span>
                    </button>
                    <label className="rpl-check is-small"><input type="checkbox" checked={visible.has(v.id)} onChange={() => toggle(v.id)} /> نمایش</label>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
        {draft && <ImportPanel project={project} draft={draft} setDraft={setDraft} coords={preview} onSaved={(v) => { setDraft(null); setOpenVer(v.id); setShown(new Set()) }} />}
      </aside>
      <section className="rpl-stack">
        <RouteMap routes={mapRoutes} points={odPoints} constraints={cons.map((c) => ({ id: c.id, kind: c.kind, name: c.name, geometry: c.geometry }))} height={480} fitKey={`${project.id}-${draft ? 'draft' : 'saved'}-${routes.length}`} />
        {openVer && <VersionPanel key={openVer} version={st.versions.find((v) => v.id === openVer)!} onClose={() => setOpenVer(null)} />}
      </section>
    </div>
  )
}

function RouteHead({ routeId }: { routeId: string }) {
  const st = useRplStore()
  const r = st.routes.find((x) => x.id === routeId)!
  const [msg, setMsg] = useState<string | null>(null)
  const upd = (patch: Partial<{ kind: RouteKind; status: RouteStatus }>) => st.updateRoute(r.id, patch).catch((e) => setMsg(e instanceof Error ? e.message : String(e)))
  return (
    <div className="rpl-route-head">
      <span className="rpl-legend"><i style={{ background: r.color }} /><b>{r.name}</b></span>
      {st.perm.edit ? (
        <span className="rpl-row">
          <select className="rpl-input is-small" value={r.kind} onChange={(e) => void upd({ kind: e.target.value as RouteKind })} aria-label="نوع مسیر">{Object.entries(KIND_FA).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <select className="rpl-input is-small" value={r.status} onChange={(e) => void upd({ status: e.target.value as RouteStatus })} aria-label="وضعیت مسیر">{Object.entries(STATUS_FA).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </span>
      ) : <span className="rpl-meta">{KIND_FA[r.kind]} · {STATUS_FA[r.status]}</span>}
      {msg && <small className="rpl-err">{msg}</small>}
    </div>
  )
}

function ImportPanel({ project, draft, setDraft, coords, onSaved }: { project: RplProject; draft: Draft; setDraft: (d: Draft | null) => void; coords: Coord[]; onSaved: (v: RplVersion) => void }) {
  const st = useRplStore()
  const routes = routesOf(st.routes, project.id)
  const [target, setTarget] = useState<string>('new')
  const [name, setName] = useState(draft.lines.find((_, i) => draft.chosen[i])?.name ?? 'مسیر اولیه')
  const [kind, setKind] = useState<RouteKind>('initial')
  const [turnDeg, setTurnDeg] = useState(10)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const qc = useMemo(() => qcRoute(coords), [coords])
  const clean = useMemo(() => cleanCoords(coords), [coords])
  const turns = useMemo(() => turningPoints(clean, turnDeg), [clean, turnDeg])
  const blocking = qc.some((q) => q.level === 'error')

  const save = async () => {
    setBusy(true); setErr(null)
    try {
      const v = await st.importRoute({ projectId: project.id, routeId: target === 'new' ? undefined : target, name: name.trim() || 'مسیر', kind,
        file: { name: draft.fileName, bytes: draft.bytes, format: draft.format }, coords, qc, turnDeg, placemarks: draft.lines.filter((_, i) => draft.chosen[i]).map((l) => l.name), note })
      onSaved(v)
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }

  return (
    <section className="rpl-card rpl-form">
      <div className="rpl-card-head"><b>ورود {draft.fileName}</b><button type="button" className="rpl-x" onClick={() => setDraft(null)} aria-label="انصراف"><X size={16} /></button></div>
      {draft.lines.length > 1 && (
        <div className="rpl-field is-wide">
          <span>کدام خط‌ها مسیرند؟ (به ترتیب فایل به هم وصل می‌شوند)</span>
          {draft.lines.map((l, i) => (
            <label key={i} className="rpl-check"><input type="checkbox" checked={draft.chosen[i]} onChange={() => setDraft({ ...draft, chosen: draft.chosen.map((c, k) => (k === i ? !c : c)) })} />{l.name} <small className="rpl-meta">{fa(l.coords.length)} نقطه · {fa(routeLength(l.coords) / 1000, 3)} کیلومتر</small></label>
          ))}
        </div>
      )}
      <div className="rpl-facts">
        <span>طول ژئودزیک <b>{fa(routeLength(clean) / 1000, 3)}</b> کیلومتر</span>
        <span>نقاط <b>{fa(clean.length)}</b></span>
        <span>تغییر جهت <b>{fa(turns.length)}</b></span>
        <span>ارتفاع از فایل <b>{hasRealHeights(clean) ? 'دارد' : 'ندارد'}</b></span>
      </div>
      <QcList qc={qc} />
      <div className="rpl-grid">
        <Field label="ثبت به‌عنوان">
          <select className="rpl-input" value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="new">مسیر جدید</option>
            {routes.map((r) => <option key={r.id} value={r.id}>نسخهٔ تازهٔ «{r.name}»</option>)}
          </select>
        </Field>
        {target === 'new' && <Field label="نام مسیر"><input className="rpl-input" value={name} onChange={(e) => setName(e.target.value)} /></Field>}
        {target === 'new' && <Field label="نوع"><select className="rpl-input" value={kind} onChange={(e) => setKind(e.target.value as RouteKind)}>{Object.entries(KIND_FA).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>}
        <Field label={`آستانهٔ تغییر جهت: ${fa(turnDeg)} درجه`}><input type="range" min={1} max={45} value={turnDeg} onChange={(e) => setTurnDeg(Number(e.target.value))} /></Field>
        <Field label="توضیح" wide><input className="rpl-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثلاً: مسیر پیشنهادی مشاور، بازدید میدانی ۱۲ آذر" /></Field>
      </div>
      {err && <p className="rpl-err" role="alert">{err}</p>}
      <div className="rpl-row">
        <button type="button" className="rpl-btn is-primary" disabled={busy || blocking || clean.length < 2} onClick={() => void save()}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} ذخیرهٔ نسخه</button>
        {blocking && <small className="rpl-err">تا خطاهای قرمز رفع نشود ذخیره ممکن نیست.</small>}
      </div>
    </section>
  )
}

function QcList({ qc }: { qc: { level: string; text: string }[] }) {
  if (!qc.length) return <p className="rpl-ok"><CheckCircle2 size={14} /> کنترل کیفیت: ایرادی پیدا نشد.</p>
  return (
    <ul className="rpl-qc">
      {qc.map((q, i) => <li key={i} className={`is-${q.level}`}>{q.level === 'error' ? <AlertTriangle size={14} /> : q.level === 'warn' ? <AlertTriangle size={14} /> : <Info size={14} />}{q.text}</li>)}
    </ul>
  )
}

function VersionPanel({ version: v, onClose }: { version: RplVersion; onClose: () => void }) {
  const st = useRplStore()
  const route = st.routes.find((r) => r.id === v.route_id)!
  const file = st.files.find((f) => f.id === v.source_file_id) ?? null
  const saved = profileOf(st.profiles, v.id)
  const [step, setStep] = useState(100)
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const coords = v.geometry.coordinates
  const base = `${safeName(route.name)}-v${v.version}`

  const buildProfile = async (src: 'file' | 'open-meteo') => {
    setErr(null); setBusy('در حال نمونه‌برداری…')
    try {
      const s = sample(coords, step, 2000)
      let heights: number[]
      if (src === 'file') heights = s.map((p) => p.z as number)
      else heights = await openMeteoHeights(s, undefined, (d, t) => setBusy(`خواندن ارتفاع… ${fa(d)} از ${fa(t)}`))
      const points = s.map((p, i) => [Math.round(p.d * 100) / 100, Math.round(heights[i] * 10) / 10, +p.lon.toFixed(6), +p.lat.toFixed(6)] as [number, number, number, number])
      const stats = profileStats(points, 10)
      await st.saveProfile({ version_id: v.id, source: src, source_label: src === 'file' ? `ارتفاع نقاط فایل ${file?.file_name ?? ''}`.trim() : OPEN_METEO_LABEL, resolution_m: src === 'file' ? null : 90, step_m: Math.max(step, (s.at(-1)?.d ?? 0) / 1999), points, stats: stats as unknown as Record<string, unknown> })
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(null) }
  }
  const exportXlsx = async () => {
    const XLSX = await import('xlsx')
    const wb = XLSX.utils.book_new()
    const rows: (string | number)[][] = [['نقطه', 'کیلومتر', 'عرض جغرافیایی', 'طول جغرافیایی', 'زاویهٔ تغییر جهت (درجه)', 'جهت']]
    rows.push(['شروع', 0, coords[0][1], coords[0][0], '', ''])
    v.turn_points.forEach((t, k) => rows.push([`IP-${k + 1}`, +t.km.toFixed(3), t.lat, t.lon, Math.abs(t.angle), t.angle < 0 ? 'چپ' : 'راست']))
    rows.push(['پایان', +(v.length_m / 1000).toFixed(3), coords.at(-1)![1], coords.at(-1)![0], '', ''])
    const ws = XLSX.utils.aoa_to_sheet(rows)
    ws['!cols'] = [{ wch: 10 }, { wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 20 }, { wch: 8 }]
    XLSX.utils.book_append_sheet(wb, ws, 'نقاط شکست')
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['مسیر', route.name], ['نسخه', v.version], ['طول ژئودزیک (متر)', v.length_m], ['تعداد نقاط', v.point_count], ['سیستم مختصات', 'WGS84 (EPSG:4326)'], ['آستانهٔ تغییر جهت (درجه)', String(v.params.turn_threshold_deg ?? '')], ['فایل منبع', file?.file_name ?? ''], ['SHA-256', file?.sha256 ?? '']]), 'مشخصات')
    download(`${base}-IP.xlsx`, XLSX.write(wb, { type: 'array', bookType: 'xlsx' }), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  }
  const props = { route: route.name, version: v.version, length_m: v.length_m, crs: 'EPSG:4326' }

  return (
    <section className="rpl-card">
      <div className="rpl-card-head"><b><span className="rpl-legend"><i style={{ background: route.color }} />{route.name} · نسخهٔ {fa(v.version)}</span></b><button type="button" className="rpl-x" onClick={onClose} aria-label="بستن"><X size={16} /></button></div>
      <div className="rpl-facts">
        <span>طول ژئودزیک (WGS84) <b>{fa(v.length_m / 1000, 3)}</b> کیلومتر</span>
        <span>نقاط <b>{fa(v.point_count)}</b></span>
        <span>تغییر جهت ≥ {fa(Number(v.params.turn_threshold_deg ?? 10))}° <b>{fa(v.turn_points.length)}</b></span>
        <span>ثبت {jd(v.created_at)}</span>
      </div>
      {v.note && <p className="rpl-hint">{v.note}</p>}
      {file && (
        <p className="rpl-meta">
          فایل منبع: {file.file_name} ({fa(file.size_bytes / 1024, 1)} کیلوبایت) · SHA-256 <code dir="ltr">{file.sha256.slice(0, 16)}…</code>{' '}
          <button type="button" className="rpl-link" onClick={() => void st.fileUrl(file).then((u) => window.open(u, '_blank', 'noopener'))}>دریافت فایل اصلی</button>
        </p>
      )}
      <QcList qc={v.qc} />
      <div className="rpl-row is-wrap">
        <button type="button" className="rpl-btn" disabled={!st.perm.export} onClick={() => download(`${base}.geojson`, toGeoJson(route.name, coords, props, v.turn_points), 'application/geo+json')}><Download size={14} /> GeoJSON</button>
        <button type="button" className="rpl-btn" disabled={!st.perm.export} onClick={() => download(`${base}.kml`, toKml(route.name, coords, v.turn_points, route.color), 'application/vnd.google-earth.kml+xml')}><Download size={14} /> KML</button>
        <button type="button" className="rpl-btn" disabled={!st.perm.export} onClick={() => void toKmz(route.name, coords, v.turn_points, route.color).then((b) => download(`${base}.kmz`, b as BlobPart, 'application/vnd.google-earth.kmz'))}><Download size={14} /> KMZ</button>
        <button type="button" className="rpl-btn" disabled={!st.perm.export} onClick={() => void exportXlsx()}><Download size={14} /> نقاط شکست (اکسل)</button>
      </div>
      {!!v.turn_points.length && (
        <details className="rpl-details">
          <summary>جدول نقاط تغییر جهت ({fa(v.turn_points.length)})</summary>
          <div className="rpl-table-wrap"><table className="rpl-table">
            <thead><tr><th>نقطه</th><th>کیلومتر</th><th>عرض</th><th>طول</th><th>زاویه</th></tr></thead>
            <tbody>{v.turn_points.map((t, k) => <tr key={k}><td>IP-{fa(k + 1)}</td><td className="rpl-num">{fa(t.km, 3)}</td><td dir="ltr">{t.lat.toFixed(6)}</td><td dir="ltr">{t.lon.toFixed(6)}</td><td className="rpl-num">{fa(Math.abs(t.angle), 1)}° {t.angle < 0 ? 'چپ' : 'راست'}</td></tr>)}</tbody>
          </table></div>
        </details>
      )}
      <div className="rpl-card-head"><b><Mountain size={15} /> پروفیل طولی ارتفاع</b></div>
      {saved ? <ProfileView profile={saved} color={route.color} /> : <p className="rpl-meta">هنوز پروفیلی برای این نسخه ساخته نشده است.</p>}
      {st.perm.create && (
        <div className="rpl-row is-wrap">
          <label className="rpl-check">گام نمونه‌برداری
            <select className="rpl-input is-small" value={step} onChange={(e) => setStep(Number(e.target.value))}>{[50, 100, 250, 500].map((s) => <option key={s} value={s}>{fa(s)} متر</option>)}</select>
          </label>
          {hasRealHeights(coords) && <button type="button" className="rpl-btn" disabled={!!busy} onClick={() => void buildProfile('file')}>{saved ? 'ساخت دوباره' : 'ساخت'} از ارتفاع فایل</button>}
          <button type="button" className="rpl-btn" disabled={!!busy} onClick={() => void buildProfile('open-meteo')}>{saved ? 'ساخت دوباره' : 'ساخت'} از مدل ارتفاعی Copernicus ۹۰ متری</button>
          {busy && <span className="rpl-hint"><Loader2 size={14} className="animate-spin" /> {busy}</span>}
        </div>
      )}
      {err && <p className="rpl-err" role="alert">{err}</p>}
    </section>
  )
}

function ProfileView({ profile, color }: { profile: { points: [number, number, number, number][]; stats: Record<string, unknown>; source_label: string; resolution_m: number | null; step_m: number; created_at: string }; color: string }) {
  const s = profile.stats as unknown as ProfileStats
  return (
    <>
      <ProfileChart points={profile.points} stats={s} color={color} />
      <div className="rpl-facts">
        <span>کمینه <b>{fa(s.minM, 1)}</b> متر (کیلومتر {fa(s.minAtKm, 2)})</span>
        <span>بیشینه <b>{fa(s.maxM, 1)}</b> متر (کیلومتر {fa(s.maxAtKm, 2)})</span>
        <span>بیشترین شیب طولی <b>{fa(Math.abs(s.maxGradePct), 1)}٪</b> {s.maxGradePct >= 0 ? 'سربالایی' : 'سرپایینی'} (کیلومتر {fa(s.maxGradeAtKm, 2)})</span>
        <span>بازه‌های شیب ≥ {fa(s.thresholdPct)}٪ <b>{fa(s.steep.length)}</b></span>
      </div>
      {!!s.steep.length && <p className="rpl-meta">بازه‌های شیب‌دار: {s.steep.slice(0, 12).map((x) => `${fa(x.fromKm, 2)}–${fa(x.toKm, 2)} (${fa(x.maxPct, 1)}٪)`).join('، ')}{s.steep.length > 12 ? ' …' : ''}</p>}
      <p className="rpl-meta">منبع: {profile.source_label}{profile.resolution_m ? ` · دقت ${fa(profile.resolution_m)} متر` : ''} · گام {fa(profile.step_m, 0)} متر · {jd(profile.created_at)}. شیب‌ها بین نمونه‌های متوالی حساب شده‌اند و برای طراحی نهایی باید با نقشه‌برداری تأیید شوند.</p>
    </>
  )
}
