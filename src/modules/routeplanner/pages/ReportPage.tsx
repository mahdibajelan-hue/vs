import { useMemo } from 'react'
import { Download, FileText, Printer } from 'lucide-react'
import { useRplStore, KIND_FA, type RplProject } from '../store/useRplStore'
import { CATEGORY } from '../lib/layers'
import { SEVERITY_FA, TERRAIN_FA } from '../lib/gis'
import { LEVEL_FA, RISK_CATS, RISK_FA, levelOf } from '../lib/risk'
import { ITEM_FA } from '../lib/cost'
import { CRITERIA, sensitivity, topsis, weightedSum, why, type Alternative, type CriterionKey } from '../lib/mcda'
import type { Coord } from '../lib/routeCore'
import { fa } from '../../../lib/faNum'
import { download, Empty, jd, safeName } from './shared'
import { metricsOf, pipeOf, useRouteRows } from './facts'

const CRIT_FA = Object.fromEntries(CRITERIA.map((c) => [c.key, c.fa])) as Record<CriterionKey, string>
const REL_FA = { high: 'زیاد', medium: 'متوسط', low: 'کم' } as const
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
/** KML colour aabbggrr from #rrggbb */
const kmlColor = (hex: string) => `ff${hex.slice(5, 7)}${hex.slice(3, 5)}${hex.slice(1, 3)}`

/** all routes and their critical points in one KML document (one folder per route) */
export function multiKml(title: string, routes: { name: string; color: string; coords: Coord[]; points: { name: string; lon: number; lat: number }[] }[]): string {
  const folders = routes.map((r) => `<Folder><name>${esc(r.name)}</name>
<Placemark><name>${esc(r.name)}</name><Style><LineStyle><color>${kmlColor(r.color)}</color><width>4</width></LineStyle></Style><LineString><tessellate>1</tessellate><coordinates>${r.coords.map((c) => `${c[0].toFixed(7)},${c[1].toFixed(7)}`).join(' ')}</coordinates></LineString></Placemark>
${r.points.map((p) => `<Placemark><name>${esc(p.name)}</name><Style><IconStyle><color>ff2626dc</color></IconStyle></Style><Point><coordinates>${p.lon.toFixed(7)},${p.lat.toFixed(7)}</coordinates></Point></Placemark>`).join('\n')}
</Folder>`).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(title)}</name>\n${folders}\n</Document></kml>\n`
}

/** «گزارش توجیهی انتخاب مسیر» and the engineering exports */
export function ReportPage({ project }: { project: RplProject | null }) {
  const st = useRplStore()
  const { rows, settings } = useRouteRows(project)
  const analysed = rows.filter((r) => r.result)
  const alts: Alternative[] = useMemo(() => analysed.map((r) => ({ id: r.route.id, name: r.route.name, values: metricsOf(r) })), [analysed])
  const ok = alts.length > 1
  const ws = useMemo(() => (ok ? weightedSum(alts, settings.weights).sort((a, b) => b.score - a.score) : []), [alts, ok, settings.weights])
  const tp = useMemo(() => (ok ? topsis(alts, settings.weights) : []), [alts, ok, settings.weights])
  const sens = useMemo(() => (ok ? sensitivity(alts, settings.weights) : []), [alts, ok, settings.weights])
  const w = useMemo(() => (ok ? why(alts, settings.weights) : null), [alts, ok, settings.weights])
  if (!project) return <Empty title="یک پروژه انتخاب کنید" />
  if (!rows.length) return <Empty title="هنوز مسیری ثبت نشده است" />

  const name = (id: string) => rows.find((r) => r.route.id === id)?.route.name ?? '—'
  const initial = rows.find((r) => r.route.kind === 'initial') ?? rows[0]
  const layers = st.layers.filter((l) => l.project_id === project.id && !l.removed_at)
  const cons = st.constraints.filter((c) => c.project_id === project.id && !c.removed_at)
  const alternatives = st.analyses.filter((a) => a.project_id === project.id && a.kind === 'alternatives').sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
  const pipe = pipeOf(project)
  const cur = settings.rates.currency
  const gaps = [...new Set(analysed.flatMap((r) => Object.values(r.result!.coverage).filter((c) => !c.analysed).map((c) => c.text)))]
  const initialFile = st.files.find((f) => f.id === initial.version.source_file_id)

  const routesForExport = rows.map((r) => ({ name: r.route.name, color: r.route.color, coords: r.version.geometry.coordinates, points: (r.result?.critical ?? []).filter((c) => c.lon != null && c.severity !== 'medium').map((c) => ({ name: `${SEVERITY_FA[c.severity]} · km ${c.km.toFixed(2)} · ${c.text}`, lon: c.lon!, lat: c.lat! })) }))
  const exportKmz = async () => {
    const { default: JSZip } = await import('jszip')
    const zip = new JSZip(); zip.file('doc.kml', multiKml(project.name, routesForExport))
    download(`${safeName(project.name)}-routes.kmz`, await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }) as BlobPart, 'application/vnd.google-earth.kmz')
  }
  const exportGeoJson = () => download(`${safeName(project.name)}-routes.geojson`, JSON.stringify({
    type: 'FeatureCollection', features: [
      ...rows.map((r) => ({ type: 'Feature', properties: { route: r.route.name, kind: r.route.kind, version: r.version.version, length_m: r.version.length_m, color: r.route.color, cost_total: r.cost?.total ?? null, risk_overall: r.risk?.overall ?? null, crs: 'EPSG:4326' }, geometry: { type: 'LineString', coordinates: r.version.geometry.coordinates } })),
      ...rows.flatMap((r) => (r.result?.critical ?? []).filter((c) => c.lon != null).map((c) => ({ type: 'Feature', properties: { route: r.route.name, km: c.km, severity: c.severity, kind: c.kind, text: c.text }, geometry: { type: 'Point', coordinates: [c.lon, c.lat] } }))),
    ],
  }), 'application/geo+json')
  const exportXlsx = async () => {
    const XLSX = await import('xlsx')
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['مسیر', 'نوع', 'نسخه', 'طول (کیلومتر)', 'نقاط شکست', 'تقاطع‌ها', `هزینه (${cur})`, 'ریسک کلی', 'قید قطعی'],
      ...rows.map((r) => [r.route.name, KIND_FA[r.route.kind], r.version.version, +(r.version.length_m / 1000).toFixed(3), r.version.turn_points.length, r.result?.spatial.crossings.length ?? '', r.cost?.total ?? '', r.risk?.overall ?? '', r.risk?.hardCount ?? ''])]), 'مشخصات فنی')
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['مسیر', 'کیلومتر', 'نوع', 'نام', 'زاویه (درجه)', 'عرض', 'طول'],
      ...analysed.flatMap((r) => r.result!.spatial.crossings.map((c) => [r.route.name, +(c.chainage_m / 1000).toFixed(3), CATEGORY[c.category].fa, c.name, c.angle_deg ?? '', c.lat, c.lon]))]), 'تقاطع‌ها')
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['مسیر', 'نقطه', 'کیلومتر', 'عرض', 'طول', 'زاویه'],
      ...rows.flatMap((r) => r.version.turn_points.map((t, k) => [r.route.name, `IP-${k + 1}`, +t.km.toFixed(3), t.lat, t.lon, t.angle]))]), 'نقاط شکست')
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['مسیر', 'کیلومتر', 'شدت', 'شرح', 'عرض', 'طول'],
      ...analysed.flatMap((r) => r.result!.critical.map((c) => [r.route.name, +c.km.toFixed(3), SEVERITY_FA[c.severity], c.text, c.lat ?? '', c.lon ?? '']))]), 'نقاط بحرانی')
    download(`${safeName(project.name)}-tables.xlsx`, XLSX.write(wb, { type: 'array', bookType: 'xlsx' }), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  }
  const fmt = (k: CriterionKey, v: number | null | undefined) => (v == null ? '—' : k === 'cost' || k === 'land' ? fa(v / 1e6, 2) : k === 'length' ? fa(v, 2) : fa(Math.round(v)))

  return (
    <div className="rpl-stack">
      <section className="rpl-card rpl-noprint">
        <div className="rpl-card-head">
          <b><FileText size={15} /> گزارش توجیهی و خروجی‌ها</b>
          <span className="rpl-row is-wrap">
            <button type="button" className="rpl-btn is-primary" onClick={() => window.print()}><Printer size={14} /> چاپ / PDF</button>
            <button type="button" className="rpl-btn" disabled={!st.perm.export} onClick={() => void exportKmz()}><Download size={14} /> KMZ همهٔ مسیرها</button>
            <button type="button" className="rpl-btn" disabled={!st.perm.export} onClick={exportGeoJson}><Download size={14} /> GeoJSON</button>
            <button type="button" className="rpl-btn" disabled={!st.perm.export} onClick={() => void exportXlsx()}><Download size={14} /> جدول‌ها (اکسل)</button>
          </span>
        </div>
        <p className="rpl-meta">گزارش از آخرین تحلیل‌های ثبت‌شده ساخته می‌شود؛ مسیرهای تحلیل‌نشده فقط در بخش‌های هندسی می‌آیند. پروفیل طولی هر مسیر در «مسیرهای اولیه» چاپ و خروجی گرفته می‌شود.</p>
      </section>

      <article className="rpl-a4">
        <h1>گزارش توجیهی انتخاب مسیر خط لوله</h1>
        <p className="sub">{project.name}{project.code ? ` (${project.code})` : ''} · تاریخ تهیه {jd(new Date().toISOString())} · سامانهٔ فرین — ماژول مسیریابی هوشمند خطوط لوله</p>
        <p className="sub" style={{ color: '#92400e' }}>این گزارش پیشنهادی و مقدماتی است؛ هیچ مسیری در آن مصوب یا آمادهٔ اجرا اعلام نمی‌شود.</p>

        <h2>۱. معرفی پروژه</h2>
        <table><tbody>
          <tr><th>کارفرما</th><td>{project.client || '—'}</td><th>مشاور</th><td>{project.consultant || '—'}</td></tr>
          <tr><th>استان / محدوده</th><td>{project.province || '—'}</td><th>سیال</th><td>{project.fluid || '—'}</td></tr>
          <tr><th>قطر و ضخامت</th><td>{fa(pipe.d)}″ × {fa(pipe.t)} mm{pipe.assumed ? ' (فرض)' : ''}</td><th>فشار طراحی / MAOP</th><td>{project.design_pressure_bar ?? '—'} / {project.maop_bar ?? '—'} bar</td></tr>
          <tr><th>مبدأ</th><td>{project.origin_name || '—'}</td><th>مقصد</th><td>{project.dest_name || '—'}</td></tr>
          <tr><th>استاندارد طراحی</th><td>{project.design_code || '—'}</td><th>جنس لوله</th><td>{project.material_grade || '—'}</td></tr>
        </tbody></table>
        {project.description && <p>{project.description}</p>}

        <h2>۲. شرح مسیر اولیه</h2>
        <p>«{initial.route.name}» (نسخهٔ {fa(initial.version.version)}) به طول ژئودزیک {fa(initial.version.length_m / 1000, 3)} کیلومتر روی بیضوی WGS84، با {fa(initial.version.point_count)} نقطه و {fa(initial.version.turn_points.length)} نقطهٔ تغییر جهت{initialFile ? `؛ فایل منبع ${initialFile.file_name} (SHA-256 ${initialFile.sha256.slice(0, 16)}…) بدون تغییر نگهداری شده است` : ''}.</p>

        <h2>۳. روش‌شناسی تحلیل</h2>
        <ul>
          <li>طول‌ها ژئودزیک (GeographicLib، WGS84) و همه مختصات در EPSG:4326؛ تبدیل UTM با سری کروگر (دقت حدود میلی‌متر، کنترل‌شده با PostGIS).</li>
          <li>تقاطع‌ها، عبور از پهنه‌ها و مجاورت (حریم {fa(settings.bufferM)} متر) با PostGIS روی سرور؛ کیلومتراژ ژئودزیک و زاویهٔ تقاطع.</li>
          <li>پروفیل ارتفاعی و شیب عرضی (۵۰ متر دو طرف) از مدل رقومی ارتفاع؛ طبقه‌بندی زمین و برآورد عملیات خاکی (ترانشه + بنچ شیب عرضی با حریم {fa(settings.terrain.rowWidthM)} متر).</li>
          <li>ریسک ده‌گانه برای قطعه‌های {fa(settings.segmentM)} متری از ۰ تا ۱۰۰ با قواعد شفاف؛ دسته‌های بدون داده «ارزیابی نشد»؛ قیود قطعی جدا از امتیاز. سطوح: کم ≤{fa(settings.thresholds[0])}، متوسط ≤{fa(settings.thresholds[1])}، قابل توجه ≤{fa(settings.thresholds[2])}، زیاد ≤{fa(settings.thresholds[3])}، بحرانی بالاتر.</li>
          <li>مسیرهای جایگزین با الگوریتم A* (کم‌هزینه‌ترین مسیر) روی سطح هزینه با سه وزن‌دهی اقتصادی، کم‌ریسک و متوازن.</li>
          <li>برآورد پارامتریک هزینه با نرخ‌های {settings.ratesCustom ? 'پروژه' : 'پیش‌فرض (مرتبهٔ بزرگی)'}؛ مقایسه با مجموع وزنی، TOPSIS، مجموعهٔ پارتو و تحلیل حساسیت.</li>
        </ul>

        <h2>۴. منابع اطلاعاتی</h2>
        {layers.length ? (
          <table><thead><tr><th>لایه</th><th>نوع</th><th>منبع</th><th>تاریخ</th><th className="c">دقت (m)</th><th>اعتبار</th><th className="c">عوارض</th></tr></thead>
            <tbody>{layers.map((l) => <tr key={l.id}><td>{l.name}</td><td>{CATEGORY[l.category].fa}</td><td>{l.source_org || '—'}</td><td>{l.source_date ? jd(l.source_date) : '—'}</td><td className="c">{l.accuracy_m ? fa(l.accuracy_m) : '—'}</td><td>{REL_FA[l.reliability]}</td><td className="c">{fa(l.feature_count)}</td></tr>)}</tbody></table>
        ) : <p>هیچ لایهٔ مکانی بارگذاری نشده است.</p>}
        <p>ارتفاع: {[...new Set(analysed.map((r) => r.result!.heightSource).filter(Boolean))].join('؛ ') || '—'}.</p>
        {gaps.length > 0 && <p><b>تحلیل‌های انجام‌نشده به دلیل نبود داده:</b> {gaps.join(' ')}</p>}

        <h2>۵. محدودیت‌های مکانی</h2>
        <p>{fa(cons.filter((c) => c.kind === 'waypoint').length)} نقطهٔ میانی اجباری، {fa(cons.filter((c) => c.kind === 'no_go').length)} محدودهٔ ممنوعه{layers.some((l) => l.legal_hard) ? `، و لایه‌های قید قطعی: ${layers.filter((l) => l.legal_hard).map((l) => l.name).join('، ')}` : ''}.</p>

        <h2>۶. نتایج تحلیل GIS</h2>
        {analysed.length ? (
          <table><thead><tr><th>مسیر</th><th className="c">تقاطع‌ها</th><th className="c">پهنه‌ها (km)</th>{(['flat', 'rolling', 'hilly', 'mountainous'] as const).map((c) => <th key={c} className="c">{TERRAIN_FA[c]} (km)</th>)}<th className="c">عملیات خاکی (m³)</th><th className="c">نقاط بحرانی</th></tr></thead>
            <tbody>{analysed.map((r) => <tr key={r.route.id}><td>{r.route.name}</td><td className="c">{fa(r.result!.spatial.crossings.length)}</td><td className="c">{fa(r.result!.spatial.zones.reduce((t, z) => t + z.length_m, 0) / 1000, 2)}</td>
              {(['flat', 'rolling', 'hilly', 'mountainous'] as const).map((c) => <td key={c} className="c">{fa(r.result!.terrain.filter((t) => t.cls === c).reduce((s, t) => s + t.toM - t.fromM, 0) / 1000, 1)}</td>)}
              <td className="c">{fa(r.result!.terrain.reduce((s, t) => s + t.earthM3, 0))}</td><td className="c">{fa(r.result!.critical.filter((c) => c.severity === 'critical').length)} / {fa(r.result!.critical.length)}</td></tr>)}</tbody></table>
        ) : <p>هیچ مسیری تحلیل نشده است.</p>}

        <h2>۷. مسیرهای جایگزین</h2>
        {alternatives ? <p>آخرین تولید: {jd(alternatives.created_at)}؛ {String((alternatives.params as { method?: string }).method ?? '')}؛ شبکهٔ {fa(((alternatives.params as { grid?: { nx: number } }).grid?.nx) ?? 0)}×{fa(((alternatives.params as { grid?: { ny: number } }).grid?.ny) ?? 0)} با خانه‌های {fa(Number((alternatives.params as { cellKm?: number }).cellKm ?? 0), 2)} کیلومتری؛ ارتفاع: {String((alternatives.params as { heightSource?: string }).heightSource ?? '—')}. مسیرها: {rows.filter((r) => r.route.kind !== 'initial').map((r) => `${r.route.name} (${fa(r.version.length_m / 1000, 2)} km)`).join('، ') || '—'}.</p> : <p>مسیر جایگزینی تولید نشده است.</p>}

        <h2>۸. مقایسهٔ فنی</h2>
        {ok ? (
          <table><thead><tr><th>شاخص</th>{alts.map((a) => <th key={a.id} className="c">{a.name}</th>)}</tr></thead>
            <tbody>{CRITERIA.filter((c) => c.key !== 'cost' && c.key !== 'land').map((c) => <tr key={c.key}><td>{c.fa}</td>{alts.map((a) => <td key={a.id} className="c">{fmt(c.key, a.values[c.key])}</td>)}</tr>)}</tbody></table>
        ) : <p>برای مقایسه دست‌کم دو مسیر تحلیل‌شده لازم است.</p>}

        <h2>۹. مقایسهٔ اقتصادی ({cur})</h2>
        {analysed.length ? (
          <table><thead><tr><th>قلم</th>{analysed.map((r) => <th key={r.route.id} className="c">{r.route.name}</th>)}</tr></thead>
            <tbody>{analysed[0].cost!.items.map((it) => <tr key={it.key}><td>{ITEM_FA[it.key]}</td>{analysed.map((r) => <td key={r.route.id} className="c">{fa(r.cost!.items.find((x) => x.key === it.key)?.amount ?? 0)}</td>)}</tr>)}
              <tr><th>جمع</th>{analysed.map((r) => <th key={r.route.id} className="c">{fa(r.cost!.total)}</th>)}</tr></tbody></table>
        ) : null}
        {analysed[0]?.cost && <p>فرض‌ها: {[...new Set(analysed.flatMap((r) => r.cost!.assumptions))].join(' ')}</p>}

        <h2>۱۰. تحلیل ریسک (میانگین / بیشینه)</h2>
        {analysed.length ? (
          <table><thead><tr><th>دسته</th>{analysed.map((r) => <th key={r.route.id} className="c">{r.route.name}</th>)}</tr></thead>
            <tbody>{RISK_CATS.map((k) => <tr key={k}><td>{RISK_FA[k]}</td>{analysed.map((r) => <td key={r.route.id} className="c">{r.risk![k].mean == null ? 'ارزیابی نشد' : `${fa(r.risk![k].mean!)} / ${fa(r.risk![k].max!)}`}</td>)}</tr>)}
              <tr><th>ریسک کلی</th>{analysed.map((r) => <th key={r.route.id} className="c">{r.risk!.overall != null ? `${fa(r.risk!.overall)} (${LEVEL_FA[levelOf(r.risk!.overall, settings.thresholds)]})` : '—'}</th>)}</tr>
              <tr><th>قیود قطعی نقض‌شده</th>{analysed.map((r) => <th key={r.route.id} className="c">{fa(r.risk!.hardCount)}</th>)}</tr></tbody></table>
        ) : null}
        {analysed.some((r) => r.risks.some((s) => Object.keys(s.overridden).length)) && <p>نظرهای کارشناسی اعمال‌شده: {analysed.flatMap((r) => r.risks.flatMap((s) => Object.entries(s.overridden).map(([k, o]) => `${r.route.name}، کیلومتر ${fa(s.fromM / 1000)}، ${RISK_FA[k as keyof typeof RISK_FA]}: ${o!.computed ?? '—'} ← ${o!.adjusted} («${o!.reason}»)`))).join('؛ ')}.</p>}

        <h2>۱۱. تحلیل حساسیت</h2>
        {ok ? <p>{sens.filter((s) => s.flips.length).length ? `رتبهٔ اول با تغییر وزن این شاخص‌ها جابه‌جا می‌شود: ${sens.filter((s) => s.flips.length).map((s) => `${CRIT_FA[s.key]} (در ضریب ${s.flips.map((f) => fa(f, 2)).join('، ')})`).join('؛ ')}.` : 'با تغییر هر وزن از صفر تا سه برابر مقدار فعلی، گزینهٔ اول تغییر نمی‌کند؛ نتیجه نسبت به وزن‌ها پایدار است.'} وزن‌ها: {CRITERIA.filter((c) => (settings.weights[c.key] ?? 0) > 0).map((c) => `${c.fa} ${fa(((settings.weights[c.key] ?? 0) / CRITERIA.reduce((t, x) => t + (settings.weights[x.key] ?? 0), 0)) * 100, 1)}٪`).join('، ')}.</p> : <p>—</p>}

        <h2>۱۲. گزینهٔ پیشنهادی</h2>
        {w ? <p>«{name(w.winner)}» با امتیاز {fa(ws[0].score, 1)} از ۱۰۰ (TOPSIS {fa(tp.find((x) => x.id === w.winner)?.closeness ?? 0, 3)}){w.runnerUp ? `؛ گزینهٔ دوم «${name(w.runnerUp)}» با ${fa(ws[1].score, 1)}` : ''}.</p> : <p>مقایسه انجام نشده است.</p>}

        <h2>۱۳. دلایل انتخاب</h2>
        {w ? <ul>{w.gains.slice(0, 6).map((g) => <li key={g.key}>برتری در {CRIT_FA[g.key]} (+{fa(g.delta, 1)} امتیاز وزنی نسبت به گزینهٔ دوم)</li>)}{w.losses.slice(0, 4).map((g) => <li key={g.key}>ضعف نسبی در {CRIT_FA[g.key]} ({fa(g.delta, 1)})</li>)}</ul> : <p>—</p>}

        <h2>۱۴. مطالعات تکمیلی مورد نیاز</h2>
        <ul>
          {gaps.map((g) => <li key={g}>{g.replace('تحلیل انجام نشد — لایه‌ای بارگذاری نشده است.', 'تهیهٔ داده و تکرار تحلیل.')}</li>)}
          <li>نقشه‌برداری زمینی مسیر منتخب و کریدور آن (تأیید شیب‌ها و نقاط شکست).</li>
          <li>مطالعات ژئوتکنیک (گمانه و آزمایش) در نقاط بحرانی و تقاطع‌های گسل و پهنه‌های ناپایدار.</li>
          <li>مطالعات هیدرولوژی و طراحی تقاطع رودخانه‌ها (روش حفاری افقی یا ترانشه).</li>
          <li>استعلام از دستگاه‌های ذی‌ربط (راه، راه‌آهن، محیط زیست، منابع طبیعی، صاحبان خطوط موجود) و بررسی تملک.</li>
          <li>جایگزینی نرخ‌های پیش‌فرض با نرخ‌های واقعی و برآورد دقیق‌تر.</li>
        </ul>

        <h2>۱۵. نتیجه‌گیری و پیشنهاد نهایی</h2>
        <p>{w ? `بر پایهٔ داده‌ها و فرض‌های این گزارش، «${name(w.winner)}» برای ادامهٔ مطالعات پیشنهاد می‌شود.` : 'به دلیل کامل‌نبودن تحلیل‌ها، پیشنهاد قطعی ممکن نیست.'} این پیشنهاد مسیر مصوب یا آمادهٔ اجرا نیست و انتخاب نهایی منوط به بررسی مشاور طراح، مطالعات میدانی، ژئوتکنیک، نقشه‌برداری، استعلام‌های قانونی و تأیید کارفرما است.</p>
        <table style={{ marginTop: '1rem' }}><tbody><tr><th>تهیه‌کننده</th><th>بررسی‌کننده (مشاور)</th><th>تأیید کارفرما</th></tr><tr><td style={{ height: 60 }} /><td /><td /></tr></tbody></table>
      </article>
    </div>
  )
}
