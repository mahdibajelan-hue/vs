import type { CSSProperties, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { formatJalaliFa } from '../../../lib/jalali'
import logoInline from '../../office/assets/nigc-logo.png?inline'
import { COMPANY_EN, COMPANY_FA, paperFontFaces } from '../../../lib/reportPaper'
import { openPrintDocument } from '../../../lib/printWindow'
import { GROUP_FA, KIND, type MegaInputs, type MegaResult, type Priced } from './engine'
import type { FinInputs, FinResult, TornadoBar } from './feasibility'
import { faInt, GROUP_COLOR, GROUP_ORDER, mNum, pct, rialB, toFa } from './format'
import { CH1, CH2, CH3, CH4, CH5, CH7, CH8 } from './guide'
import { defaultLifecycle, orderBy, PHASES, planCashFlow, RISK_CATEGORY_FA, type CashYear, type PlanLongLead, type PlanSchedule } from './schedule'
import type { EstLifecycleInputs, EstRisk } from '../types'
import { MATURITY } from '../lib/calc'

/**
 * The plan's report. On screen it shows as A4 sheets; printed, it is its own document (its own window) set entirely in
 * Vazirmatn — numbers included, with tabular Persian digits — on A4 with real margins, the company letterhead and logo
 * repeated on every page, «صفحهٔ x از y» at the foot of each page, and a sign-off block with room for signatures and
 * the seal. Sections follow the detailed pipeline report: summary, introduction and definition, schematic,
 * assumptions, composition with each unit's calculation, lifecycle, risks, long-lead items and special procurement,
 * cash flow, contingency and confidence, escalation to the time of spend, feasibility, sources and sign-off.
 */
const INK = '#14202E', MUTED = '#5A6A7D', LINE = '#DFE5EC', NAVY = '#0F2F41', AMBER = '#9A6400', SOFT = '#F4F6F9'
const FONT = "'Vazirmatn', Tahoma, Arial, sans-serif"
const NUM: CSSProperties = { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }
const H2: CSSProperties = { margin: '0 0 8px', fontSize: 13.5, fontWeight: 800, color: NAVY, breakAfter: 'avoid' }

export interface ReportProps {
  name: string
  description?: string
  inp: MegaInputs
  res: MegaResult
  fin: FinInputs
  f: FinResult
  bars: TornadoBar[]
  /** the person who prepares the report (shown in the sign-off block) */
  preparedBy?: string
  /** lifecycle, risks and long-lead items */
  sched?: PlanSchedule
}

function Kpi({ label, value, sub, tone = NAVY }: { label: string; value: ReactNode; sub?: ReactNode; tone?: string }) {
  return (
    <div style={{ padding: '8px 10px', borderRadius: 6, background: SOFT, borderInlineStart: `3px solid ${tone}`, breakInside: 'avoid' }}>
      <div style={{ fontSize: 10, color: MUTED }}>{label}</div>
      <div style={{ fontSize: 16, fontWeight: 800, color: INK, ...NUM }}>{value}</div>
      {sub && <div style={{ fontSize: 9.5, color: MUTED, marginTop: 1 }}>{sub}</div>}
    </div>
  )
}
const cell = (extra?: CSSProperties): CSSProperties => ({ padding: '5px 7px', verticalAlign: 'top', ...extra })
const refText = (r?: Priced['ref']) => (r ? ` — فصل ${toFa(r.chapter)}، ${/^[۰-۹]/.test(r.table) ? `جدول ${r.table}` : r.table}، ص ${toFa(r.page)}` : '')

// ===================================================================================================== building blocks
type Align = 'r' | 'l' | 'c'
const al = (a?: Align) => (a === 'l' ? 'left' : a === 'c' ? 'center' : 'right') as CSSProperties['textAlign']
/** a plain report table: navy head, hairline rows, an optional total row */
function T({ head, rows, align = [], foot, size = 9.8 }: { head: ReactNode[]; rows: ReactNode[][]; align?: Align[]; foot?: ReactNode[]; size?: number }) {
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: size }}>
      <thead><tr style={{ background: NAVY, color: '#fff' }}>{head.map((h, i) => <th key={i} style={cell({ textAlign: al(align[i]), fontWeight: 700 })}>{h}</th>)}</tr></thead>
      <tbody>
        {rows.map((r, j) => (
          <tr key={j} style={{ borderBottom: `1px solid ${LINE}`, breakInside: 'avoid' }}>
            {r.map((c, i) => <td key={i} style={cell({ textAlign: al(align[i]), lineHeight: 1.75, ...(align[i] === 'l' ? NUM : {}) })}>{c}</td>)}
          </tr>
        ))}
        {foot && <tr style={{ background: SOFT, fontWeight: 800, breakInside: 'avoid' }}>{foot.map((c, i) => <td key={i} style={cell({ textAlign: al(align[i]), ...NUM })}>{c}</td>)}</tr>}
      </tbody>
    </table>
  )
}
const Para = ({ children }: { children: ReactNode }) => <p style={{ margin: '0 0 8px', fontSize: 10.5, lineHeight: 1.95, textAlign: 'justify' }}>{children}</p>
const Note = ({ children }: { children: ReactNode }) => <p style={{ margin: '8px 0 0', fontSize: 9.6, lineHeight: 1.85, color: MUTED }}>{children}</p>
const M = (v: number, d = 1) => <span style={NUM}>{mNum(v, d)}</span>
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
const STAGE_FA: Record<MegaInputs['maturity'], string> = { concept: 'مفهومی (کلاس ۵)', feasibility: 'امکان‌سنجی (کلاس ۴)', basic: 'طراحی پایه (کلاس ۳)' }
/** right-to-left isolate, for Persian labels inside an LTR-laid-out chart */
const rl = (t: string) => `\u2067${t}\u2069`
const scoreTone = (s: number) => (s >= 15 ? '#b91c1c' : s >= 8 ? AMBER : '#15803d')

/** the plan as a flow diagram: upstream → processing → transport (right to left), support units underneath */
function Schematic({ res }: { res: MegaResult }) {
  const W = 700, BW = 172, BH = 40, GAP = 9, MAXR = 6
  const items = res.items.filter((x) => x.usd > 0)
  const cols = (['upstream', 'process', 'transport'] as const).map((g) => ({ g, list: items.filter((x) => x.group === g) })).filter((c) => c.list.length)
  const support = items.filter((x) => x.group === 'infra' || x.group === 'other')
  const rows = Math.min(MAXR + 1, Math.max(1, ...cols.map((c) => c.list.length)))
  const space = (W - cols.length * BW) / (cols.length + 1)
  const xOf = (i: number) => W - space * (i + 1) - BW * (i + 1)
  const top = 34, mainH = rows * (BH + GAP)
  const sPer = 4, sW = 158, sRows = Math.ceil(support.length / sPer)
  const sTop = top + mainH + 40, H = support.length ? sTop + 22 + sRows * (BH + GAP) + 8 : top + mainH + 6
  const box = (x: number, y: number, w: number, it: Priced, key: string) => (
    <g key={key}>
      <rect x={x} y={y} width={w} height={BH} rx={5} fill={GROUP_COLOR[it.group]} fillOpacity={0.16} stroke={GROUP_COLOR[it.group]} strokeWidth={1.2} />
      <text x={x + w / 2} y={y + 16} textAnchor="middle" fontSize={10} fontWeight={700} fill={INK}>{cut(it.name, 24)}{it.count > 1 ? ` × ${faInt(it.count)}` : ''}</text>
      <text x={x + w / 2} y={y + 31} textAnchor="middle" fontSize={9} fill={MUTED}>{mNum(it.usd, 1)} میلیون دلار</text>
    </g>
  )
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', fontFamily: FONT }} direction="rtl" aria-label="شماتیک طرح">
      <defs><marker id="arw" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill={NAVY} /></marker></defs>
      {cols.map((c, i) => {
        const x = xOf(i)
        const shown = c.list.length > MAXR + 1 ? c.list.slice(0, MAXR) : c.list
        const colH = shown.length * (BH + GAP) + (c.list.length > shown.length ? BH + GAP : 0)
        const y0 = top + (mainH - colH) / 2
        return (
          <g key={c.g}>
            <text x={x + BW / 2} y={18} textAnchor="middle" fontSize={11} fontWeight={800} fill={NAVY}>{GROUP_FA[c.g]} · {mNum(res.byGroup[c.g], 0)} ⁦M$⁩</text>
            {shown.map((it, j) => box(x, y0 + j * (BH + GAP), BW, it, it.id))}
            {c.list.length > shown.length && <text x={x + BW / 2} y={y0 + shown.length * (BH + GAP) + 24} textAnchor="middle" fontSize={9.5} fill={MUTED}>و {toFa(c.list.length - shown.length)} قلم دیگر</text>}
            {i < cols.length - 1 && <line x1={x - 6} x2={xOf(i + 1) + BW + 6} y1={top + mainH / 2} y2={top + mainH / 2} stroke={NAVY} strokeWidth={1.6} markerEnd="url(#arw)" />}
          </g>
        )
      })}
      {support.length > 0 && (
        <g>
          <rect x={4} y={sTop - 6} width={W - 8} height={H - sTop + 2} rx={8} fill="none" stroke={LINE} strokeDasharray="5 4" />
          <line x1={W / 2} x2={W / 2} y1={top + mainH} y2={sTop - 6} stroke={MUTED} strokeDasharray="3 3" />
          <text x={W - 14} y={sTop + 10} textAnchor="start" fontSize={10.5} fontWeight={800} fill={NAVY}>زیرساخت و پشتیبانی همهٔ واحدها · {mNum(res.byGroup.infra + res.byGroup.other, 0)} ⁦M$⁩</text>
          {support.map((it, k) => box(W - 14 - (k % sPer + 1) * sW - (k % sPer) * 12, sTop + 22 + Math.floor(k / sPer) * (BH + GAP), sW, it, it.id))}
        </g>
      )}
    </svg>
  )
}

/** lifecycle phases and the latest order window of each long-lead item, time running right to left */
function Gantt({ l, longLead }: { l: EstLifecycleInputs; longLead: PlanLongLead[] }) {
  const W = 700, LABEL = 170, TW = W - LABEL - 10, RH = 22
  const total = Math.max(1, PHASES.reduce((a, [k]) => a + (l[k] || 0), 0))
  const execStart = l.consultantSelectionMonths + l.basicDesignMonths + l.epcContractorSelectionMonths
  const xm = (m: number) => TW - (Math.max(0, Math.min(total, m)) / total) * TW
  const rowsN = PHASES.length + longLead.length
  const H = 24 + rowsN * RH + 8
  let start = 0
  const ticks: number[] = []
  for (let m = 0; m <= total; m += total > 48 ? 12 : 6) ticks.push(m)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', fontFamily: FONT, direction: 'ltr' }} aria-label="زمان‌بندی چرخهٔ عمر">
      {ticks.map((m) => (
        <g key={m}><line x1={xm(m)} x2={xm(m)} y1={16} y2={H - 4} stroke={LINE} /><text x={xm(m)} y={11} textAnchor="middle" fontSize={8.5} fill={MUTED}>{rl(`ماه ${toFa(m)}`)}</text></g>
      ))}
      <line x1={xm(execStart)} x2={xm(execStart)} y1={14} y2={H - 4} stroke={AMBER} strokeWidth={1.4} strokeDasharray="4 3" />
      {PHASES.map(([k, label, color], i) => {
        const s = start, e = start + (l[k] || 0); start = e
        const y = 22 + i * RH
        return (
          <g key={k}>
            <text x={W - 4} y={y + 13} textAnchor="end" fontSize={9.5} fontWeight={700} fill={INK}>{rl(label)}</text>
            <rect x={xm(e)} y={y + 3} width={Math.max(2, xm(s) - xm(e))} height={RH - 7} rx={3} fill={color} />
            <text x={(xm(e) + xm(s)) / 2} y={y + 12.5} textAnchor="middle" fontSize={8.5} fontWeight={700} fill={INK}>{rl(`${toFa(l[k] || 0)} ماه`)}</text>
          </g>
        )
      })}
      {longLead.map((x, j) => {
        const ob = orderBy(l, x.leadTimeMonths), late = ob < 0
        const y = 22 + (PHASES.length + j) * RH
        return (
          <g key={x.id}>
            <text x={W - 4} y={y + 13} textAnchor="end" fontSize={8.8} fill={INK}>{rl(cut(x.title, 30))}</text>
            <rect x={xm(execStart)} y={y + 6} width={Math.max(2, xm(ob) - xm(execStart))} height={RH - 12} rx={2} fill={late ? '#b91c1c' : NAVY} fillOpacity={0.75} />
            <text x={xm(execStart) - 5} y={y + 13} textAnchor="end" fontSize={8.3} fill={late ? '#b91c1c' : MUTED}>{rl(late ? `${toFa(-ob)} ماه دیر` : `سفارش تا ماه ${toFa(ob)}`)}</text>
          </g>
        )
      })}
    </svg>
  )
}

/** yearly spend as stacked bars: base, escalation and the detailed pipeline */
function CashBars({ cash }: { cash: CashYear[] }) {
  const W = 700, H = 150, max = Math.max(1, ...cash.map((c) => c.total))
  const bw = Math.min(70, (W - 20) / cash.length - 14)
  return (
    <svg viewBox={`0 0 ${W} ${H + 22}`} style={{ width: '100%', height: 'auto', fontFamily: FONT }} aria-label="جریان نقدینگی سالانه">
      <line x1={0} x2={W} y1={H} y2={H} stroke={LINE} />
      {cash.map((c, i) => {
        const x = W - 10 - (i + 1) * ((W - 20) / cash.length) + ((W - 20) / cash.length - bw) / 2
        const h = (v: number) => (v / max) * (H - 18)
        const hb = h(c.base), he = h(c.esc), hf = h(c.fixed)
        return (
          <g key={c.n}>
            <rect x={x} y={H - hb} width={bw} height={hb} fill={NAVY} />
            <rect x={x} y={H - hb - he} width={bw} height={he} fill={AMBER} />
            <rect x={x} y={H - hb - he - hf} width={bw} height={hf} fill="#4FB6D8" />
            <text x={x + bw / 2} y={H - hb - he - hf - 4} textAnchor="middle" fontSize={9} fill={INK}>{mNum(c.total, 0)}</text>
            <text x={x + bw / 2} y={H + 14} textAnchor="middle" fontSize={9} fill={MUTED}>سال {toFa(c.n)} ({toFa(c.year)})</text>
          </g>
        )
      })}
    </svg>
  )
}
const Legend = ({ items }: { items: [string, string][] }) => (
  <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 9.5, color: MUTED, margin: '4px 0 8px' }}>
    {items.map(([c, l]) => <span key={l}><i style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 2, background: c, marginInlineEnd: 5, verticalAlign: 'middle' }} />{l}</span>)}
  </div>
)

/** a 5×5 likelihood × impact matrix with the number of risks in each cell */
function RiskMatrix({ risks }: { risks: EstRisk[] }) {
  return (
    <div style={{ display: 'inline-grid', gridTemplateColumns: '22px repeat(5, 30px)', gap: 2, fontSize: 9, direction: 'ltr', breakInside: 'avoid' }}>
      {[5, 4, 3, 2, 1].flatMap((L) => [
        <span key={`l${L}`} style={{ alignSelf: 'center', textAlign: 'center', color: MUTED }}>{toFa(L)}</span>,
        ...[1, 2, 3, 4, 5].map((I) => {
          const n = risks.filter((r) => r.likelihood === L && r.impact === I).length
          return <span key={`${L}-${I}`} style={{ height: 24, display: 'grid', placeItems: 'center', borderRadius: 3, background: scoreTone(L * I), opacity: n ? 0.95 : 0.18, color: '#fff', fontWeight: 800 }}>{n ? toFa(n) : ''}</span>
        }),
      ])}
      <span />{[1, 2, 3, 4, 5].map((I) => <span key={`i${I}`} style={{ textAlign: 'center', color: MUTED }}>{toFa(I)}</span>)}
    </div>
  )
}
const UL = ({ items }: { items: ReactNode[] }) => <ul style={{ margin: 0, paddingInlineStart: 16, fontSize: 10.5, lineHeight: 2 }}>{items.filter(Boolean).map((x, i) => <li key={i}>{x}</li>)}</ul>
const basisOf = (x: Priced) => (x.final ? 'برآورد تفصیلی خط لوله (نهایی)' : x.ref ? `فصل ${toFa(x.ref.chapter)}، ${/^[۰-۹]/.test(x.ref.table) ? `جدول ${x.ref.table}` : x.ref.table}` : x.method.startsWith('مبلغ دستی') ? 'مبلغ دستی کاربر' : `فصل ${KIND[x.kind]?.chapter ?? '—'}`)

/** the report's sections, shared by the screen sheets and the printed document */
function sections(p: ReportProps): { key: string; title: string; body: ReactNode }[] {
  const { inp, res, fin, f, bars } = p
  const groups = GROUP_ORDER.filter((g) => res.byGroup[g] > 0)
  const r = res.risk
  const warnings = res.items.flatMap((x) => x.warnings.map((w) => `${x.name}: ${w}`))
  const maxAbs = Math.max(1, ...bars.flatMap((b) => [Math.abs(b.low - f.npv), Math.abs(b.high - f.npv)]))
  const cumMax = Math.max(1, ...f.rows.map((x) => Math.abs(x.cum)))
  const lo = r.p10 + res.buildEscalation + res.fixedTotal, hi = r.p90 + res.buildEscalation + res.fixedTotal
  const sc: PlanSchedule = p.sched ?? inp.schedule ?? { lifecycle: defaultLifecycle(inp.buildYears), risks: [], longLead: [] }
  const l = sc.lifecycle
  const execStart = l.consultantSelectionMonths + l.basicDesignMonths + l.epcContractorSelectionMonths
  const totalMonths = execStart + l.executionMonths
  const cash = planCashFlow(res, inp, l)
  const risks = [...sc.risks].sort((x, y) => y.likelihood * y.impact - x.likelihood * x.impact)
  const late = sc.longLead.filter((x) => orderBy(l, x.leadTimeMonths) < 0)
  const mat = MATURITY[inp.maturity]
  const today = formatJalaliFa(new Date().toISOString())

  return [
    {
      key: 'summary', title: 'خلاصهٔ مدیریتی', body: (
        <>
          {p.description && <p style={{ margin: '0 0 10px', fontSize: 11, lineHeight: 1.9, color: MUTED }}>{p.description}</p>}
          <div style={{ fontSize: 11, color: MUTED }}>هزینهٔ کل سرمایه‌ای طرح (با احتیاط P{toFa(inp.confidence)} و تعدیل دورهٔ ساخت)</div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', margin: '2px 0 4px' }}>
            <b style={{ fontSize: 32, color: NAVY, ...NUM }}>{mNum(res.total, 0)}</b><span style={{ fontSize: 13, fontWeight: 700 }}>میلیون دلار</span>
            <span style={{ fontSize: 12, color: MUTED }}>≈ {rialB(res.totalRial)}</span>
          </div>
          <div style={{ fontSize: 10.5, color: MUTED, marginBottom: 12 }}>
            بازهٔ احتمال: P۱۰ <span style={NUM}>{mNum(lo, 0)}</span> تا P۹۰ <span style={NUM}>{mNum(hi, 0)}</span> میلیون دلار · قیمت پایهٔ {toFa(inp.baseYear)} · هر دلار <span style={NUM}>{faInt(inp.fxRialPerUsd)}</span> ریال
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 7 }}>
            <Kpi label="جمع هزینهٔ اقلام" value={`${mNum(res.direct, 0)} ⁦M$⁩`} sub={`${faInt(res.items.length)} قلم`} />
            <Kpi label="هزینه‌های کارفرما" value={`${mNum(res.owner, 0)} ⁦M$⁩`} sub={`${pct(inp.ownerPct / 100, 0)} اقلام راهنما`} />
            <Kpi label={`احتیاط (P${toFa(inp.confidence)})`} value={`${mNum(res.contingency, 0)} ⁦M$⁩`} sub="شبیه‌سازی مونت‌کارلو" tone={AMBER} />
            <Kpi label="تعدیل دورهٔ ساخت" value={`${mNum(res.buildEscalation, 0)} ⁦M$⁩`} sub={`${toFa(inp.buildYears)} سال، ${pct(inp.usdEscPct / 100, 0)} در سال`} />
          </div>
          {f.hasRevenue && (
            <>
              <h3 style={{ ...H2, marginTop: 16 }}>شاخص‌های اقتصادی (دلار ثابت {toFa(inp.baseYear)})</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 7 }}>
                <Kpi label={`ارزش فعلی خالص (${pct(fin.discountPct / 100, 0)})`} value={`${mNum(f.npv, 0)} ⁦M$⁩`} tone={f.npv >= 0 ? '#15803d' : '#b91c1c'} />
                <Kpi label="نرخ بازده داخلی" value={f.irr == null ? '—' : pct(f.irr)} tone="#15803d" />
                <Kpi label="دورهٔ بازگشت سرمایه" value={f.paybackYears == null ? '—' : `${toFa(f.paybackYears.toFixed(1))} سال`} sub="از آغاز ساخت" />
                <Kpi label="شاخص سودآوری" value={toFa(f.pi.toFixed(2))} sub={f.capexPerBoed ? `${faInt(f.capexPerBoed)} دلار بر بشکهٔ معادل روزانه` : undefined} />
              </div>
            </>
          )}
          <h3 style={{ ...H2, marginTop: 16 }}>سهم بخش‌ها</h3>
          <div style={{ display: 'flex', height: 14, borderRadius: 3, overflow: 'hidden', background: LINE, gap: 1 }}>
            {groups.map((g) => <i key={g} style={{ width: `${(res.byGroup[g] / res.direct) * 100}%`, background: GROUP_COLOR[g] }} />)}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px 16px', marginTop: 7, fontSize: 10.5 }}>
            {groups.map((g) => <span key={g}><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: GROUP_COLOR[g], marginInlineEnd: 5 }} />{GROUP_FA[g]} · <b style={NUM}>{mNum(res.byGroup[g], 0)}</b> ⁦M$⁩ ({pct(res.byGroup[g] / res.direct, 0)})</span>)}
          </div>
          <h3 style={{ ...H2, marginTop: 16 }}>ترکیب هزینه</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 7, fontSize: 10.5 }}>
            {([['goods', 'کالا و تجهیزات'], ['works', 'ساخت و نصب'], ['em', 'مهندسی و مدیریت'], ['other', 'سایر']] as const).map(([k, l]) => (
              <div key={k} style={{ padding: '7px 9px', border: `1px solid ${LINE}`, borderRadius: 5 }}>{l}<br /><b style={NUM}>{mNum(res.parts[k], 0)} ⁦M$⁩</b> · {pct(res.parts[k] / Math.max(1, res.direct), 0)}</div>
            ))}
          </div>
        </>
      ),
    },
    {
      key: 'intro', title: 'مقدمه و تعریف پروژه', body: (
        <>
          <h3 style={H2}>مقدمه</h3>
          <Para>
            این گزارش هزینهٔ سرمایه‌ای طرح «{p.name}» را در مرحلهٔ ایجاد برآورد می‌کند تا مبنای تصمیم برای تصویب اعتبار، مقایسهٔ گزینه‌ها و برنامه‌ریزی تأمین مالی باشد.
            برآورد بر پایهٔ «راهنمای نحوهٔ برآورد هزینهٔ طرح‌ها و پروژه‌ها (در مرحلهٔ ایجاد)» شرکت ملی نفت ایران انجام شده است: هر واحد با روش و جدول فصل مربوط قیمت شده،
            قیمت‌ها از سال ویرایش هر فصل به سال پایهٔ {toFa(inp.baseYear)} آورده شده و سپس هزینه‌های کارفرما، ذخیرهٔ پیش‌بینی‌نشده بر پایهٔ شبیه‌سازی ریسک و تعدیل قیمت تا زمان هزینه‌کرد افزوده شده است.
          </Para>
          <Para>
            سطح تعریف طرح «{STAGE_FA[inp.maturity]}» است و دقت مورد انتظار برآورد در این سطح از {pct(mat.low, 0)} تا {pct(mat.high, 0)}+ است؛
            بنابراین عدد گزارش برای تصویب اعتبار کاربرد دارد و جایگزین برآورد مبنای مناقصه نیست.
          </Para>
          {p.description && (<><h3 style={{ ...H2, marginTop: 12 }}>شرح طرح</h3><Para>{p.description}</Para></>)}
          <h3 style={{ ...H2, marginTop: 12 }}>تعریف پروژه و واحدهای آن</h3>
          <Para>
            طرح از {toFa(res.items.filter((x) => x.usd > 0).length)} قلم در {toFa(groups.length)} بخش تشکیل شده است: {groups.map((g) => `${GROUP_FA[g]} (${toFa(res.items.filter((x) => x.group === g && x.usd > 0).length)} قلم)`).join('، ')}.
            دورهٔ اجرای پیش‌بینی‌شده {toFa(l.executionMonths)} ماه و کل چرخهٔ ایجاد از انتخاب مشاور تا پایان اجرا {toFa(totalMonths)} ماه است.
          </Para>
          <T
            head={['ردیف', 'واحد', 'بخش', 'تعداد', 'مبنای برآورد', 'میلیون دلار']}
            align={['c', 'r', 'r', 'c', 'r', 'l']}
            rows={res.items.filter((x) => x.usd > 0).map((x, i) => [toFa(i + 1), <b key="n">{x.name}</b>, GROUP_FA[x.group], faInt(x.count), <span key="b" style={{ color: MUTED }}>{basisOf(x)}</span>, mNum(x.usd)])}
            foot={['', 'جمع هزینهٔ اقلام', '', '', '', mNum(res.direct)]}
          />
        </>
      ),
    },
    {
      key: 'schematic', title: 'ترسیم شماتیک پروژه', body: (
        <>
          <Para>شماتیک زیر جریان طرح را از بالادستی به فرآورش و سپس انتقال و ذخیره نشان می‌دهد؛ واحدهای زیرساخت و پشتیبانی که به همهٔ بخش‌ها خدمت می‌دهند در پایین آمده‌اند. روی هر جعبه نام واحد، تعداد و هزینهٔ آن به میلیون دلار سال پایه درج شده است.</Para>
          <Schematic res={res} />
          <Note>شماتیک برای فهم ترکیب و پیوند واحدهاست و جانمایی یا مسیر واقعی را نشان نمی‌دهد. مسیر و نیمرخ خط لوله در برآورد تفصیلی خط لوله آمده است.</Note>
        </>
      ),
    },
    {
      key: 'assumptions', title: 'فرضیات برآورد و تهیهٔ گزارش', body: (
        <>
          <h3 style={H2}>مبانی قیمت</h3>
          <UL items={[
            <>سال پایهٔ قیمت {toFa(inp.baseYear)}؛ نرخ تبدیل هر دلار آمریکا <span style={NUM}>{faInt(inp.fxRialPerUsd)}</span> ریال.</>,
            <>تعدیل جدول‌های دلاری (کالا و تجهیزات) از سال ویرایش هر فصل تا سال پایه سالانه {pct(inp.usdEscPct / 100, 1)}؛ جدول‌های ریالی (کارهای ساختمانی فصل ۸) سالانه {pct(inp.rialEscPct / 100, 0)}.</>,
            <>ضریب منطقه‌ای کارهای ساختمانی (سازمان برنامه و بودجه): {toFa(inp.regionFactor)}.</>,
            <>هزینه‌های کارفرما (مدیریت طرح، نظارت، بیمه، راه‌اندازی): {pct(inp.ownerPct / 100, 0)} اقلام راهنما.</>,
            <>ذخیرهٔ پیش‌بینی‌نشده بر پایهٔ شبیه‌سازی مونت‌کارلو در سطح اطمینان P{toFa(inp.confidence)}؛ سطح تعریف «{mat.label}».</>,
            <>دورهٔ اجرا {toFa(inp.buildYears)} سال با نیمرخ هزینه‌کرد زنگوله‌ای؛ تعدیل تا زمان هزینه‌کرد {inp.escalateBuild ? `با نرخ ${pct(inp.usdEscPct / 100, 1)} در سال تا میانهٔ هر سال` : 'منظور نشده است'}.</>,
            res.fixedTotal > 0 ? <>برآورد تفصیلی خط لوله با هزینه‌های غیرمستقیم، ذخایر و تعدیل خودش به‌صورت مبلغ نهایی ({mNum(res.fixedTotal, 0)} میلیون دلار) در جمع آمده و درصد کارفرما، ذخیره و تعدیل طرح دوباره روی آن اعمال نشده است.</> : null,
          ]} />
          <h3 style={{ ...H2, marginTop: 12 }}>سال قیمت فصل‌های راهنما و ضریب تعدیل تا سال پایه</h3>
          <T
            head={['فصل', 'موضوع', 'سال قیمت', 'واحد پول', 'ضریب تا سال پایه']}
            align={['c', 'r', 'c', 'c', 'l']}
            rows={([[1, 'خطوط لوله', CH1.edition], [2, 'مخازن ذخیره', CH2.edition], [3, 'حفاری چاه', CH3.edition], [4, 'تلمبه‌خانه و تقویت فشار', CH4.edition], [5, 'فرآورش و نمک‌زدایی', CH5.edition], [7, 'سکوهای دریایی', CH7.edition], [8, 'راه، ابنیه و کارهای ساختمانی', CH8.edition]] as const).map(([n, t, e]) => {
              const k = e.currency === 'IRR' ? Math.pow(1 + inp.rialEscPct / 100, inp.baseYear - e.year) : Math.pow(1 + inp.usdEscPct / 100, inp.baseYear + 621 - e.gregorian)
              return [toFa(n), t, `${toFa(e.year)} (${toFa(e.gregorian)})`, e.currency === 'IRR' ? 'ریال' : 'دلار', toFa(k.toFixed(3))]
            })}
          />
          <h3 style={{ ...H2, marginTop: 12 }}>دامنه و استثنائات</h3>
          <UL items={[
            'دامنهٔ برآورد: کالا و تجهیزات، ساخت و نصب، مهندسی و مدیریت پیمانکار، هزینه‌های کارفرما، ذخیرهٔ پیش‌بینی‌نشده و تعدیل قیمت دورهٔ اجرا.',
            'هزینهٔ تأمین مالی و سود دوران ساخت، سرمایهٔ در گردش و هزینهٔ برچیدن در پایان عمر در برآورد نیامده است.',
            'حقوق و عوارض گمرکی و مالیات بر ارزش افزوده جدا از نرخ‌های راهنما در نظر گرفته نشده است.',
            'تغییر نرخ ارز پس از تاریخ گزارش و هزینه‌های گذشته (هزینهٔ ریخته‌شده) در برآورد نیست.',
            res.items.some((x) => x.kind === 'land') ? 'تحصیل اراضی با مبلغ ورودی کاربر آمده است.' : 'هزینهٔ تحصیل اراضی جز آنچه در برآورد خط لوله آمده منظور نشده است.',
          ]} />
          <h3 style={{ ...H2, marginTop: 12 }}>تهیهٔ گزارش</h3>
          <Para>
            گزارش در سامانهٔ برآورد هزینه با داده‌های ورودی کاربر و جدول‌های کتابخانهٔ راهنما در تاریخ {today} تهیه شده است{p.preparedBy ? ` (تهیه‌کننده: ${p.preparedBy})` : ''}.
            جزئیات محاسبهٔ هر واحد با شمارهٔ جدول و صفحهٔ منبع در بخش «اجزای طرح» آمده تا بازبینی و کنترل آن ممکن باشد.
          </Para>
        </>
      ),
    },
    {
      key: 'composition', title: 'اجزای طرح، روش برآورد و جزئیات محاسبه', body: (
        <>
          <p style={{ margin: '0 0 8px', fontSize: 10, color: MUTED, lineHeight: 1.8 }}>
            هر قلم با روش فصل مربوط از راهنما قیمت شده است؛ زیر قلم‌هایی که راهنما برایشان جزئیات دارد، اجزای محاسبه با جدول و صفحهٔ منبع آمده‌اند.
            مبالغ جزئیات به میلیون دلار سال پایه و برای تعداد همان قلم است.
          </p>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10 }}>
            <thead>
              <tr style={{ background: NAVY, color: '#fff' }}>
                <th style={cell({ textAlign: 'right', width: '23%' })}>قلم</th>
                <th style={cell({ textAlign: 'right' })}>روش، مبنا و منبع</th>
                <th style={cell({ textAlign: 'left', whiteSpace: 'nowrap', width: '13%' })}>میلیون دلار</th>
                <th style={cell({ textAlign: 'left', width: '7%' })}>سهم</th>
              </tr>
            </thead>
            <tbody>
              {GROUP_ORDER.flatMap((g) => {
                const list = res.items.filter((x) => x.group === g && x.usd > 0)
                if (!list.length) return []
                return [
                  <tr key={g} style={{ breakAfter: 'avoid' }}><td colSpan={4} style={{ padding: '9px 7px 3px', fontWeight: 800, color: NAVY, borderBottom: `1.5px solid ${GROUP_COLOR[g]}` }}>{GROUP_FA[g]}</td></tr>,
                  ...list.flatMap((x) => {
                    const k = x.unitCost ? x.usd / x.unitCost : 0
                    return [
                      <tr key={x.id} style={{ borderBottom: `1px solid ${LINE}`, breakInside: 'avoid' }}>
                        <td style={cell({ fontWeight: 700 })}>{x.name}{x.count > 1 ? ` × ${faInt(x.count)}` : ''}</td>
                        <td style={cell({ color: MUTED, lineHeight: 1.75 })}>{x.method}<span style={{ color: NAVY }}>{refText(x.ref)}</span></td>
                        <td style={cell({ textAlign: 'left', fontWeight: 800, ...NUM })}>{mNum(x.usd)}</td>
                        <td style={cell({ textAlign: 'left', ...NUM })}>{pct(x.usd / Math.max(1, res.direct), 0)}</td>
                      </tr>,
                      ...(x.details ?? []).map((d, i) => (
                        <tr key={`${x.id}-${i}`} style={{ breakInside: 'avoid', background: d.tone === 'sum' ? '#FBF6EA' : d.tone === 'check' ? '#F1F8F3' : undefined, fontSize: 9.2 }}>
                          <td style={cell({ paddingInlineStart: 18, color: d.tone === 'info' ? MUTED : INK, fontWeight: d.tone === 'sum' ? 800 : 500, borderBottom: `1px dotted ${LINE}` })}>{d.label}</td>
                          <td style={cell({ color: MUTED, lineHeight: 1.7, borderBottom: `1px dotted ${LINE}` })}>{d.basis}{d.tone !== 'share' && d.ref ? <span style={{ color: NAVY }}>{refText(d.ref)}</span> : null}</td>
                          <td style={cell({ textAlign: 'left', color: INK, fontWeight: d.tone === 'sum' ? 800 : 400, borderBottom: `1px dotted ${LINE}`, ...NUM })}>{d.usd == null ? '' : mNum(d.usd * k, 2)}</td>
                          <td style={cell({ borderBottom: `1px dotted ${LINE}` })} />
                        </tr>
                      )),
                    ]
                  }),
                ]
              })}
              <tr style={{ background: SOFT, fontWeight: 800, breakInside: 'avoid' }}><td style={cell()} colSpan={2}>جمع هزینهٔ اقلام</td><td style={cell({ textAlign: 'left', ...NUM })}>{mNum(res.direct)}</td><td /></tr>
              <tr style={{ breakInside: 'avoid' }}><td style={cell()} colSpan={2}>هزینه‌های کارفرما ({pct(inp.ownerPct / 100, 0)} اقلام راهنما)</td><td style={cell({ textAlign: 'left', ...NUM })}>{mNum(res.owner)}</td><td /></tr>
              <tr style={{ breakInside: 'avoid' }}><td style={cell()} colSpan={2}>احتیاط بر پایهٔ شبیه‌سازی مونت‌کارلو (P{toFa(inp.confidence)})</td><td style={cell({ textAlign: 'left', ...NUM })}>{mNum(res.contingency)}</td><td /></tr>
              <tr style={{ breakInside: 'avoid' }}><td style={cell()} colSpan={2}>تعدیل قیمت در دورهٔ ساخت</td><td style={cell({ textAlign: 'left', ...NUM })}>{mNum(res.buildEscalation)}</td><td /></tr>
              <tr style={{ background: NAVY, color: '#fff', fontWeight: 800, breakInside: 'avoid' }}><td style={cell({ padding: 8 })} colSpan={2}>هزینهٔ کل سرمایه‌ای</td><td style={cell({ padding: 8, textAlign: 'left', ...NUM })}>{mNum(res.total)}</td><td /></tr>
            </tbody>
          </table>
          {warnings.length > 0 && (
            <div style={{ marginTop: 12, padding: '9px 11px', background: '#FFF8E6', border: '1px solid #EFD48A', borderRadius: 5, fontSize: 10, lineHeight: 1.85, breakInside: 'avoid' }}>
              <b>نکته‌های برآورد</b>
              <ul style={{ margin: '3px 0 0', paddingInlineStart: 16 }}>{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
            </div>
          )}
        </>
      ),
    },
    {
      key: 'lifecycle', title: 'مدت زمان و چرخهٔ عمر پیش‌بینی‌شدهٔ پروژه', body: (
        <>
          <Para>
            چرخهٔ ایجاد طرح در چهار مرحله پیش‌بینی شده است. اجرا (EPC) از ماه {toFa(execStart)} آغاز می‌شود و طرح در ماه {toFa(totalMonths)} آمادهٔ بهره‌برداری است
            ({toFa((totalMonths / 12).toFixed(1))} سال){f.hasRevenue ? `؛ عمر بهره‌برداری ${toFa(fin.lifeYears)} سال در نظر گرفته شده است` : ''}.
            نوارهای سرمه‌ای زیر مراحل، بازهٔ لازم برای سفارش اقلام بلندمدت را نشان می‌دهند تا پیش از آغاز اجرا برسند.
          </Para>
          <Gantt l={l} longLead={sc.longLead} />
          <h3 style={{ ...H2, marginTop: 12 }}>مراحل</h3>
          <T
            head={['مرحله', 'مدت (ماه)', 'از ماه', 'تا ماه']}
            align={['r', 'c', 'c', 'c']}
            rows={(() => { let s = 0; return PHASES.map(([k, label]) => { const a = s, b = s + (l[k] || 0); s = b; return [label, toFa(l[k] || 0), toFa(a), toFa(b)] }) })()}
            foot={['کل چرخهٔ ایجاد', toFa(totalMonths), toFa(0), toFa(totalMonths)]}
          />
        </>
      ),
    },
    {
      key: 'risks', title: 'ریسک‌های پروژه', body: (
        <>
          <Para>
            ریسک‌های شناخته‌شدهٔ طرح با احتمال وقوع و شدت اثر (هر دو از ۱ تا ۵) ارزیابی شده‌اند؛ امتیاز ریسک حاصل‌ضرب این دو است.
            این فهرست ورودی شبیه‌سازی مونت‌کارلو نیز هست و در ذخیرهٔ پیش‌بینی‌نشده اثر می‌گذارد.
          </Para>
          {risks.length ? (
            <>
              <div style={{ display: 'flex', gap: 18, alignItems: 'center', margin: '4px 0 10px', flexWrap: 'wrap' }}>
                <div style={{ display: 'grid', gap: 3 }}>
                  <RiskMatrix risks={risks} />
                  <span style={{ fontSize: 8.8, color: MUTED }}>عمودی: احتمال · افقی: اثر</span>
                </div>
                <div style={{ fontSize: 10, lineHeight: 2 }}>
                  <div><b style={{ color: '#b91c1c' }}>{toFa(risks.filter((r) => r.likelihood * r.impact >= 15).length)}</b> ریسک بالا (امتیاز ۱۵ و بیشتر)</div>
                  <div><b style={{ color: AMBER }}>{toFa(risks.filter((r) => { const s = r.likelihood * r.impact; return s >= 8 && s < 15 }).length)}</b> ریسک متوسط</div>
                  <div><b style={{ color: '#15803d' }}>{toFa(risks.filter((r) => r.likelihood * r.impact < 8).length)}</b> ریسک کم</div>
                </div>
              </div>
              <T
                head={['امتیاز', 'ریسک', 'دسته', 'احتمال', 'اثر', 'اقدام کاهش']}
                align={['c', 'r', 'r', 'c', 'c', 'r']}
                size={9.4}
                rows={risks.map((r) => [
                  <b key="s" style={{ display: 'inline-block', minWidth: 22, padding: '1px 5px', borderRadius: 4, color: '#fff', background: scoreTone(r.likelihood * r.impact) }}>{toFa(r.likelihood * r.impact)}</b>,
                  <b key="t">{r.title}</b>, RISK_CATEGORY_FA[r.category], toFa(r.likelihood), toFa(r.impact), <span key="m" style={{ color: MUTED }}>{r.mitigation || '—'}</span>,
                ])}
              />
            </>
          ) : <Para>ریسکی ثبت نشده است.</Para>}
        </>
      ),
    },
    {
      key: 'longlead', title: 'اقلام بلندمدت (Long Lead) و اقدامات خاص تأمین', body: (
        <>
          <Para>
            اقلام زیر زمان ساخت و تحویل طولانی دارند و اگر دیر سفارش داده شوند، خودشان مسیر بحرانی طرح می‌شوند. «آخرین ماه سفارش» از آغاز طرح شمرده شده و برابر با
            ماه آغاز اجرا ({toFa(execStart)}) منهای زمان تحویل است. برای تجهیزات خاص، اقدام تأمینی لازم جلوی هر قلم آمده است.
          </Para>
          {sc.longLead.length ? (
            <T
              head={['قلم', 'زمان تحویل (ماه)', 'آخرین ماه سفارش', 'اقدام خاص تأمین']}
              align={['r', 'c', 'c', 'r']}
              size={9.4}
              rows={sc.longLead.map((x) => {
                const ob = orderBy(l, x.leadTimeMonths)
                return [<b key="t">{x.title}</b>, toFa(x.leadTimeMonths), ob < 0 ? <b key="o" style={{ color: '#b91c1c' }}>{toFa(-ob)} ماه دیرکرد</b> : toFa(ob), <span key="a" style={{ color: MUTED }}>{x.action || x.notes || '—'}</span>]
              })}
            />
          ) : <Para>قلم بلندمدتی ثبت نشده است.</Para>}
          {late.length > 0 && (
            <div style={{ marginTop: 10, padding: '8px 11px', background: '#FDECEC', border: '1px solid #F3B4B4', borderRadius: 5, fontSize: 10, lineHeight: 1.85, breakInside: 'avoid' }}>
              <b>هشدار:</b> {late.map((x) => x.title).join('، ')} حتی با سفارش در آغاز طرح پیش از شروع اجرا نمی‌رسد؛ سفارش پیش از قرارداد EPC (خرید مستقیم کارفرما) یا افزایش مدت اجرا لازم است.
            </div>
          )}
        </>
      ),
    },
    {
      key: 'cash', title: 'جریان نقدینگی پروژه', body: (
        <>
          <Para>
            هزینهٔ طرح با نیمرخ زنگوله‌ای روی {toFa(cash.length)} سال اجرا پخش شده است. ستون «پایه» اقلام راهنما، هزینه‌های کارفرما و ذخیرهٔ پیش‌بینی‌نشده به قیمت سال پایه است؛
            «تعدیل» افزایش قیمت تا میانهٔ سال هزینه‌کرد است{res.fixedTotal > 0 ? '؛ مبلغ نهایی برآورد تفصیلی خط لوله نیز با همین نیمرخ پخش شده است' : ''}.
            هزینه‌های مراحل پیش از اجرا (مشاور، طراحی پایه و انتخاب پیمانکار) جزو هزینه‌های کارفرماست.
          </Para>
          <CashBars cash={cash} />
          <Legend items={[[NAVY, 'پایه (قیمت ثابت)'], [AMBER, 'تعدیل قیمت'], ...(res.fixedTotal > 0 ? [['#4FB6D8', 'برآورد تفصیلی خط لوله'] as [string, string]] : [])]} />
          <T
            head={['سال اجرا', 'سال', 'سهم', 'پایه', 'تعدیل', ...(res.fixedTotal > 0 ? ['خط لوله'] : []), 'جمع سال', 'تجمعی']}
            align={['c', 'c', 'l', 'l', 'l', ...(res.fixedTotal > 0 ? ['l' as const] : []), 'l', 'l']}
            rows={cash.map((c) => [toFa(c.n), toFa(c.year), pct(c.share, 0), mNum(c.base), mNum(c.esc), ...(res.fixedTotal > 0 ? [mNum(c.fixed)] : []), <b key="t">{mNum(c.total)}</b>, mNum(c.cum)])}
            foot={['جمع', '', pct(1, 0), mNum(cash.reduce((a, c) => a + c.base, 0)), mNum(res.buildEscalation), ...(res.fixedTotal > 0 ? [mNum(res.fixedTotal)] : []), mNum(res.total), '']}
          />
          <Note>مبالغ به میلیون دلار است. جریان نقدی بهره‌برداری (درآمد و هزینهٔ عملیاتی) در بخش طرح توجیهی آمده است.</Note>
        </>
      ),
    },
    {
      key: 'contingency', title: 'ذخیرهٔ پیش‌بینی‌نشده و میزان اطمینان', body: (
        <>
          <Para>
            ذخیرهٔ پیش‌بینی‌نشده با شبیه‌سازی مونت‌کارلو ({faInt(3000)} اجرا) تعیین شده است: هزینهٔ هر واحد در بازهٔ عدم قطعیت سطح تعریف «{mat.label}» و هر ریسک با احتمال و اثرش
            به‌صورت تصادفی نمونه‌گیری شده و توزیع هزینهٔ کل به دست آمده است. ذخیره، فاصلهٔ صدک انتخابی (P{toFa(inp.confidence)}) تا برآورد پایه است.
          </Para>
          <h3 style={H2}>توزیع احتمالی هزینهٔ کل (با تعدیل و خط لوله)</h3>
          {([['P۱۰', r.p10], ['P۵۰', r.p50], ['P۸۰', r.p80], ['P۹۰', r.p90]] as [string, number][]).map(([lab, v0]) => {
            const v = v0 + res.fixedTotal
            return (
              <div key={lab} style={{ display: 'grid', gridTemplateColumns: '38px 1fr 100px', alignItems: 'center', gap: 8, fontSize: 10.5, marginBottom: 4 }}>
                <b>{lab}</b>
                <div style={{ height: 9, background: LINE, borderRadius: 3 }}><div style={{ height: '100%', width: `${(v / (r.p90 + res.fixedTotal)) * 100}%`, background: lab === `P${toFa(inp.confidence)}` ? AMBER : NAVY, borderRadius: 3 }} /></div>
                <span style={{ ...NUM, textAlign: 'left' }}>{mNum(v + res.buildEscalation, 0)} ⁦M$⁩</span>
              </div>
            )
          })}
          <h3 style={{ ...H2, marginTop: 12 }}>محاسبهٔ ذخیره</h3>
          <T
            head={['شرح', 'میلیون دلار']}
            align={['r', 'l']}
            rows={[
              ['برآورد پایه (اقلام راهنما + هزینه‌های کارفرما)', mNum(r.base)],
              ['میانگین شبیه‌سازی', mNum(r.mean)],
              [`هزینه در سطح اطمینان P${toFa(inp.confidence)}`, mNum(r.target)],
              [<b key="c">ذخیرهٔ پیش‌بینی‌نشده (P{toFa(inp.confidence)} منهای پایه)</b>, <b key="v">{mNum(res.contingency)}</b>],
              ['نسبت ذخیره به برآورد پایه', pct(res.contingency / Math.max(1, r.base), 1)],
            ]}
          />
          <Note>
            اگر به‌جای شبیه‌سازی، ذخیرهٔ ثابت {pct(r.flatPct, 0)} به کار می‌رفت، احتمال کافی بودن آن {pct(r.pFlat, 0)} بود.
            بازهٔ دقت سطح «{mat.label}» روی هزینهٔ کل: {M(res.total * (1 + mat.low), 0)} تا {M(res.total * (1 + mat.high), 0)} میلیون دلار.
          </Note>
          {r.drivers.length > 0 && (
            <>
              <h3 style={{ ...H2, marginTop: 12 }}>عوامل اصلی عدم قطعیت</h3>
              <T
                head={['عامل', 'نوع', 'احتمال', 'اثر مورد انتظار (میلیون دلار)']}
                align={['r', 'c', 'c', 'l']}
                rows={[...r.drivers].sort((a, b) => b.expectedUsd - a.expectedUsd).slice(0, 6).map((d) => [d.label, d.kind === 'event' ? 'رویداد ریسک' : 'عدم قطعیت برآورد', d.kind === 'event' ? pct(d.p, 0) : '—', mNum(d.expectedUsd)])}
              />
            </>
          )}
        </>
      ),
    },
    {
      key: 'escalation', title: 'تعدیل قیمت تا زمان هزینه‌کرد', body: (
        <>
          <Para>
            قیمت‌های برآورد به سال پایهٔ {toFa(inp.baseYear)} است؛ اما هزینه در سال‌های اجرا خرج می‌شود. تعدیل هر سال با فرض هزینه‌کرد در میانهٔ سال چنین حساب شده است:
          </Para>
          <div dir="ltr" style={{ textAlign: 'center', margin: '4px 0 10px', padding: '7px 10px', background: SOFT, borderRadius: 5, fontSize: 11, ...NUM }}>
            Escalation<sub>i</sub> = Base × s<sub>i</sub> × [(1 + e)<sup>(i − 0.5)</sup> − 1]  ،  e = {toFa(inp.usdEscPct)}٪
          </div>
          {inp.escalateBuild ? (
            <T
              head={['سال اجرا', 'سال', 'سهم هزینه‌کرد', 'پایهٔ سال', 'ضریب تعدیل', 'تعدیل']}
              align={['c', 'c', 'l', 'l', 'l', 'l']}
              rows={cash.map((c) => [toFa(c.n), toFa(c.year), pct(c.share, 1), mNum(c.base), toFa(c.factor.toFixed(4)), mNum(c.esc)])}
              foot={['جمع', '', pct(1, 0), mNum(cash.reduce((a, c) => a + c.base, 0)), '', mNum(res.buildEscalation)]}
            />
          ) : <Para>به انتخاب کاربر، تعدیل دورهٔ اجرا در برآورد منظور نشده است.</Para>}
          <Note>
            تعدیل از سال ویرایش هر فصل راهنما تا سال پایه جداگانه در قیمت اقلام آمده است (جدول بخش فرضیات). تعدیل برآورد تفصیلی خط لوله در خود آن برآورد حساب شده و اینجا تکرار نشده است.
          </Note>
        </>
      ),
    },
    {
      key: 'feas', title: 'طرح توجیهی و شاخص‌های اقتصادی', body: (
        <>
          {f.hasRevenue ? (
            <>
              <h3 style={H2}>جریان نقدی تجمعی دورهٔ ساخت و بهره‌برداری (میلیون دلار)</h3>
              <svg viewBox="0 0 700 140" style={{ width: '100%', height: 140 }} aria-label="جریان نقدی تجمعی">
                <line x1="0" x2="700" y1="70" y2="70" stroke={LINE} />
                {f.rows.map((x, i) => {
                  const w = 700 / f.rows.length, h = (Math.abs(x.cum) / cumMax) * 66
                  return <rect key={i} x={700 - (i + 1) * w + 1} width={Math.max(1, w - 2)} y={x.cum >= 0 ? 70 - h : 70} height={h} fill={x.cum >= 0 ? '#15803d' : '#b91c1c'} opacity={0.85} />
                })}
              </svg>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9.5, color: MUTED }}><span>سال ۱ (آغاز ساخت)</span><span>سال {toFa(f.rows.length)}</span></div>
              <h3 style={{ ...H2, marginTop: 14 }}>حساسیت ارزش فعلی خالص (±۲۰٪)</h3>
              {bars.map((b) => {
                const l0 = Math.min(b.low, b.high) - f.npv, h0 = Math.max(b.low, b.high) - f.npv
                return (
                  <div key={b.key} style={{ display: 'grid', gridTemplateColumns: '120px 1fr 120px', alignItems: 'center', gap: 8, fontSize: 10.5, marginBottom: 4 }}>
                    <span>{b.label}</span>
                    <div style={{ position: 'relative', height: 12, background: SOFT }}>
                      <i style={{ position: 'absolute', left: '50%', top: -2, bottom: -2, width: 1, background: INK }} />
                      <i style={{ position: 'absolute', top: 2, bottom: 2, left: `${50 + (l0 / maxAbs) * 50}%`, width: `${((h0 - l0) / maxAbs) * 50}%`, background: NAVY, opacity: 0.8 }} />
                    </div>
                    <span style={{ ...NUM, textAlign: 'left', color: MUTED }}>{mNum(Math.min(b.low, b.high), 0)} تا {mNum(Math.max(b.low, b.high), 0)}</span>
                  </div>
                )
              })}
              <h3 style={{ ...H2, marginTop: 14 }}>جدول جریان نقدی (میلیون دلار)</h3>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 9.4 }}>
                <thead><tr style={{ background: SOFT }}>{['سال', 'سرمایه‌ای', 'درآمد', 'عملیاتی', 'سهم دولت', 'مالیات', 'خالص', 'تجمعی'].map((h) => <th key={h} style={{ padding: 4, textAlign: 'left' }}>{h}</th>)}</tr></thead>
                <tbody>
                  {f.rows.map((x) => (
                    <tr key={x.year} style={{ borderBottom: `1px solid ${LINE}`, breakInside: 'avoid' }}>
                      {[x.year, x.capex, x.revenue, x.opex, x.royalty, x.tax, x.net, x.cum].map((v, i) => <td key={i} style={{ padding: '2.5px 4px', textAlign: 'left', color: i >= 6 && v < 0 ? '#b91c1c' : INK, ...NUM }}>{i === 0 ? toFa(v) : mNum(v, 0)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <p style={{ marginTop: 0, padding: 11, background: SOFT, borderRadius: 5, fontSize: 10.5 }}>تولید و قیمت فروش وارد نشده است؛ برای شاخص‌های اقتصادی، بخش «طرح توجیهی» را پر کنید.</p>
          )}
        </>
      ),
    },
    {
      key: 'basis', title: 'منابع و تأیید', body: (
        <>
          {f.hasRevenue && <Para>فرض‌های طرح توجیهی: نرخ تنزیل واقعی {pct(fin.discountPct / 100, 0)}، عمر بهره‌برداری {toFa(fin.lifeYears)} سال، {toFa(fin.onstreamDays)} روز تولید در سال، سهم دولت {pct(fin.royaltyPct / 100, 1)}، مالیات {pct(fin.taxPct / 100, 0)}.</Para>}
          <h3 style={H2}>منابع</h3>
          <p style={{ margin: 0, fontSize: 10, lineHeight: 1.9, color: MUTED }}>
            شرکت ملی نفت ایران، مدیریت برنامه‌ریزی تلفیقی — «راهنمای نحوهٔ برآورد هزینهٔ طرح‌ها و پروژه‌ها (در مرحلهٔ ایجاد)»:
            فصل ۱ خطوط لوله (ویرایش {toFa(CH1.edition.year)})، فصل ۲ مخازن (ویرایش {toFa(CH2.edition.year)})، فصل ۳ حفاری (ویرایش {toFa(CH3.edition.year)})،
            فصل ۴ تلمبه‌خانه و تقویت فشار (ویرایش {toFa(CH4.edition.year)})، فصل ۵ فرآورش و نمک‌زدایی (ویرایش {toFa(CH5.edition.year)})،
            فصل ۷ سکوهای دریایی (ویرایش {toFa(CH7.edition.year)})، فصل ۸ راه و ابنیه (ویرایش {toFa(CH8.edition.year)}).
            فصل پالایش و فرآورش گاز در دسترس نبوده و برآورد آن دستی است؛ مخابرات و اسکادا و تحصیل اراضی ورودی کاربرند.
            این راهنما برای تصویب اعتبار کاربرد دارد و مبنای برگزاری مناقصه نیست.
          </p>
          <h3 style={{ ...H2, marginTop: 18 }}>تأیید</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10, breakInside: 'avoid' }}>
            {([['تهیه‌کننده', p.preparedBy ?? ''], ['بررسی‌کننده (کنترل پروژه)', ''], ['تأییدکننده (مجری طرح)', '']] as const).map(([role, who]) => (
              <div key={role} style={{ border: `1px solid ${LINE}`, borderRadius: 6, padding: '9px 11px', fontSize: 10, color: MUTED, display: 'grid', gap: 6 }}>
                <b style={{ color: NAVY, fontSize: 10.5 }}>{role}</b>
                <span>نام و نام خانوادگی: <b style={{ color: INK }}>{who}</b></span>
                <span>سمت:</span>
                <span style={{ height: 46, borderBottom: `1px dashed ${LINE}` }}>امضا:</span>
                <span>تاریخ:</span>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 10, display: 'flex', justifyContent: 'flex-end' }}>
            <div style={{ width: 130, height: 90, border: `1px dashed ${LINE}`, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 9.5, color: MUTED }}>محل مهر</div>
          </div>
        </>
      ),
    },
  ]
}

/** the letterhead: logo and company on the right, the title in the middle, number/date/attachment box on the left */
function Letterhead({ name, today }: { name: string; today: string }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: 12, paddingBottom: 8, borderBottom: `2.5px solid ${NAVY}` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
        <img src={logoInline} alt="" style={{ width: 40, height: 40, objectFit: 'contain' }} />
        <div style={{ minWidth: 0 }}>
          <b style={{ display: 'block', fontSize: 11, color: NAVY, whiteSpace: 'nowrap' }}>{COMPANY_FA}</b>
          <small style={{ display: 'block', fontSize: 7.5, color: MUTED, direction: 'ltr', textAlign: 'right' }}>{COMPANY_EN}</small>
        </div>
      </div>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 9.5, color: MUTED }}>برآورد هزینه و طرح توجیهی (مرحلهٔ ایجاد)</div>
        <div style={{ fontSize: 13.5, fontWeight: 800, color: NAVY, maxWidth: 300 }}>{name}</div>
      </div>
      <div style={{ justifySelf: 'end', display: 'grid', gridTemplateColumns: 'auto auto', gap: '1px 8px', fontSize: 9, color: MUTED }}>
        <span>تاریخ:</span><b style={{ color: INK }}>{today}</b>
        <span>شماره:</span><span style={{ borderBottom: `1px dotted ${LINE}`, minWidth: 70 }} />
        <span>پیوست:</span><span style={{ borderBottom: `1px dotted ${LINE}` }} />
      </div>
    </div>
  )
}

/** on screen: each section on its own A4-wide sheet */
export function MegaReport(p: ReportProps) {
  const today = formatJalaliFa(new Date().toISOString())
  const list = sections(p)
  return (
    <div className="mg-report" dir="rtl" style={{ fontFamily: FONT }}>
      {list.map((s, i) => (
        <section key={s.key} className="mg-sheet" style={{ width: '100%', maxWidth: 794, margin: '0 auto 18px', background: '#fff', color: INK, borderRadius: 4, boxShadow: '0 10px 30px -12px rgba(0,0,0,.4)', padding: '22px 30px 26px', fontFamily: FONT }}>
          <Letterhead name={p.name} today={today} />
          <h2 style={{ margin: '14px 0 12px', fontSize: 15, fontWeight: 900, color: NAVY }}><span style={{ color: AMBER }}>{toFa(i + 1)}</span> · {s.title}</h2>
          {s.body}
          <footer style={{ marginTop: 18, paddingTop: 6, borderTop: `1px solid ${LINE}`, display: 'flex', justifyContent: 'space-between', fontSize: 8.5, color: MUTED }}>
            <span>{COMPANY_FA}</span><span>بخش {toFa(i + 1)} از {toFa(list.length)}</span>
          </footer>
        </section>
      ))}
    </div>
  )
}

const cssString = (s: string) => `"${s.replace(/["\\]/g, ' ')}"`

/** opens the report as its own A4 document and the print dialog («ذخیره به‌صورت PDF» makes the PDF) */
export function printMegaReport(p: ReportProps): boolean {
  const today = formatJalaliFa(new Date().toISOString())
  const list = sections(p)
  const body = renderToStaticMarkup(
    <table className="frame">
      <thead><tr><td><Letterhead name={p.name} today={today} /><div style={{ height: 10 }} /></td></tr></thead>
      <tbody><tr><td>
        {list.map((s, i) => (
          <section key={s.key} className="sec">
            <h2 className="sec-title"><span>{toFa(i + 1)}</span> · {s.title}</h2>
            {s.body}
          </section>
        ))}
      </td></tr></tbody>
    </table>,
  )
  const html = `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>${p.name.replace(/</g, '')} — برآورد هزینه</title><style>
${paperFontFaces()}
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
@page{size:A4;margin:12mm 14mm 16mm 14mm;
  @bottom-center{content:"صفحهٔ " counter(page, persian) " از " counter(pages, persian);font-family:Vazirmatn,Tahoma,sans-serif;font-size:8pt;color:${MUTED}}
  @bottom-right{content:${cssString(COMPANY_FA)};font-family:Vazirmatn,Tahoma,sans-serif;font-size:7.5pt;color:${MUTED}}
  @bottom-left{content:${cssString(p.name.slice(0, 60))};font-family:Vazirmatn,Tahoma,sans-serif;font-size:7.5pt;color:${MUTED}}}
html,body{margin:0;background:#fff}
body{font-family:${FONT};color:${INK};font-size:10.5pt;line-height:1.7;font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased}
.frame{width:100%;border-collapse:collapse}.frame>thead{display:table-header-group}.frame>thead td,.frame>tbody>tr>td{padding:0}
.sec+.sec{break-before:page}
.sec-title{margin:4px 0 10px;font-size:14pt;font-weight:900;color:${NAVY}}.sec-title span{color:${AMBER}}
table table thead{display:table-header-group}
tr{break-inside:avoid}h3{break-after:avoid}
@media screen{body{background:#e9ecf1}.frame{max-width:210mm;margin:12px auto;background:#fff;padding:12mm 14mm;box-shadow:0 4px 30px rgba(15,23,42,.15)}}
</style></head><body>${body}</body></html>`
  return openPrintDocument(html, { print: true, delay: 500 })
}

export const REPORT_STYLE = `
  @media print {
    .mg-report { background: #fff; }
    .mg-sheet { box-shadow: none !important; border-radius: 0 !important; margin: 0 auto !important; max-width: none !important; break-after: page; }
  }
`
