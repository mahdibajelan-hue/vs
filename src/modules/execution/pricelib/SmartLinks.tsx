import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Check, Loader2, Sparkles, Square, WandSparkles } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { Section } from '../../finance/components/fn'
import { fa } from '../components/common'
import type { LinkSuggestion } from '../lib/linkSuggest'
import type { ExecutionModel } from '../lib/useExecutionModel'
import { useExecutionStore } from '../store/useExecutionStore'
import type { Activity } from '../types'
import { aiRows, followLinks, lessonOfLink, lessonsOfWorks, planOf, surchargeLinks, type Mode, type Plan, type SurchargeRow } from './plan'
import { usePriceLib } from './usePriceLib'
import { groupOfWork, WORK_TITLES } from './works'
import './pricelib.css'

const BATCH = 20
const bn = (v: number) => (v < 1e9 ? `${fa(v / 1e6)} میلیون ریال` : `${fa(v / 1e9, v < 1e10 ? 1 : 0)} میلیارد ریال`)
/** the plan of this contract, with what the shared patterns, the fixed words and the AI say */
export function usePlan(m: ExecutionModel) {
  const lib = usePriceLib(), [ai, setAi] = useState<Record<string, { work: string; sure: number }>>({})
  useEffect(() => { setAi({}); if (!lib.loaded) void lib.load(); void lib.loadProject(m.projectId) }, [m.projectId]) // eslint-disable-line react-hooks/exhaustive-deps
  const ready = lib.loaded && lib.project === m.projectId
  const plan = useMemo(() => (ready ? planOf(m.activities, m.maps, lib.works, lib.uses, lib.rules, ai) : null), [ready, m.activities, m.maps, lib.works, lib.uses, lib.rules, ai])
  return { plan, ai, setAi, rules: lib.rules, failed: lib.failed }
}

/** after links of rows were saved or removed: their «همیشه» surcharges get the same counters */
export async function follow(projectId: string, plan: Plan | null, touched: Parameters<typeof followLinks>[1]) {
  if (!plan) return
  const ex = useExecutionStore.getState(), { save, drop } = followLinks(plan.surcharges, touched, ex.maps.filter((m) => m.projectId === projectId))
  if (save.length) await ex.saveMaps(projectId, save)
  for (const id of drop) await ex.removeMap(id)
}

/** asks the AI about the rows in small parts, one after another: a crowded service refuses many at once, and what has come is kept */
function useAsk(projectId: string, setAi: (f: (x: Record<string, { work: string; sure: number }>) => Record<string, { work: string; sure: number }>) => void) {
  const [at, setAt] = useState<{ done: number; all: number } | null>(null), [said, setSaid] = useState(''), stop = useRef(false)
  useEffect(() => () => { stop.current = true }, [])
  const run = async (acts: Activity[], works: string[]) => {
    stop.current = false; setSaid('')
    const { rows, ids } = aiRows(acts); let done = 0, lost = 0; setAt({ done, all: rows.length })
    for (let i = 0; i < rows.length && !stop.current; i += BATCH) {
      const part = rows.slice(i, i + BATCH); let got: { i: number; work: string; sure: number }[] | null = null, why = ''
      for (let t = 0; t < 2 && !got && !stop.current && (!why || why === 'net' || why === 'busy'); t++) { const { data, error } = await supabase.functions.invoke('ex-assistant', { body: { task: 'price_sort', project: projectId, works, rows: part } }); if (data?.available && Array.isArray(data.result)) got = data.result; else why = typeof data?.error === 'string' && /[\u0600-\u06ff]/.test(data.error) ? data.error : error ? 'net' : data?.error === 'quota' ? 'سهم امروز هوش مصنوعی تمام شده است. فردا دوباره بپرسید؛ پاسخ‌های رسیده مانده‌اند و باقی ردیف‌ها را می‌توانید دستی تعیین کنید.' : data?.error ? 'busy' : 'off' }
      if (got) setAi((x) => ({ ...x, ...Object.fromEntries(got!.flatMap((g) => (ids[g.i] ?? []).map((id) => [id, { work: g.work, sure: g.sure }]))) })); else { lost += part.length; if (why === 'off' || /[\u0600-\u06ff]/.test(why)) { setSaid(why === 'off' ? 'هوش مصنوعی برای این بخش روشن نیست. قاعده‌های داخلی و الگوهای مشترک همچنان کار می‌کنند.' : why); break } }
      done += part.length; setAt({ done, all: rows.length })
    }
    setAt(null); if (lost && !stop.current) setSaid((s) => s || `پاسخ ${fa(lost)} مورد نرسید (سرویس شلوغ است). کمی بعد دوباره بپرسید؛ پاسخ‌های رسیده مانده‌اند.`)
  }
  return { at, said, run, halt: () => { stop.current = true } }
}

/** «الگو»: how much of the contract is covered, one button for what is certain, and the AI for the rest */
export function SmartLinks({ m, plan, links, ai, setAi }: { m: ExecutionModel; plan: Plan; /** links proposed for the counters of the site minutes */ links: LinkSuggestion[]; ai: Record<string, { work: string; sure: number }>; setAi: Parameters<typeof useAsk>[1] }) {
  const ex = useExecutionStore(), lib = usePriceLib(), ask = useAsk(m.projectId, setAi), [busy, setBusy] = useState(false)
  const v = plan.value, share = (x: number) => (v.total > 0 ? (x / v.total) * 100 : 0)
  const PARTS: [string, number, string][] = [['از صورتجلسه‌های کارگاهی', v.counted, '#3f9f6b'], ['زیر نام کار، آمادهٔ ثبت', v.sorted, '#3b82c4'], ['پیشنهاد دارد، تأیید نشده', v.proposed, '#d99a2b'], ['نامشخص', v.unknown, '#c2513f'], ['اضافه‌بها', v.surcharge, '#8a7bb8']]
  // a factor is the contract's own business, so links with one are never accepted with the rest
  const sureLinks = links.filter((s) => !s.moves && s.factor === 1), sureWorks = plan.proposals.filter((p) => p.sure), sure = sureLinks.length + sureWorks.length
  const open = [...plan.unknown, ...plan.proposals.filter((p) => !p.sure && !ai[p.activity.id]).map((p) => p.activity)], rest = plan.proposals.filter((p) => p.origin === 'words' && !ai[p.activity.id]).map((p) => p.activity)
  const works = [...new Set([...WORK_TITLES, ...lib.works.map((w) => w.work), ...lib.rules.filter((r) => r.source.startsWith('work:')).map((r) => r.source.slice(5))])]
  const accept = async () => {
    setBusy(true)
    const okL = !sureLinks.length || await ex.saveMaps(m.projectId, sureLinks.map((s) => ({ formKey: s.formKey, metricKey: s.metricKey, groupValue: s.groupValue, activityId: s.activity.id, factor: 1 })))
    if (okL) await follow(m.projectId, plan, sureLinks.map((s) => ({ ...s, activityId: s.activity.id })))
    const okW = okL && await lib.saveWorks(m.projectId, sureWorks.map((p) => ({ activityId: p.activity.id, work: p.work, origin: p.origin })))
    if (okL && okW) await lib.learn(m.projectId, [...sureLinks.map((s) => lessonOfLink(s, 1)), ...lessonsOfWorks(sureWorks)])
    setBusy(false)
  }
  return (
    <Section title="پوشش مبلغ پیمان" hint="مقدار هر ردیف یا از صورتجلسه‌های کارگاهی شمرده می‌شود، یا زیر نام یک کار آمادهٔ ثبت در «صورتجلسه از روی فهرست‌بها» است. هر چه اینجا تأیید شود، الگوی پیمان‌های بعدی هم می‌شود.">
      <div className="pl-cover">
        <div role="img" aria-label={PARTS.map(([l, x]) => `${l} ${fa(share(x), 1)} درصد`).join('، ')}>{PARTS.map(([l, x, c]) => x > 0 && <i key={l} title={`${l}: ${bn(x)}`} style={{ '--c': c, width: `${share(x)}%` } as CSSProperties} />)}</div>
        <ul>{PARTS.map(([l, x, c]) => <li key={l} style={{ '--c': c } as CSSProperties}>{l} <b>{fa(share(x), 1)}٪</b></li>)}</ul>
      </div>
      <div className="pl-acts">
        {sure > 0 && <button className="im-btn im-btn-primary" disabled={busy || !!ask.at} onClick={() => void accept()}>{busy ? <Loader2 size={14} className="animate-spin" /> : <WandSparkles size={14} />} {busy ? 'در حال ثبت…' : `اجرای الگو: پذیرش ${fa(sure)} مورد مطمئن`}</button>}
        {ask.at ? <button className="im-btn" onClick={ask.halt}><Square size={12} /> توقف ({fa(ask.at.done)} از {fa(ask.at.all)})</button>
          : open.length > 0 ? <button className="im-btn" disabled={busy} onClick={() => void ask.run(open, works)}><Sparkles size={14} /> پرسیدن {fa(aiRows(open).rows.length)} مورد نامطمئن از هوش مصنوعی</button>
          : rest.length > 0 && <button className="im-btn" disabled={busy} onClick={() => void ask.run(rest, works)}><Sparkles size={14} /> بازبینی پیشنهادها با هوش مصنوعی</button>}
        <p role="status">{ask.said || (ask.at ? 'هر دسته چند ثانیه تا نیم دقیقه طول می‌کشد؛ می‌توانید همین‌جا کار را ادامه دهید.' : 'به هوش مصنوعی فقط شرح، واحد و فصل ردیف‌ها فرستاده می‌شود؛ مبلغ، مقدار و نام پیمان نه.')}</p>
      </div>
    </Section>
  )
}

/** the rows under the names of the works: what waits for a decision first, then what is settled */
export function WorksOfRows({ m, plan }: { m: ExecutionModel; plan: Plan }) {
  const lib = usePriceLib(), [fresh, setFresh] = useState<Record<string, string>>({}), ask = [...plan.proposals.filter((p) => !p.sure), ...plan.unknown.map((activity) => ({ activity, work: '', origin: 'person' as const, sure: false, other: undefined }))].sort((a, b) => b.activity.baseQty * b.activity.unitPrice - a.activity.baseQty * a.activity.unitPrice)
  const names = [...new Set([...WORK_TITLES, ...plan.sorted.map((s) => s.work), ...plan.proposals.map((p) => p.work)])].sort((a, b) => a.localeCompare(b, 'fa')), by = new Map<string, Activity[]>()
  for (const s of plan.sorted) { const l = by.get(s.work); if (l) l.push(s.activity); else by.set(s.work, [s.activity]) }
  const put = async (activity: Activity, work: string) => { if (work.trim().length < 2) return; if (await lib.saveWorks(m.projectId, [{ activityId: activity.id, work: work.trim(), origin: 'person' }])) await lib.learn(m.projectId, lessonsOfWorks([{ activity, work: work.trim(), origin: 'person' }])) }
  const choose = (a: Activity, now: string) => (
    <select value="" aria-label={`نام کار ${a.itemNo}`} onChange={(e) => { const v = e.target.value; if (v === '+') { const t = window.prompt('نام کار تازه:'); if (t) void put(a, t) } else if (v) void put(a, v) }}><option value="">{now ? 'کار دیگر…' : 'انتخاب نام کار…'}</option>{names.map((n) => <option key={n} value={n}>{n}</option>)}<option value="+">نام تازه…</option></select>)
  return (
    <>
      {ask.length > 0 && <Section title="نام کار این ردیف‌ها را تعیین کنید" hint="قاعده و هوش مصنوعی دربارهٔ این ردیف‌ها مطمئن نیستند یا دو نظر دارند. پرارزش‌ترها بالاترند.">
        {ask.slice(0, 40).map((p) => <div key={p.activity.id} className="pl-line"><div>{p.activity.title}<small><bdi className="fn-code">{p.activity.itemNo}</bdi> · {fa(p.activity.baseQty, 1)} {p.activity.unit} · {bn(p.activity.baseQty * p.activity.unitPrice)}</small></div>
          <div>{[p.work, p.other].filter((x): x is string => !!x).map((w) => <button key={w} className="im-btn im-btn-sm" onClick={() => void put(p.activity, w)}><Check size={12} /> {w}</button>)}{choose(p.activity, p.work)}</div></div>)}
        {ask.length > 40 && <p className="im-helper">{fa(ask.length - 40)} ردیف دیگر پس از این‌ها می‌آید.</p>}
      </Section>}
      {by.size > 0 && <Section title="ردیف‌ها زیر نام کار" hint="کارگاه در صورتجلسهٔ فهرست‌بها همین نام‌ها را می‌بیند.">
        {[...by].sort((a, b) => groupOfWork(a[0]).localeCompare(groupOfWork(b[0]), 'fa') || a[0].localeCompare(b[0], 'fa')).map(([w, rows]) => <details key={w} className="pl-fold" onToggle={(e) => { const on = e.currentTarget.open; setFresh((x) => ({ ...x, [w]: on ? '1' : '' })) }}><summary>{w} <small>{fa(rows.length)} ردیف · {bn(rows.reduce((s, a) => s + a.baseQty * a.unitPrice, 0))}</small></summary>
          {fresh[w] && rows.map((a) => <div key={a.id} className="pl-line"><div>{a.title}<small><bdi className="fn-code">{a.itemNo}</bdi> · {fa(a.baseQty, 1)} {a.unit}</small></div><div>{choose(a, w)}</div></div>)}</details>)}
      </Section>}
    </>
  )
}

const MODES: [Mode, string][] = [['always', 'همیشه'], ['minute', 'با صورتجلسه'], ['none', 'ندارد']]
/** the surcharges of the contract, each under the row it is added to, with what a person decided */
export function Surcharges({ m, plan }: { m: ExecutionModel; plan: Plan }) {
  const ex = useExecutionStore(), lib = usePriceLib(), [busy, setBusy] = useState(''), fed = new Set(m.maps.map((x) => x.activityId))
  if (!plan.surcharges.length) return null
  const set = async (s: SurchargeRow, mode: Mode, quiet = false) => {
    const parents = mode === 'always' && s.hint.mode === 'always' ? s.hint.parents : s.parents, maps = useExecutionStore.getState().maps.filter((x) => x.projectId === m.projectId), mine = maps.filter((x) => x.activityId === s.activity.id)
    if (mode === 'always' && s.hint.mode !== 'always' && !quiet && !window.confirm(`این اضافه‌بها در پیمان برای همهٔ مقدار ردیف اصلی نیامده است. با «همیشه»، هر مقدار تأییدشدهٔ ردیف اصلی این اضافه‌بها را هم می‌گیرد. ادامه می‌دهید؟`)) return
    setBusy(s.activity.id)
    const want = mode === 'always' ? surchargeLinks(s, parents, 1, maps) : []
    let ok = !want.length || await ex.saveMaps(m.projectId, want)
    if (mode !== 'always') for (const x of mine) ok = ok && await ex.removeMap(x.id)
    if (ok) await lib.saveUse(m.projectId, { activityId: s.activity.id, mode }); setBusy('')
  }
  const hints = plan.surcharges.filter((s) => !s.use && !s.doubt), all = async () => { for (const s of hints) await set(s, s.hint.mode, true) }
  return (
    <Section title="اضافه‌بهاها" hint="«همیشه»: با هر مقدار تأییدشدهٔ ردیف اصلی حساب می‌شود. «با صورتجلسه»: کارگاه در صورتجلسه شرط آن را علامت می‌زند و مقدارش را می‌نویسد. پیشنهاد سامانه زیرخط دارد." action={hints.length > 0 && <button className="im-btn im-btn-sm" disabled={!!busy} onClick={() => void all()}><Check size={12} /> پذیرش {fa(hints.length)} پیشنهاد</button>}>
      {plan.surcharges.map((s) => <div key={s.activity.id} className="pl-line"><div>{s.condition}{s.activity.surchargePct ? ` (${fa(s.activity.surchargePct, 1)}٪)` : ''}
        <small><bdi className="fn-code">{s.activity.itemNo}</bdi> · روی {s.parents.length === 0 ? 'ردیف نامعلوم' : s.parents.length === 1 ? <><bdi className="fn-code">{s.parents[0].itemNo}</bdi> {s.parents[0].title.slice(0, 60)}</> : `${fa(s.parents.length)} ردیف`} · {fa(s.activity.baseQty, 1)} {s.activity.unit}</small>
        <small className={s.doubt ? 'ex-warn' : undefined}>{s.doubt || (s.use?.mode === 'always' && !fed.has(s.activity.id) ? 'ردیف اصلی از صورتجلسهٔ کارگاهی شمرده نمی‌شود؛ در صورتجلسهٔ فهرست‌بها خودش کنار آن می‌آید.' : s.hint.why)}</small></div>
        <div><span className="pl-mode" role="group" aria-label={`وضعیت اضافه‌بهای ${s.activity.itemNo}`}>{MODES.map(([k, l]) => <button key={k} type="button" disabled={busy === s.activity.id} aria-pressed={s.use?.mode === k} data-hint={(!s.use && s.hint.mode === k) || undefined} onClick={() => void set(s, k)}>{l}</button>)}</span></div></div>)}
    </Section>
  )
}
