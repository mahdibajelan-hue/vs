import { useMemo, useState } from 'react'
import { Check, Plus, Trash2 } from 'lucide-react'
import { ActivityPicker } from '../components/ActivityPicker'
import { parseNum } from '../../../lib/parseNum'
import { Chip, Section } from '../../finance/components/fn'
import { fa } from '../components/common'
import { FORM_BY_KEY } from '../lib/formCatalog'
import { factorOf } from '../lib/formLinks'
import type { FormMap } from '../types'
import type { Plan } from '../pricelib/plan'
import type { LinkSuggestion } from '../lib/linkSuggest'
import { linkCoverage, unitGap, UNIT_FA, type CounterRow } from '../lib/linkCoverage'
import { useExecutionModel } from '../lib/useExecutionModel'
import { useExecutionStore } from '../store/useExecutionStore'
import { counterLinks, lessonOfLink } from '../pricelib/plan'
import { follow, SmartLinks, Surcharges, usePlan, WorksOfRows } from '../pricelib/SmartLinks'
import { usePriceLib } from '../pricelib/usePriceLib'

/** a number read when the field is left, so half-typed values are never stored */
const Factor = ({ value, onSet }: { value: number; onSet: (n: number) => void }) => <input key={value} dir="ltr" inputMode="decimal" defaultValue={value} aria-label="ضریب تبدیل" style={{ width: 74 }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} onBlur={(e) => { const n = parseNum(e.target.value); if (n > 0) { if (n !== value) onSet(n) } else e.target.value = String(value) }} />

/**
 * «اتصال صورتجلسه‌ها به فهرست‌بها»: which price-list rows each counter of the site minutes feeds. This is what carries the
 * work recorded in the line workbench into the physical progress and the statements, so the page shows, beside every
 * link, how much work it carries — and which work is carried nowhere.
 */
export function FormLinksPage({ projectId }: { projectId: string }) {
  const m = useExecutionModel(projectId), ex = useExecutionStore()
  const can = ex.can(projectId, '*') || ex.can(projectId, 'configure') || ex.can(projectId, 'edit_activities')
  const cov = useMemo(() => linkCoverage({ reports: m.reports, lines: m.lines, maps: m.maps, activities: m.activities }), [m.reports, m.lines, m.maps, m.activities])
  const [all, setAll] = useState(false), [open, setOpen] = useState(''), [act, setAct] = useState(''), [grp, setGrp] = useState(''), [k, setK] = useState(1), [busy, setBusy] = useState(false)
  const acts = useMemo(() => m.activities.filter((a) => a.approval === 'approved' && a.active), [m.activities])
  const rows = cov.rows.filter((r) => r.links.length || (all ? true : r.main))
  const start = (id: string) => { setOpen(open === id ? '' : id); setAct(''); setGrp(''); setK(1) }
  const save = async (r: CounterRow) => { setBusy(true); const ok = await ex.saveMap(projectId, { formKey: r.form.key, metricKey: r.metric.key, groupValue: grp, activityId: act, factor: k > 0 ? k : 1 }); const a = m.actById.get(act); if (ok && a && !grp) await usePriceLib.getState().learn(projectId, [lessonOfLink({ formKey: r.form.key, metricKey: r.metric.key, activity: a, metric: r.metric }, k)]); if (ok) await follow(projectId, plan, [{ formKey: r.form.key, metricKey: r.metric.key, groupValue: grp, activityId: act }]); setBusy(false); if (ok) setOpen('') }
  const { plan, ai, setAi, rules, failed } = usePlan(m), hints = useMemo(() => counterLinks(cov, m.activities, m.maps, rules), [cov, m.activities, m.maps, rules])
  const groupName = (r: CounterRow, g: string) => { const c = r.form.columns.find((x) => x.key === r.metric.groupBy); return `${c?.label ?? 'گروه'} ${c?.options?.find((o) => o.value === g)?.label ?? g}` }
  const drop = async (x: FormMap) => { if (await ex.removeMap(x.id)) await follow(projectId, plan, [x]) }, refactor = async (x: FormMap, factor: number) => { if (await ex.saveMap(projectId, { formKey: x.formKey, metricKey: x.metricKey, groupValue: x.groupValue, activityId: x.activityId, factor })) await follow(projectId, plan, [x]) }
  let last = ''
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {failed && <p className="ex-warn" role="status" style={{ margin: 0 }}>مرجع فهرست‌بها خوانده نشد؛ صفحه را دوباره باز کنید.</p>}
      {can && plan && plan.value.total > 0 && <SmartLinks m={m} plan={plan} links={hints} ai={ai} setAi={setAi} />}
      {can && hints.length > 0 && <Suggestions projectId={projectId} plan={plan} list={hints} />}
      <Section title="اتصال صورتجلسه‌ها به فهرست‌بها" hint="کاری که در میز کار خط ثبت و تأیید می‌شود، از همین اتصال‌ها وارد پیشرفت فیزیکی و صورت‌وضعیت می‌شود. هر شمارنده را به ردیف فهرست‌بهای خودش وصل کنید؛ اگر واحدها یکی نیست، ضریب را بنویسید (مثلاً هر متر طول کانال چند مترمکعب خاک سرندی است).">
        {cov.unlinked.length > 0 && <p className="ex-warn" role="status" style={{ margin: '0 0 10px', lineHeight: 1.9 }}>این کارها ثبت شده‌اند ولی به هیچ ردیفی وصل نیستند و در پیشرفت و صورت‌وضعیت نمی‌آیند: {cov.unlinked.map((u) => `${u.form.title} (${u.what})`).join('، ')}</p>}
        {cov.dead.map(({ map, why }) => <p key={map.id} className="ex-bad" style={{ margin: '0 0 8px', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>یک اتصال بی‌اثر است: {map.formKey} / {map.metricKey}؛ {why}.{can && <button className="im-btn im-btn-sm" onClick={() => void drop(map)}>حذف این اتصال</button>}</p>)}
        <label className="im-helper" style={{ display: 'inline-flex', gap: 6, alignItems: 'center', marginBottom: 8 }}><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> نمایش همهٔ شمارنده‌های فرم‌ها</label>
        <div className="fn-tbl-wrap" style={{ maxHeight: 'none' }}><table className="ex-lines"><thead><tr><th>صورتجلسه و شمارنده</th><th className="num">تأییدشده</th><th className="num">در انتظار تأیید</th><th>ردیف فهرست‌بها</th><th /></tr></thead><tbody>
          {rows.map((r) => { const id = `${r.form.key}|${r.metric.key}`, head = r.form.key !== last; last = r.form.key; return [
            <tr key={id}>
              <td style={{ minWidth: 210 }}>{head && <b style={{ display: 'block' }}>{r.form.title}</b>}<span className="sub">{r.metric.label} ({UNIT_FA[r.metric.unit] ?? r.metric.unit})</span></td>
              <td className="num">{fa(r.approved, 2)}</td><td className="num">{r.pending ? fa(r.pending, 2) : '—'}</td>
              <td style={{ minWidth: 340 }}>
                {r.links.map((x) => { const a = m.actById.get(x.activityId)!; const q = r.groups.filter((g) => g.links.some((l) => l.id === x.id)).reduce((s, g) => s + g.approved, 0) * factorOf(x); return (
                  <div key={x.id} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: '4px 0' }}>
                    <span style={{ flex: '1 1 220px', whiteSpace: 'normal' }}>{x.groupValue && <Chip tone="neutral">{groupName(r, x.groupValue)}</Chip>} {a.itemNo} — {a.title}</span>
                    <span className="im-helper" style={{ whiteSpace: 'nowrap' }}>{can ? <>ضریب <Factor value={factorOf(x)} onSet={(v) => void refactor(x, v)} /></> : `ضریب ${fa(factorOf(x), 4)}`} = <b>{fa(q, 2)} {a.unit}</b></span>
                    {can && <button className="im-btn im-btn-sm" aria-label={`حذف اتصال به ${a.itemNo}`} onClick={() => { if (window.confirm('این اتصال حذف شود؟ مقدار آن از پیشرفت و پیش‌نویس صورت‌وضعیت کم می‌شود.')) void drop(x) }}><Trash2 size={12} /></button>}
                    {x.formKey === 'rt_report' && x.metricKey === 'films' && <small className="ex-warn" style={{ flexBasis: '100%' }}>این شمارنده هر فیلمِ دوبارهٔ همان سرجوش را هم می‌شمارد؛ اگر پیمان بابت هر سرجوش یک بار پرداخت می‌کند، «پذیرفته» را وصل کنید.</small>}
                    {unitGap(r.metric, a, x) && <small className="ex-warn" style={{ flexBasis: '100%' }}>واحد شمارنده «{UNIT_FA[r.metric.unit] ?? r.metric.unit}» و واحد ردیف «{a.unit}» است؛ ضریب تبدیل را بنویسید.</small>}
                  </div>) })}
                {r.within && !r.links.length && <small className="im-helper" style={{ margin: 0 }}>بهای این کار داخل ردیف {m.actById.get(r.within)?.itemNo} است؛ اتصال جدا نمی‌خواهد.</small>}
                {r.loose > 0 && !r.within && <small className="ex-warn">{r.links.length ? `${fa(r.loose, 2)} ${UNIT_FA[r.metric.unit] ?? r.metric.unit} به ردیفی وصل نیست (${r.groups.filter((g) => !g.links.length).map((g) => groupName(r, g.group)).join('، ')})` : r.main ? 'وصل نشده' : ''}</small>}
                {!r.links.length && !(r.loose > 0) && !r.within && <span className="sub">—</span>}
              </td>
              <td>{can && <button className="im-btn im-btn-sm" aria-expanded={open === id} onClick={() => start(id)}><Plus size={12} /> اتصال</button>}</td>
            </tr>,
            open === id && <tr key={`${id}|new`}><td colSpan={5}><div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', padding: '6px 0' }}>
              {r.metric.groupBy && <select value={grp} onChange={(e) => setGrp(e.target.value)} aria-label="برای کدام گروه" style={{ width: 200 }}><option value="">همهٔ گروه‌ها</option>{r.groups.filter((g) => g.group && g.group !== '—').map((g) => <option key={g.group} value={g.group}>{groupName(r, g.group)}</option>)}</select>}
              <ActivityPicker activities={acts} value={act} onChange={setAct} emptyLabel="انتخاب ردیف فهرست‌بها…" title={`«${r.metric.label}» به کدام ردیف؟`} width={340} />
              <label className="im-helper" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>ضریب <Factor value={k} onSet={setK} /></label>
              <button className="im-btn im-btn-primary im-btn-sm" disabled={!act || busy || !(k > 0)} onClick={() => void save(r)}>ثبت اتصال</button>
              {r.links.some((x) => x.groupValue === grp && x.activityId !== act) && <small className="ex-warn">این شمارنده ردیف دیگری هم دارد؛ مقدار برای هر دو شمرده می‌شود (مناسب ردیف اصلی و اضافه‌بها).</small>}
            </div></td></tr>] })}
        </tbody></table></div>
      </Section>
      {can && plan && <><Surcharges m={m} plan={plan} /><WorksOfRows m={m} plan={plan} /></>}
    </div>
  )
}

/** what the project's own price list says about the work that reaches no row: accepted one by one, or all at once */
function Suggestions({ projectId, plan, list }: { projectId: string; plan: Plan | null; list: LinkSuggestion[] }) {
  const ex = useExecutionStore(), [factor, setFactor] = useState<Record<string, number>>({}), [busy, setBusy] = useState(false)
  const fresh = list.filter((s) => !s.moves), moved = list.filter((s) => s.moves), k = (s: LinkSuggestion) => factor[s.key] ?? s.factor
  const save = async (xs: LinkSuggestion[]) => { setBusy(true); if (await ex.saveMaps(projectId, xs.map((s) => ({ formKey: s.formKey, metricKey: s.metricKey, groupValue: s.groupValue, activityId: s.activity.id, factor: k(s) })))) { await usePriceLib.getState().learn(projectId, xs.filter((s) => !s.groupValue).map((s) => lessonOfLink(s, k(s)))); await follow(projectId, plan, xs.map((s) => ({ ...s, activityId: s.activity.id }))) } setBusy(false) }
  const row = (s: LinkSuggestion) => {
    const f = FORM_BY_KEY[s.formKey], unit = UNIT_FA[s.metric.unit] ?? s.metric.unit
    return (
      <tr key={s.key}>
        <td style={{ minWidth: 200 }}><b style={{ display: 'block' }}>{f.title}</b><span className="sub">{s.metric.label}{s.groupValue && `، ضخامت ${s.groupValue} اینچ`}: {fa(s.amount, 1)} {unit}</span></td>
        <td style={{ minWidth: 300, whiteSpace: 'normal' }}><b className="fn-code">{s.activity.itemNo}</b> — {s.activity.title}{s.moves && <span className="sub">الان به ردیف {s.moves.itemNo} وصل است.</span>}<span className="sub" style={{ whiteSpace: 'normal', lineHeight: 1.9 }}>{s.why}</span></td>
        <td style={{ whiteSpace: 'nowrap' }}>{s.factor === 1 ? '' : <>ضریب <Factor value={k(s)} onSet={(v) => setFactor((x) => ({ ...x, [s.key]: v }))} /> = </>}<b>{fa(s.amount * k(s), 1)} {s.activity.unit}</b></td>
        <td><button className="im-btn im-btn-sm" disabled={busy} onClick={() => void save([s])}><Check size={12} /> وصل کن</button></td>
      </tr>
    )
  }
  const table = (xs: LinkSuggestion[]) => <div className="fn-tbl-wrap" style={{ maxHeight: 'none' }}><table className="ex-lines"><thead><tr><th>کار ثبت‌شده</th><th>ردیف پیشنهادی و دلیل</th><th>مقدار در ردیف</th><th /></tr></thead><tbody>{xs.map(row)}</tbody></table></div>
  return (
    <>
      {fresh.length > 0 && <Section title="پیشنهاد اتصال" hint="از روی شرح، واحد، ضخامت و مقدار ردیف‌های پیمان همین پروژه پیدا شده است. پس از اتصال، مقدار تأییدشده همان لحظه در پیشرفت فیزیکی و صورت‌وضعیت می‌آید؛ هر اتصال را پایین همین صفحه می‌توان حذف کرد." action={<button className="im-btn im-btn-primary im-btn-sm" disabled={busy} onClick={() => void save(fresh)}>{busy ? 'در حال اتصال…' : `وصل کردن هر ${fa(fresh.length)} مورد`}</button>}>{table(fresh)}</Section>}
      {moved.length > 0 && <Section title="ضخامت در ردیف اشتباه" hint="این سرجوش‌ها به ردیفی وصل‌اند که ضخامت کمتری را پوشش می‌دهد. با اتصال تازه، فقط همین ضخامت به ردیف خودش می‌رود. پیش از تأیید، مقدار پیمان ردیف مقصد را هم ببینید.">{table(moved)}</Section>}
    </>
  )
}

/** one line where the statement is made: the recorded work that reaches no price-list row */
export function UnlinkedWork({ projectId, onOpen }: { projectId: string; onOpen?: () => void }) {
  const m = useExecutionModel(projectId)
  const cov = useMemo(() => linkCoverage({ reports: m.reports, lines: m.lines, maps: m.maps, activities: m.activities }), [m.reports, m.lines, m.maps, m.activities])
  if (!cov.unlinked.length && !cov.dead.length) return null
  return (
    <div className="im-card no-print" role="status" style={{ padding: '10px 14px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', lineHeight: 1.9 }}>
      <span style={{ flex: '1 1 320px' }}><b className="ex-warn">کار ثبت‌شده‌ای که به فهرست‌بها وصل نیست: </b>{cov.unlinked.map((u) => `${u.form.title} (${u.what})`).join('، ') || 'یک اتصال بی‌اثر وجود دارد'}. تا وصل نشود، در پیشرفت و صورت‌وضعیت نمی‌آید.</span>
      {onOpen && <button className="im-btn im-btn-sm" onClick={onOpen}>اتصال به فهرست‌بها</button>}
    </div>
  )
}
