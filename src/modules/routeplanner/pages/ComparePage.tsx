import { useEffect, useMemo, useState } from 'react'
import { Award, GitCompare, Save, Trash2 } from 'lucide-react'
import { useRplStore, type RplProject } from '../store/useRplStore'
import { ahp, CRITERIA, DEFAULT_WEIGHTS, pareto, sensitivity, topsis, usable, weightedSum, why, type Alternative, type CriterionKey, type Weights } from '../lib/mcda'
import { LEVEL_COLOR, levelOf } from '../lib/risk'
import { RouteMap } from '../components/RouteMap'
import { fa } from '../../../lib/faNum'
import { Empty, Field, jd } from './shared'
import { metricsOf, useRouteRows } from './facts'
import { Bars } from './CostPage'

const CRIT_FA = Object.fromEntries(CRITERIA.map((c) => [c.key, c.fa])) as Record<CriterionKey, string>
const SAATY = [1 / 9, 1 / 7, 1 / 5, 1 / 3, 1, 3, 5, 7, 9]
const saatyFa = (v: number) => (v >= 1 ? fa(v) : `۱/${fa(Math.round(1 / v))}`)

/** «مقایسه و بهینه‌سازی»: indicators, weights (direct or AHP), weighted sum, TOPSIS, Pareto, sensitivity, scenarios */
export function ComparePage({ project }: { project: RplProject | null }) {
  const st = useRplStore()
  const { rows, settings } = useRouteRows(project)
  const [weights, setWeights] = useState<Weights>(settings.weights)
  const [sensKey, setSensKey] = useState<CriterionKey>('cost')
  const [scName, setScName] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => setWeights(settings.weights), [settings.weights])

  const analysed = rows.filter((r) => r.result)
  const alts: Alternative[] = useMemo(() => analysed.map((r) => ({ id: r.route.id, name: r.route.name, values: metricsOf(r) })), [analysed])
  const { keys, dropped } = usable(alts, weights)
  const ws = useMemo(() => (alts.length ? weightedSum(alts, weights).sort((a, b) => b.score - a.score) : []), [alts, weights])
  const tp = useMemo(() => (alts.length ? topsis(alts, weights) : []), [alts, weights])
  const par = useMemo(() => pareto(alts, keys), [alts, keys])
  const sens = useMemo(() => (alts.length > 1 ? sensitivity(alts, weights) : []), [alts, weights])
  const w = useMemo(() => (alts.length > 1 ? why(alts, weights) : null), [alts, weights])

  if (!project) return <Empty title="یک پروژه انتخاب کنید" />
  if (analysed.length < 2) return <Empty title="برای مقایسه دست‌کم دو مسیر تحلیل‌شده لازم است" text={`مسیرهای تحلیل‌شده: ${fa(analysed.length)} از ${fa(rows.length)}. در «تحلیل مکانی و ریسک» هر مسیر را تحلیل کنید (مسیر اولیه و مسیرهای جایگزین).`} />
  const name = (id: string) => analysed.find((r) => r.route.id === id)?.route.name ?? '—'
  const color = (id: string) => analysed.find((r) => r.route.id === id)?.route.color ?? '#64748b'
  const sumW = keys.reduce((t, k) => t + (weights[k] ?? 0), 0) || 1
  const cur = settings.rates.currency
  const fmt = (k: CriterionKey, v: number | null | undefined) => (v == null ? '—' : k === 'cost' || k === 'land' ? `${fa(v / 1e6, 2)} M` : k === 'length' ? fa(v, 2) : k === 'earthworks' ? fa(Math.round(v)) : fa(v))

  const saveRun = async (scenario: boolean) => {
    setMsg(null)
    const result = { ranking: ws, topsis: tp, pareto: par, why: w, dropped, metrics: Object.fromEntries(alts.map((a) => [a.id, a.values])), routes: Object.fromEntries(analysed.map((r) => [r.route.id, { name: r.route.name, version: r.version.id, gis: r.gis?.id }])) }
    try {
      if (scenario) {
        if (!scName.trim()) return setMsg('نام سناریو لازم است.')
        await st.saveScenario({ projectId: project.id, name: scName.trim(), settings: { ...settings, weights }, result, note: '' })
        setScName('')
      } else {
        await st.saveAnalysis({ projectId: project.id, versionId: null, kind: 'mcda', params: { weights, method: 'مجموع وزنی (min–max) + TOPSIS + پارتو', rates: settings.rates }, result })
        if (st.perm.edit) await st.saveSettings(project.id, { ...settings, weights })
      }
      setMsg('ذخیره شد.')
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)) }
  }
  const scenarios = st.scenarios.filter((s) => s.project_id === project.id && !s.removed_at)

  return (
    <div className="rpl-stack">
      <section className="rpl-card">
        <div className="rpl-card-head"><b><GitCompare size={15} /> مقایسهٔ مسیرها</b><span className="rpl-meta">همهٔ شاخص‌ها «کمتر بهتر» است</span></div>
        <div className="rpl-table-wrap"><table className="rpl-table">
          <thead><tr><th>شاخص</th><th>وزن</th>{analysed.map((r) => <th key={r.route.id}><span className="rpl-legend"><i style={{ background: r.route.color }} />{r.route.name}</span></th>)}</tr></thead>
          <tbody>
            {CRITERIA.map((c) => (
              <tr key={c.key} style={dropped.includes(c.key) ? { opacity: 0.5 } : undefined}>
                <td>{c.fa} <small className="rpl-meta">{c.unit === 'currency' ? `میلیون ${cur}` : c.unit}</small></td>
                <td className="rpl-num">{keys.includes(c.key) ? `${fa(((weights[c.key] ?? 0) / sumW) * 100, 1)}٪` : dropped.includes(c.key) ? 'داده ناقص' : '۰'}</td>
                {alts.map((a) => { const v = a.values[c.key]; const vals = alts.map((x) => x.values[c.key]).filter((x): x is number => x != null); const best = vals.length && v === Math.min(...vals); return <td key={a.id} className="rpl-num" style={best && vals.length > 1 ? { color: '#16a34a' } : undefined}>{fmt(c.key, v)}</td> })}
              </tr>
            ))}
            <tr><td><b>امتیاز نهایی (مجموع وزنی، ۰ تا ۱۰۰)</b></td><td />{alts.map((a) => <td key={a.id} className="rpl-num"><b>{fa(ws.find((x) => x.id === a.id)?.score ?? 0, 1)}</b></td>)}</tr>
            <tr><td>TOPSIS (نزدیکی به ایدئال)</td><td />{alts.map((a) => <td key={a.id} className="rpl-num">{fa(tp.find((x) => x.id === a.id)?.closeness ?? 0, 3)}</td>)}</tr>
            <tr><td>مجموعهٔ پارتو</td><td />{alts.map((a) => <td key={a.id}>{par.includes(a.id) ? 'نامغلوب' : 'مغلوب'}</td>)}</tr>
            <tr><td>ریسک کلی</td><td />{analysed.map((r) => <td key={r.route.id} className="rpl-num" style={r.risk?.overall != null ? { color: LEVEL_COLOR[levelOf(r.risk.overall, settings.thresholds)] } : undefined}>{r.risk?.overall != null ? fa(r.risk.overall) : '—'}{r.risk?.hardCount ? ` · ${fa(r.risk.hardCount)} قید قطعی` : ''}</td>)}</tr>
          </tbody>
        </table></div>
        {dropped.length > 0 && <p className="rpl-meta">بدون دادهٔ کامل برای همهٔ مسیرها از مقایسه کنار رفت: {dropped.map((k) => CRIT_FA[k]).join('، ')}.</p>}
        {w && (
          <div className="rpl-win">
            <b><Award size={15} /> رتبهٔ اول: «{name(w.winner)}»</b> با امتیاز {fa(ws[0].score, 1)}{w.runnerUp ? ` در برابر «${name(w.runnerUp)}» (${fa(ws[1].score, 1)})` : ''}.
            {w.gains.length > 0 && <> برتری در: {w.gains.slice(0, 4).map((g) => `${CRIT_FA[g.key]} (+${fa(g.delta, 1)})`).join('، ')}.</>}
            {w.losses.length > 0 && <> عقب‌تر در: {w.losses.slice(0, 4).map((g) => `${CRIT_FA[g.key]} (${fa(g.delta, 1)})`).join('، ')}.</>}
            {' '}{sens.some((s) => s.flips.length) ? `حساس به وزن ${sens.filter((s) => s.flips.length).map((s) => CRIT_FA[s.key]).join('، ')}.` : 'با تغییر هر وزن از صفر تا سه برابر، رتبهٔ اول عوض نمی‌شود.'}
            {ws[0] && tp.length > 0 && tp.reduce((a, b) => (b.closeness > a.closeness ? b : a)).id !== ws[0].id && <> روش TOPSIS گزینهٔ دیگری («{name(tp.reduce((a, b) => (b.closeness > a.closeness ? b : a)).id)}») را اول می‌داند؛ انتخاب به داوری کارشناسی نیاز دارد.</>}
          </div>
        )}
        <p className="rpl-disclaimer">نتیجهٔ مقایسه پیشنهادی است. هیچ مسیری با این ابزار «مصوب» یا «آمادهٔ اجرا» نمی‌شود؛ انتخاب نهایی پس از بررسی مشاور طراح، مطالعات میدانی، ژئوتکنیک، نقشه‌برداری، استعلام‌های قانونی و تأیید کارفرما است.</p>
      </section>

      <div className="rpl-split is-even">
        <section className="rpl-card">
          <div className="rpl-card-head"><b>وزن شاخص‌ها</b><button type="button" className="rpl-btn is-ghost" onClick={() => setWeights(DEFAULT_WEIGHTS)}>وزن‌های پیشنهادی</button></div>
          {CRITERIA.map((c) => (
            <label key={c.key} className="rpl-wrow">
              <span>{c.fa}</span>
              <input type="range" min={0} max={0.4} step={0.01} value={weights[c.key] ?? 0} onChange={(e) => setWeights({ ...weights, [c.key]: Number(e.target.value) })} aria-label={`وزن ${c.fa}`} />
              <b>{fa(((weights[c.key] ?? 0) / (CRITERIA.reduce((t, x) => t + (weights[x.key] ?? 0), 0) || 1)) * 100, 1)}٪</b>
            </label>
          ))}
          <AhpBox onApply={(wt) => setWeights({ ...Object.fromEntries(CRITERIA.map((c) => [c.key, 0])), ...wt })} />
          <div className="rpl-row is-wrap">
            {st.perm.create && <button type="button" className="rpl-btn is-primary" onClick={() => void saveRun(false)}><Save size={14} /> ثبت تحلیل چندمعیاره</button>}
            {msg && <span className="rpl-hint">{msg}</span>}
          </div>
        </section>
        <section className="rpl-card">
          <div className="rpl-card-head"><b>نمودار راداری (عملکرد نسبی؛ بیرونی‌تر بهتر)</b></div>
          <Radar alts={alts} keys={keys} colors={alts.map((a) => color(a.id))} />
        </section>
      </div>

      <div className="rpl-split is-even">
        <section className="rpl-card">
          <div className="rpl-card-head"><b>هزینه، طول، ریسک و تقاطع‌ها</b></div>
          <b className="rpl-meta">هزینهٔ کل</b>
          <Bars items={analysed.map((r) => ({ label: r.route.name, value: r.cost?.total ?? 0, color: r.route.color, text: r.cost ? `${fa(r.cost.total / 1e6, 1)} M ${cur}` : '—' }))} />
          <b className="rpl-meta">طول</b>
          <Bars items={analysed.map((r) => ({ label: r.route.name, value: r.version.length_m, color: r.route.color, text: `${fa(r.version.length_m / 1000, 2)} km` }))} />
          <b className="rpl-meta">ریسک کلی</b>
          <Bars max={100} items={analysed.map((r) => ({ label: r.route.name, value: r.risk?.overall ?? 0, color: r.route.color, text: r.risk?.overall != null ? fa(r.risk.overall) : '—' }))} />
          <b className="rpl-meta">تقاطع‌ها</b>
          <Bars items={analysed.map((r) => ({ label: r.route.name, value: r.result!.spatial.crossings.length, color: r.route.color, text: fa(r.result!.spatial.crossings.length) }))} />
        </section>
        <section className="rpl-card">
          <div className="rpl-card-head">
            <b>تحلیل حساسیت</b>
            <select className="rpl-input is-small" value={sensKey} onChange={(e) => setSensKey(e.target.value as CriterionKey)}>{sens.map((s) => <option key={s.key} value={s.key}>{CRIT_FA[s.key]}</option>)}</select>
          </div>
          <p className="rpl-meta">امتیاز هر مسیر وقتی وزن «{CRIT_FA[sensKey]}» از صفر تا سه برابر مقدار فعلی تغییر کند (نسبت بقیهٔ وزن‌ها ثابت).</p>
          <SensChart s={sens.find((x) => x.key === sensKey) ?? null} names={Object.fromEntries(alts.map((a) => [a.id, a.name]))} colors={Object.fromEntries(alts.map((a) => [a.id, color(a.id)]))} />
          <p className="rpl-meta">{sens.filter((s) => s.flips.length).length ? `جابه‌جایی رتبهٔ اول با ضریب: ${sens.filter((s) => s.flips.length).map((s) => `${CRIT_FA[s.key]} (${s.flips.map((f) => `×${fa(f, 2)}`).join('، ')})`).join('؛ ')}` : 'در هیچ شاخصی رتبهٔ اول جابه‌جا نمی‌شود.'}</p>
        </section>
      </div>

      <RouteMap routes={analysed.map((r) => ({ id: r.version.id, label: r.route.name, color: r.route.color, coords: r.version.geometry.coordinates, turns: [] }))} height={420} fitKey={`cmp-${project.id}-${analysed.length}`} />

      <section className="rpl-card">
        <div className="rpl-card-head"><b>سناریوها</b></div>
        <p className="rpl-meta">هر سناریو وزن‌ها، نرخ‌ها و نتیجهٔ رتبه‌بندی را با هم نگه می‌دارد تا تصمیم‌ها قابل بازتولید و مقایسه باشند.</p>
        {st.perm.create && <div className="rpl-row is-wrap"><Field label="نام سناریوی تازه"><input className="rpl-input" value={scName} onChange={(e) => setScName(e.target.value)} placeholder="مثلاً: اولویت ایمنی ژئوتکنیکی" /></Field><button type="button" className="rpl-btn" onClick={() => void saveRun(true)}><Save size={14} /> ذخیرهٔ سناریو</button></div>}
        {scenarios.length ? (
          <div className="rpl-table-wrap"><table className="rpl-table">
            <thead><tr><th>سناریو</th><th>تاریخ</th><th>رتبهٔ اول</th><th>امتیازها</th><th /></tr></thead>
            <tbody>{scenarios.map((s) => { const rk = (s.result.ranking ?? []) as { id: string; score: number }[]; const nm = (id: string) => ((s.result.routes ?? {}) as Record<string, { name: string }>)[id]?.name ?? name(id); return (
              <tr key={s.id}><td>{s.name}</td><td>{jd(s.created_at)}</td><td>{rk[0] ? nm(rk[0].id) : '—'}</td><td>{rk.map((x) => `${nm(x.id)} ${fa(x.score, 1)}`).join('، ')}</td>
                <td className="rpl-row"><button type="button" className="rpl-btn is-ghost" onClick={() => setWeights(s.settings.weights)}>اعمال وزن‌ها</button>{st.perm.edit && <button type="button" className="rpl-x" aria-label="کنار گذاشتن" onClick={() => void st.removeScenario(s.id)}><Trash2 size={14} /></button>}</td></tr>
            ) })}</tbody>
          </table></div>
        ) : <p className="rpl-meta">سناریویی ذخیره نشده است.</p>}
      </section>
    </div>
  )
}

function AhpBox({ onApply }: { onApply: (w: Weights) => void }) {
  const [sel, setSel] = useState<CriterionKey[]>(['cost', 'geotech', 'environment', 'construction'])
  const [m, setM] = useState<Record<string, number>>({})
  const n = sel.length
  const matrix = sel.map((a, i) => sel.map((b, j) => (i === j ? 1 : i < j ? m[`${a}|${b}`] ?? 1 : 1 / (m[`${b}|${a}`] ?? 1))))
  const res = n >= 2 ? ahp(matrix) : null
  return (
    <details className="rpl-details">
      <summary>وزن‌دهی با AHP (مقایسهٔ زوجی)</summary>
      <div className="rpl-chips">{CRITERIA.map((c) => <label key={c.key} className="rpl-check is-small"><input type="checkbox" checked={sel.includes(c.key)} disabled={!sel.includes(c.key) && sel.length >= 7} onChange={() => setSel(sel.includes(c.key) ? sel.filter((x) => x !== c.key) : [...sel, c.key])} />{c.fa}</label>)}</div>
      <p className="rpl-meta">برای هر جفت: «چقدر شاخص سطر از ستون مهم‌تر است» (۱ برابر، ۳ کمی، ۵ زیاد، ۷ خیلی زیاد، ۹ مطلق؛ کسرها برعکس).</p>
      <div className="rpl-table-wrap"><table className="rpl-table">
        <thead><tr><th />{sel.map((b) => <th key={b}>{CRITERIA.find((c) => c.key === b)!.fa}</th>)}</tr></thead>
        <tbody>{sel.map((a, i) => <tr key={a}><td>{CRITERIA.find((c) => c.key === a)!.fa}</td>{sel.map((b, j) => <td key={b}>{i < j
          ? <select className="rpl-input is-small" value={m[`${a}|${b}`] ?? 1} onChange={(e) => setM({ ...m, [`${a}|${b}`]: Number(e.target.value) })}>{SAATY.map((v) => <option key={v} value={v}>{saatyFa(v)}</option>)}</select>
          : <span className="rpl-meta">{i === j ? '۱' : saatyFa(matrix[i][j])}</span>}</td>)}</tr>)}</tbody>
      </table></div>
      {res && <p className={res.cr < 0.1 ? 'rpl-ok' : 'rpl-err'}>وزن‌ها: {sel.map((k, i) => `${CRITERIA.find((c) => c.key === k)!.fa} ${fa(res.weights[i] * 100, 1)}٪`).join('، ')} · λmax {fa(res.lambda, 3)} · نسبت سازگاری CR = {fa(res.cr, 3)} {res.cr < 0.1 ? '(سازگار)' : '(ناسازگار؛ مقایسه‌ها را بازبینی کنید)'}</p>}
      <button type="button" className="rpl-btn" disabled={!res || res.cr >= 0.1} onClick={() => res && onApply(Object.fromEntries(sel.map((k, i) => [k, res.weights[i]])))}>اعمال وزن‌های AHP</button>
    </details>
  )
}

function Radar({ alts, keys, colors }: { alts: Alternative[]; keys: CriterionKey[]; colors: string[] }) {
  if (keys.length < 3) return <p className="rpl-meta">برای نمودار راداری دست‌کم سه شاخص با دادهٔ کامل لازم است.</p>
  const R = 120, C = 160
  const ang = (i: number) => (Math.PI * 2 * i) / keys.length - Math.PI / 2
  const benefit = (a: Alternative, k: CriterionKey) => { const xs = alts.map((x) => x.values[k] as number), lo = Math.min(...xs), hi = Math.max(...xs); return hi === lo ? 1 : (hi - (a.values[k] as number)) / (hi - lo) }
  return (
    <svg viewBox="0 0 320 320" className="rpl-radar" role="img" aria-label="نمودار راداری شاخص‌ها">
      {[0.25, 0.5, 0.75, 1].map((f) => <polygon key={f} points={keys.map((_, i) => `${C + Math.cos(ang(i)) * R * f},${C + Math.sin(ang(i)) * R * f}`).join(' ')} fill="none" stroke="var(--border-soft)" />)}
      {keys.map((k, i) => <g key={k}><line x1={C} y1={C} x2={C + Math.cos(ang(i)) * R} y2={C + Math.sin(ang(i)) * R} stroke="var(--border-soft)" /><text x={C + Math.cos(ang(i)) * (R + 16)} y={C + Math.sin(ang(i)) * (R + 16)} textAnchor="middle" dominantBaseline="middle">{CRIT_FA[k]}</text></g>)}
      {alts.map((a, n) => <polygon key={a.id} points={keys.map((k, i) => { const v = 0.08 + benefit(a, k) * 0.92; return `${C + Math.cos(ang(i)) * R * v},${C + Math.sin(ang(i)) * R * v}` }).join(' ')} fill={colors[n]} fillOpacity={0.12} stroke={colors[n]} strokeWidth={2} />)}
    </svg>
  )
}

function SensChart({ s, names, colors }: { s: ReturnType<typeof sensitivity>[number] | null; names: Record<string, string>; colors: Record<string, string> }) {
  if (!s) return null
  const W = 460, H = 200, P = 30
  const fx = (f: number) => P + (f / 3) * (W - 2 * P), fy = (v: number) => H - P - (v / 100) * (H - 2 * P)
  const ids = Object.keys(s.points[0].scores)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="rpl-radar" role="img" aria-label="نمودار حساسیت">
      {[0, 25, 50, 75, 100].map((v) => <g key={v}><line x1={P} x2={W - P} y1={fy(v)} y2={fy(v)} stroke="var(--border-soft)" /><text x={P - 6} y={fy(v)} textAnchor="end" dominantBaseline="middle">{fa(v)}</text></g>)}
      {s.points.map((p) => <text key={p.factor} x={fx(p.factor)} y={H - 10} textAnchor="middle">×{fa(p.factor, 2)}</text>)}
      <line x1={fx(1)} x2={fx(1)} y1={P / 2} y2={H - P} stroke="var(--text-muted)" strokeDasharray="3 3" />
      {ids.map((id) => <polyline key={id} fill="none" stroke={colors[id]} strokeWidth={2.2} points={s.points.map((p) => `${fx(p.factor)},${fy(p.scores[id])}`).join(' ')}><title>{names[id]}</title></polyline>)}
    </svg>
  )
}
