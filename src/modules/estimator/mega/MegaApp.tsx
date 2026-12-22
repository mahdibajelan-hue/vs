import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowRight, Check, Copy, FileText, Layers3, Loader2, Plus, Printer, Save, SlidersHorizontal, Trash2, TrendingUp, Workflow } from 'lucide-react'
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { supabase } from '../../../lib/supabaseClient'
import { BORDER, INK, INK_SOFT, MUTED_FG, SAFETY, SURFACE, SURFACE_2, SAFETY_INK } from '../lib/theme'
import { Card, CardTitle, Field, Kpi, Segmented, TextField, Toggle } from '../components/ui'
import { calculate, DEFAULT_INPUTS, GROUP_FA, KIND, KINDS, newComponent, type Component, type FieldDef, type Kind, type MegaInputs, type Priced } from './engine'
import { DEFAULT_FIN, feasibility, tornado, type FinInputs } from './feasibility'
import { faInt, GROUP_COLOR, GROUP_ORDER, KindIcon, mNum, pct, rialB, toFa, usdM } from './format'
import { CHAIN_STYLE, ChainSchematic } from './ChainSchematic'
import { MegaReport, REPORT_STYLE } from './MegaReport'

interface PlanRow { id: string; name: string; description: string | null; total_usd: number | null; updated_at: string }
interface Plan { id?: string; name: string; description: string; inputs: MegaInputs; components: Component[]; fin: FinInputs }
type Tab = 'build' | 'basis' | 'feas' | 'report'

/** a sample mega-project to start from: offshore wells and platforms, CPF, compression, pumping, pipeline, storage, infrastructure */
function samplePlan(): Plan {
  const mk = (k: Kind, p: Record<string, number | string | boolean>, count = 1, name?: string) => { const c = newComponent(k, name); Object.assign(c.p, p); c.count = count; return c }
  return {
    name: 'نمونهٔ طرح جامع توسعهٔ میدان', description: 'سکوهای سرچاهی و چاه‌های توسعه‌ای دریایی، خط جریانی تا ساحل، واحد متمرکز فرآورش، ایستگاه تقویت فشار گاز همراه، تلمبه‌خانه و خط لولهٔ صادراتی تا پایانه، مخازن، راه و ابنیهٔ پشتیبانی.',
    inputs: { ...DEFAULT_INPUTS },
    components: [
      mk('platform', { company: 'icofc', platformKind: 'wellhead', jacketTon: 1500, topsideTon: 1200, bpd: 25000 }, 2, 'سکوی سرچاهی'),
      mk('well', { wellKind: 'offshoreOilDev', days: 100 }, 12, 'چاه توسعه‌ای دریایی'),
      mk('flowline', { place: 'offshore', sizeIn: '16', wall: 'XS', lengthKm: 30 }, 1, 'خط جریانی دریایی تا ساحل'),
      mk('cpf', { bpd: 50000, psi: '180', gor: 4000, head: '50', api: '1' }, 1, 'واحد متمرکز فرآورش'),
      mk('compressorStation', { mmscmd: 6, p1Bar: 12, p2Bar: 70, units: 2 }, 1, 'تقویت فشار گاز همراه'),
      mk('pumpStation', { kbpd: 50, headBar: 70, pumps: '2' }, 1, 'تلمبه‌خانهٔ صادراتی'),
      mk('pipelineOnshore', { sizeIn: '24', wall: 'STD', lengthKm: 120 }, 1, 'خط لولهٔ صادرات نفت'),
      mk('tanks', { kbbl: 500, roof: 'floating' }, 3, 'مخزن ذخیرهٔ نفت خام'),
      mk('telecom', { lengthKm: 150 }, 1),
      mk('road', { terrain: 'plain', lengthKm: 25, lanes: 2 }, 1, 'جادهٔ دسترسی'),
      mk('building', { use: 'misc', m2: 2500 }, 1, 'ساختمان اداری و اقامتی'),
      mk('land', {}, 1),
    ],
    fin: { ...DEFAULT_FIN, oilBpd: 50000, gasMmscfd: 0, oilUsdPerBbl: 65 },
  }
}
const emptyPlan = (): Plan => ({ name: 'طرح تازه', description: '', inputs: { ...DEFAULT_INPUTS }, components: [], fin: { ...DEFAULT_FIN } })

/**
 * «طرح‌های جامع»: estimate a mega-project made of many facilities, by the NIOC guide's method for each, then judge it
 * (cash flows, NPV, IRR) and print a report. The plan is saved per person (est_mega_plans).
 */
export function MegaApp() {
  const [rows, setRows] = useState<PlanRow[] | null>(null)
  const [plan, setPlan] = useState<Plan | null>(null)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')
  const [tab, setTab] = useState<Tab>('build')

  const loadList = useCallback(async () => {
    const { data } = await supabase.from('est_mega_plans').select('id, name, description, total_usd, updated_at').order('updated_at', { ascending: false })
    setRows((data ?? []) as PlanRow[])
  }, [])
  useEffect(() => { void loadList() }, [loadList])

  const open = async (id: string) => {
    const { data } = await supabase.from('est_mega_plans').select('*').eq('id', id).maybeSingle()
    if (!data) return
    setPlan({ id: data.id, name: data.name, description: data.description ?? '', inputs: { ...DEFAULT_INPUTS, ...(data.inputs ?? {}) }, components: (data.components ?? []) as Component[], fin: { ...DEFAULT_FIN, ...(data.fin ?? {}) } })
    setDirty(false); setTab('build')
  }
  const start = (p: Plan) => { setPlan(p); setDirty(true); setTab('build') }
  const patch = (fn: (p: Plan) => Plan) => { setPlan((p) => (p ? fn(p) : p)); setDirty(true) }

  const res = useMemo(() => (plan ? calculate(plan.components, plan.inputs) : null), [plan])
  const fin = useMemo(() => (plan && res ? feasibility(res.total, res.spend, plan.fin) : null), [plan, res])
  const bars = useMemo(() => (plan && res && fin?.hasRevenue ? tornado(res.total, res.spend, plan.fin) : []), [plan, res, fin])

  const save = async () => {
    if (!plan || !res) return
    setSaving(true)
    const row = { name: plan.name.trim() || 'طرح بی‌نام', description: plan.description, inputs: plan.inputs, components: plan.components, fin: plan.fin, total_usd: Math.round(res.total) }
    const q = plan.id ? supabase.from('est_mega_plans').update(row).eq('id', plan.id).select('id').single() : supabase.from('est_mega_plans').insert(row).select('id').single()
    const { data, error } = await q
    setSaving(false)
    if (error) { setMsg('ذخیره نشد'); return }
    setPlan((p) => (p ? { ...p, id: (data as { id: string }).id } : p)); setDirty(false); setMsg('ذخیره شد'); setTimeout(() => setMsg(''), 2000)
    void loadList()
  }
  const remove = async (id: string) => {
    await supabase.from('est_mega_plans').delete().eq('id', id)
    void loadList()
  }

  // ---------------------------------------------------------------- the list
  if (!plan || !res || !fin) {
    return (
      <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-4">
        <style>{CHAIN_STYLE}{MEGA_STYLE}</style>
        <Card>
          <CardTitle icon={<Workflow size={16} />} title="طرح‌های جامع (مگاپروژه)" hint="طرحی که از چند تأسیسات ساخته شده است: سکو، چاه، فرآورش، تقویت فشار، خط لوله، مخازن، راه و ابنیه، مخابرات و تحصیل اراضی. هر بخش با روش همان فصل از راهنمای برآورد شرکت ملی نفت ایران قیمت می‌شود." />
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="est-btn is-primary" onClick={() => start(samplePlan())}><Layers3 size={15} /> شروع از نمونهٔ طرح جامع</button>
            <button type="button" className="est-btn is-ghost" onClick={() => start(emptyPlan())}><Plus size={15} /> طرح خالی</button>
          </div>
        </Card>
        {rows === null ? <div className="flex justify-center p-8"><Loader2 className="animate-spin" style={{ color: SAFETY_INK }} /></div> : rows.length === 0 ? (
          <p className="text-center text-sm" style={{ color: MUTED_FG }}>هنوز طرحی ذخیره نشده است.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {rows.map((r) => (
              <div key={r.id} className="mg-plan est-card">
                <button type="button" className="min-w-0 flex-1 text-right" onClick={() => void open(r.id)}>
                  <b className="block truncate text-sm" style={{ color: INK }}>{r.name}</b>
                  <span className="block truncate text-[11.5px]" style={{ color: MUTED_FG }}>{r.description || '—'}</span>
                  <span className="est-mono mt-1 block text-[13px]" style={{ color: SAFETY_INK }}>{r.total_usd ? usdM(Number(r.total_usd)) : '—'}</span>
                </button>
                <button type="button" className="est-btn is-quiet" aria-label={`حذف ${r.name}`} onClick={() => { if (confirm(`طرح «${r.name}» حذف شود؟`)) void remove(r.id) }}><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
        )}
      </div>
    )
  }

  // ---------------------------------------------------------------- the plan
  const tabs: [Tab, string, typeof Workflow][] = [['build', 'ترکیب طرح', Workflow], ['basis', 'مبانی برآورد', SlidersHorizontal], ['feas', 'طرح توجیهی', TrendingUp], ['report', 'گزارش', FileText]]
  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4">
      <style>{CHAIN_STYLE}{MEGA_STYLE}{REPORT_STYLE}</style>
      <div className="no-print flex flex-wrap items-center gap-2">
        <button type="button" className="est-btn is-quiet" onClick={() => { if (!dirty || confirm('تغییرات ذخیره نشده‌اند. بازگشت؟')) { setPlan(null); void loadList() } }}><ArrowRight size={15} /> فهرست طرح‌ها</button>
        <input className="est-input mg-title" value={plan.name} onChange={(e) => patch((p) => ({ ...p, name: e.target.value }))} aria-label="نام طرح" />
        <span className="flex-1" />
        {msg && <span className="text-xs" style={{ color: SAFETY_INK }}>{msg}</span>}
        <button type="button" className="est-btn is-primary" disabled={saving || !dirty} onClick={() => void save()}>{saving ? <Loader2 size={14} className="animate-spin" /> : dirty ? <Save size={14} /> : <Check size={14} />} {dirty ? 'ذخیره' : 'ذخیره شده'}</button>
      </div>

      <div className="no-print mg-tabs" role="tablist">
        {tabs.map(([k, l, I]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'is-on' : ''} onClick={() => setTab(k)}><I size={14} /> {l}</button>)}
      </div>

      <div className="no-print grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi icon={<Layers3 size={16} />} label="هزینهٔ کل سرمایه‌ای" value={<span className="est-mono">{mNum(res.total, 0)} <small>M$</small></span>} sub={rialB(res.totalRial)} tone={SAFETY} />
        <Kpi icon={<Workflow size={16} />} label="هزینهٔ مستقیم" value={<span className="est-mono">{mNum(res.direct, 0)} <small>M$</small></span>} sub={`${faInt(res.items.length)} قلم`} tone="#4FB6D8" />
        <Kpi icon={<SlidersHorizontal size={16} />} label={`احتیاط P${toFa(plan.inputs.confidence)}`} value={<span className="est-mono">{mNum(res.contingency, 0)} <small>M$</small></span>} sub={`بازهٔ P۱۰–P۹۰: ${mNum(res.risk.p10 + res.buildEscalation, 0)}–${mNum(res.risk.p90 + res.buildEscalation, 0)} M$`} tone="#E9785B" />
        <Kpi icon={<TrendingUp size={16} />} label="ارزش فعلی خالص" value={<span className="est-mono">{fin.hasRevenue ? `${mNum(fin.npv, 0)} M$` : '—'}</span>} sub={fin.hasRevenue ? `IRR ${fin.irr == null ? '—' : pct(fin.irr)}` : 'تولید و قیمت در «طرح توجیهی»'} tone="#8FD18B" />
      </div>

      {tab === 'build' && <BuildTab plan={plan} items={res.items} patch={patch} />}
      {tab === 'basis' && <BasisTab plan={plan} patch={patch} />}
      {tab === 'feas' && <FeasTab plan={plan} patch={patch} f={fin} bars={bars} />}
      {tab === 'report' && (
        <div>
          <div className="no-print mb-3 flex flex-wrap items-center gap-2">
            <button type="button" className="est-btn is-primary" onClick={() => window.print()}><Printer size={15} /> چاپ یا ذخیرهٔ PDF</button>
            <span className="text-xs" style={{ color: MUTED_FG }}>در پنجرهٔ چاپ «ذخیره به‌صورت PDF» را انتخاب کنید.</span>
          </div>
          <MegaReport name={plan.name} description={plan.description} inp={plan.inputs} res={res} fin={plan.fin} f={fin} bars={bars} />
        </div>
      )}
    </div>
  )
}

// ===================================================================================================== build
function BuildTab({ plan, items, patch }: { plan: Plan; items: Priced[]; patch: (fn: (p: Plan) => Plan) => void }) {
  const [open, setOpen] = useState<string | null>(plan.components[0]?.id ?? null)
  const byId = new Map(items.map((x) => [x.id, x]))
  const setComp = (id: string, fn: (c: Component) => Component) => patch((p) => ({ ...p, components: p.components.map((c) => (c.id === id ? fn(c) : c)) }))
  const add = (k: Kind) => { const c = newComponent(k); patch((p) => ({ ...p, components: [...p.components, c] })); setOpen(c.id); requestAnimationFrame(() => document.getElementById(`mg-${c.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })) }
  const ordered = GROUP_ORDER.flatMap((g) => plan.components.filter((c) => KIND[c.kind].group === g))
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="flex min-w-0 flex-col gap-4">
        <Card>
          <CardTitle icon={<Workflow size={16} />} title="زنجیرهٔ طرح" hint="از تولید تا مقصد؛ روی هر بخش بزنید تا مشخصاتش باز شود." />
          <div className="mt-3"><ChainSchematic items={items} selected={open} onSelect={(id) => { setOpen(id); document.getElementById(`mg-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }} /></div>
        </Card>
        {ordered.length === 0 && <p className="text-center text-sm" style={{ color: MUTED_FG }}>از ستون کنار، تأسیسات طرح را اضافه کنید.</p>}
        {ordered.map((c) => {
          const x = byId.get(c.id)
          const def = KIND[c.kind], on = open === c.id
          return (
            <div key={c.id} id={`mg-${c.id}`} className={`mg-comp${on ? ' is-on' : ''}`} style={{ ['--c' as string]: GROUP_COLOR[def.group] }}>
              <div className="mg-comp-head">
                <button type="button" className="mg-comp-toggle" onClick={() => setOpen(on ? null : c.id)} aria-expanded={on}>
                  <span className="mg-node-ico"><KindIcon kind={c.kind} size={16} /></span>
                  <span className="min-w-0 flex-1 text-right">
                    <b className="block truncate text-[13px]" style={{ color: INK }}>{c.name}</b>
                    <small style={{ color: MUTED_FG }}>{def.label} · {def.chapter}</small>
                  </span>
                  <span className="est-mono text-[13px] font-bold" style={{ color: INK }}>{x ? mNum(x.usd) : '—'} <small style={{ color: MUTED_FG }}>M$</small></span>
                </button>
              </div>
              {on && (
                <div className="mg-comp-body">
                  <div className="grid gap-x-4 sm:grid-cols-2">
                    <TextField label="نام" value={c.name} onChange={(v) => setComp(c.id, (o) => ({ ...o, name: v }))} />
                    <Field label="تعداد" value={c.count} min={0} onChange={(v) => setComp(c.id, (o) => ({ ...o, count: Math.max(0, Math.round(v)) }))} />
                    {def.fields.map((fd) => <ParamField key={fd.key} fd={fd} value={c.p[fd.key]} onChange={(v) => setComp(c.id, (o) => ({ ...o, p: { ...o.p, [fd.key]: v } }))} />)}
                  </div>
                  {x && (
                    <div className="mg-method">
                      <p>{x.method}</p>
                      {x.ref && <span className="mg-ref">فصل {toFa(x.ref.chapter)} · جدول {x.ref.table} · صفحهٔ {toFa(x.ref.page)}</span>}
                      {x.warnings.map((w, i) => <p key={i} className="mg-warn">{w}</p>)}
                    </div>
                  )}
                  <div className="mt-2 flex gap-2">
                    <button type="button" className="est-btn is-ghost" onClick={() => { const d = { ...c, id: newComponent(c.kind).id, name: `${c.name} (۲)`, p: { ...c.p } }; patch((p) => ({ ...p, components: [...p.components, d] })); setOpen(d.id) }}><Copy size={13} /> تکرار</button>
                    <button type="button" className="est-btn is-danger" onClick={() => patch((p) => ({ ...p, components: p.components.filter((o) => o.id !== c.id) }))}><Trash2 size={13} /> حذف</button>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
      <aside className="flex flex-col gap-3 lg:sticky lg:top-3 lg:self-start">
        <Card>
          <CardTitle icon={<Plus size={16} />} title="افزودن تأسیسات" />
          {GROUP_ORDER.map((g) => {
            const list = KINDS.filter((k) => k.group === g)
            if (!list.length) return null
            return (
              <div key={g} className="mt-2">
                <p className="mb-1 text-[11px] font-bold" style={{ color: GROUP_COLOR[g] }}>{GROUP_FA[g]}</p>
                <div className="flex flex-wrap gap-1.5">
                  {list.map((k) => <button key={k.kind} type="button" className="mg-add" style={{ ['--c' as string]: GROUP_COLOR[g] }} onClick={() => add(k.kind)}><KindIcon kind={k.kind} size={13} /> {k.label}</button>)}
                </div>
              </div>
            )
          })}
        </Card>
      </aside>
    </div>
  )
}

function ParamField({ fd, value, onChange }: { fd: FieldDef; value: unknown; onChange: (v: number | string | boolean) => void }) {
  if (fd.kind === 'select') {
    return (
      <label className="mb-3 block">
        <span className="mb-1 block text-xs font-medium" style={{ color: INK_SOFT }}>{fd.label}</span>
        <select className="est-input w-full rounded-lg px-2.5 py-2 text-sm" style={{ background: SURFACE_2, border: `1px solid ${BORDER}`, color: INK }} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)}>
          {fd.options?.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
    )
  }
  if (fd.kind === 'bool') return <div className="mb-3"><Toggle label={fd.label} value={value === true} onChange={(v) => onChange(v)} hint={fd.hint} /></div>
  return <Field label={fd.label} unit={fd.unit} value={Number(value ?? 0)} min={fd.min ?? 0} step={fd.step ?? 1} hint={fd.hint} onChange={(v) => onChange(v)} />
}

// ===================================================================================================== basis
function BasisTab({ plan, patch }: { plan: Plan; patch: (fn: (p: Plan) => Plan) => void }) {
  const set = <K extends keyof MegaInputs>(k: K, v: MegaInputs[K]) => patch((p) => ({ ...p, inputs: { ...p.inputs, [k]: v } }))
  const i = plan.inputs
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardTitle icon={<SlidersHorizontal size={16} />} title="قیمت پایه و ارز" hint="هر فصل راهنما قیمت سال خودش را دارد؛ همه به سال پایهٔ طرح برده می‌شوند." />
        <div className="mt-3 grid gap-x-4 sm:grid-cols-2">
          <Field label="سال پایهٔ قیمت" value={i.baseYear} min={1390} onChange={(v) => set('baseYear', Math.round(v))} />
          <Field label="نرخ دلار" unit="ریال" value={i.fxRialPerUsd} onChange={(v) => set('fxRialPerUsd', v)} />
          <Field label="تعدیل سالانهٔ جدول‌های دلاری" unit="٪" value={i.usdEscPct} step={0.5} onChange={(v) => set('usdEscPct', v)} />
          <Field label="تعدیل سالانهٔ جدول‌های ریالی" unit="٪" value={i.rialEscPct} onChange={(v) => set('rialEscPct', v)} />
          <Field label="ضریب منطقه‌ای کارهای ساختمانی" value={i.regionFactor} step={0.05} onChange={(v) => set('regionFactor', v)} hint="فصل ۸ بر پایهٔ ضریب ۱ است؛ ضریب منطقه طبق دستورالعمل سازمان برنامه و بودجه." />
        </div>
      </Card>
      <Card>
        <CardTitle icon={<Layers3 size={16} />} title="هزینه‌های غیرمستقیم، ریسک و زمان" />
        <div className="mt-3 grid gap-x-4 sm:grid-cols-2">
          <Field label="هزینه‌های کارفرما" unit="٪ هزینهٔ مستقیم" value={i.ownerPct} step={0.5} onChange={(v) => set('ownerPct', v)} hint="مدیریت طرح، نظارت، بیمه، راه‌اندازی" />
          <Field label="دورهٔ ساخت" unit="سال" value={i.buildYears} min={1} onChange={(v) => set('buildYears', Math.max(1, Math.round(v)))} />
        </div>
        <p className="mb-1 text-xs" style={{ color: INK_SOFT }}>مرحلهٔ طرح (پهنای عدم قطعیت)</p>
        <Segmented value={i.maturity} onChange={(v) => set('maturity', v)} options={[['concept', 'ایجاد (مفهومی)'], ['feasibility', 'امکان‌سنجی'], ['basic', 'طراحی پایه']]} full />
        <p className="mb-1 mt-3 text-xs" style={{ color: INK_SOFT }}>سطح اطمینان احتیاط</p>
        <Segmented value={String(i.confidence) as '50' | '80' | '90'} onChange={(v) => set('confidence', Number(v) as 50 | 80 | 90)} options={[['50', 'P۵۰'], ['80', 'P۸۰'], ['90', 'P۹۰']]} full />
        <div className="mt-3"><Toggle label="تعدیل قیمت در دورهٔ ساخت" value={i.escalateBuild} onChange={(v) => set('escalateBuild', v)} /></div>
      </Card>
    </div>
  )
}

// ===================================================================================================== feasibility
function FeasTab({ plan, patch, f, bars }: { plan: Plan; patch: (fn: (p: Plan) => Plan) => void; f: ReturnType<typeof feasibility>; bars: ReturnType<typeof tornado> }) {
  const set = <K extends keyof FinInputs>(k: K, v: FinInputs[K]) => patch((p) => ({ ...p, fin: { ...p.fin, [k]: v } }))
  const x = plan.fin
  const data = f.rows.map((r) => ({ y: toFa(r.year), net: Math.round(r.net / 1e6), cum: Math.round(r.cum / 1e6) }))
  const maxAbs = Math.max(1, ...bars.flatMap((b) => [Math.abs(b.low - f.npv), Math.abs(b.high - f.npv)]))
  return (
    <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
      <Card>
        <CardTitle icon={<TrendingUp size={16} />} title="تولید، قیمت و هزینه‌ها" hint="به دلار ثابت سال پایه؛ نرخ تنزیل واقعی." />
        <div className="mt-3 grid grid-cols-2 gap-x-3">
          <Field label="نفت" unit="بشکه/روز" value={x.oilBpd} onChange={(v) => set('oilBpd', v)} />
          <Field label="قیمت نفت" unit="$/bbl" value={x.oilUsdPerBbl} onChange={(v) => set('oilUsdPerBbl', v)} />
          <Field label="گاز" unit="MMSCFD" value={x.gasMmscfd} onChange={(v) => set('gasMmscfd', v)} />
          <Field label="قیمت گاز" unit="$/MMBtu" value={x.gasUsdPerMmbtu} step={0.1} onChange={(v) => set('gasUsdPerMmbtu', v)} />
          <Field label="میعانات" unit="بشکه/روز" value={x.condBpd} onChange={(v) => set('condBpd', v)} />
          <Field label="قیمت میعانات" unit="$/bbl" value={x.condUsdPerBbl} onChange={(v) => set('condUsdPerBbl', v)} />
          <Field label="درآمد دیگر (تعرفه و …)" unit="$/سال" value={x.otherUsdPerYear} onChange={(v) => set('otherUsdPerYear', v)} />
          <Field label="روز تولید در سال" value={x.onstreamDays} onChange={(v) => set('onstreamDays', v)} />
          <Field label="سال‌های رسیدن به اوج" value={x.rampYears} onChange={(v) => set('rampYears', v)} />
          <Field label="سال‌های تولید ثابت" value={x.plateauYears} onChange={(v) => set('plateauYears', v)} />
          <Field label="افت سالانه پس از اوج" unit="٪" value={x.declinePct} onChange={(v) => set('declinePct', v)} />
          <Field label="عمر بهره‌برداری" unit="سال" value={x.lifeYears} onChange={(v) => set('lifeYears', v)} />
          <Field label="هزینهٔ عملیاتی" unit="٪ سرمایه/سال" value={x.opexPctOfCapex} step={0.5} onChange={(v) => set('opexPctOfCapex', v)} />
          <Field label="هزینهٔ عملیاتی ثابت" unit="$/سال" value={x.opexFixedUsd} onChange={(v) => set('opexFixedUsd', v)} />
          <Field label="سهم دولت از درآمد" unit="٪" value={x.royaltyPct} step={0.5} onChange={(v) => set('royaltyPct', v)} />
          <Field label="مالیات بر سود" unit="٪" value={x.taxPct} onChange={(v) => set('taxPct', v)} />
          <Field label="نرخ تنزیل" unit="٪" value={x.discountPct} step={0.5} onChange={(v) => set('discountPct', v)} />
        </div>
      </Card>
      <div className="flex min-w-0 flex-col gap-4">
        {!f.hasRevenue ? (
          <Card><p className="text-sm" style={{ color: MUTED_FG }}>تولید و قیمت فروش را وارد کنید تا جریان نقدی، ارزش فعلی خالص و نرخ بازده داخلی محاسبه شود.</p></Card>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Kpi icon={<TrendingUp size={16} />} label={`NPV @ ${toFa(x.discountPct)}٪`} value={<span className="est-mono">{mNum(f.npv, 0)} M$</span>} tone={f.npv >= 0 ? '#8FD18B' : '#e66767'} />
              <Kpi icon={<TrendingUp size={16} />} label="IRR" value={<span className="est-mono">{f.irr == null ? '—' : pct(f.irr)}</span>} tone="#4FB6D8" />
              <Kpi icon={<TrendingUp size={16} />} label="بازگشت سرمایه" value={<span className="est-mono">{f.paybackYears == null ? '—' : `${toFa(f.paybackYears.toFixed(1))} سال`}</span>} sub="از آغاز ساخت" tone={SAFETY} />
              <Kpi icon={<TrendingUp size={16} />} label="شاخص سودآوری" value={<span className="est-mono">{toFa(f.pi.toFixed(2))}</span>} sub={f.capexPerBoed ? `${faInt(f.capexPerBoed)} $ بر بشکه معادل روزانه` : undefined} tone="#E9785B" />
            </div>
            <Card>
              <CardTitle icon={<TrendingUp size={16} />} title="جریان نقدی سالانه و تجمعی (میلیون دلار)" />
              <div className="mt-2" style={{ height: 260 }} dir="ltr">
                <ResponsiveContainer>
                  <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid stroke={BORDER} strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="y" tick={{ fill: MUTED_FG, fontSize: 10 }} reversed />
                    <YAxis tick={{ fill: MUTED_FG, fontSize: 10 }} width={52} orientation="right" />
                    <Tooltip contentStyle={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 8, fontFamily: 'Vazirmatn', fontSize: 12 }} formatter={(v, n) => [`${toFa(Number(v).toLocaleString('en-US'))} M$`, n === 'net' ? 'خالص سال' : 'تجمعی']} />
                    <Bar dataKey="net" fill="#4FB6D8" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                    <Line dataKey="cum" stroke={SAFETY} strokeWidth={2} dot={false} isAnimationActive={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card>
              <CardTitle icon={<SlidersHorizontal size={16} />} title="حساسیت ارزش فعلی خالص" hint="هر عامل به‌تنهایی ۲۰٪ بالا و پایین می‌رود." />
              <div className="mt-3 flex flex-col gap-2">
                {bars.map((b) => {
                  const lo = Math.min(b.low, b.high) - f.npv, hi = Math.max(b.low, b.high) - f.npv
                  return (
                    <div key={b.key} className="grid items-center gap-2 text-xs" style={{ gridTemplateColumns: '130px 1fr 150px' }}>
                      <span style={{ color: INK_SOFT }}>{b.label}</span>
                      <div className="relative h-4 rounded" style={{ background: SURFACE_2 }}>
                        <i className="absolute inset-y-0" style={{ left: '50%', width: 1, background: MUTED_FG }} />
                        <i className="absolute inset-y-[3px] rounded" style={{ left: `${50 + (lo / maxAbs) * 50}%`, width: `${((hi - lo) / maxAbs) * 50}%`, background: SAFETY }} />
                      </div>
                      <span className="est-mono text-left" style={{ color: MUTED_FG }}>{mNum(Math.min(b.low, b.high), 0)} تا {mNum(Math.max(b.low, b.high), 0)}</span>
                    </div>
                  )
                })}
              </div>
            </Card>
          </>
        )}
      </div>
    </div>
  )
}

const MEGA_STYLE = `
  .mg-plan { display: flex; align-items: center; gap: .5rem; padding: .85rem 1rem; border-radius: 14px; background: ${SURFACE}; border: 1px solid ${BORDER}; }
  .mg-title { min-width: 0; flex: 0 1 420px; background: transparent; border: 1px solid transparent; border-radius: 10px; padding: .4rem .6rem; font-size: 16px; font-weight: 800; color: ${INK}; }
  .mg-title:hover { border-color: ${BORDER}; }
  .mg-tabs { display: flex; gap: .25rem; padding: .25rem; border-radius: 12px; background: ${SURFACE}; border: 1px solid ${BORDER}; overflow-x: auto; }
  .mg-tabs button { display: inline-flex; align-items: center; gap: .35rem; padding: .5rem .9rem; border-radius: 9px; font-size: 12.5px; font-weight: 700; color: ${MUTED_FG}; white-space: nowrap; transition: color .15s ease, background .15s ease; }
  .mg-tabs button.is-on { background: ${SAFETY}; color: #1A1400; }
  .mg-comp { border-radius: 14px; background: ${SURFACE}; border: 1px solid ${BORDER}; border-inline-start: 3px solid var(--c); }
  .mg-comp.is-on { border-color: color-mix(in srgb, var(--c) 55%, ${BORDER}); }
  .mg-comp-toggle { display: flex; align-items: center; gap: .65rem; width: 100%; padding: .7rem .85rem; text-align: right; }
  .mg-comp-body { padding: .2rem .9rem .9rem; border-top: 1px solid ${BORDER}; padding-top: .9rem; }
  .mg-method { margin-top: .2rem; padding: .6rem .75rem; border-radius: 10px; background: var(--est-bg); font-size: 12px; line-height: 1.85; color: ${INK_SOFT}; }
  .mg-ref { display: inline-block; margin-top: .3rem; padding: .1rem .5rem; border-radius: 99px; font-size: 11px; color: ${SAFETY_INK}; background: color-mix(in srgb, var(--est-safety) 10%, transparent); }
  .mg-warn { margin-top: .35rem; color: var(--est-warn-ink); }
  .mg-add { display: inline-flex; align-items: center; gap: .3rem; padding: .35rem .6rem; border-radius: 9px; font-size: 11.5px; font-weight: 600; color: ${INK}; background: color-mix(in srgb, var(--c) 10%, ${SURFACE_2}); border: 1px solid color-mix(in srgb, var(--c) 35%, ${BORDER}); transition: transform .14s var(--ease); }
  .mg-add:active { transform: scale(.97); }
  .mg-comp { animation: mg-in .22s var(--ease) both; }
  @keyframes mg-in { from { opacity: 0; transform: scale(.98); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) { .mg-comp, .mg-add { animation: none; transition: none; } }
`
