import { useState, type ReactNode } from 'react'
import { ArrowLeft, Copy, GitBranch, Layers3, Plus, Printer, Radio, SlidersHorizontal, Trash2, TrendingUp, Waves, Wind, Workflow } from 'lucide-react'
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { BORDER, INK, INK_SOFT, MUTED_FG, SAFETY, SURFACE, SURFACE_2, SAFETY_INK } from '../lib/theme'
import { Card, CardTitle, Field, Kpi, Segmented, Stepper, TextField, Toggle } from '../components/ui'
import type { EstProject } from '../types'
import { DEFAULT_INPUTS, GROUP_FA, KIND, KINDS, newComponent, type Component, type FieldDef, type Kind, type MegaInputs, type MegaResult, type Priced } from './engine'
import { DEFAULT_FIN, type FinInputs, type FinResult, type TornadoBar } from './feasibility'
import { faInt, GROUP_COLOR, GROUP_ORDER, KindIcon, mNum, pct, rialB, toFa } from './format'
import { CHAIN_STYLE, ChainSchematic } from './ChainSchematic'
import { MegaReport, printMegaReport, REPORT_STYLE } from './MegaReport'
import { BASIS_HINT, KIND_GUIDE } from './guidance'
import { defaultLifecycle, defaultLongLead, defaultRisks, orderBy, PHASES, RISK_CATEGORY_FA, type PlanSchedule } from './schedule'
import type { EstLongLeadItem, EstRisk } from '../types'

/** what a project's composition pages edit: its units, its basis of estimate and its feasibility inputs */
export interface Plan { name: string; description: string; inputs: MegaInputs; components: Component[]; fin: FinInputs }
export type PlanPatch = (fn: (p: Plan) => Plan) => void

export function planOf(p: EstProject): Plan {
  return {
    name: p.name, description: p.description,
    inputs: { ...DEFAULT_INPUTS, ...((p.planInputs ?? {}) as Partial<MegaInputs>) },
    components: (p.components ?? []) as Component[],
    fin: { ...DEFAULT_FIN, ...((p.fin ?? {}) as Partial<FinInputs>) },
  }
}

const mk = (k: Kind, p: Record<string, number | string | boolean>, count = 1, name?: string) => { const c = newComponent(k, name); Object.assign(c.p, p); c.count = count; return c }

/** a sample field development to start from: offshore wells and platforms, CPF, compression, pumping, export pipeline, storage, infrastructure */
export function samplePlanParts(): Pick<Plan, 'description' | 'components' | 'fin'> {
  return {
    description: 'سکوهای سرچاهی و چاه‌های توسعه‌ای دریایی، خط جریانی تا ساحل، واحد متمرکز فرآورش، ایستگاه تقویت فشار گاز همراه، تلمبه‌خانه و خط لولهٔ صادراتی تا پایانه، مخازن، راه و ابنیهٔ پشتیبانی.',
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

/** the four figures every plan page shows on top */
export function PlanKpis({ inp, res, fin }: { inp: MegaInputs; res: MegaResult; fin: FinResult }) {
  return (
    <div className="no-print grid grid-cols-2 gap-3 md:grid-cols-4">
      <Kpi icon={<Layers3 size={16} />} label="هزینهٔ کل سرمایه‌ای" value={<span className="est-mono">{mNum(res.total, 0)} <small>⁦M$⁩</small></span>} sub={rialB(res.totalRial)} tone={SAFETY} />
      <Kpi icon={<Workflow size={16} />} label="جمع هزینهٔ اقلام" value={<span className="est-mono">{mNum(res.direct, 0)} <small>⁦M$⁩</small></span>} sub={`${faInt(res.items.length)} قلم`} tone="#4FB6D8" />
      <Kpi icon={<SlidersHorizontal size={16} />} label={`احتیاط P${toFa(inp.confidence)}`} value={<span className="est-mono">{mNum(res.contingency, 0)} <small>⁦M$⁩</small></span>} sub={`بازهٔ P۱۰–P۹۰: ${mNum(res.risk.p10 + res.buildEscalation + res.fixedTotal, 0)}–${mNum(res.risk.p90 + res.buildEscalation + res.fixedTotal, 0)} ⁦M$⁩`} tone="#E9785B" />
      <Kpi icon={<TrendingUp size={16} />} label="ارزش فعلی خالص" value={<span className="est-mono">{fin.hasRevenue ? `${mNum(fin.npv, 0)} ⁦M$⁩` : '—'}</span>} sub={fin.hasRevenue ? `IRR ${fin.irr == null ? '—' : pct(fin.irr)}` : 'تولید و قیمت در «طرح توجیهی»'} tone="#8FD18B" />
    </div>
  )
}

/** the page frame every plan page uses: its styles, a short title line and the KPIs */
export function PlanFrame({ title, hint, inp, res, fin, children }: { title: string; hint?: string; inp: MegaInputs; res: MegaResult; fin: FinResult; children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4">
      <style>{CHAIN_STYLE}{MEGA_STYLE}{REPORT_STYLE}</style>
      <header className="no-print">
        <h1 className="text-lg font-extrabold" style={{ color: INK }}>{title}</h1>
        {hint && <p className="mt-0.5 max-w-[70ch] text-xs leading-relaxed" style={{ color: MUTED_FG }}>{hint}</p>}
      </header>
      <PlanKpis inp={inp} res={res} fin={fin} />
      {children}
    </div>
  )
}

/** the detailed pipeline as the plan's first unit: on/off, its scope, its amount and the way into its four-method estimate */
export interface PipelineUnit {
  project: EstProject
  usd: number
  onChange: (patch: Partial<EstProject>) => void
  onOpen: () => void
}

function PipelineCard({ unit }: { unit: PipelineUnit }) {
  const p = unit.project
  const scope: [keyof EstProject, string, ReactNode][] = [['hasOnshore', 'خشکی', <GitBranch size={14} />], ['hasOffshore', 'دریایی', <Waves size={14} />], ['hasCompressorStation', 'تقویت فشار', <Wind size={14} />], ['hasTelecomScada', 'مخابرات و اسکادا', <Radio size={14} />]]
  return (
    <section className={`pl-pipe${p.hasPipeline ? ' is-on' : ''}`} aria-label="خط لولهٔ اصلی">
      <div className="flex flex-wrap items-center gap-3">
        <span className="pl-pipe-ico"><KindIcon kind="pipelineDetailed" size={18} /></span>
        <div className="min-w-0 flex-1 basis-[13rem]">
          <b className="block text-sm" style={{ color: INK }}>خط لولهٔ اصلی با برآورد تفصیلی</b>
          <small className="block text-[11.5px] leading-relaxed" style={{ color: MUTED_FG }}>چهار روش پارامتریک، تاریخی، قیاسی و ترکیبی با نرخ روز یورو؛ عدد نهایی آن با ذخایر خودش در جمع طرح می‌نشیند.</small>
        </div>
        <Toggle label="در این طرح هست" value={p.hasPipeline} onChange={(v) => unit.onChange(v ? { hasPipeline: true, hasOnshore: p.hasOnshore || !p.hasOffshore } : { hasPipeline: false })} />
      </div>
      {p.hasPipeline && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {scope.map(([k, l, ic]) => {
            const on = p[k] === true
            return <button key={k} type="button" aria-pressed={on} className={`pl-chip${on ? ' is-on' : ''}`} onClick={() => {
              const next = { [k]: !on } as Partial<EstProject>
              if ((k === 'hasOnshore' && on && !p.hasOffshore) || (k === 'hasOffshore' && on && !p.hasOnshore)) return
              unit.onChange(next)
            }}>{ic} {l}</button>
          })}
          <span className="pl-chip is-static">انشعاب <Stepper value={p.tieInCount} onChange={(v) => unit.onChange({ tieInCount: v })} max={20} /></span>
          <span className="flex-1" />
          {unit.usd ? <span className="est-mono text-sm font-bold" style={{ color: INK }}>{mNum(unit.usd)} ⁦M$⁩</span> : <span className="text-xs" style={{ color: MUTED_FG }}>هنوز برآورد نشده</span>}
          <button type="button" className="est-btn is-primary" onClick={unit.onOpen}>برآورد تفصیلی خط لوله <ArrowLeft size={14} /></button>
        </div>
      )}
    </section>
  )
}

// ===================================================================================================== build
export function PlanCompose({ plan, items, patch, pipeline }: { plan: Plan; items: Priced[]; patch: PlanPatch; pipeline: PipelineUnit }) {
  const [open, setOpen] = useState<string | null>(plan.components[0]?.id ?? null)
  const byId = new Map(items.map((x) => [x.id, x]))
  const setComp = (id: string, fn: (c: Component) => Component) => patch((p) => ({ ...p, components: p.components.map((c) => (c.id === id ? fn(c) : c)) }))
  const add = (k: Kind) => { const c = newComponent(k); patch((p) => ({ ...p, components: [...p.components, c] })); setOpen(c.id); requestAnimationFrame(() => document.getElementById(`mg-${c.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })) }
  const ordered = GROUP_ORDER.flatMap((g) => plan.components.filter((c) => KIND[c.kind].group === g))
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="flex min-w-0 flex-col gap-4">
        <PipelineCard unit={pipeline} />
        <Card>
          <CardTitle icon={<Workflow size={16} />} title="زنجیرهٔ طرح" hint="از تولید تا مقصد؛ روی هر بخش بزنید تا مشخصاتش باز شود." />
          <div className="mt-3"><ChainSchematic items={items} selected={open} onSelect={(id) => { if (id === 'pipeline') { pipeline.onOpen(); return } setOpen(id); document.getElementById(`mg-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }} /></div>
        </Card>
        {ordered.length === 0 && <p className="text-center text-sm" style={{ color: MUTED_FG }}>{pipeline.project.hasPipeline ? 'اگر طرح جز خط لوله واحدهای دیگری هم دارد (سکو، چاه، فرآورش، مخازن، راه، اراضی و …)، از ستون کنار اضافه کنید.' : 'از ستون کنار، واحدهای طرح را اضافه کنید.'}</p>}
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
                  <span className="est-mono text-[13px] font-bold" style={{ color: INK }}>{x ? mNum(x.usd) : '—'} <small style={{ color: MUTED_FG }}>⁦M$⁩</small></span>
                </button>
              </div>
              {on && (
                <div className="mg-comp-body">
                  {KIND_GUIDE[c.kind] && (
                    <div className="mg-guide">
                      <p>{KIND_GUIDE[c.kind]!.about}</p>
                      {KIND_GUIDE[c.kind]!.choose && <p className="mg-guide-choose">{KIND_GUIDE[c.kind]!.choose}</p>}
                    </div>
                  )}
                  <div className="grid gap-x-4 sm:grid-cols-2">
                    <TextField label="نام" value={c.name} onChange={(v) => setComp(c.id, (o) => ({ ...o, name: v }))} />
                    <Field label="تعداد" value={c.count} min={0} onChange={(v) => setComp(c.id, (o) => ({ ...o, count: Math.max(0, Math.round(v)) }))} />
                    {def.fields.map((fd) => <ParamField key={fd.key} fd={fd} hint={fd.hint ?? KIND_GUIDE[c.kind]?.fields?.[fd.key]} value={c.p[fd.key]} onChange={(v) => setComp(c.id, (o) => ({ ...o, p: { ...o.p, [fd.key]: v } }))} />)}
                  </div>
                  {x && (
                    <div className="mg-method">
                      <p>{x.method}</p>
                      {x.ref && <span className="mg-ref">فصل {toFa(x.ref.chapter)} · جدول {x.ref.table} · صفحهٔ {toFa(x.ref.page)}</span>}
                      {x.warnings.map((w, i) => <p key={i} className="mg-warn">{w}</p>)}
                    </div>
                  )}
                  {x?.details && <DetailTable x={x} />}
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
          <CardTitle icon={<Plus size={16} />} title="افزودن واحد به طرح" />
          {GROUP_ORDER.map((g) => {
            const list = KINDS.filter((k) => k.group === g && !k.hidden)
            if (!list.length) return null
            return (
              <div key={g} className="mt-2">
                <p className="mb-1 text-[11px] font-bold" style={{ color: `color-mix(in srgb, ${GROUP_COLOR[g]} 62%, var(--est-ink))` }}>{GROUP_FA[g]}</p>
                <div className="flex flex-wrap gap-1.5">
                  {list.map((k) => <button key={k.kind} type="button" className="mg-add" style={{ ['--c' as string]: GROUP_COLOR[g] }} title={KIND_GUIDE[k.kind]?.about} onClick={() => add(k.kind)}><KindIcon kind={k.kind} size={13} /> {k.label}</button>)}
                </div>
              </div>
            )
          })}
        </Card>
      </aside>
    </div>
  )
}

function ParamField({ fd, value, onChange, hint }: { fd: FieldDef; value: unknown; onChange: (v: number | string | boolean) => void; hint?: string }) {
  if (fd.kind === 'select') {
    return (
      <label className="mb-3 block">
        <span className="mb-1 block text-xs font-medium" style={{ color: INK_SOFT }}>{fd.label}</span>
        <select className="est-input w-full rounded-lg px-2.5 py-2 text-sm" style={{ background: SURFACE_2, border: `1px solid ${BORDER}`, color: INK }} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)}>
          {fd.options?.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        {hint && <span className="mt-1 block text-[11px] leading-relaxed" style={{ color: MUTED_FG }}>{hint}</span>}
      </label>
    )
  }
  if (fd.kind === 'bool') return <div className="mb-3"><Toggle label={fd.label} value={value === true} onChange={(v) => onChange(v)} hint={hint} /></div>
  return <Field label={fd.label} unit={fd.unit} value={Number(value ?? 0)} min={fd.min ?? 0} step={fd.step ?? 1} hint={hint} onChange={(v) => onChange(v)} />
}

// ===================================================================================================== basis
export function PlanBasis({ plan, patch }: { plan: Plan; patch: PlanPatch }) {
  const set = <K extends keyof MegaInputs>(k: K, v: MegaInputs[K]) => patch((p) => ({ ...p, inputs: { ...p.inputs, [k]: v } }))
  const i = plan.inputs
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardTitle icon={<SlidersHorizontal size={16} />} title="قیمت پایه و ارز" hint="هر فصل راهنما قیمت سال خودش را دارد؛ همه به سال پایهٔ طرح برده می‌شوند." />
        <div className="mt-3 grid gap-x-4 sm:grid-cols-2">
          <Field label="سال پایهٔ قیمت" value={i.baseYear} min={1390} onChange={(v) => set('baseYear', Math.round(v))} hint={BASIS_HINT.baseYear} />
          <Field label="نرخ دلار" unit="ریال" value={i.fxRialPerUsd} onChange={(v) => set('fxRialPerUsd', v)} hint={BASIS_HINT.fx} />
          <Field label="تعدیل سالانهٔ جدول‌های دلاری" unit="٪" value={i.usdEscPct} step={0.5} onChange={(v) => set('usdEscPct', v)} hint={BASIS_HINT.usdEsc} />
          <Field label="تعدیل سالانهٔ جدول‌های ریالی" unit="٪" value={i.rialEscPct} onChange={(v) => set('rialEscPct', v)} hint={BASIS_HINT.rialEsc} />
          <Field label="ضریب منطقه‌ای کارهای ساختمانی" value={i.regionFactor} step={0.05} onChange={(v) => set('regionFactor', v)} hint="فصل ۸ بر پایهٔ ضریب ۱ است؛ ضریب منطقه طبق دستورالعمل سازمان برنامه و بودجه." />
        </div>
      </Card>
      <Card>
        <CardTitle icon={<Layers3 size={16} />} title="هزینه‌های غیرمستقیم، ریسک و زمان" />
        <div className="mt-3 grid gap-x-4 sm:grid-cols-2">
          <Field label="هزینه‌های کارفرما" unit="٪ هزینهٔ مستقیم" value={i.ownerPct} step={0.5} onChange={(v) => set('ownerPct', v)} hint={BASIS_HINT.owner} />
          <Field label="دورهٔ ساخت" unit="سال" value={i.buildYears} min={1} onChange={(v) => set('buildYears', Math.max(1, Math.round(v)))} hint={BASIS_HINT.build} />
        </div>
        <p className="mb-1 text-xs" style={{ color: INK_SOFT }}>مرحلهٔ طرح (پهنای عدم قطعیت)</p>
        <Segmented value={i.maturity} onChange={(v) => set('maturity', v)} options={[['concept', 'ایجاد (مفهومی)'], ['feasibility', 'امکان‌سنجی'], ['basic', 'طراحی پایه']]} full />
        <p className="mt-1 text-[11px] leading-relaxed" style={{ color: MUTED_FG }}>{BASIS_HINT.maturity}</p>
        <p className="mb-1 mt-3 text-xs" style={{ color: INK_SOFT }}>سطح اطمینان احتیاط</p>
        <Segmented value={String(i.confidence) as '50' | '80' | '90'} onChange={(v) => set('confidence', Number(v) as 50 | 80 | 90)} options={[['50', 'P۵۰'], ['80', 'P۸۰'], ['90', 'P۹۰']]} full />
        <p className="mt-1 text-[11px] leading-relaxed" style={{ color: MUTED_FG }}>{BASIS_HINT.confidence}</p>
        <div className="mt-3"><Toggle label="تعدیل قیمت در دورهٔ ساخت" value={i.escalateBuild} onChange={(v) => set('escalateBuild', v)} /></div>
      </Card>
    </div>
  )
}

// ===================================================================================================== feasibility
export function PlanFeas({ plan, patch, f, bars }: { plan: Plan; patch: PlanPatch; f: FinResult; bars: TornadoBar[] }) {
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
              <Kpi icon={<TrendingUp size={16} />} label={`NPV @ ${toFa(x.discountPct)}٪`} value={<span className="est-mono">{mNum(f.npv, 0)} ⁦M$⁩</span>} tone={f.npv >= 0 ? '#8FD18B' : '#e66767'} />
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
                    <Tooltip contentStyle={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 8, fontFamily: 'Vazirmatn', fontSize: 12 }} formatter={(v, n) => [`${toFa(Number(v).toLocaleString('en-US'))} ⁦M$⁩`, n === 'net' ? 'خالص سال' : 'تجمعی']} />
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



/** a unit's build-up, line by line, in the plan's base-year dollars (count and escalation included) */
export function DetailTable({ x }: { x: Priced }) {
  if (!x.details?.length) return null
  const k = x.unitCost ? x.usd / x.unitCost : 0
  return (
    <div className="pl-detail" role="table" aria-label={`جزئیات محاسبهٔ ${x.name}`}>
      <div className="pl-detail-head" role="row"><span role="columnheader">جزء</span><span role="columnheader">مبنا</span><span role="columnheader" className="text-left">هزار دلار</span></div>
      {x.details.map((d, i) => (
        <div key={i} role="row" className={`pl-d is-${d.tone}`}>
          <span role="cell" className="pl-d-label">{d.label}</span>
          <span role="cell" className="pl-d-basis">{d.basis}{d.ref && d.tone !== 'share' ? <em> — فصل {toFa(d.ref.chapter)}، {d.ref.table.startsWith('۵') || /^[۰-۹]/.test(d.ref.table) ? `جدول ${d.ref.table}` : d.ref.table}، ص {toFa(d.ref.page)}</em> : null}</span>
          <span role="cell" className="pl-d-usd est-mono">{d.usd == null ? '' : toFa(Math.round((d.usd * k) / 1000).toLocaleString('en-US'))}</span>
        </div>
      ))}
      {x.count > 1 || k !== 1 ? <p className="pl-detail-note">مبالغ برای {toFa(x.count)} واحد و به قیمت سال پایه است (ضریب تعدیل و تعداد اعمال شده).</p> : null}
    </div>
  )
}


// ===================================================================================================== schedule, risks, long-lead
/** the plan's schedule data: the user's, or proposed from its units until edited */
export function scheduleOf(plan: Plan, hasPipeline: boolean, pipelineLongLead: EstLongLeadItem[]): PlanSchedule {
  return plan.inputs.schedule ?? {
    lifecycle: defaultLifecycle(plan.inputs.buildYears),
    risks: defaultRisks(plan.components, hasPipeline),
    longLead: defaultLongLead(plan.components, hasPipeline ? pipelineLongLead : []),
  }
}

export function PlanSchedulePage({ plan, patch, sched, onReset }: { plan: Plan; patch: PlanPatch; sched: PlanSchedule; onReset: () => void }) {
  const set = (fn: (x: PlanSchedule) => PlanSchedule) => patch((p) => {
    const next = fn(sched)
    return { ...p, inputs: { ...p.inputs, schedule: next, buildYears: Math.max(1, Math.round(next.lifecycle.executionMonths / 12)) } }
  })
  const l = sched.lifecycle
  const total = PHASES.reduce((a, [k]) => a + (l[k] || 0), 0) || 1
  const execStart = l.consultantSelectionMonths + l.basicDesignMonths + l.epcContractorSelectionMonths
  const lateLL = sched.longLead.filter((x) => orderBy(l, x.leadTimeMonths) < l.consultantSelectionMonths)
  const newId = () => `u${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
  return (
    <div className="flex flex-col gap-4">
      {!plan.inputs.schedule && (
        <p className="pl-note">این زمان‌بندی، ریسک‌ها و اقلام بلندمدت از روی واحدهای طرح پیشنهاد شده‌اند؛ با اولین تغییر برای این پروژه ذخیره می‌شوند.</p>
      )}
      <Card>
        <CardTitle icon={<Workflow size={16} />} title="چرخهٔ عمر و زمان‌بندی" hint="مدت هر فاز به ماه؛ مدت اجرا دورهٔ ساخت، توزیع هزینه‌کرد و تعدیل قیمت دورهٔ ساخت را تعیین می‌کند." right={plan.inputs.schedule ? <button type="button" className="est-btn is-quiet" onClick={onReset}>بازگشت به پیشنهاد</button> : undefined} />
        <div className="mt-2 grid grid-cols-2 gap-x-3 md:grid-cols-4">
          {PHASES.map(([k, label]) => <Field key={k} label={label} unit="ماه" value={l[k]} min={0} onChange={(v) => set((x) => ({ ...x, lifecycle: { ...x.lifecycle, [k]: Math.max(0, Math.round(v)) } }))} />)}
        </div>
        <div className="pl-gantt" aria-label="نمودار زمانی فازها">
          {PHASES.map(([k, label, color]) => {
            const start = PHASES.slice(0, PHASES.findIndex((p) => p[0] === k)).reduce((a, [kk]) => a + l[kk], 0)
            return (
              <div key={k} className="pl-gantt-row">
                <span>{label}</span>
                <div><i style={{ insetInlineStart: `${(start / total) * 100}%`, width: `${(l[k] / total) * 100}%`, background: color }} /></div>
                <small className="est-mono">{toFa(l[k])} ماه</small>
              </div>
            )
          })}
          {sched.longLead.map((x) => {
            const o = orderBy(l, x.leadTimeMonths)
            return (
              <div key={x.id} className="pl-gantt-row is-ll">
                <span title={x.title}>{x.title}</span>
                <div><i style={{ insetInlineStart: `${(Math.max(0, o) / total) * 100}%`, width: `${(Math.min(x.leadTimeMonths, execStart - Math.max(0, o)) / total) * 100}%` }} /></div>
                <small className="est-mono">سفارش تا ماه {toFa(Math.max(0, o))}</small>
              </div>
            )
          })}
          <p className="text-[11px]" style={{ color: MUTED_FG }}>کل طرح {toFa(total)} ماه؛ اجرا از ماه {toFa(execStart)}. نوارهای کهربایی زمان ساخت و حمل هر قلم بلندمدت است تا آغاز اجرا.</p>
        </div>
        {lateLL.length > 0 && <p className="mg-warn text-[12px]">{toFa(lateLL.length)} قلم باید پیش از پایان انتخاب مشاور سفارش شود: {lateLL.map((x) => x.title).join('، ')}. خرید زودهنگام یا خرید توسط کارفرما پیشنهاد می‌شود.</p>}
      </Card>

      <Card>
        <CardTitle icon={<Layers3 size={16} />} title={`اقلام بلندمدت‌تأمین و اقدامات خاص (${toFa(sched.longLead.length)})`} hint="هر قلم: زمان تأمین (ماه) و اقدام ویژهٔ تدارکاتی. این اقلام در گزارش و نمودار زمانی می‌آیند." right={<button type="button" className="est-btn is-ghost" onClick={() => set((x) => ({ ...x, longLead: [...x.longLead, { id: newId(), title: 'قلم تازه', leadTimeMonths: 6, notes: '', action: '' }] }))}><Plus size={13} /> افزودن</button>} />
        <div className="flex flex-col gap-2">
          {sched.longLead.map((x) => (
            <div key={x.id} className="pl-edit-row">
              <input className="est-input pl-in" value={x.title} aria-label="عنوان قلم" onChange={(e) => set((s0) => ({ ...s0, longLead: s0.longLead.map((y) => (y.id === x.id ? { ...y, title: e.target.value } : y)) }))} />
              <label className="pl-num"><input type="number" className="est-input" value={x.leadTimeMonths} min={0} aria-label="زمان تأمین (ماه)" onChange={(e) => set((s0) => ({ ...s0, longLead: s0.longLead.map((y) => (y.id === x.id ? { ...y, leadTimeMonths: Math.max(0, Number(e.target.value) || 0) } : y)) }))} /><small>ماه</small></label>
              <input className="est-input pl-in pl-wide" value={x.action} placeholder="اقدام خاص تأمین (سفارش زودهنگام، FAT، فهرست سازندگان، …)" aria-label="اقدام خاص تأمین" onChange={(e) => set((s0) => ({ ...s0, longLead: s0.longLead.map((y) => (y.id === x.id ? { ...y, action: e.target.value } : y)) }))} />
              <button type="button" className="est-btn is-quiet" aria-label={`حذف ${x.title}`} onClick={() => set((s0) => ({ ...s0, longLead: s0.longLead.filter((y) => y.id !== x.id) }))}><Trash2 size={13} /></button>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <CardTitle icon={<SlidersHorizontal size={16} />} title={`ریسک‌های طرح (${toFa(sched.risks.length)})`} hint="احتمال و اثر از ۱ تا ۵؛ ریسک‌ها در شبیه‌سازی مونت‌کارلو و در نتیجه در ذخیرهٔ پیش‌بینی‌نشده اثر می‌گذارند." right={<button type="button" className="est-btn is-ghost" onClick={() => set((x) => ({ ...x, risks: [...x.risks, { id: newId(), title: 'ریسک تازه', category: 'other', likelihood: 3, impact: 3, mitigation: '' }] }))}><Plus size={13} /> افزودن</button>} />
        <div className="flex flex-col gap-2">
          {sched.risks.map((r) => {
            const up = (patch0: Partial<EstRisk>) => set((s0) => ({ ...s0, risks: s0.risks.map((y) => (y.id === r.id ? { ...y, ...patch0 } : y)) }))
            const score = r.likelihood * r.impact
            return (
              <div key={r.id} className="pl-edit-row">
                <span className={`pl-score${score >= 15 ? ' is-high' : score >= 8 ? ' is-mid' : ''}`} title="امتیاز = احتمال × اثر">{toFa(score)}</span>
                <input className="est-input pl-in" value={r.title} aria-label="عنوان ریسک" onChange={(e) => up({ title: e.target.value })} />
                <select className="est-input pl-sel" value={r.category} aria-label="دستهٔ ریسک" onChange={(e) => up({ category: e.target.value as EstRisk['category'] })}>{Object.entries(RISK_CATEGORY_FA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                <label className="pl-num"><small>احتمال</small><input type="number" className="est-input" min={1} max={5} value={r.likelihood} onChange={(e) => up({ likelihood: Math.min(5, Math.max(1, Number(e.target.value) || 1)) as EstRisk['likelihood'] })} /></label>
                <label className="pl-num"><small>اثر</small><input type="number" className="est-input" min={1} max={5} value={r.impact} onChange={(e) => up({ impact: Math.min(5, Math.max(1, Number(e.target.value) || 1)) as EstRisk['impact'] })} /></label>
                <input className="est-input pl-in pl-wide" value={r.mitigation} placeholder="اقدام کاهش" aria-label="اقدام کاهش" onChange={(e) => up({ mitigation: e.target.value })} />
                <button type="button" className="est-btn is-quiet" aria-label={`حذف ${r.title}`} onClick={() => set((s0) => ({ ...s0, risks: s0.risks.filter((y) => y.id !== r.id) }))}><Trash2 size={13} /></button>
              </div>
            )
          })}
        </div>
      </Card>
    </div>
  )
}

// ===================================================================================================== summary
/** the whole plan's estimate: every unit with its method and source, then the build-up to the total */
export function PlanSummary({ inp, res, onOpenUnit }: { inp: MegaInputs; res: MegaResult; onOpenUnit: (id: string) => void }) {
  const groups = GROUP_ORDER.filter((g) => res.byGroup[g] > 0)
  const rows: [string, number, string?][] = [
    ['جمع هزینهٔ اقلام', res.direct],
    [`هزینه‌های کارفرما (${pct(inp.ownerPct / 100, 0)} اقلام راهنما)`, res.owner],
    [`احتیاط با شبیه‌سازی مونت‌کارلو (P${toFa(inp.confidence)})`, res.contingency],
    [`تعدیل قیمت در دورهٔ ساخت (${toFa(inp.buildYears)} سال)`, res.buildEscalation],
  ]
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <Card>
        <CardTitle icon={<Workflow size={16} />} title="اقلام برآورد" hint="هر واحد با روش خودش؛ برای تغییر روی آن بزنید." />
        {res.items.length === 0 ? <p className="py-6 text-center text-sm" style={{ color: MUTED_FG }}>هنوز واحدی در طرح نیست.</p> : (
          <div className="pl-table" role="table">
            {groups.map((g) => (
              <div key={g} role="rowgroup">
                <p className="pl-group" style={{ ['--c' as string]: GROUP_COLOR[g] }}><i />{GROUP_FA[g]}<span className="est-mono">{mNum(res.byGroup[g])} ⁦M$⁩</span></p>
                {res.items.filter((x) => x.group === g).map((x) => (
                  <div key={x.id}>
                  <button type="button" role="row" className="pl-row" onClick={() => onOpenUnit(x.id)}>
                    <span className="pl-row-ico"><KindIcon kind={x.kind} size={15} /></span>
                    <span className="min-w-0 flex-1 text-right">
                      <b className="block truncate text-[13px]" style={{ color: INK }}>{x.name}{x.count > 1 ? ` ×${toFa(x.count)}` : ''}</b>
                      <small className="block text-[11.5px] leading-relaxed" style={{ color: MUTED_FG }}>{x.method}{x.ref ? ` — فصل ${toFa(x.ref.chapter)}، جدول ${x.ref.table}، ص ${toFa(x.ref.page)}` : ''}</small>
                      {x.warnings.map((w, i) => <small key={i} className="block text-[11.5px]" style={{ color: 'var(--est-warn-ink)' }}>{w}</small>)}
                    </span>
                    <span className="text-left">
                      <b className="est-mono block text-[13px]" style={{ color: INK }}>{mNum(x.usd)}</b>
                      <small className="est-mono block text-[11px]" style={{ color: MUTED_FG }}>{pct(x.usd / Math.max(1, res.direct), 0)}</small>
                    </span>
                  </button>
                  {x.details && <details className="pl-more"><summary>جزئیات محاسبه طبق راهنما</summary><DetailTable x={x} /></details>}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </Card>
      <aside className="flex flex-col gap-4 lg:sticky lg:top-3 lg:self-start">
        <Card>
          <CardTitle icon={<Layers3 size={16} />} title="از اقلام تا هزینهٔ کل" />
          <dl className="pl-build">
            {rows.map(([l, v]) => <div key={l}><dt>{l}</dt><dd className="est-mono">{mNum(v)}</dd></div>)}
            <div className="is-total"><dt>هزینهٔ کل سرمایه‌ای</dt><dd className="est-mono">{mNum(res.total)} <small>⁦M$⁩</small></dd></div>
          </dl>
          <p className="mt-2 text-[11px]" style={{ color: MUTED_FG }}>{rialB(res.totalRial)} · هر دلار {faInt(inp.fxRialPerUsd)} ریال</p>
          {res.fixedTotal > 0 && <p className="mt-2 text-[11px] leading-relaxed" style={{ color: MUTED_FG }}>برآورد تفصیلی خط لوله با هزینه‌های غیرمستقیم، ذخایر و تعدیل خودش وارد شده است؛ کارفرما، احتیاط و تعدیل بالا فقط روی بقیهٔ اقلام است.</p>}
        </Card>
        {groups.length > 0 && (
          <Card>
            <CardTitle icon={<Workflow size={16} />} title="سهم بخش‌ها" />
            <div className="pl-bar" aria-hidden>{groups.map((g) => <i key={g} style={{ width: `${(res.byGroup[g] / Math.max(1, res.direct)) * 100}%`, background: GROUP_COLOR[g] }} />)}</div>
            <ul className="mt-2 grid gap-1 text-[12px]">
              {groups.map((g) => <li key={g} className="flex items-center gap-2" style={{ color: INK_SOFT }}><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: GROUP_COLOR[g] }} />{GROUP_FA[g]}<span className="est-mono ms-auto">{pct(res.byGroup[g] / Math.max(1, res.direct), 0)}</span></li>)}
            </ul>
          </Card>
        )}
      </aside>
    </div>
  )
}

// ===================================================================================================== report
export function PlanReport({ plan, res, f, bars, preparedBy, sched }: { plan: Plan; res: MegaResult; f: FinResult; bars: TornadoBar[]; preparedBy?: string; sched?: PlanSchedule }) {
  const [blocked, setBlocked] = useState(false)
  const props = { name: plan.name, description: plan.description, inp: plan.inputs, res, fin: plan.fin, f, bars, preparedBy, sched: sched ?? undefined }
  return (
    <div>
      <div className="no-print mb-3 flex flex-wrap items-center gap-2">
        <button type="button" className="est-btn is-primary" onClick={() => setBlocked(!printMegaReport(props))}><Printer size={15} /> چاپ یا ذخیرهٔ PDF</button>
        <span className="text-xs" style={{ color: blocked ? 'var(--est-danger-ink)' : MUTED_FG }}>{blocked ? 'مرورگر پنجرهٔ چاپ را بست؛ اجازهٔ باز شدن پنجره را بدهید و دوباره بزنید.' : 'گزارش در پنجرهٔ تازه با قطع A4 باز می‌شود؛ «ذخیره به‌صورت PDF» را انتخاب کنید. جزئیات برآورد خط لوله در گام «نتیجهٔ برآورد» آن است.'}</span>
      </div>
      <MegaReport {...props} />
    </div>
  )
}

const MEGA_STYLE = `
  .pl-note { padding: .6rem .8rem; border-radius: 10px; font-size: 12px; color: ${INK_SOFT}; background: color-mix(in srgb, var(--est-safety) 8%, transparent); border: 1px dashed color-mix(in srgb, var(--est-safety) 35%, transparent); }
  .pl-gantt { display: grid; gap: .35rem; margin-top: .4rem; }
  .pl-gantt-row { display: grid; grid-template-columns: minmax(7rem, 15rem) 1fr 7.5rem; gap: .6rem; align-items: center; font-size: 12px; color: ${INK_SOFT}; }
  .pl-gantt-row > span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .pl-gantt-row > div { position: relative; height: 12px; border-radius: 99px; background: ${SURFACE_2}; }
  .pl-gantt-row > div i { position: absolute; top: 0; bottom: 0; border-radius: 99px; }
  .pl-gantt-row.is-ll > div { height: 8px; }
  .pl-gantt-row.is-ll > div i { background: color-mix(in srgb, var(--est-safety) 70%, transparent); }
  .pl-gantt-row small { color: ${MUTED_FG}; font-size: 11px; }
  .pl-edit-row { display: flex; flex-wrap: wrap; align-items: center; gap: .45rem; padding: .5rem; border-radius: 10px; background: ${SURFACE_2}; }
  .pl-edit-row .est-input { background: ${SURFACE}; border: 1px solid ${BORDER}; color: ${INK}; border-radius: 8px; padding: .4rem .55rem; font-size: 12.5px; }
  .pl-in { flex: 1 1 12rem; min-width: 0; }
  .pl-wide { flex-basis: 18rem; }
  .pl-sel { flex: 0 0 auto; }
  .pl-num { display: inline-flex; align-items: center; gap: .3rem; font-size: 11px; color: ${MUTED_FG}; }
  .pl-num input { width: 4.2rem; text-align: center; font-variant-numeric: tabular-nums; }
  .pl-score { width: 30px; height: 30px; flex-shrink: 0; display: grid; place-items: center; border-radius: 8px; font-size: 12px; font-weight: 800; color: ${INK}; background: color-mix(in srgb, var(--est-good-ink) 18%, transparent); }
  .pl-score.is-mid { background: color-mix(in srgb, var(--est-safety) 25%, transparent); }
  .pl-score.is-high { background: color-mix(in srgb, var(--est-danger-ink) 28%, transparent); }
  @media (max-width: 640px) { .pl-gantt-row { grid-template-columns: 6.5rem 1fr; } .pl-gantt-row small { display: none; } }
  .pl-detail { margin-top: .6rem; border: 1px solid ${BORDER}; border-radius: 12px; overflow: hidden; font-size: 12px; }
  .pl-detail-head, .pl-d { display: grid; grid-template-columns: minmax(7.5rem, 11rem) 1fr 6.5rem; gap: .75rem; padding: .45rem .75rem; align-items: baseline; }
  .pl-detail-head { background: ${SURFACE_2}; color: ${MUTED_FG}; font-size: 11px; font-weight: 700; }
  .pl-d { border-top: 1px solid color-mix(in srgb, ${BORDER} 60%, transparent); color: ${INK_SOFT}; }
  .pl-d-label { color: ${INK}; font-weight: 600; }
  .pl-d-basis { line-height: 1.75; }
  .pl-d-basis em { font-style: normal; color: ${MUTED_FG}; }
  .pl-d-usd { text-align: left; color: ${INK}; font-variant-numeric: tabular-nums; }
  .pl-d.is-sum { background: color-mix(in srgb, var(--est-safety) 7%, transparent); }
  .pl-d.is-sum .pl-d-label, .pl-d.is-sum .pl-d-usd { font-weight: 800; }
  .pl-d.is-share .pl-d-label { font-weight: 500; color: ${INK_SOFT}; }
  .pl-d.is-info, .pl-d.is-check { font-size: 11.5px; }
  .pl-d.is-info .pl-d-label, .pl-d.is-check .pl-d-label { color: ${MUTED_FG}; font-weight: 600; }
  .pl-d.is-check { color: var(--est-good-ink); }
  .pl-detail-note { padding: .45rem .75rem; font-size: 11px; color: ${MUTED_FG}; border-top: 1px solid ${BORDER}; }
  @media (max-width: 640px) { .pl-detail-head { display: none; } .pl-d { grid-template-columns: 1fr auto; } .pl-d-basis { grid-column: 1 / -1; grid-row: 2; } }
  .pl-more { margin: 0 .4rem .5rem 2.6rem; }
  .pl-more summary { cursor: pointer; font-size: 11.5px; font-weight: 700; color: ${SAFETY_INK}; padding: .15rem 0; width: max-content; }
  .pl-more summary::marker { color: ${MUTED_FG}; }
  .pl-pipe { padding: 1rem 1.1rem; border-radius: 16px; background: ${SURFACE}; border: 1px solid ${BORDER}; border-inline-start: 3px solid ${BORDER}; transition: border-color .2s ease; }
  .pl-pipe.is-on { border-inline-start-color: #4FB6D8; }
  .pl-pipe-ico { width: 38px; height: 38px; display: grid; place-items: center; border-radius: 12px; color: #4FB6D8; background: color-mix(in srgb, #4FB6D8 14%, transparent); }
  .pl-chip { display: inline-flex; align-items: center; gap: .35rem; min-height: 36px; padding: .3rem .7rem; border-radius: 99px; font-size: 12px; font-weight: 600; color: ${INK_SOFT}; background: ${SURFACE_2}; border: 1px solid ${BORDER}; transition: background .15s ease, border-color .15s ease, color .15s ease, transform .14s var(--ease); }
  .pl-chip.is-on { color: ${INK}; border-color: #4FB6D8; background: color-mix(in srgb, #4FB6D8 14%, ${SURFACE_2}); }
  button.pl-chip:active { transform: scale(.97); }
  .pl-chip.is-static { padding-inline-end: .3rem; }
  .pl-table { display: grid; gap: .9rem; }
  .pl-group { display: flex; align-items: center; gap: .5rem; font-size: 12px; font-weight: 800; color: ${INK_SOFT}; padding-bottom: .35rem; border-bottom: 1px solid ${BORDER}; }
  .pl-group i { width: 8px; height: 8px; border-radius: 2px; background: var(--c); }
  .pl-group span { margin-inline-start: auto; color: ${INK}; }
  .pl-row { display: flex; align-items: flex-start; gap: .65rem; width: 100%; padding: .6rem .4rem; border-radius: 10px; text-align: right; transition: background .15s ease; }
  @media (hover: hover) and (pointer: fine) { .pl-row:hover { background: color-mix(in srgb, var(--est-ink) 4%, transparent); } }
  .pl-row-ico { width: 30px; height: 30px; flex-shrink: 0; display: grid; place-items: center; border-radius: 9px; color: ${MUTED_FG}; background: ${SURFACE_2}; }
  .pl-build { display: grid; gap: .1rem; }
  .pl-build div { display: flex; align-items: baseline; justify-content: space-between; gap: .8rem; padding: .45rem 0; border-bottom: 1px dashed ${BORDER}; font-size: 12.5px; }
  .pl-build dt { color: ${INK_SOFT}; }
  .pl-build dd { color: ${INK}; font-weight: 700; }
  .pl-build .is-total { border-bottom: 0; padding-top: .7rem; }
  .pl-build .is-total dt { font-weight: 800; color: ${INK}; }
  .pl-build .is-total dd { font-size: 1.25rem; color: ${SAFETY_INK}; }
  .pl-bar { display: flex; height: 10px; border-radius: 99px; overflow: hidden; gap: 2px; }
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
  .mg-guide { margin-bottom: .75rem; padding: .55rem .75rem; border-radius: 10px; border-inline-start: 3px solid var(--c); background: color-mix(in srgb, var(--c) 8%, transparent); font-size: 12px; line-height: 1.85; color: ${INK_SOFT}; }
  .mg-guide p { margin: 0; }
  .mg-guide-choose { margin-top: .25rem !important; color: ${MUTED_FG}; }
  .mg-method { margin-top: .2rem; padding: .6rem .75rem; border-radius: 10px; background: var(--est-bg); font-size: 12px; line-height: 1.85; color: ${INK_SOFT}; }
  .mg-ref { display: inline-block; margin-top: .3rem; padding: .1rem .5rem; border-radius: 99px; font-size: 11px; color: ${SAFETY_INK}; background: color-mix(in srgb, var(--est-safety) 10%, transparent); }
  .mg-warn { margin-top: .35rem; color: var(--est-warn-ink); }
  .mg-add { display: inline-flex; align-items: center; gap: .3rem; padding: .35rem .6rem; border-radius: 9px; font-size: 11.5px; font-weight: 600; color: ${INK}; background: color-mix(in srgb, var(--c) 10%, ${SURFACE_2}); border: 1px solid color-mix(in srgb, var(--c) 35%, ${BORDER}); transition: transform .14s var(--ease); }
  .mg-add:active { transform: scale(.97); }
  .mg-comp { animation: mg-in .22s var(--ease) both; }
  @keyframes mg-in { from { opacity: 0; transform: scale(.98); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) { .mg-comp, .mg-add { animation: none; transition: none; } }
`
