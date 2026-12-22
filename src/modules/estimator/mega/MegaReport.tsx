import type { CSSProperties, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { formatJalaliFa } from '../../../lib/jalali'
import logoInline from '../../office/assets/nigc-logo.png?inline'
import { COMPANY_EN, COMPANY_FA, paperFontFaces } from '../../../lib/reportPaper'
import { openPrintDocument } from '../../../lib/printWindow'
import { GROUP_FA, type MegaInputs, type MegaResult, type Priced } from './engine'
import type { FinInputs, FinResult, TornadoBar } from './feasibility'
import { faInt, GROUP_COLOR, GROUP_ORDER, mNum, pct, rialB, toFa } from './format'
import { CH1, CH2, CH3, CH4, CH5, CH7, CH8 } from './guide'

/**
 * The plan's report. On screen it shows as A4 sheets; printed, it is its own document (its own window) set entirely in
 * Vazirmatn — numbers included, with tabular Persian digits — on A4 with real margins, the company letterhead and logo
 * repeated on every page, «صفحهٔ x از y» at the foot of each page, and a sign-off block with room for signatures and
 * the seal. Sections: decision summary, composition with each unit's calculation in detail, risk and feasibility,
 * basis and sources.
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

/** the report's sections, shared by the screen sheets and the printed document */
function sections(p: ReportProps): { key: string; title: string; body: ReactNode }[] {
  const { inp, res, fin, f, bars } = p
  const groups = GROUP_ORDER.filter((g) => res.byGroup[g] > 0)
  const r = res.risk
  const warnings = res.items.flatMap((x) => x.warnings.map((w) => `${x.name}: ${w}`))
  const maxAbs = Math.max(1, ...bars.flatMap((b) => [Math.abs(b.low - f.npv), Math.abs(b.high - f.npv)]))
  const cumMax = Math.max(1, ...f.rows.map((x) => Math.abs(x.cum)))
  const lo = r.p10 + res.buildEscalation + res.fixedTotal, hi = r.p90 + res.buildEscalation + res.fixedTotal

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
      key: 'risk', title: 'ریسک و طرح توجیهی', body: (
        <>
          <h3 style={H2}>بازهٔ احتمالی هزینه (شبیه‌سازی مونت‌کارلو، {faInt(3000)} اجرا)</h3>
          {([['P۱۰', r.p10], ['P۵۰', r.p50], ['P۸۰', r.p80], ['P۹۰', r.p90]] as [string, number][]).map(([l, v0]) => {
            const v = v0 + res.fixedTotal
            return (
              <div key={l} style={{ display: 'grid', gridTemplateColumns: '38px 1fr 100px', alignItems: 'center', gap: 8, fontSize: 10.5, marginBottom: 4 }}>
                <b>{l}</b>
                <div style={{ height: 9, background: LINE, borderRadius: 3 }}><div style={{ height: '100%', width: `${(v / (r.p90 + res.fixedTotal)) * 100}%`, background: l === `P${toFa(inp.confidence)}` ? AMBER : NAVY, borderRadius: 3 }} /></div>
                <span style={{ ...NUM, textAlign: 'left' }}>{mNum(v + res.buildEscalation, 0)} ⁦M$⁩</span>
              </div>
            )
          })}
          <p style={{ fontSize: 9.8, color: MUTED, lineHeight: 1.8 }}>برآورد در مرحلهٔ ایجاد (کلاس ۵ AACE) است و دقت آن معمولاً بین ۳۰٪ کمتر تا ۵۰٪ بیشتر است. بیشترین سهم عدم قطعیت از: {r.drivers.slice(0, 3).map((d) => d.label).join('، ') || '—'}.</p>
          {f.hasRevenue ? (
            <>
              <h3 style={{ ...H2, marginTop: 14 }}>جریان نقدی تجمعی (میلیون دلار)</h3>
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
            <p style={{ marginTop: 14, padding: 11, background: SOFT, borderRadius: 5, fontSize: 10.5 }}>تولید و قیمت فروش وارد نشده است؛ برای شاخص‌های اقتصادی، بخش «طرح توجیهی» را پر کنید.</p>
          )}
        </>
      ),
    },
    {
      key: 'basis', title: 'مبانی، منابع و تأیید', body: (
        <>
          <h3 style={H2}>مبانی برآورد</h3>
          <ul style={{ margin: 0, paddingInlineStart: 16, fontSize: 10.5, lineHeight: 2 }}>
            <li>قیمت پایه: سال {toFa(inp.baseYear)}؛ هر دلار آمریکا {faInt(inp.fxRialPerUsd)} ریال.</li>
            <li>تعدیل جدول‌های دلاری از سال قیمت هر فصل تا سال پایه {pct(inp.usdEscPct / 100, 1)} در سال؛ جدول‌های ریالی {pct(inp.rialEscPct / 100, 0)} در سال.</li>
            <li>ضریب منطقه‌ای کارهای ساختمانی (فصل ۸): {toFa(inp.regionFactor)}.</li>
            <li>هزینه‌های کارفرما {pct(inp.ownerPct / 100, 0)} اقلام راهنما؛ احتیاط بر پایهٔ شبیه‌سازی در سطح اطمینان P{toFa(inp.confidence)}؛ دورهٔ ساخت {toFa(inp.buildYears)} سال.</li>
            {res.fixedTotal > 0 && <li>برآورد تفصیلی خط لوله با هزینه‌های غیرمستقیم، ذخایر و تعدیل خودش در جمع آمده و احتیاط و تعدیل طرح روی آن دوباره اعمال نشده است.</li>}
            {f.hasRevenue && <li>طرح توجیهی: نرخ تنزیل واقعی {pct(fin.discountPct / 100, 0)}، عمر بهره‌برداری {toFa(fin.lifeYears)} سال، {toFa(fin.onstreamDays)} روز تولید در سال، سهم دولت {pct(fin.royaltyPct / 100, 1)}، مالیات {pct(fin.taxPct / 100, 0)}.</li>}
          </ul>
          <h3 style={{ ...H2, marginTop: 14 }}>منابع</h3>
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
