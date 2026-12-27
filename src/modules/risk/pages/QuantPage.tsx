import { useEffect, useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts'
import { CalendarClock, Dices, Plus, Trash2 } from 'lucide-react'
import { jalaliText } from '../../execution/lib/periods'
import { Chip, KpiCard, Section } from '../../finance/components/fn'
import { HBars, PB, Tile, axisProps, gridProps } from '../../finance/components/charts'
import { fa } from '../../execution/components/common'
import { runMonteCarlo, type CostParams, type McResult, type RiskEvent } from '../../scheduling/lib/monteCarlo'
import { JalaliDateInput } from '../../../components/common/JalaliDateInput'
import { QuantPortfolio } from './QuantPortfolio'
import { useSchedulingStore } from '../../scheduling/store/useSchedulingStore'
import { useScheduleModel, type LiveModel } from '../../scheduling/store/useScheduleModel'
import { Hint } from '../../scheduling/components/Hint'
import { EpcGate } from '../../execution/components/epc/EpcBanner'
import { useExecutionStore } from '../../execution/store/useExecutionStore'
import { useMaterialStore } from '../../material/store/useMaterialStore'
import { useMasterDataStore } from '../../masterdata/store/useMasterDataStore'
import { useModuleStore } from '../../../store/useModuleStore'
import { supabase } from '../../../lib/supabaseClient'
import { useRiskStore } from '../store/useRiskStore'
import { useQuantNavStore } from '../store/useQuantNavStore'
import '../../finance/finance-dashboard.css'
import '../../material/material-control.css'
import '../../execution/execution.css'

const d = (x: string | null) => (x ? jalaliText(x) : '—')
const money = (v: number) => fa(Math.round(v))
const EMPTY_EVENT = { riskId: null as string | null, title: '', probability: 0.3, dMin: 1, dLikely: 3, dMax: 7, cMin: 0, cLikely: 0, cMax: 0, uids: [] as string[] }

/**
 * «تحلیل کمی زمان و هزینه» in the Risk module. The schedule it simulates (versions, activities, relations, calendar, data date) is read from the Scheduling module;
 * the duration ranges, risk events and saved results are stored in the sch_* tables of the same project, so both modules see the same analysis.
 */
export function QuantPage() {
  return <EpcGate><QuantLoader /></EpcGate>
}

function QuantLoader() {
  const scope = useRiskStore((s) => s.scopeProjectId)
  const projects = useMasterDataStore((s) => s.projects)
  const mdLoaded = useMasterDataStore((s) => s.loaded)
  const fetchMd = useMasterDataStore((s) => s.fetchAll)
  const exLoaded = useExecutionStore((s) => s.loaded)
  const fetchEx = useExecutionStore((s) => s.fetchAll)
  const matLoaded = useMaterialStore((s) => s.loaded)
  const fetchMat = useMaterialStore((s) => s.fetchAll)
  const pending = useQuantNavStore((s) => s.pendingMasterId)
  const clearPending = useQuantNavStore((s) => s.clear)
  const [maps, setMaps] = useState<{ master: string; source: string }[] | null>(null)
  const [masterId, setMasterId] = useState('')
  const [mode, setMode] = useState<'project' | 'portfolio'>('project')
  useEffect(() => { if (!mdLoaded) fetchMd(); if (!exLoaded) void fetchEx(); if (!matLoaded) fetchMat() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    void supabase.from('rasta_project_mappings').select('master_project_id, source_project_id').eq('source_module', 'risk').eq('status', 'confirmed')
      .then((r) => setMaps(((r.data ?? []) as { master_project_id: string; source_project_id: string }[]).map((x) => ({ master: x.master_project_id, source: x.source_project_id }))))
  }, [])
  const candidates = useMemo(() => (maps ?? []).filter((x) => scope === 'all' || x.source === scope), [maps, scope])
  useEffect(() => {
    if (!candidates.length) return
    if (pending && candidates.some((c) => c.master === pending)) { setMasterId(pending); clearPending(); return }
    if (!candidates.some((c) => c.master === masterId)) setMasterId(candidates[0].master)
  }, [candidates, pending]) // eslint-disable-line react-hooks/exhaustive-deps
  const name = (id: string) => projects.find((p) => p.id === id)?.officialName ?? id

  if (maps === null || !mdLoaded || !exLoaded) return <div className="im-page"><div className="im-skeleton" style={{ height: 240 }} /></div>
  if (!candidates.length) return <div className="im-page"><div className="im-card im-empty" style={{ padding: 24 }}>این پروژهٔ ریسک هنوز به یک پروژهٔ مادر در «اطلاعات پایه» نگاشت نشده است؛ تحلیل کمی از برنامهٔ زمان‌بندی همان پروژه استفاده می‌کند.</div></div>
  return (
    <div className="im-page fn-root mt-root ex-root" style={{ ['--im-accent' as string]: '#ec4899', display: 'grid', gap: 12, background: 'transparent' }}>
      <div className="im-card" style={{ padding: '10px 14px', display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <Dices size={18} aria-hidden />
        <b>تحلیل کمی زمان و هزینه</b>
        {candidates.length > 1
          ? <select className="im-select-pill" value={masterId} onChange={(e) => setMasterId(e.target.value)} aria-label="پروژه" style={{ width: 'auto' }}>{candidates.map((c) => <option key={c.master} value={c.master}>{name(c.master)}</option>)}</select>
          : <span className="im-helper" style={{ margin: 0 }}>{name(candidates[0].master)}</span>}
        <span style={{ flex: 1 }} />
        <div role="tablist" aria-label="سطح تحلیل" style={{ display: 'inline-flex', gap: 4 }}>
          {([['project', 'پروژه'], ['portfolio', 'سبد پروژه‌ها']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={mode === k} className={`im-btn im-btn-sm${mode === k ? ' im-btn-primary' : ''}`} onClick={() => setMode(k)}>{l}</button>)}
        </div>
        <button className="im-btn im-btn-sm" onClick={() => useModuleStore.getState().enterModule('scheduling')}><CalendarClock size={14} /> برنامه‌ریزی و کنترل زمان</button>
      </div>
      {mode === 'portfolio' ? <QuantPortfolio names={Object.fromEntries(candidates.map((c) => [c.master, name(c.master)]))} /> : masterId && <QuantModel projectId={masterId} />}
    </div>
  )
}

function QuantModel({ projectId }: { projectId: string }) {
  const m = useScheduleModel(projectId)
  if (m.st.loading && m.st.versions.length === 0) return <div className="im-skeleton" style={{ height: 240 }} />
  if (m.empty) return (
    <div className="im-card im-empty" style={{ padding: 28, display: 'grid', gap: 8, justifyItems: 'center', textAlign: 'center' }}>
      <b>برای این پروژه برنامهٔ زمان‌بندی ثبت نشده است.</b>
      <span className="im-helper" style={{ margin: 0 }}>شبیه‌سازی روی شبکهٔ واقعی برنامه انجام می‌شود؛ ابتدا برنامه را در ماژول «برنامه‌ریزی و کنترل زمان» وارد و تأیید کنید.</span>
      <button className="im-btn im-btn-primary" onClick={() => useModuleStore.getState().enterModule('scheduling')}>رفتن به برنامه‌ریزی</button>
    </div>
  )
  return <QuantBody m={m} />
}

function QuantBody({ m }: { m: LiveModel }) {
  const st = useSchedulingStore()
  const acts = m.cur!.activities.filter((a) => a.type === 'task' && (m.forecast.byId.get(a.id)?.status ?? 'not_started') !== 'complete')
  const byUid = useMemo(() => new Map(m.cur!.activities.map((a) => [a.uid, a])), [m.cur])
  const [iterations, setIterations] = useState(2000), [seed, setSeed] = useState(12345)
  const [res, setRes] = useState<McResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [drUid, setDrUid] = useState(''), [dr, setDr] = useState({ min: 0, likely: 0, max: 0 }), [drQ, setDrQ] = useState('')
  const [ev, setEv] = useState(EMPTY_EVENT), [evQ, setEvQ] = useState('')
  const can = st.canEdit
  const [cp, setCp] = useState<CostParams>(st.costParams ?? { variableShare: 0, indirectPerDay: 0, targetFinish: null, targetCost: null })
  const [cpDirty, setCpDirty] = useState(false)
  const editCp = (patch: Partial<CostParams>) => { setCp({ ...cp, ...patch }); setCpDirty(true) }

  const options = useMemo(() => { const n = drQ.trim().toLowerCase(); return acts.filter((a) => !n || `${a.code} ${a.name}`.toLowerCase().includes(n)).slice(0, 80) }, [acts, drQ])
  const evOptions = useMemo(() => { const n = evQ.trim().toLowerCase(); return acts.filter((a) => !n || `${a.code} ${a.name}`.toLowerCase().includes(n)).slice(0, 80) }, [acts, evQ])
  const pickAct = (uid: string) => { setDrUid(uid); const a = byUid.get(uid); const r = m.forecast.byId.get(a?.id ?? ''); const dur = a ? (a.remDuration ?? a.origDuration) : 0; const ex = st.durationRisks.find((x) => x.uid === uid); setDr(ex ? { min: ex.min, likely: ex.likely, max: ex.max } : { min: Math.max(0, Math.round(dur * 0.8)), likely: dur, max: Math.round(dur * 1.5) }); void r }
  const drOk = drUid && dr.min >= 0 && dr.min <= dr.likely && dr.likely <= dr.max
  // one register: the risk is chosen from the risk module, which also gives its chance; the effect on the plan is entered here
  const taken = new Set(st.riskEvents.map((e) => e.riskId)), choices = (st.register ?? []).filter((r) => r.alive && !taken.has(r.id)), unknown = !!st.register && !!ev.title.trim() && !ev.riskId
  const nameEvent = (title: string) => { const r = choices.find((x) => x.title === title.trim()); setEv({ ...ev, title, riskId: r?.id ?? null, probability: r?.probability ?? ev.probability }) }
  const joinEvent = (e: RiskEvent, id: string) => { const r = choices.find((x) => x.id === id); if (r) void st.saveRiskEvent({ ...e, riskId: r.id, title: r.title, probability: r.probability }) }
  const evOk = !unknown && ev.title.trim() && ev.probability > 0 && ev.probability <= 1 && ev.dMin <= ev.dLikely && ev.dLikely <= ev.dMax && ev.cMin <= ev.cLikely && ev.cLikely <= ev.cMax && ev.uids.length > 0

  const run = () => {
    setBusy(true)
    setTimeout(() => {
      const r = runMonteCarlo({ schedule: { activities: m.cur!.activities, relations: m.cur!.relations, calendar: m.calendar, calendars: m.calendars, mode: 'forecast', dataDate: m.dataDate }, durationRisks: st.durationRisks, events: st.riskEvents, iterations, seed, costParams: cp })
      setRes(r); setBusy(false)
    }, 30)
  }
  const save = async () => { if (res?.ok) await st.saveSimulation(m.currentV!.id, res.seed, res.iterations, { durationRisks: st.durationRisks.length, events: st.riskEvents.length, dataDate: m.dataDate, costParams: cp }, res as unknown as Record<string, unknown>) }

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div className="im-card" style={{ padding: '10px 14px', fontSize: 12.5 }}>
        <b>این تحلیل فقط با ورودی‌هایی که خودتان تعریف می‌کنید انجام می‌شود</b> <Hint id="mc-sim" /> — هیچ احتمال یا اثری به‌صورت خودکار یا هوشمند ساخته نمی‌شود. برنامه با منطق واقعی شبکه (روابط، تقویم، تاریخ وضعیت {d(m.dataDate)}) هزاران بار حل می‌شود.
      </div>

      <Section title={<span>عدم‌قطعیت مدت فعالیت‌ها <Hint id="mc-duration" /></span>} hint="کمینه، محتمل‌ترین و بیشینهٔ مدت باقی‌مانده (روز کاری)" flush>
        {st.durationRisks.length > 0 && <table className="ex-lines"><thead><tr><th>فعالیت</th><th className="num">کمینه</th><th className="num">محتمل</th><th className="num">بیشینه</th><th /></tr></thead><tbody>
          {st.durationRisks.map((r) => { const a = byUid.get(r.uid); return <tr key={r.uid}><td><b className="fn-code">{a?.code ?? '—'}</b> {a?.name ?? 'فعالیت در این نسخه نیست'}</td><td className="num">{fa(r.min, 1)}</td><td className="num">{fa(r.likely, 1)}</td><td className="num">{fa(r.max, 1)}</td><td>{can && <button className="im-btn im-btn-sm im-btn-danger" aria-label="حذف" onClick={() => void st.removeDurationRisk(r.uid)}><Trash2 size={12} /></button>}</td></tr> })}
        </tbody></table>}
        {can && (
          <div style={{ padding: 10, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <label className="ex-lab">جست‌وجو<input value={drQ} onChange={(e) => setDrQ(e.target.value)} dir="auto" style={{ width: 140 }} /></label>
            <label className="ex-lab" style={{ minWidth: 240 }}>فعالیت<select value={drUid} onChange={(e) => pickAct(e.target.value)}><option value="">— انتخاب —</option>{options.map((a) => <option key={a.uid} value={a.uid}>{a.code} — {a.name.slice(0, 50)}</option>)}</select></label>
            {(['min', 'likely', 'max'] as const).map((k) => <label key={k} className="ex-lab">{k === 'min' ? 'کمینه' : k === 'likely' ? 'محتمل' : 'بیشینه'}<input type="number" min={0} step="0.5" value={dr[k]} onChange={(e) => setDr({ ...dr, [k]: Number(e.target.value) })} style={{ width: 70 }} /></label>)}
            <button className="im-btn im-btn-primary im-btn-sm" disabled={!drOk} onClick={() => void st.saveDurationRisk(drUid, dr.min, dr.likely, dr.max).then(() => setDrUid(''))}><Plus size={13} /> ثبت</button>
          </div>
        )}
      </Section>

      <Section title={<span>رویدادهای ریسکی <Hint id="mc-event" /></span>} hint="ریسک و احتمال آن از فهرست ریسک پروژه؛ تأخیر (روز کاری) و هزینه (ریال) در صورت وقوع" flush>
        {st.riskEvents.length > 0 && <table className="ex-lines"><thead><tr><th>رویداد</th><th className="num">احتمال</th><th>تأخیر (کمینه/محتمل/بیشینه)</th><th>هزینه</th><th>فعالیت‌ها</th><th /></tr></thead><tbody>
          {st.riskEvents.map((e: RiskEvent) => <tr key={e.id}><td>{e.code && <><b className="fn-code">{e.code}</b> </>}{e.title}{e.over ? <Chip tone="neutral">در ماژول ریسک بسته یا محقق شده</Chip> : !e.active && <Chip tone="neutral">غیرفعال</Chip>}
            {!e.riskId && st.register && <> <Chip tone="neutral">خارج از فهرست ریسک</Chip>{can && choices.length > 0 && <select aria-label={`اتصال «${e.title}» به فهرست ریسک`} value="" onChange={(x) => joinEvent(e, x.target.value)} style={{ maxWidth: 190 }}><option value="">— اتصال به ریسک —</option>{choices.map((r) => <option key={r.id} value={r.id}>{r.code} — {r.title.slice(0, 50)}</option>)}</select>}</>}</td><td className="num">{fa(e.probability * 100, 0)}٪</td><td>{fa(e.days.min, 1)} / {fa(e.days.likely, 1)} / {fa(e.days.max, 1)}</td><td>{e.cost.max > 0 ? `${money(e.cost.min)} / ${money(e.cost.likely)} / ${money(e.cost.max)}` : '—'}</td><td className="sub" style={{ whiteSpace: 'normal' }}>{e.activityUids.map((u) => byUid.get(u)?.code ?? '?').join('، ')}</td>
            <td style={{ whiteSpace: 'nowrap' }}>{can && <><button className="im-btn im-btn-sm" disabled={e.over} onClick={() => void st.saveRiskEvent({ ...e, active: !e.active })}>{e.active ? 'غیرفعال' : 'فعال'}</button> <button className="im-btn im-btn-sm im-btn-danger" aria-label="حذف" onClick={() => void st.removeRiskEvent(e.id)}><Trash2 size={12} /></button></>}</td></tr>)}
        </tbody></table>}
        {can && (
          <div style={{ padding: 10, display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <label className="ex-lab" style={{ flex: '1 1 220px' }}>عنوان رویداد<input value={ev.title} onChange={(e) => nameEvent(e.target.value)} dir="auto" list="sch-risk-titles" /></label>
              <datalist id="sch-risk-titles">{choices.map((r) => <option key={r.id} value={r.title} />)}</datalist>
              <label className="ex-lab">احتمال (۰ تا ۱)<input type="number" min={0} max={1} step="0.05" value={ev.probability} disabled={!!ev.riskId} title={ev.riskId ? 'از آخرین ارزیابی همین ریسک خوانده می‌شود' : undefined} onChange={(e) => setEv({ ...ev, probability: Number(e.target.value) })} style={{ width: 80 }} /></label>
              {(['dMin', 'dLikely', 'dMax'] as const).map((k, i) => <label key={k} className="ex-lab">تأخیر {['کمینه', 'محتمل', 'بیشینه'][i]}<input type="number" min={0} step="0.5" value={ev[k]} onChange={(e) => setEv({ ...ev, [k]: Number(e.target.value) })} style={{ width: 70 }} /></label>)}
              {(['cMin', 'cLikely', 'cMax'] as const).map((k, i) => <label key={k} className="ex-lab">هزینه {['کمینه', 'محتمل', 'بیشینه'][i]}<input type="number" min={0} value={ev[k]} onChange={(e) => setEv({ ...ev, [k]: Number(e.target.value) })} style={{ width: 110 }} /></label>)}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <label className="ex-lab">جست‌وجوی فعالیت<input value={evQ} onChange={(e) => setEvQ(e.target.value)} dir="auto" style={{ width: 140 }} /></label>
              <label className="ex-lab" style={{ minWidth: 260 }}>فعالیت‌های اثرپذیر ({fa(ev.uids.length)})<select value="" onChange={(e) => { const u = e.target.value; if (u && !ev.uids.includes(u)) setEv({ ...ev, uids: [...ev.uids, u] }) }}><option value="">— افزودن فعالیت —</option>{evOptions.map((a) => <option key={a.uid} value={a.uid}>{a.code} — {a.name.slice(0, 50)}</option>)}</select></label>
              {ev.uids.map((u) => <Chip key={u} tone="neutral"><button type="button" onClick={() => setEv({ ...ev, uids: ev.uids.filter((x) => x !== u) })} aria-label="حذف از فهرست" style={{ all: 'unset', cursor: 'pointer' }}>{byUid.get(u)?.code ?? '?'} ×</button></Chip>)}
              <button className="im-btn im-btn-primary im-btn-sm" disabled={!evOk} onClick={() => void st.saveRiskEvent({ riskId: ev.riskId, title: ev.title.trim(), probability: ev.probability, days: { min: ev.dMin, likely: ev.dLikely, max: ev.dMax }, cost: { min: ev.cMin, likely: ev.cLikely, max: ev.cMax }, activityUids: ev.uids, active: true }).then(() => setEv(EMPTY_EVENT))}><Plus size={13} /> ثبت رویداد</button>
              {unknown && <span className="im-helper" style={{ margin: 0 }}>ریسک بازی با این عنوان در ماژول ریسک نیست؛ از فهرست انتخاب کنید یا ابتدا آن را در «شناسایی و ثبت» ثبت کنید.</span>}
            </div>
          </div>
        )}
      </Section>

      <Section title={<span>همبستگی هزینه با زمان <Hint id="mc-costtime" /></span>} hint="بخشی از هزینه که با طولانی‌شدن فعالیت بالا می‌رود + سربار روزانهٔ پروژه + اهداف">
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label className="ex-lab">سهم هزینهٔ وابسته به مدت (٪) <Hint id="mc-var" /><input type="number" min={0} max={100} step="5" disabled={!can} value={Math.round(cp.variableShare * 100)} onChange={(e) => editCp({ variableShare: Math.min(1, Math.max(0, Number(e.target.value) / 100)) })} style={{ width: 90 }} /></label>
          <label className="ex-lab">سربار هر روز کاری (ریال) <Hint id="mc-indirect" /><input type="number" min={0} disabled={!can} value={cp.indirectPerDay} onChange={(e) => editCp({ indirectPerDay: Math.max(0, Number(e.target.value)) })} style={{ width: 150 }} /></label>
          <label className="ex-lab">تاریخ هدف پایان<JalaliDateInput value={cp.targetFinish ?? ''} onChange={(v) => editCp({ targetFinish: v || null })} /></label>
          <label className="ex-lab">بودجهٔ هدف (ریال)<input type="number" min={0} disabled={!can} value={cp.targetCost ?? ''} onChange={(e) => editCp({ targetCost: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) })} style={{ width: 170 }} /></label>
          {can && <button className="im-btn im-btn-sm" disabled={!cpDirty} onClick={() => void st.saveCostParams(cp).then((ok) => ok && setCpDirty(false))}>ذخیرهٔ پارامترها</button>}
        </div>
        <p className="im-helper" style={{ margin: '6px 0 0' }}>با مقدار صفر برای هر دو، هزینه به زمان وابسته نیست (مدل ساده). این اعداد را خودتان تعیین می‌کنید؛ سامانه چیزی حدس نمی‌زند.</p>
      </Section>

      <Section title="اجرای شبیه‌سازی">
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label className="ex-lab">تعداد تکرار<select value={iterations} onChange={(e) => setIterations(Number(e.target.value))}>{[500, 1000, 2000, 5000, 10000].map((n) => <option key={n} value={n}>{fa(n)}</option>)}</select></label>
          <label className="ex-lab">دانهٔ تصادف <Hint id="mc-seed" /><input type="number" value={seed} onChange={(e) => setSeed(Math.round(Number(e.target.value)) || 1)} style={{ width: 100 }} /></label>
          <button className="im-btn im-btn-primary" disabled={busy} onClick={run}><Dices size={14} /> {busy ? 'در حال محاسبه…' : 'اجرا'}</button>
          {res?.ok && can && <button className="im-btn im-btn-sm" onClick={() => void save()}>ذخیرهٔ نتیجه</button>}
        </div>
      </Section>

      {res && (
        <>
          {res.warnings.length > 0 && <div className="im-card" style={{ padding: '8px 12px', fontSize: 12.5 }}>{res.warnings.slice(0, 5).map((w) => <div key={w}>⚠ {w}</div>)}</div>}
          {res.ok && (
            <>
              <div className="fn-kpis">
                <KpiCard i={0} label="پیش‌بینی قطعی" value={d(res.deterministicFinish)} sub="بدون عدم‌قطعیت" />
                <KpiCard i={1} label={<span>P50 <Hint id="p50" /></span>} value={d(res.finish.p50)} sub={res.reserveDays.p50 == null ? undefined : `${res.reserveDays.p50 >= 0 ? '+' : ''}${fa(res.reserveDays.p50)} روز`} />
                <KpiCard i={2} label={<span>P80 <Hint id="p80" /></span>} value={d(res.finish.p80)} sub={res.reserveDays.p80 == null ? undefined : `ذخیرهٔ زمانی ${fa(res.reserveDays.p80)} روز`} tone={(res.reserveDays.p80 ?? 0) > 0 ? 'warn' : 'good'} />
                <KpiCard i={3} label={<span>P90 <Hint id="p90" /></span>} value={d(res.finish.p90)} sub={res.reserveDays.p90 == null ? undefined : `${fa(res.reserveDays.p90)} روز`} tone={(res.reserveDays.p90 ?? 0) > 0 ? 'bad' : 'good'} />
              </div>
              {res.cost && (
                <div className="fn-kpis">
                  <KpiCard i={0} label="هزینهٔ باقی‌ماندهٔ پایه (ریال)" value={money(res.cost.base)} />
                  <KpiCard i={1} label="هزینه P50" value={money(res.cost.p50)} />
                  <KpiCard i={2} label="هزینه P80" value={money(res.cost.p80)} sub={`ذخیره ${money(res.cost.reserveP80)}`} tone="warn" />
                  <KpiCard i={3} label="هزینه P90" value={money(res.cost.p90)} tone="bad" />
                </div>
              )}
              {res.costTime && (
                <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
                  <Tile title={<span>پراکندگی هزینه–تاریخ پایان <Hint id="mc-costtime" /></span>} hint={`همبستگی ${fa(res.costTime.correlation, 2)}`}>
                    <div style={{ height: 230 }} dir="ltr"><ResponsiveContainer width="100%" height="100%"><ScatterChart margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid {...gridProps} />
                      <XAxis type="number" dataKey="x" name="پایان" domain={['dataMin', 'dataMax']} tickFormatter={(v) => jalaliText(new Date(Number(v) * 86400000).toISOString().slice(0, 10))} {...axisProps} />
                      <YAxis type="number" dataKey="y" name="هزینه" tickFormatter={(v) => fa(Math.round(Number(v) / 1e9)) + 'م'} {...axisProps} width={50} />
                      <Tooltip formatter={(v, n) => [n === 'پایان' ? jalaliText(new Date(Number(v) * 86400000).toISOString().slice(0, 10)) : money(Number(v)), String(n)]} />
                      <Scatter data={res.costTime.scatter.map((p) => ({ x: Date.parse(p.date) / 86400000, y: p.cost }))} fill={PB.violet ?? PB.blue} isAnimationActive={false} />
                    </ScatterChart></ResponsiveContainer></div>
                  </Tile>
                  <Tile title={<span>احتمال رسیدن به اهداف <Hint id="mc-joint" /></span>} hint="تاریخ هدف و بودجهٔ هدف را در بخش بالا وارد کنید">
                    {res.costTime.pFinish == null && res.costTime.pCost == null ? <p className="im-helper" style={{ margin: 0 }}>هدفی وارد نشده است.</p> : (
                      <div className="fn-kpis">
                        {res.costTime.pFinish != null && <KpiCard i={0} label="تا تاریخ هدف" value={`${fa(res.costTime.pFinish * 100, 0)}٪`} tone={res.costTime.pFinish >= 0.8 ? 'good' : res.costTime.pFinish >= 0.5 ? 'warn' : 'bad'} />}
                        {res.costTime.pCost != null && <KpiCard i={1} label="در بودجهٔ هدف" value={`${fa(res.costTime.pCost * 100, 0)}٪`} tone={res.costTime.pCost >= 0.8 ? 'good' : res.costTime.pCost >= 0.5 ? 'warn' : 'bad'} />}
                        {res.costTime.pJoint != null && <KpiCard i={2} label="هر دو با هم" value={`${fa(res.costTime.pJoint * 100, 0)}٪`} tone={res.costTime.pJoint >= 0.8 ? 'good' : res.costTime.pJoint >= 0.5 ? 'warn' : 'bad'} sub="هم‌زمان در تاریخ و بودجه" />}
                      </div>
                    )}
                  </Tile>
                </div>
              )}
              <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
                <Tile title="توزیع تاریخ پایان پروژه" hint={`${fa(res.iterations)} اجرا · دانهٔ ${res.seed}`}>
                  <div style={{ height: 230 }} dir="ltr"><ResponsiveContainer width="100%" height="100%"><BarChart data={res.histogram.map((h) => ({ x: jalaliText(h.date), n: h.count, date: h.date }))} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid {...gridProps} /><XAxis dataKey="x" {...axisProps} interval="preserveStartEnd" /><YAxis {...axisProps} width={34} />
                    <Tooltip formatter={(v) => [fa(Number(v)), 'تعداد اجرا']} />
                    <Bar dataKey="n" fill={PB.teal} radius={[3, 3, 0, 0]} isAnimationActive={false} />
                    {res.finish.p80 && <ReferenceLine x={jalaliText(res.histogram.find((h) => h.date >= res.finish.p80!)?.date ?? res.finish.p80)} stroke={PB.coral} strokeDasharray="4 3" label={{ value: 'P80', fontSize: 10, fill: PB.coral }} />}
                  </BarChart></ResponsiveContainer></div>
                </Tile>
                <Tile title={<span>حساسیت فعالیت‌ها <Hint id="mc-sensitivity" /></span>} hint="همبستگی مدت با تاریخ پایان">
                  {res.sensitivity.length === 0 ? <p className="im-helper" style={{ margin: 0 }}>فعالیتی با اثر قابل‌توجه یافت نشد.</p> : <HBars data={res.sensitivity.slice(0, 10).map((s) => ({ name: s.code, value: Math.max(0, s.correlation) * 100, color: s.criticalityIndex > 0.5 ? PB.coral : PB.blue }))} fmt={(v) => `${fa(v, 0)}٪`} h={Math.max(150, Math.min(10, res.sensitivity.length) * 30 + 20)} />}
                </Tile>
              </div>
              <Section title="شاخص بحرانی بودن و رویدادها" flush>
                <table className="ex-lines"><thead><tr><th>فعالیت</th><th className="num">همبستگی با پایان</th><th className="num">شاخص بحرانی بودن</th></tr></thead><tbody>
                  {res.sensitivity.map((s) => <tr key={s.uid}><td><b className="fn-code">{s.code}</b> {s.name}</td><td className="num">{fa(s.correlation, 2)}</td><td className="num">{fa(s.criticalityIndex * 100, 0)}٪</td></tr>)}
                  {res.eventHits.map((e) => <tr key={e.id}><td colSpan={2}>رویداد «{e.title}»</td><td className="num">وقوع در {fa(e.hitRate * 100, 0)}٪ اجراها</td></tr>)}
                </tbody></table>
              </Section>
            </>
          )}
        </>
      )}
      {st.simulations.length > 0 && (
        <Section title="نتایج ذخیره‌شدهٔ قبلی" flush>
          <table className="ex-lines"><thead><tr><th>زمان</th><th className="num">تکرار</th><th>دانه</th><th>P50</th><th>P80</th><th>P90</th></tr></thead><tbody>
            {st.simulations.map((s) => { const r = s.result as unknown as McResult; return <tr key={s.id}><td className="sub">{new Date(s.createdAt).toLocaleString('fa-IR')}</td><td className="num">{fa(s.iterations)}</td><td>{s.seed}</td><td>{d(r.finish?.p50 ?? null)}</td><td>{d(r.finish?.p80 ?? null)}</td><td>{d(r.finish?.p90 ?? null)}</td></tr> })}
          </tbody></table>
        </Section>
      )}
    </div>
  )
}
