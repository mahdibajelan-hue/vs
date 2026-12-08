import { useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, Play, Save, Waypoints } from 'lucide-react'
import { useRplStore, type RplProject } from '../store/useRplStore'
import { CATEGORY, type LayerCategory } from '../lib/layers'
import { cellCenter, DEFAULT_PROFILES, gridFor, PROFILE_COLOR, PROFILE_FA, type CostProfile, type GridSpec, type LcpResult, type ProfileKey, type SurfaceFeature } from '../lib/lcp'
import type { LcpJob, LcpReply } from '../lib/lcp.worker'
import { routeLength, type Coord } from '../lib/routeCore'
import { RouteMap, type MapRoute } from '../components/RouteMap'
import { fa } from '../../../lib/faNum'
import { Empty, Field, latestOf, routesOf } from './shared'
import { heightSourceFor, settingsOf } from './facts'

const KEYS: ProfileKey[] = ['economic', 'low_risk', 'balanced']
const ZONE_KEYS: LayerCategory[] = ['residential', 'agricultural', 'protected', 'forest', 'landslide', 'unstable_soil', 'flood', 'rocky']
const CROSS_KEYS: LayerCategory[] = ['river', 'stream', 'road', 'railway', 'pipeline', 'fault', 'powerline']
// heights of a grid are fetched once per grid (re-running with other weights does not ask again)
const zCache = new Map<string, { z: Float32Array; label: string; missing: number }>()

type Outcome = { results: (LcpResult | { key: ProfileKey; error: string })[]; initialCost: Partial<Record<ProfileKey, number | null>>; ms: number; g: GridSpec; heightLabel: string; missing: number; stops: [number, number][] }

/** «تولید مسیرهای جایگزین»: least-cost paths over a cost surface for three objectives */
export function AlternativesPage({ project }: { project: RplProject | null }) {
  const st = useRplStore()
  const [profiles, setProfiles] = useState<Record<ProfileKey, CostProfile>>(DEFAULT_PROFILES)
  const [gridMax, setGridMax] = useState(120)
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [out, setOut] = useState<Outcome | null>(null)
  const [saved, setSaved] = useState(false)
  const worker = useRef<Worker | null>(null)
  useEffect(() => () => worker.current?.terminate(), [])
  useEffect(() => {
    if (!project) return
    const s = settingsOf(st.settings, project.id)
    setProfiles(s.profiles); setGridMax(s.gridMax)
    void st.loadFeatures(project.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id])

  const initial = useMemo(() => {
    if (!project) return null
    const r = routesOf(st.routes, project.id).find((x) => x.kind === 'initial') ?? routesOf(st.routes, project.id)[0]
    const v = r ? latestOf(st.versions, r.id) : null
    return r && v ? { route: r, version: v } : null
  }, [project, st.routes, st.versions])

  if (!project) return <Empty title="یک پروژه انتخاب کنید" />
  const origin: [number, number] | null = project.origin_lon != null && project.origin_lat != null ? [Number(project.origin_lon), Number(project.origin_lat)] : initial ? [initial.version.geometry.coordinates[0][0], initial.version.geometry.coordinates[0][1]] : null
  const dest: [number, number] | null = project.dest_lon != null && project.dest_lat != null ? [Number(project.dest_lon), Number(project.dest_lat)] : initial ? [initial.version.geometry.coordinates.at(-1)![0], initial.version.geometry.coordinates.at(-1)![1]] : null
  const cons = st.constraints.filter((c) => c.project_id === project.id && !c.removed_at)
  const waypoints = cons.filter((c) => c.kind === 'waypoint').map((c) => (c.geometry.coordinates as number[]).slice(0, 2) as [number, number])
  // waypoints in order along origin → destination
  const stops: [number, number][] | null = origin && dest ? [origin, ...waypoints.sort((a, b) => proj(a, origin, dest) - proj(b, origin, dest)), dest] : null
  const noGo = cons.filter((c) => c.kind === 'no_go').map((c) => (c.geometry.type === 'Polygon' ? [c.geometry.coordinates as number[][][]] : (c.geometry.coordinates as number[][][][]))).flat()

  const run = async () => {
    if (!stops) return
    setErr(null); setOut(null); setSaved(false)
    try {
      const pts: [number, number][] = [...stops, ...(initial ? initial.version.geometry.coordinates.map((c) => [c[0], c[1]] as [number, number]) : [])]
      const g = gridFor(pts, gridMax)
      const key = `${project.id}:${g.lon0.toFixed(5)}:${g.lat0.toFixed(5)}:${g.nx}:${g.ny}`
      let zc = zCache.get(key)
      if (!zc) {
        setBusy('انتخاب منبع ارتفاع…')
        const src = await heightSourceFor(project.id, [g.lon0, g.lat0, g.lon0 + g.nx * g.dLon, g.lat0 + g.ny * g.dLat])
        const centers: { lon: number; lat: number }[] = []
        for (let y = 0; y < g.ny; y++) for (let x = 0; x < g.nx; x++) { const [lon, lat] = cellCenter(g, x, y); centers.push({ lon, lat }) }
        const h = await src.heights(centers, (d, t) => setBusy(`خواندن ارتفاع شبکه (${src.label})… ${fa(d)} از ${fa(t)}`))
        zc = { z: Float32Array.from(h), label: src.label, missing: h.filter((x) => !Number.isFinite(x)).length }
        zCache.set(key, zc)
      }
      const feats = await st.loadFeatures(project.id)
      const active = new Map(st.layers.filter((l) => l.project_id === project.id && !l.removed_at).map((l) => [l.id, l]))
      const features: SurfaceFeature[] = feats.filter((f) => active.has(f.layer_id)).map((f) => ({ category: active.get(f.layer_id)!.category, hard: active.get(f.layer_id)!.legal_hard, geometry: f.geometry }))
      setBusy('حل مسئلهٔ کم‌هزینه‌ترین مسیر (در پس‌زمینه)…')
      worker.current?.terminate()
      const w = new Worker(new URL('../lib/lcp.worker.ts', import.meta.url), { type: 'module' })
      worker.current = w
      const job: LcpJob = { g, z: zc.z, features, noGo, profiles, stops, initial: initial ? initial.version.geometry.coordinates.map((c) => [c[0], c[1]] as [number, number]) : null }
      const res = await new Promise<Extract<LcpReply, { type: 'done' }>>((resolve, reject) => {
        w.onmessage = (e: MessageEvent<LcpReply>) => { const m = e.data; if (m.type === 'progress') setBusy(m.text); else if (m.type === 'done') resolve(m); else reject(new Error(m.text)) }
        w.onerror = (e) => reject(new Error(e.message || 'پردازش پس‌زمینه متوقف شد.'))
        w.postMessage(job)
      })
      w.terminate(); worker.current = null
      setOut({ results: res.results, initialCost: res.initialCost, ms: res.ms, g, heightLabel: zc.label, missing: zc.missing, stops })
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(null) }
  }

  const save = async () => {
    if (!out) return
    setBusy('ثبت مسیرها…'); setErr(null)
    try {
      const made: Record<string, string> = {}
      const params = { method: 'A* روی شبکهٔ هزینه (۸ همسایه، خطوط ۴-همبند، صاف‌سازی با کنترل هزینه)', grid: out.g, cellKm: out.g.dLat * 110.574, heightSource: out.heightLabel, profiles, stops: out.stops, noGoCount: noGo.length }
      for (const r of out.results) {
        if ('error' in r) continue
        const v = await st.addGeneratedRoute({ projectId: project.id, name: `مسیر ${PROFILE_FA[r.key]} (تولید خودکار)`, kind: r.key, color: PROFILE_COLOR[r.key], coords: r.coords as Coord[], note: `تولید خودکار — ${PROFILE_FA[r.key]}؛ پیشنهاد مقدماتی، نیازمند بررسی مشاور و مطالعات میدانی`, params: { ...params, profile: r.key, surfaceCost: r.cost } })
        made[r.key] = v.id
      }
      await st.saveAnalysis({ projectId: project.id, versionId: null, kind: 'alternatives', params: params as unknown as Record<string, unknown>, result: { versions: made, initialCost: out.initialCost, costs: Object.fromEntries(out.results.map((r) => [r.key, 'error' in r ? r.error : r.cost])), ms: out.ms } })
      if (st.perm.edit) await st.saveSettings(project.id, { ...settingsOf(st.settings, project.id), profiles, gridMax })
      setSaved(true)
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(null) }
  }

  const mapRoutes: MapRoute[] = [
    ...(initial ? [{ id: 'init', label: `${initial.route.name} (اولیه)`, color: PROFILE_COLOR.initial, coords: initial.version.geometry.coordinates, turns: [] }] : []),
    ...(out?.results.filter((r): r is LcpResult => !('error' in r)).map((r) => ({ id: r.key, label: `مسیر ${PROFILE_FA[r.key]}`, color: PROFILE_COLOR[r.key], coords: r.coords as Coord[], turns: [] })) ?? []),
  ]
  const setW = (k: ProfileKey, f: (p: CostProfile) => CostProfile) => setProfiles((ps) => ({ ...ps, [k]: f(ps[k]) }))

  return (
    <div className="rpl-split">
      <aside className="rpl-stack">
        <section className="rpl-card">
          <div className="rpl-card-head"><b><Waypoints size={15} /> تولید مسیرهای جایگزین</b></div>
          <p className="rpl-hint">سه مسیر با کم‌هزینه‌ترین مسیر (A*) روی سطح هزینه: اقتصادی، کم‌ریسک و متوازن. سطح هزینه از شیب (مدل ارتفاعی)، پهنه‌ها و تقاطع با لایه‌های پروژه، فاصله تا جاده و قیود ساخته می‌شود؛ محدوده‌های ممنوعه و لایه‌های «قید قطعی» عبورناپذیرند.</p>
          <div className="rpl-facts">
            <span>مبدأ <b>{origin ? `${origin[1].toFixed(4)}، ${origin[0].toFixed(4)}` : '—'}</b></span>
            <span>مقصد <b>{dest ? `${dest[1].toFixed(4)}، ${dest[0].toFixed(4)}` : '—'}</b></span>
            <span>نقاط اجباری <b>{fa(waypoints.length)}</b></span>
            <span>محدودهٔ ممنوعه <b>{fa(noGo.length)}</b></span>
            <span>لایه‌ها <b>{fa(st.layers.filter((l) => l.project_id === project.id && !l.removed_at).length)}</b></span>
          </div>
          {!stops && <p className="rpl-err">مبدأ و مقصد مشخص نیست: آن‌ها را در «تعریف پروژه» وارد کنید یا یک مسیر اولیه ثبت کنید.</p>}
          <Field label="ریزی شبکه (بیشترین تعداد خانه در طول بزرگ‌تر)" hint="شبکهٔ ریزتر دقیق‌تر ولی کندتر است؛ ارتفاع هر خانه یک بار خوانده می‌شود.">
            <select className="rpl-input" value={gridMax} onChange={(e) => setGridMax(Number(e.target.value))}>{[80, 120, 160, 200].map((n) => <option key={n} value={n}>{fa(n)} خانه</option>)}</select>
          </Field>
          {st.perm.create && <button type="button" className="rpl-btn is-primary" disabled={!stops || !!busy} onClick={() => void run()}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />} تولید سه مسیر</button>}
          {busy && <p className="rpl-hint"><Loader2 size={14} className="animate-spin" /> {busy}</p>}
          {err && <p className="rpl-err" role="alert">{err}</p>}
        </section>

        <details className="rpl-card rpl-details">
          <summary>وزن‌های سطح هزینه</summary>
          <p className="rpl-meta">هر عدد هزینهٔ اضافه بر حسب «کیلومتر زمین هموار» است: پهنه‌ها به ازای هر کیلومتر عبور، تقاطع‌ها به ازای هر بار عبور، دسترسی به ازای هر کیلومتر فاصله از جاده.</p>
          <div className="rpl-table-wrap"><table className="rpl-table">
            <thead><tr><th>عامل</th>{KEYS.map((k) => <th key={k} style={{ color: PROFILE_COLOR[k] }}>{PROFILE_FA[k]}</th>)}</tr></thead>
            <tbody>
              <tr><td>شیب</td>{KEYS.map((k) => <td key={k}><Num v={profiles[k].slope} on={(v) => setW(k, (p) => ({ ...p, slope: v }))} /></td>)}</tr>
              <tr><td>دوری از جاده</td>{KEYS.map((k) => <td key={k}><Num v={profiles[k].access} on={(v) => setW(k, (p) => ({ ...p, access: v }))} /></td>)}</tr>
              {ZONE_KEYS.map((c) => <tr key={c}><td>پهنهٔ {CATEGORY[c].fa}</td>{KEYS.map((k) => <td key={k}><Num v={profiles[k].zone[c] ?? 0} on={(v) => setW(k, (p) => ({ ...p, zone: { ...p.zone, [c]: v } }))} /></td>)}</tr>)}
              {CROSS_KEYS.map((c) => <tr key={c}><td>تقاطع {CATEGORY[c].fa}</td>{KEYS.map((k) => <td key={k}><Num v={profiles[k].crossing[c] ?? 0} on={(v) => setW(k, (p) => ({ ...p, crossing: { ...p.crossing, [c]: v } }))} /></td>)}</tr>)}
            </tbody>
          </table></div>
          <button type="button" className="rpl-btn is-ghost" onClick={() => setProfiles(DEFAULT_PROFILES)}>بازگشت به وزن‌های پیشنهادی</button>
        </details>
      </aside>

      <section className="rpl-stack">
        <RouteMap routes={mapRoutes} constraints={cons.map((c) => ({ id: c.id, kind: c.kind, name: c.name, geometry: c.geometry }))}
          points={stops ? [{ id: 'o', label: project.origin_name || 'مبدأ', lon: stops[0][0], lat: stops[0][1], color: '#16a34a' }, { id: 'd', label: project.dest_name || 'مقصد', lon: stops.at(-1)![0], lat: stops.at(-1)![1], color: '#dc2626' }] : []}
          height={480} fitKey={`alt-${project.id}-${out ? out.ms : 0}`} />
        {out && (
          <section className="rpl-card">
            <div className="rpl-card-head"><b>نتیجه</b><span className="rpl-meta">شبکهٔ {fa(out.g.nx)}×{fa(out.g.ny)} خانهٔ {fa(out.g.dLat * 110.574, 2)} کیلومتری · {fa(out.ms / 1000, 1)} ثانیه · ارتفاع: {out.heightLabel}{out.missing ? ` · ${fa(out.missing)} خانه بدون ارتفاع (شیب صفر فرض شد)` : ''}</span></div>
            <div className="rpl-table-wrap"><table className="rpl-table">
              <thead><tr><th>مسیر</th><th>طول (km)</th><th>هزینهٔ سطح</th><th>هزینهٔ مسیر اولیه روی همین سطح</th></tr></thead>
              <tbody>{out.results.map((r) => 'error' in r
                ? <tr key={r.key}><td><span className="rpl-legend"><i style={{ background: PROFILE_COLOR[r.key] }} />{PROFILE_FA[r.key]}</span></td><td colSpan={3} className="rpl-err">{r.error}</td></tr>
                : <tr key={r.key}><td><span className="rpl-legend"><i style={{ background: PROFILE_COLOR[r.key] }} />{PROFILE_FA[r.key]}</span></td><td className="rpl-num">{fa(routeLength(r.coords as Coord[]) / 1000, 2)}</td><td className="rpl-num">{fa(r.cost, 1)}</td>
                  <td className="rpl-num">{initial ? (out.initialCost[r.key] == null ? 'از قید قطعی عبور می‌کند' : `${fa(out.initialCost[r.key]!, 1)} (${fa(((out.initialCost[r.key]! - r.cost) / r.cost) * 100, 0)}٪ بیشتر)`) : '—'}</td></tr>)}</tbody>
            </table></div>
            <p className="rpl-disclaimer">این مسیرها پیشنهاد محاسباتی‌اند، نه مسیر مصوب یا آمادهٔ اجرا. دقت آن‌ها به اندازهٔ خانهٔ شبکه و کیفیت لایه‌هاست؛ انتخاب نهایی منوط به بررسی مشاور، مطالعات میدانی، ژئوتکنیک، نقشه‌برداری، استعلام‌های قانونی و تأیید کارفرماست.</p>
            {st.perm.create && <div className="rpl-row"><button type="button" className="rpl-btn is-primary" disabled={!!busy || saved || out.results.every((r) => 'error' in r)} onClick={() => void save()}><Save size={14} /> {saved ? 'ثبت شد — در «تحلیل» و «مقایسه» در دسترس است' : 'ثبت به‌عنوان مسیرهای جایگزین'}</button></div>}
          </section>
        )}
      </section>
    </div>
  )
}

function Num({ v, on }: { v: number; on: (v: number) => void }) {
  return <input className="rpl-input is-small" style={{ width: '4.2rem' }} inputMode="decimal" value={v} onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0) on(n) }} />
}
/** position of a point along the origin → destination direction (for ordering waypoints) */
function proj(p: [number, number], a: [number, number], b: [number, number]) {
  const dx = b[0] - a[0], dy = b[1] - a[1]
  return ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)
}
