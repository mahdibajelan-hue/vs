import type { CSSProperties, ReactNode } from 'react'
import { formatJalali } from '../../../lib/jalali'
import logoInline from '../../office/assets/nigc-logo.png?inline'
import { COMPANY_FA } from '../../../lib/reportPaper'
import { GROUP_FA, type MegaInputs, type MegaResult } from './engine'
import type { FinInputs, FinResult, TornadoBar } from './feasibility'
import { faInt, GROUP_COLOR, GROUP_ORDER, mNum, pct, rialB, toFa } from './format'
import { CH1, CH2, CH3, CH4, CH5, CH7, CH8 } from './guide'

/**
 * The paper report of a plan, in light colours on A4-wide sheets: the decision page (one number, its range, the
 * return), then the composition of the cost with each facility's method and source, the risk, the feasibility, and
 * the basis and sign-off. Inline styles and plain divs/SVG only, so the browser prints exactly what is on screen.
 */
const INK = '#0F2233', MUTED = '#5B6B7E', LINE = '#E3E8EF', NAVY = '#0F2F41', AMBER = '#B87C00', SOFT = '#F5F7FA'
const SHEET: CSSProperties = { width: '100%', maxWidth: 794, margin: '0 auto 18px', background: '#fff', color: INK, borderRadius: 6, boxShadow: '0 10px 30px -12px rgba(0,0,0,.45)', fontFamily: "'Vazirmatn', Tahoma, Arial, sans-serif", overflow: 'hidden' }
const NUM: CSSProperties = { fontFamily: "'JetBrains Mono', ui-monospace, monospace", fontVariantNumeric: 'tabular-nums' }
const H2: CSSProperties = { margin: '0 0 10px', fontSize: 14.5, fontWeight: 800, color: NAVY, display: 'flex', alignItems: 'center', gap: 8 }

function Sheet({ children, last }: { children: ReactNode; last?: boolean }) {
  return <section className={`mg-sheet${last ? '' : ' mg-break'}`} style={SHEET}>{children}</section>
}
function Head({ name, page }: { name: string; page: string }) {
  return (
    <header style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '16px 26px', borderBottom: `3px solid ${NAVY}` }}>
      <img src={logoInline} alt="" style={{ width: 38, height: 38, objectFit: 'contain' }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 10.5, color: MUTED }}>{COMPANY_FA} · برآورد هزینه و طرح توجیهی (مرحلهٔ ایجاد)</div>
        <div style={{ fontSize: 15, fontWeight: 800, color: NAVY, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</div>
      </div>
      <span style={{ fontSize: 10.5, color: MUTED }}>{page}</span>
    </header>
  )
}
const Box = ({ children, style }: { children: ReactNode; style?: CSSProperties }) => <div style={{ padding: '18px 26px', ...style }}>{children}</div>
function Kpi({ label, value, sub, tone = NAVY }: { label: string; value: ReactNode; sub?: ReactNode; tone?: string }) {
  return (
    <div style={{ padding: '10px 12px', borderRadius: 8, background: SOFT, borderInlineStart: `3px solid ${tone}` }}>
      <div style={{ fontSize: 10.5, color: MUTED }}>{label}</div>
      <div style={{ fontSize: 17, fontWeight: 800, color: INK, ...NUM }}>{value}</div>
      {sub && <div style={{ fontSize: 10, color: MUTED, marginTop: 2 }}>{sub}</div>}
    </div>
  )
}

export function MegaReport({ name, description, inp, res, fin, f, bars }: { name: string; description?: string; inp: MegaInputs; res: MegaResult; fin: FinInputs; f: FinResult; bars: TornadoBar[] }) {
  const today = formatJalali(new Date().toISOString().slice(0, 10))
  const groups = GROUP_ORDER.filter((g) => res.byGroup[g] > 0)
  const r = res.risk
  const warnings = res.items.flatMap((x) => x.warnings.map((w) => `${x.name}: ${w}`))
  const maxAbs = Math.max(1, ...bars.flatMap((b) => [Math.abs(b.low - f.npv), Math.abs(b.high - f.npv)]))
  const cumMax = Math.max(1, ...f.rows.map((x) => Math.abs(x.cum)))

  return (
    <div className="mg-report" dir="rtl">
      {/* ======================================================== 1 · decision page */}
      <Sheet>
        <Head name={name} page="۱ · خلاصهٔ مدیریتی" />
        <Box>
          {description && <p style={{ margin: '0 0 12px', fontSize: 12, lineHeight: 1.9, color: MUTED }}>{description}</p>}
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, color: MUTED }}>هزینهٔ کل سرمایه‌ای طرح (با احتیاط P{toFa(inp.confidence)} و تعدیل دورهٔ ساخت)</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap', margin: '4px 0 6px' }}>
            <b style={{ fontSize: 34, color: NAVY, ...NUM }}>{mNum(res.total, 0)}</b><span style={{ fontSize: 14, fontWeight: 700 }}>میلیون دلار</span>
            <span style={{ fontSize: 13, color: MUTED }}>≈ {rialB(res.totalRial)}</span>
          </div>
          <div style={{ fontSize: 11.5, color: MUTED, marginBottom: 14 }}>
            بازهٔ احتمال: P۱۰ {mNum(r.p10 + res.buildEscalation + res.fixedTotal, 0)} تا P۹۰ {mNum(r.p90 + res.buildEscalation + res.fixedTotal, 0)} میلیون دلار · قیمت پایهٔ {toFa(inp.baseYear)} · هر دلار {faInt(inp.fxRialPerUsd)} ریال · تاریخ گزارش {today}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 }}>
            <Kpi label="هزینهٔ مستقیم" value={`${mNum(res.direct, 0)} M$`} sub={`${faInt(res.items.length)} قلم تأسیسات`} />
            <Kpi label="هزینه‌های کارفرما" value={`${mNum(res.owner, 0)} M$`} sub={pct(inp.ownerPct / 100, 0)} />
            <Kpi label={`احتیاط (P${toFa(inp.confidence)})`} value={`${mNum(res.contingency, 0)} M$`} sub={pct(res.contingency / Math.max(1, res.direct + res.owner))} tone={AMBER} />
            <Kpi label="تعدیل دورهٔ ساخت" value={`${mNum(res.buildEscalation, 0)} M$`} sub={`${toFa(inp.buildYears)} سال، ${pct(inp.usdEscPct / 100, 0)} در سال`} />
          </div>
          {f.hasRevenue && (
            <>
              <h3 style={{ ...H2, marginTop: 18 }}>شاخص‌های اقتصادی (دلار ثابت {toFa(inp.baseYear)})</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 }}>
                <Kpi label={`ارزش فعلی خالص (${pct(fin.discountPct / 100, 0)})`} value={`${mNum(f.npv, 0)} M$`} tone={f.npv >= 0 ? '#15803d' : '#b91c1c'} />
                <Kpi label="نرخ بازده داخلی" value={f.irr == null ? '—' : pct(f.irr)} tone="#15803d" />
                <Kpi label="دورهٔ بازگشت سرمایه" value={f.paybackYears == null ? '—' : `${toFa(f.paybackYears.toFixed(1))} سال`} sub="از آغاز ساخت" />
                <Kpi label="شاخص سودآوری" value={toFa(f.pi.toFixed(2))} sub={f.capexPerBoed ? `${faInt(f.capexPerBoed)} دلار به ازای هر بشکه معادل روزانه` : undefined} />
              </div>
            </>
          )}
          <h3 style={{ ...H2, marginTop: 18 }}>سهم بخش‌ها از هزینهٔ مستقیم</h3>
          <div style={{ display: 'flex', height: 16, borderRadius: 4, overflow: 'hidden', background: LINE }}>
            {groups.map((g) => <i key={g} style={{ width: `${(res.byGroup[g] / res.direct) * 100}%`, background: GROUP_COLOR[g] }} />)}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 16px', marginTop: 8, fontSize: 11.5 }}>
            {groups.map((g) => <span key={g}><i style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 2, background: GROUP_COLOR[g], marginInlineEnd: 5 }} />{GROUP_FA[g]} · <b style={NUM}>{mNum(res.byGroup[g], 0)}</b> M$ ({pct(res.byGroup[g] / res.direct, 0)})</span>)}
          </div>
          <h3 style={{ ...H2, marginTop: 18 }}>ترکیب هزینه</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8, fontSize: 11.5 }}>
            {([['goods', 'کالا و تجهیزات'], ['works', 'ساخت و نصب'], ['em', 'مهندسی و مدیریت'], ['other', 'سایر (تحصیل اراضی و …)']] as const).map(([k, l]) => (
              <div key={k} style={{ padding: '8px 10px', border: `1px solid ${LINE}`, borderRadius: 6 }}>{l}<br /><b style={NUM}>{mNum(res.parts[k], 0)} M$</b> · {pct(res.parts[k] / Math.max(1, res.direct), 0)}</div>
            ))}
          </div>
        </Box>
      </Sheet>

      {/* ======================================================== 2 · composition */}
      <Sheet>
        <Head name={name} page="۲ · اجزای طرح و روش برآورد" />
        <Box>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
            <thead>
              <tr style={{ background: NAVY, color: '#fff' }}>
                <th style={{ padding: '7px 8px', textAlign: 'right' }}>تأسیسات</th>
                <th style={{ padding: '7px 8px', textAlign: 'right' }}>روش و مبنا</th>
                <th style={{ padding: '7px 8px', textAlign: 'left', whiteSpace: 'nowrap' }}>میلیون دلار</th>
                <th style={{ padding: '7px 8px', textAlign: 'left' }}>سهم</th>
              </tr>
            </thead>
            <tbody>
              {GROUP_ORDER.flatMap((g) => {
                const list = res.items.filter((x) => x.group === g && x.usd > 0)
                if (!list.length) return []
                return [
                  <tr key={g}><td colSpan={4} style={{ padding: '8px 8px 4px', fontWeight: 800, color: GROUP_COLOR[g] === '#F5BC42' ? AMBER : NAVY, borderBottom: `1px solid ${LINE}` }}>{GROUP_FA[g]}</td></tr>,
                  ...list.map((x) => (
                    <tr key={x.id} style={{ borderBottom: `1px solid ${LINE}`, breakInside: 'avoid' }}>
                      <td style={{ padding: '6px 8px', fontWeight: 700, verticalAlign: 'top', width: '24%' }}>{x.name}{x.count > 1 ? ` × ${faInt(x.count)}` : ''}</td>
                      <td style={{ padding: '6px 8px', color: MUTED, lineHeight: 1.75 }}>{x.method}{x.ref ? <span style={{ color: NAVY }}> — فصل {toFa(x.ref.chapter)}، جدول {x.ref.table}، ص {toFa(x.ref.page)}</span> : null}</td>
                      <td style={{ padding: '6px 8px', textAlign: 'left', ...NUM, fontWeight: 700 }}>{mNum(x.usd)}</td>
                      <td style={{ padding: '6px 8px', textAlign: 'left', ...NUM }}>{pct(x.usd / Math.max(1, res.direct), 0)}</td>
                    </tr>
                  )),
                ]
              })}
              <tr style={{ background: SOFT, fontWeight: 800 }}><td style={{ padding: 8 }} colSpan={2}>هزینهٔ مستقیم</td><td style={{ padding: 8, textAlign: 'left', ...NUM }}>{mNum(res.direct)}</td><td /></tr>
              <tr><td style={{ padding: 8 }} colSpan={2}>هزینه‌های کارفرما ({pct(inp.ownerPct / 100, 0)})</td><td style={{ padding: 8, textAlign: 'left', ...NUM }}>{mNum(res.owner)}</td><td /></tr>
              <tr><td style={{ padding: 8 }} colSpan={2}>احتیاط بر پایهٔ شبیه‌سازی مونت‌کارلو (P{toFa(inp.confidence)})</td><td style={{ padding: 8, textAlign: 'left', ...NUM }}>{mNum(res.contingency)}</td><td /></tr>
              <tr><td style={{ padding: 8 }} colSpan={2}>تعدیل قیمت در دورهٔ ساخت</td><td style={{ padding: 8, textAlign: 'left', ...NUM }}>{mNum(res.buildEscalation)}</td><td /></tr>
              <tr style={{ background: NAVY, color: '#fff', fontWeight: 800 }}><td style={{ padding: 9 }} colSpan={2}>هزینهٔ کل سرمایه‌ای</td><td style={{ padding: 9, textAlign: 'left', ...NUM }}>{mNum(res.total)}</td><td /></tr>
            </tbody>
          </table>
          {warnings.length > 0 && (
            <div style={{ marginTop: 14, padding: '10px 12px', background: '#FFF8E6', border: '1px solid #F2D58A', borderRadius: 6, fontSize: 11, lineHeight: 1.85 }}>
              <b>نکته‌های برآورد</b>
              <ul style={{ margin: '4px 0 0', paddingInlineStart: 16 }}>{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
            </div>
          )}
        </Box>
      </Sheet>

      {/* ======================================================== 3 · risk and feasibility */}
      <Sheet>
        <Head name={name} page="۳ · ریسک و طرح توجیهی" />
        <Box>
          <h3 style={H2}>بازهٔ احتمالی هزینه (شبیه‌سازی مونت‌کارلو، {faInt(3000)} اجرا)</h3>
          {([['P۱۰', r.p10], ['P۵۰', r.p50], ['P۸۰', r.p80], ['P۹۰', r.p90]] as [string, number][]).map(([l, v0]) => [l, v0 + res.fixedTotal] as [string, number]).map(([l, v]) => (
            <div key={l} style={{ display: 'grid', gridTemplateColumns: '40px 1fr 110px', alignItems: 'center', gap: 8, fontSize: 11.5, marginBottom: 5 }}>
              <b>{l}</b>
              <div style={{ height: 10, background: LINE, borderRadius: 3 }}><div style={{ height: '100%', width: `${(v / (r.p90 + res.fixedTotal)) * 100}%`, background: l === `P${toFa(inp.confidence)}` ? AMBER : NAVY, borderRadius: 3 }} /></div>
              <span style={{ ...NUM, textAlign: 'left' }}>{mNum(v + res.buildEscalation, 0)} M$</span>
            </div>
          ))}
          <p style={{ fontSize: 10.5, color: MUTED, lineHeight: 1.8 }}>برآورد در مرحلهٔ ایجاد (کلاس ۵ AACE) است و دقت آن معمولاً بین ۳۰٪ کمتر تا ۵۰٪ بیشتر است. بیشترین سهم عدم قطعیت از: {r.drivers.slice(0, 3).map((d) => d.label).join('، ') || '—'}.</p>

          {f.hasRevenue ? (
            <>
              <h3 style={{ ...H2, marginTop: 16 }}>جریان نقدی تجمعی (میلیون دلار)</h3>
              <svg viewBox="0 0 700 150" style={{ width: '100%', height: 150 }} aria-label="جریان نقدی تجمعی">
                <line x1="0" x2="700" y1="75" y2="75" stroke={LINE} />
                {f.rows.map((x, i) => {
                  const w = 700 / f.rows.length, h = (Math.abs(x.cum) / cumMax) * 70
                  return <rect key={i} x={700 - (i + 1) * w + 1} width={Math.max(1, w - 2)} y={x.cum >= 0 ? 75 - h : 75} height={h} fill={x.cum >= 0 ? '#15803d' : '#b91c1c'} opacity={0.85} />
                })}
              </svg>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: MUTED }}><span>سال ۱ (آغاز ساخت)</span><span>سال {toFa(f.rows.length)}</span></div>

              <h3 style={{ ...H2, marginTop: 16 }}>حساسیت ارزش فعلی خالص (±۲۰٪)</h3>
              {bars.map((b) => {
                const lo = Math.min(b.low, b.high) - f.npv, hi = Math.max(b.low, b.high) - f.npv
                return (
                  <div key={b.key} style={{ display: 'grid', gridTemplateColumns: '120px 1fr', alignItems: 'center', gap: 8, fontSize: 11.5, marginBottom: 5 }}>
                    <span>{b.label}</span>
                    <div style={{ position: 'relative', height: 14, background: SOFT }}>
                      <i style={{ position: 'absolute', insetInlineStart: '50%', top: -2, bottom: -2, width: 1, background: INK }} />
                      <i style={{ position: 'absolute', top: 2, bottom: 2, left: `${50 + (lo / maxAbs) * 50}%`, width: `${((hi - lo) / maxAbs) * 50}%`, background: NAVY, opacity: 0.8 }} />
                    </div>
                  </div>
                )
              })}

              <h3 style={{ ...H2, marginTop: 16 }}>جدول جریان نقدی (میلیون دلار)</h3>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10, ...NUM }}>
                <thead><tr style={{ background: SOFT }}>{['سال', 'سرمایه‌ای', 'درآمد', 'عملیاتی', 'سهم دولت', 'مالیات', 'خالص', 'تجمعی'].map((h) => <th key={h} style={{ padding: 4, textAlign: 'left', fontFamily: 'Vazirmatn' }}>{h}</th>)}</tr></thead>
                <tbody>
                  {f.rows.filter((_, i) => i < 22).map((x) => (
                    <tr key={x.year} style={{ borderBottom: `1px solid ${LINE}` }}>
                      {[x.year, x.capex, x.revenue, x.opex, x.royalty, x.tax, x.net, x.cum].map((v, i) => <td key={i} style={{ padding: '3px 4px', textAlign: 'left', color: i >= 6 && v < 0 ? '#b91c1c' : INK }}>{i === 0 ? toFa(v) : mNum(v, 0)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <p style={{ marginTop: 16, padding: 12, background: SOFT, borderRadius: 6, fontSize: 11.5 }}>تولید و قیمت فروش وارد نشده است؛ برای شاخص‌های اقتصادی، بخش «طرح توجیهی» را پر کنید.</p>
          )}
        </Box>
      </Sheet>

      {/* ======================================================== 4 · basis and sign-off */}
      <Sheet last>
        <Head name={name} page="۴ · مبانی، منابع و تأیید" />
        <Box>
          <h3 style={H2}>مبانی برآورد</h3>
          <ul style={{ margin: 0, paddingInlineStart: 16, fontSize: 11.5, lineHeight: 2 }}>
            <li>قیمت پایه: سال {toFa(inp.baseYear)}؛ هر دلار آمریکا {faInt(inp.fxRialPerUsd)} ریال.</li>
            <li>تعدیل جدول‌های دلاری از سال قیمت هر فصل تا سال پایه {pct(inp.usdEscPct / 100, 1)} در سال؛ جدول‌های ریالی {pct(inp.rialEscPct / 100, 0)} در سال.</li>
            <li>ضریب منطقه‌ای کارهای ساختمانی (فصل ۸): {toFa(inp.regionFactor)}.</li>
            <li>هزینه‌های کارفرما {pct(inp.ownerPct / 100, 0)} هزینهٔ مستقیم؛ احتیاط بر پایهٔ شبیه‌سازی در سطح اطمینان P{toFa(inp.confidence)}؛ دورهٔ ساخت {toFa(inp.buildYears)} سال.</li>
            {f.hasRevenue && <li>طرح توجیهی: نرخ تنزیل واقعی {pct(fin.discountPct / 100, 0)}، عمر بهره‌برداری {toFa(fin.lifeYears)} سال، {toFa(fin.onstreamDays)} روز تولید در سال، سهم دولت {pct(fin.royaltyPct / 100, 1)}، مالیات {pct(fin.taxPct / 100, 0)}.</li>}
          </ul>
          <h3 style={{ ...H2, marginTop: 16 }}>منابع</h3>
          <p style={{ margin: 0, fontSize: 11, lineHeight: 1.9, color: MUTED }}>
            شرکت ملی نفت ایران، مدیریت برنامه‌ریزی تلفیقی — «راهنمای نحوهٔ برآورد هزینهٔ طرح‌ها و پروژه‌ها (در مرحلهٔ ایجاد)»:
            فصل ۱ خطوط لوله (ویرایش {toFa(CH1.edition.year)})، فصل ۲ مخازن (ویرایش {toFa(CH2.edition.year)})، فصل ۳ حفاری (ویرایش {toFa(CH3.edition.year)})،
            فصل ۴ تلمبه‌خانه و تقویت فشار (ویرایش {toFa(CH4.edition.year)}، قیمت تجهیزات {toFa(CH4.edition.gregorian)} میلادی)، فصل ۵ فرآورش و نمک‌زدایی (ویرایش {toFa(CH5.edition.year)})،
            فصل ۷ سکوهای دریایی (ویرایش {toFa(CH7.edition.year)})، فصل ۸ راه و ابنیه (ویرایش {toFa(CH8.edition.year)}). فصل پالایش و فرآورش گاز در دسترس نبوده و برآورد آن دستی است؛ مخابرات و اسکادا و تحصیل اراضی ورودی کاربرند.
            این راهنما صرفاً برای تصویب اعتبار کاربرد دارد و مبنای برگزاری مناقصه نیست.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10, marginTop: 26 }}>
            {['تهیه‌کننده', 'کنترل پروژه', 'مجری طرح'].map((t) => (
              <div key={t} style={{ border: `1px solid ${LINE}`, borderRadius: 6, padding: '10px 12px', height: 86, fontSize: 11, color: MUTED }}>{t}<br /><span style={{ fontSize: 10 }}>نام، امضا و تاریخ</span></div>
            ))}
          </div>
        </Box>
      </Sheet>
    </div>
  )
}

export const REPORT_STYLE = `
  @media print {
    .mg-report { background: #fff; }
    .mg-sheet { box-shadow: none !important; border-radius: 0 !important; margin: 0 auto !important; max-width: none !important; }
    .mg-break { break-after: page; page-break-after: always; }
    .est-app, .est-main, .est-view { background: #fff !important; }
  }
`
