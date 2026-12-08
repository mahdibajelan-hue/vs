import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, CircleDashed, Loader2, Play, ShieldAlert, X } from 'lucide-react'
import { useRplStore, type RplProject } from '../store/useRplStore'
import { CATEGORY } from '../lib/layers'
import { SEVERITY_FA, TERRAIN_FA } from '../lib/gis'
import { LEVEL_COLOR, LEVEL_FA, RISK_CATS, RISK_FA, levelOf, type RiskCat } from '../lib/risk'
import { RouteMap, type MapOverlay } from '../components/RouteMap'
import { fa } from '../../../lib/faNum'
import { Empty, Field, jd } from './shared'
import { runGisAnalysis, useRouteRows } from './facts'

/** «تحلیل توپوگرافی، تقاطع‌ها و ریسک»: phase 2 analysis and the phase 3 risk scores of one route */
export function AnalysisPage({ project }: { project: RplProject | null }) {
  const st = useRplStore()
  const { rows, settings } = useRouteRows(project)
  const [sel, setSel] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [cell, setCell] = useState<{ seg: number; cat: RiskCat } | null>(null)
  useEffect(() => { if (project) void st.loadFeatures(project.id) /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [project?.id])
  const row = rows.find((r) => r.route.id === sel) ?? rows[0] ?? null
  const overlays: MapOverlay[] = useMemo(() => {
    if (!project) return []
    const active = new Map(st.layers.filter((l) => l.project_id === project.id && !l.removed_at).map((l) => [l.id, l]))
    return (st.features[project.id] ?? []).filter((f) => active.has(f.layer_id)).slice(0, 6000).map((f) => ({ id: f.id, label: `${CATEGORY[active.get(f.layer_id)!.category].fa}${f.name ? ` · ${f.name}` : ''}`, color: CATEGORY[active.get(f.layer_id)!.category].color, geometry: f.geometry }))
  }, [st.layers, st.features, project])

  if (!project) return <Empty title="یک پروژه انتخاب کنید" />
  if (!row) return <Empty title="هنوز مسیری ثبت نشده است" text="ابتدا در «مسیرهای اولیه» فایل مسیر را وارد کنید یا در «مسیرهای جایگزین» مسیر تولید کنید." />
  const run = async () => {
    setErr(null)
    try { await runGisAnalysis(project, row.version, settings, setBusy) } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(null) }
  }
  const res = row.result
  const th = settings.thresholds
  const critical = res?.critical ?? []

  return (
    <div className="rpl-stack">
      <section className="rpl-card">
        <div className="rpl-card-head">
          <b>تحلیل مکانی و ریسک</b>
          <span className="rpl-row is-wrap">
            <select className="rpl-input is-small" value={row.route.id} onChange={(e) => setSel(e.target.value)} aria-label="مسیر">
              {rows.map((r) => <option key={r.route.id} value={r.route.id}>{r.route.name} · نسخهٔ {fa(r.version.version)}</option>)}
            </select>
            {st.perm.create && <button type="button" className="rpl-btn is-primary" disabled={!!busy} onClick={() => void run()}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />} {res ? 'تحلیل دوباره' : 'اجرای تحلیل'}</button>}
          </span>
        </div>
        {busy && <p className="rpl-hint"><Loader2 size={14} className="animate-spin" /> {busy}</p>}
        {err && <p className="rpl-err" role="alert">{err}</p>}
        {!res ? <p className="rpl-meta">این نسخه هنوز تحلیل نشده است. تحلیل شامل پروفیل ارتفاعی، شیب عرضی (۵۰ متر دو طرف)، تقاطع با لایه‌ها روی سرور (PostGIS)، طبقه‌بندی زمین، نقاط بحرانی و امتیاز ریسک قطعه‌های {fa(settings.segmentM)} متری است.</p> : (
          <>
            <div className="rpl-kpis">
              <div className="rpl-kpi" style={{ '--c': '#0ea5e9' } as React.CSSProperties}><small>تقاطع‌ها</small><b>{fa(res.spatial.crossings.length)}</b><span>{fa(res.spatial.crossings.filter((c) => c.angle_deg != null && c.angle_deg < 60).length)} با زاویهٔ کمتر از ۶۰°</span></div>
              <div className="rpl-kpi" style={{ '--c': '#f59e0b' } as React.CSSProperties}><small>طول داخل پهنه‌ها</small><b>{fa(res.spatial.zones.reduce((t, z) => t + z.length_m, 0) / 1000, 2)} km</b><span>{fa(res.spatial.zones.length)} بازه</span></div>
              <div className="rpl-kpi" style={{ '--c': '#dc2626' } as React.CSSProperties}><small>نقاط بحرانی</small><b>{fa(critical.filter((c) => c.severity === 'critical').length)}</b><span>{fa(critical.length)} نقطهٔ نیازمند بررسی</span></div>
              <div className="rpl-kpi" style={{ '--c': row.risk?.overall != null ? LEVEL_COLOR[levelOf(row.risk.overall, th)] : '#64748b' } as React.CSSProperties}><small>ریسک کلی (میانگین)</small><b>{row.risk?.overall != null ? fa(row.risk.overall) : '—'}</b><span>{row.risk?.overall != null ? LEVEL_FA[levelOf(row.risk.overall, th)] : 'ارزیابی نشد'}{row.risk?.hardCount ? ` · ${fa(row.risk.hardCount)} قید قطعی` : ''}</span></div>
            </div>
            <p className="rpl-meta">تحلیل {jd(row.gis!.created_at)} · منبع ارتفاع: {res.heightSource ?? '—'} · حریم بررسی {fa(res.spatial.buffer_m)} متر{res.crossOffsetM ? ` · شیب عرضی از ارتفاع ${fa(res.crossOffsetM)} متر دو طرف` : ' · شیب عرضی اندازه‌گیری نشد'}</p>
            <ul className="rpl-layers">
              {Object.entries(res.coverage).map(([k, c]) => <li key={k} className={c.analysed ? 'is-ok' : ''}>{c.analysed ? <CheckCircle2 size={15} /> : <CircleDashed size={15} />}<span><small>{c.text}</small></span></li>)}
            </ul>
          </>
        )}
      </section>

      {res && (
        <>
          <RouteMap routes={[{ id: row.version.id, label: row.route.name, color: row.route.color, coords: row.version.geometry.coordinates, turns: [] }]} overlays={overlays}
            points={critical.filter((c) => c.lon != null && c.lat != null).map((c, i) => ({ id: `c${i}`, label: `کیلومتر ${fa(c.km, 2)} · ${SEVERITY_FA[c.severity]} · ${c.text}`, lon: c.lon!, lat: c.lat!, color: c.severity === 'critical' ? '#dc2626' : c.severity === 'high' ? '#f97316' : '#eab308' }))}
            height={440} fitKey={`an-${row.version.id}`} />

          <section className="rpl-card">
            <div className="rpl-card-head"><b><AlertTriangle size={15} /> نقاط بحرانی ({fa(critical.length)})</b></div>
            {critical.length ? (
              <div className="rpl-table-wrap"><table className="rpl-table">
                <thead><tr><th>کیلومتر</th><th>شدت</th><th>شرح</th><th>مختصات</th></tr></thead>
                <tbody>{critical.map((c, i) => <tr key={i}><td className="rpl-num">{fa(c.km, 2)}</td><td><span className="rpl-sev" data-s={c.severity}>{SEVERITY_FA[c.severity]}</span></td><td>{c.text}</td><td dir="ltr">{c.lat != null ? `${c.lat.toFixed(5)}, ${c.lon!.toFixed(5)}` : '—'}</td></tr>)}</tbody>
              </table></div>
            ) : <p className="rpl-meta">با داده‌های موجود نقطهٔ بحرانی پیدا نشد (لایه‌های بارگذاری‌نشده بالا فهرست شده‌اند).</p>}
          </section>

          <div className="rpl-split is-even">
            <section className="rpl-card">
              <div className="rpl-card-head"><b>تقاطع‌ها ({fa(res.spatial.crossings.length)})</b></div>
              {res.spatial.crossings.length ? (
                <div className="rpl-table-wrap"><table className="rpl-table">
                  <thead><tr><th>#</th><th>کیلومتر</th><th>نوع</th><th>نام</th><th>زاویه</th></tr></thead>
                  <tbody>{res.spatial.crossings.map((c, i) => <tr key={i}><td>{fa(i + 1)}</td><td className="rpl-num">{fa(c.chainage_m / 1000, 3)}</td><td>{CATEGORY[c.category].fa}{c.legal_hard && <span className="rpl-tag">قطعی</span>}</td><td>{c.name || '—'}</td><td className="rpl-num" style={c.angle_deg != null && c.angle_deg < 60 ? { color: '#ea580c' } : undefined}>{c.angle_deg != null ? `${fa(c.angle_deg, 0)}°` : '—'}</td></tr>)}</tbody>
                </table></div>
              ) : <p className="rpl-meta">تقاطعی با لایه‌های خطی بارگذاری‌شده نیست.</p>}
            </section>
            <section className="rpl-card">
              <div className="rpl-card-head"><b>عبور از پهنه‌ها ({fa(res.spatial.zones.length)})</b></div>
              {res.spatial.zones.length ? (
                <div className="rpl-table-wrap"><table className="rpl-table">
                  <thead><tr><th>از کیلومتر</th><th>تا</th><th>طول (m)</th><th>نوع</th><th>نام</th></tr></thead>
                  <tbody>{res.spatial.zones.map((z, i) => <tr key={i}><td className="rpl-num">{fa(z.from_m / 1000, 3)}</td><td className="rpl-num">{fa(z.to_m / 1000, 3)}</td><td className="rpl-num">{fa(z.length_m, 0)}</td><td>{CATEGORY[z.category].fa}{z.legal_hard && <span className="rpl-tag">قطعی</span>}</td><td>{z.name || '—'}</td></tr>)}</tbody>
                </table></div>
              ) : <p className="rpl-meta">مسیر از هیچ پهنهٔ بارگذاری‌شده‌ای عبور نمی‌کند.</p>}
              {res.spatial.near.length > 0 && <p className="rpl-meta">در حریم {fa(res.spatial.buffer_m)} متری: {res.spatial.near.slice(0, 12).map((n) => `${CATEGORY[n.category].fa}${n.name ? ` «${n.name}»` : ''} ${fa(n.distance_m, 0)} m (کیلومتر ${fa(n.chainage_m / 1000, 1)})`).join('، ')}{res.spatial.near.length > 12 ? ' …' : ''}</p>}
            </section>
          </div>

          <section className="rpl-card">
            <div className="rpl-card-head"><b>توپوگرافی و عملیات خاکی</b><span className="rpl-meta">شیب طولی مجاز {fa(settings.terrain.steepGradePct)}٪ · شیب عرضی سنگین از {fa(settings.terrain.heavyCrossPct)}٪ · عرض حریم {fa(settings.terrain.rowWidthM)} m</span></div>
            <div className="rpl-terrain" role="img" aria-label="طبقهٔ زمین در طول مسیر">
              {res.terrain.map((t) => <i key={t.i} data-c={t.cls} title={`کیلومتر ${fa(t.fromM / 1000)}–${fa(t.toM / 1000)}: ${TERRAIN_FA[t.cls]}، شیب طولی تا ${fa(t.maxGradePct, 1)}٪${t.crossPct != null ? `، عرضی ${fa(t.crossPct, 1)}٪` : ''}`} style={{ flex: t.toM - t.fromM }} className={t.heavy ? 'is-heavy' : ''} />)}
            </div>
            <div className="rpl-facts">
              {(['flat', 'rolling', 'hilly', 'mountainous'] as const).map((c) => <span key={c}><i className="rpl-sw" data-c={c} /> {TERRAIN_FA[c]} <b>{fa(res.terrain.filter((t) => t.cls === c).reduce((s, t) => s + t.toM - t.fromM, 0) / 1000, 1)}</b> km</span>)}
              <span>عملیات خاکی <b>{fa(res.terrain.reduce((s, t) => s + t.earthM3, 0))}</b> m³</span>
              <span>صعود تجمعی <b>{fa(res.terrain.reduce((s, t) => s + t.climbM, 0), 0)}</b> m</span>
            </div>
          </section>

          <section className="rpl-card">
            <div className="rpl-card-head"><b>ماتریس ریسک قطعه‌ها (۰ تا ۱۰۰)</b><span className="rpl-legend-row">{(['low', 'moderate', 'significant', 'high', 'critical'] as const).map((l, i) => <span key={l}><i style={{ background: LEVEL_COLOR[l] }} />{LEVEL_FA[l]} {i < 4 ? `≤${fa(th[i])}` : `>${fa(th[3])}`}</span>)}</span></div>
            <p className="rpl-meta">خانهٔ خالی: دادهٔ لازم نیست و ارزیابی نشد (صفر نیست). روی هر خانه بزنید تا دلیل امتیاز را ببینید{st.perm.edit ? ' یا با ذکر دلیل اصلاحش کنید' : ''}. ستون «قید قطعی» با امتیاز جبران نمی‌شود.</p>
            <div className="rpl-table-wrap"><table className="rpl-table rpl-risk">
              <thead><tr><th>کیلومتر</th>{RISK_CATS.map((k) => <th key={k}>{RISK_FA[k]}</th>)}<th>بیشینه</th><th>قید قطعی</th></tr></thead>
              <tbody>{row.risks.map((s) => (
                <tr key={s.i}>
                  <td className="rpl-num">{fa(s.fromM / 1000)}–{fa(s.toM / 1000, 1)}</td>
                  {RISK_CATS.map((k) => { const v = s.scores[k]; return <td key={k}><button type="button" className="rpl-cell" style={v != null ? { background: LEVEL_COLOR[levelOf(v, th)] } : undefined} onClick={() => setCell({ seg: s.i, cat: k })} title={s.why[k] ?? 'ارزیابی نشد'}>{v != null ? fa(v) : ''}{s.overridden[k] ? '*' : ''}</button></td> })}
                  <td className="rpl-num">{s.max != null ? fa(s.max) : '—'}</td>
                  <td>{s.hard.length ? <span className="rpl-tag"><ShieldAlert size={10} /> {s.hard.join('، ')}</span> : ''}</td>
                </tr>
              ))}</tbody>
            </table></div>
            {cell && <ReviewForm versionId={row.version.id} seg={row.risks[cell.seg]} cat={cell.cat} onClose={() => setCell(null)} />}
          </section>
          <Thresholds project={project} />
        </>
      )}
    </div>
  )
}

function ReviewForm({ versionId, seg, cat, onClose }: { versionId: string; seg: ReturnType<typeof useRouteRows>['rows'][number]['risks'][number]; cat: RiskCat; onClose: () => void }) {
  const st = useRplStore()
  const ov = seg.overridden[cat]
  const existing = st.reviews.filter((r) => r.version_id === versionId && r.segment === seg.i && r.category === cat && !r.removed_at)
  const [v, setV] = useState(String(seg.scores[cat] ?? ''))
  const [reason, setReason] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const save = async () => {
    const n = Number(v)
    if (!(n >= 0 && n <= 100)) return setErr('امتیاز باید بین ۰ و ۱۰۰ باشد.')
    if (!reason.trim()) return setErr('دلیل اصلاح لازم است.')
    try { for (const r of existing) await st.removeReview(r.id); await st.addReview({ versionId, segment: seg.i, category: cat, computed: ov ? ov.computed : seg.scores[cat], adjusted: n, reason }); onClose() } catch (e) { setErr(e instanceof Error ? e.message : String(e)) }
  }
  return (
    <div className="rpl-card rpl-form">
      <div className="rpl-card-head"><b>ریسک {RISK_FA[cat]} · کیلومتر {fa(seg.fromM / 1000)}–{fa(seg.toM / 1000, 1)}</b><button type="button" className="rpl-x" onClick={onClose} aria-label="بستن"><X size={16} /></button></div>
      <p className="rpl-hint">محاسبه‌شده: <b>{ov ? (ov.computed ?? '—') : (seg.scores[cat] ?? 'ارزیابی نشد')}</b> · دلیل: {seg.why[cat] ?? 'دادهٔ لازم نیست'}{ov ? ` · اصلاح فعلی ${ov.adjusted}: «${ov.reason}»` : ''}</p>
      {st.perm.edit && (
        <>
          <div className="rpl-grid">
            <Field label="امتیاز کارشناسی (۰ تا ۱۰۰)"><input className="rpl-input" inputMode="numeric" value={v} onChange={(e) => setV(e.target.value)} /></Field>
            <Field label="دلیل (الزامی)" wide><input className="rpl-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثلاً: بازدید میدانی ۱۰ آذر — گسل غیرفعال طبق گزارش زمین‌شناسی" /></Field>
          </div>
          {err && <p className="rpl-err">{err}</p>}
          <div className="rpl-row">
            <button type="button" className="rpl-btn is-primary" onClick={() => void save()}>ثبت نظر کارشناسی</button>
            {existing.length > 0 && <button type="button" className="rpl-btn" onClick={() => void Promise.all(existing.map((r) => st.removeReview(r.id))).then(onClose)}>بازگشت به مقدار محاسبه‌شده</button>}
          </div>
        </>
      )}
    </div>
  )
}

function Thresholds({ project }: { project: RplProject }) {
  const st = useRplStore()
  const { settings } = useRouteRows(project)
  const [th, setTh] = useState(settings.thresholds.join('، '))
  const [seg, setSeg] = useState(String(settings.segmentM))
  const [buf, setBuf] = useState(String(settings.bufferM))
  const [msg, setMsg] = useState<string | null>(null)
  if (!st.perm.edit) return null
  const save = async () => {
    const t = th.replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).split(/[,،\s]+/).filter(Boolean).map(Number)
    if (t.length !== 4 || !t.every((x, i) => x > 0 && x < 100 && (i === 0 || x > t[i - 1]))) return setMsg('چهار عدد صعودی بین ۰ و ۱۰۰ لازم است (مثلاً ۲۰، ۴۰، ۶۰، ۸۰).')
    try { await st.saveSettings(project.id, { ...settings, thresholds: t as [number, number, number, number], segmentM: Math.max(100, Number(seg) || 1000), bufferM: Math.max(10, Number(buf) || 500) }); setMsg('ذخیره شد. طول قطعه و حریم در تحلیل بعدی اعمال می‌شود.') } catch (e) { setMsg(e instanceof Error ? e.message : String(e)) }
  }
  return (
    <details className="rpl-card rpl-details">
      <summary>تنظیمات ارزیابی ریسک</summary>
      <div className="rpl-grid">
        <Field label="مرز سطوح کم / متوسط / قابل توجه / زیاد"><input className="rpl-input" value={th} onChange={(e) => setTh(e.target.value)} /></Field>
        <Field label="طول قطعه (متر)"><input className="rpl-input" inputMode="numeric" value={seg} onChange={(e) => setSeg(e.target.value)} /></Field>
        <Field label="حریم بررسی مجاورت (متر)"><input className="rpl-input" inputMode="numeric" value={buf} onChange={(e) => setBuf(e.target.value)} /></Field>
      </div>
      <div className="rpl-row"><button type="button" className="rpl-btn is-primary" onClick={() => void save()}>ذخیره</button>{msg && <span className="rpl-hint">{msg}</span>}</div>
    </details>
  )
}
