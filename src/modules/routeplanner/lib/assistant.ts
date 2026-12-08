import { CATEGORY, type LayerCategory } from './layers.ts'
import type { Coverage, CriticalPoint, SpatialResult, TerrainSegment } from './gis.ts'
import { LEVEL_FA, levelOf, RISK_FA, type RiskCat, type SegmentRisk } from './risk.ts'
import { ITEM_FA, type CostResult, type Rates } from './cost.ts'
import { CRITERIA, type CriterionKey } from './mcda.ts'

/**
 * The route assistant (phase 4). It answers engineers' questions ONLY from the analyses stored for the project — the
 * spatial analysis, terrain, risk, cost estimate and the multi-criteria ranking — and says what it does not know.
 * It does not generate free text with a language model: every sentence is built from a computed number, and the
 * answer lists the data it used (basis) and the gaps (uncertainty). It never declares a route approved.
 */

export interface RouteFacts {
  id: string; name: string; kind: string
  lengthM: number
  spatial: SpatialResult | null
  terrain: TerrainSegment[]
  risks: SegmentRisk[]
  critical: CriticalPoint[]
  cost: CostResult | null
  coverage: Coverage | null
}
export interface Ranking { id: string; score: number }
export interface Ctx {
  routes: RouteFacts[]
  ranking: Ranking[] | null
  why: { winner: string; runnerUp: string | null; gains: { key: CriterionKey; delta: number }[]; losses: { key: CriterionKey; delta: number }[] } | null
  sensitivity: { key: CriterionKey; flips: number[] }[] | null
  rates: Rates | null
  focus: string | null
}
export interface Answer { text: string; basis: string[]; uncertainty: string[] }

const fa = (n: number, d = 0) => n.toLocaleString('fa-IR', { maximumFractionDigits: d, minimumFractionDigits: 0 })
const km = (m: number) => `${fa(m / 1000, 1)} کیلومتر`
const money = (n: number, cur: string) => `${fa(Math.round(n))} ${cur === 'USD' ? 'دلار' : cur}`
const norm = (s: string) => s.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/‌/g, ' ').toLowerCase()
const CRIT_FA = Object.fromEntries(CRITERIA.map((c) => [c.key, c.fa])) as Record<CriterionKey, string>

/** which route a question names (by its name or its kind), or the focused one */
function routeIn(q: string, ctx: Ctx): RouteFacts | null {
  const kinds: [RegExp, string][] = [[/اقتصادی/, 'economic'], [/کم ?ریسک/, 'low_risk'], [/متوازن/, 'balanced'], [/اولیه|موجود/, 'initial']]
  for (const r of ctx.routes) if (r.name && q.includes(norm(r.name))) return r
  for (const [re, k] of kinds) if (re.test(q)) { const r = ctx.routes.find((x) => x.kind === k); if (r) return r }
  return ctx.routes.find((r) => r.id === ctx.focus) ?? ctx.routes[0] ?? null
}
const missing = (r: RouteFacts, keys: (keyof Coverage)[]) => keys.map((k) => r.coverage?.[k]).filter((c) => c && !c.analysed).map((c) => c!.text)

export function answer(question: string, ctx: Ctx): Answer {
  const q = norm(question)
  if (!ctx.routes.length) return { text: 'هنوز مسیری با تحلیل ثبت نشده است؛ ابتدا مسیر را وارد و «تحلیل» را اجرا کنید.', basis: [], uncertainty: [] }
  const r = routeIn(q, ctx)!

  // ── steepest stretch / slope
  if (/شیب|سربالا|سرپایین|توپوگراف/.test(q)) {
    if (!r.terrain.length) return { text: `برای «${r.name}» هنوز تحلیل توپوگرافی (پروفیل ارتفاعی) انجام نشده است.`, basis: [], uncertainty: ['پروفیل ارتفاعی ساخته نشده است.'] }
    const worst = [...r.terrain].sort((a, b) => b.maxGradePct - a.maxGradePct)[0]
    const side = [...r.terrain].filter((t) => t.crossPct != null).sort((a, b) => (b.crossPct ?? 0) - (a.crossPct ?? 0))[0]
    const riskSeg = r.risks.length ? [...r.risks].filter((s) => s.scores.geotech != null).sort((a, b) => (b.scores.geotech ?? 0) - (a.scores.geotech ?? 0))[0] : null
    return {
      text: `در «${r.name}» بیشترین شیب طولی ${fa(worst.maxGradePct, 1)}٪ در کیلومتر ${fa(worst.fromM / 1000, 1)} تا ${fa(worst.toM / 1000, 1)} است (${worst.heavy ? 'نیازمند روش اجرای ویژه' : 'در حد مجاز تنظیمات'}).` +
        (side ? ` بیشترین شیب عرضی ${fa(side.crossPct!, 1)}٪ در کیلومتر ${fa(side.fromM / 1000, 1)} تا ${fa(side.toM / 1000, 1)} با حدود ${fa(side.earthM3)} مترمکعب عملیات خاکی.` : ' شیب عرضی اندازه‌گیری نشده است.') +
        (riskSeg ? ` از نظر ریسک ژئوتکنیکی، قطعهٔ کیلومتر ${fa(riskSeg.fromM / 1000, 0)} تا ${fa(riskSeg.toM / 1000, 0)} با امتیاز ${fa(riskSeg.scores.geotech!)} (${LEVEL_FA[levelOf(riskSeg.scores.geotech!)]}) بالاترین است.` : ''),
      basis: ['تحلیل توپوگرافی (پروفیل ارتفاعی و شیب عرضی)', ...(riskSeg ? ['ارزیابی ریسک قطعه‌ها'] : [])],
      uncertainty: [...(side ? [] : ['شیب عرضی محاسبه نشده است.']), 'شیب‌ها از مدل رقومی ارتفاع با دقت حدود ۹۰ متر است و باید با نقشه‌برداری تأیید شود.'],
    }
  }

  // ── land acquisition
  if (/تملک|اراضی|زمین ?خرید|غرامت/.test(q)) {
    const rows = ctx.routes.filter((x) => x.cost).map((x) => ({ x, land: x.cost!.items.find((i) => i.key === 'land')! }))
    if (!rows.length) return { text: 'برآورد هزینه برای هیچ مسیری انجام نشده است.', basis: [], uncertainty: [] }
    rows.sort((a, b) => a.land.amount - b.land.amount)
    const cur = rows[0].x.cost!.currency
    return {
      text: `کمترین هزینهٔ تملک: «${rows[0].x.name}» با ${money(rows[0].land.amount, cur)} (${fa(rows[0].land.qty, 2)} هکتار). ` + rows.slice(1).map((y) => `«${y.x.name}»: ${money(y.land.amount, cur)}`).join('؛ ') + '.',
      basis: ['برآورد هزینه — قلم تملک اراضی', ...rows.map((y) => `${y.x.name}: ${y.land.basis}`)],
      uncertainty: [...new Set(rows.flatMap((y) => missing(y.x, ['landuse'])))].concat(ctx.rates ? [] : ['نرخ‌های تملک پیش‌فرض‌اند.']),
    }
  }

  // ── removing a crossing: «حذف تقاطع رودخانه شماره ۳»
  const rm = q.match(/حذف.*تقاطع.*?(رودخانه|مسیل|جاده|راه ?آهن|خط لوله|خط برق|گسل|کانال)?.*?(?:شماره|#)\s*(\d+)/) ?? q.match(/تقاطع\s*(رودخانه|مسیل|جاده|راه ?آهن|خط لوله|خط برق|گسل|کانال)?\s*(?:شماره|#)\s*(\d+).*حذف/)
  if (rm) {
    const map: Record<string, LayerCategory> = { 'رودخانه': 'river', 'مسیل': 'stream', 'جاده': 'road', 'راه آهن': 'railway', 'راهآهن': 'railway', 'خط لوله': 'pipeline', 'خط برق': 'powerline', 'گسل': 'fault', 'کانال': 'canal' }
    const cat = rm[1] ? map[rm[1]] ?? map[rm[1].replace(' ', '')] : null
    const list = (r.spatial?.crossings ?? []).filter((c) => !cat || c.category === cat)
    const n = Number(rm[2])
    const c = list[n - 1]
    if (!c) return { text: `«${r.name}» ${list.length} تقاطع ${cat ? `با ${CATEGORY[cat].fa}` : ''} دارد؛ تقاطع شمارهٔ ${fa(n)} وجود ندارد.`, basis: ['تحلیل تقاطع‌ها'], uncertainty: [] }
    const rate = ctx.rates ? ({ river: ctx.rates.riverCrossing, stream: ctx.rates.streamCrossing, canal: ctx.rates.streamCrossing, road: ctx.rates.roadCrossing, railway: ctx.rates.railCrossing, pipeline: ctx.rates.pipelineCrossing, powerline: ctx.rates.powerlineCrossing } as Partial<Record<LayerCategory, number>>)[c.category] : undefined
    const cur = r.cost?.currency ?? ctx.rates?.currency ?? ''
    const withOverhead = rate != null && ctx.rates ? rate * (1 + ctx.rates.mobilisationPct / 100) * (1 + ctx.rates.contingencyPct / 100) : null
    return {
      text: `تقاطع شمارهٔ ${fa(n)} ${CATEGORY[c.category].fa}${c.name ? ` «${c.name}»` : ''} در کیلومتر ${fa(c.chainage_m / 1000, 2)} است. ` +
        (rate != null ? `حذف آن هزینهٔ مستقیم را ${money(rate, cur)} و با تجهیز کارگاه و پیش‌بینی‌نشده حدود ${money(withOverhead!, cur)} کم می‌کند، به شرط آنکه مسیر جایگزینِ محلی طول یا تقاطع تازه‌ای اضافه نکند؛ آن را با «مسیرهای جایگزین» و نقطهٔ اجباری بررسی کنید.` : 'برای این نوع تقاطع نرخ هزینه تعریف نشده است.'),
      basis: ['تحلیل تقاطع‌ها (PostGIS)', 'نرخ‌های واحد پروژه'],
      uncertainty: ['اثر جابه‌جایی مسیر روی طول و تقاطع‌های دیگر در این عدد نیست.'],
    }
  }

  // ── geotechnical comparison
  if (/ژئوتکنیک|رانش|زمین ?شناس|گسل/.test(q)) {
    const cat: RiskCat = /گسل|زمین ?شناس/.test(q) ? 'geology' : 'geotech'
    const rows = ctx.routes.filter((x) => x.risks.length).map((x) => {
      const v = x.risks.filter((s) => s.scores[cat] != null)
      const L = v.reduce((t, s) => t + s.toM - s.fromM, 0)
      return { x, mean: v.length ? v.reduce((t, s) => t + (s.scores[cat] as number) * (s.toM - s.fromM), 0) / (L || 1) : null, max: v.length ? Math.max(...v.map((s) => s.scores[cat] as number)) : null }
    })
    const ok = rows.filter((y) => y.mean != null).sort((a, b) => a.mean! - b.mean!)
    if (!ok.length) return { text: `ریسک ${RISK_FA[cat]} برای هیچ مسیری ارزیابی نشده است (لایهٔ لازم یا پروفیل نیست).`, basis: [], uncertainty: ctx.routes.flatMap((x) => missing(x, [cat === 'geology' ? 'geology' : 'geotech'])) }
    const asked = routeIn(q, ctx)
    const best = ok[0]
    return {
      text: `از نظر ریسک ${RISK_FA[cat]}، «${best.x.name}» مناسب‌تر است: میانگین ${fa(best.mean!)} و بیشینه ${fa(best.max!)}. ` + ok.slice(1).map((y) => `«${y.x.name}»: میانگین ${fa(y.mean!)}، بیشینه ${fa(y.max!)}`).join('؛ ') + '.' +
        (asked && asked.id !== best.x.id && /جایگزین|مناسب ?تر/.test(q) ? ` بنابراین «${asked.name}» از این نظر بهتر نیست.` : ''),
      basis: ['ارزیابی ریسک قطعه‌ها (۰ تا ۱۰۰)'],
      uncertainty: [...new Set(ctx.routes.flatMap((x) => missing(x, [cat === 'geology' ? 'geology' : 'geotech'])))].concat(['امتیازها مقدماتی‌اند و جایگزین مطالعهٔ ژئوتکنیک میدانی نیستند.']),
    }
  }

  // ── which route is best / for EPC / why
  if (/epc|برتر|بهترین|کدام مسیر|چرا|پیشنهاد/.test(q)) {
    if (!ctx.ranking?.length || !ctx.why) return { text: 'تحلیل چندمعیاره هنوز اجرا نشده است (بخش «مقایسهٔ گزینه‌ها»).', basis: [], uncertainty: [] }
    const name = (id: string | null) => ctx.routes.find((x) => x.id === id)?.name ?? '—'
    const w = ctx.why
    const flips = (ctx.sensitivity ?? []).filter((s) => s.flips.length)
    const epc = /epc/.test(q)
    const top = ctx.routes.find((x) => x.id === w.winner)
    const access = top?.risks.length ? Math.round(top.risks.reduce((t, s) => t + (s.scores.access ?? 0), 0) / top.risks.length) : null
    return {
      text: `در رتبه‌بندی فعلی «${name(w.winner)}» اول است (امتیاز ${fa(ctx.ranking[0].score, 1)} از ۱۰۰)${w.runnerUp ? ` و «${name(w.runnerUp)}» دوم (${fa(ctx.ranking[1]?.score ?? 0, 1)})` : ''}. ` +
        (w.gains.length ? `برتری آن در ${w.gains.slice(0, 3).map((g) => CRIT_FA[g.key]).join('، ')} است` : '') + (w.losses.length ? `، ولی در ${w.losses.slice(0, 3).map((g) => CRIT_FA[g.key]).join('، ')} عقب‌تر است. ` : '. ') +
        (flips.length ? `رتبه به وزن ${flips.map((s) => CRIT_FA[s.key]).join('، ')} حساس است؛ تغییر این وزن‌ها می‌تواند گزینهٔ اول را عوض کند. ` : 'رتبهٔ اول در تحلیل حساسیت (ضریب ۰ تا ۳ برابر هر وزن) ثابت ماند. ') +
        (epc ? `برای اجرای EPC، علاوه بر امتیاز کلی، دسترسی (میانگین ریسک دسترسی ${access != null ? fa(access) : 'نامشخص'})، حجم عملیات خاکی و تعداد تقاطع‌های نیازمند حفاری افقی تعیین‌کننده‌اند. ` : '') +
        'این نتیجه پیشنهادی است و تا بررسی مشاور، مطالعات میدانی، استعلام‌های قانونی و تأیید کارفرما مسیر مصوب نیست.',
      basis: ['تحلیل چندمعیاره (مجموع وزنی، TOPSIS)', 'تحلیل حساسیت وزن‌ها'],
      uncertainty: [...new Set(ctx.routes.flatMap((x) => (x.coverage ? Object.values(x.coverage).filter((c) => !c.analysed).map((c) => c.text) : [])))],
    }
  }

  // ── highest risk / critical points
  if (/ریسک|بحران|خطر|نقاط/.test(q)) {
    if (!r.risks.length && !r.critical.length) return { text: `برای «${r.name}» هنوز ارزیابی ریسک انجام نشده است.`, basis: [], uncertainty: [] }
    const top = [...r.risks].filter((s) => s.max != null).sort((a, b) => (b.max ?? 0) - (a.max ?? 0)).slice(0, 3)
    const crit = r.critical.filter((c) => c.severity === 'critical').slice(0, 5)
    return {
      text: `پرریسک‌ترین قطعه‌های «${r.name}»: ` + top.map((s) => { const k = (Object.keys(s.scores) as RiskCat[]).reduce((a, b) => ((s.scores[b] ?? -1) > (s.scores[a] ?? -1) ? b : a)); return `کیلومتر ${fa(s.fromM / 1000)} تا ${fa(s.toM / 1000)} (${RISK_FA[k]}، ${fa(s.max!)} — ${s.why[k] ?? ''})` }).join('؛ ') + '.' +
        (crit.length ? ` نقاط بحرانی: ${crit.map((c) => `کیلومتر ${fa(c.km, 2)}: ${c.text}`).join('؛ ')}.` : '') +
        (r.risks.some((s) => s.hard.length) ? ` این مسیر ${fa(r.risks.reduce((t, s) => t + s.hard.length, 0))} قید قطعی (قانونی/فنی) را نقض می‌کند که با امتیاز جبران نمی‌شود.` : ''),
      basis: ['ارزیابی ریسک قطعه‌ها', 'نقاط بحرانی'],
      uncertainty: missing(r, ['geology', 'geotech', 'hydrology', 'landuse', 'infra', 'access']),
    }
  }

  // ── cost
  if (/هزینه|برآورد|قیمت/.test(q)) {
    const rows = ctx.routes.filter((x) => x.cost).sort((a, b) => a.cost!.total - b.cost!.total)
    if (!rows.length) return { text: 'برآورد هزینه هنوز انجام نشده است.', basis: [], uncertainty: [] }
    const x = routeIn(q, ctx)!
    const c = x.cost ?? rows[0].cost!
    const big = [...c.items].sort((a, b) => b.amount - a.amount).slice(0, 3)
    return {
      text: `هزینهٔ برآوردی «${x.cost ? x.name : rows[0].name}»: ${money(c.total, c.currency)} (${money(c.total / (x.lengthM / 1000 || 1), c.currency)} در هر کیلومتر). بزرگ‌ترین اقلام: ${big.map((i) => `${ITEM_FA[i.key]} ${money(i.amount, c.currency)}`).join('، ')}. ` +
        `ارزان‌ترین گزینه «${rows[0].name}» با ${money(rows[0].cost!.total, c.currency)} است.`,
      basis: ['برآورد پارامتریک هزینه'],
      uncertainty: c.assumptions,
    }
  }

  // ── length / crossings
  if (/طول|کیلومتر/.test(q)) {
    return { text: ctx.routes.map((x) => `«${x.name}»: ${km(x.lengthM)}`).join('؛ ') + '.', basis: ['طول ژئودزیک روی بیضوی WGS84'], uncertainty: [] }
  }
  if (/تقاطع|عبور/.test(q)) {
    const cs = r.spatial?.crossings ?? []
    if (!r.spatial) return { text: `تحلیل تقاطع برای «${r.name}» اجرا نشده است.`, basis: [], uncertainty: [] }
    const by = new Map<LayerCategory, number>()
    cs.forEach((c) => by.set(c.category, (by.get(c.category) ?? 0) + 1))
    return {
      text: `«${r.name}» ${fa(cs.length)} تقاطع دارد: ${[...by].map(([k, n]) => `${CATEGORY[k].fa} ${fa(n)}`).join('، ') || 'هیچ'}. ${cs.filter((c) => c.angle_deg != null && c.angle_deg < 60).length ? `${fa(cs.filter((c) => c.angle_deg != null && c.angle_deg < 60).length)} تقاطع با زاویهٔ کمتر از ۶۰ درجه است.` : ''}`,
      basis: ['تحلیل تقاطع‌ها (PostGIS)'], uncertainty: missing(r, ['hydrology', 'infra']),
    }
  }

  return {
    text: 'این پرسش را از روی داده‌های موجود نمی‌توانم پاسخ دهم. نمونه پرسش‌هایی که پاسخ داده می‌شود: «کدام بخش مسیر از نظر شیب بیشترین ریسک را دارد؟»، «کدام مسیر کمترین هزینهٔ تملک را دارد؟»، «با حذف تقاطع رودخانه شماره ۱ هزینه چقدر تغییر می‌کند؟»، «آیا مسیر کم‌ریسک از نظر ژئوتکنیکی مناسب‌تر است؟»، «کدام مسیر برای اجرای EPC مناسب‌تر است؟»، «نقاط بحرانی مسیر اولیه کجاست؟»',
    basis: [], uncertainty: [],
  }
}
