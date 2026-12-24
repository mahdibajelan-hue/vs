import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ChevronLeft, PackagePlus } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import type { EpcModel } from '../../execution/lib/useEpcModel'
import type { Light, PackNeed, PackView } from '../../execution/lib/engine/packages'
import { afdTurn, type EngDocRow } from '../../execution/epcTypes'
import { useEpcStore } from '../../execution/store/useEpcStore'
import { useExecutionStore } from '../../execution/store/useExecutionStore'
import { addDays, daysBetween, jalaliText } from '../../execution/lib/periods'
import { Empty, fa } from '../../execution/components/common'
import { useTurnRule } from '../../basicdesign/useTurns'
import { COURT_COLOR, COURT_LABEL_FA, courtOf, type Court } from '../lib/roles'
import { useStreamDocs } from '../lib/stream'
import './packages.css'

const LIGHT: Record<Light, { fa: string; c: string }> = { red: { fa: 'قرمز', c: '#ef4444' }, amber: { fa: 'زرد', c: '#f59e0b' }, green: { fa: 'سبز', c: '#22c55e' }, nodocs: { fa: 'بی‌مدرک', c: '#94a3b8' }, nodate: { fa: 'بی‌تاریخ', c: '#94a3b8' }, done: { fa: 'تمام', c: '#64748b' } }
const NEED_FA = { ok: 'آماده', noted: 'تأیید با ملاحظات', stamp: 'منتظر نسخهٔ AFC', open: 'آماده نیست' } as const
const SPAN = 42, d = (x: string | null) => (x ? jalaliText(x) : '—')
/** the side a document waits for, and since when */
export function holderOf(x: EngDocRow, n: Pick<PackNeed, 'state'>): { side: Court; since: string | null } {
  const c = [...x.cycles].filter((y) => y.result !== 'withdrawn').sort((a, b) => b.seq - a.seq)[0]
  return { side: n.state === 'stamp' ? (afdTurn(x) === 'reviewer' ? 'consultant' : 'contractor') : c?.result === 'pending' ? 'consultant' : c ? 'contractor' : courtOf(x.status), since: c ? (c.result === 'pending' ? c.submittedOn : c.resultOn) : null }
}

/** «شش هفتهٔ آینده»: the work that is going on or starts soon, whether its documents are ready, which one stops it and in whose hands it is */
export function SixWeeksPage({ m, projectId, onGo }: { m: EpcModel; projectId: string; onGo: (tab: string) => void }) {
  const today = m.today, end = addDays(today, SPAN), docs = useStreamDocs(), byId = useMemo(() => new Map(docs.filter((x) => x.projectId === projectId).map((x) => [x.id, x])), [docs, projectId])
  const [light, setLight] = useState<Light | ''>(''), [side, setSide] = useState<Court | ''>(''), [open, setOpen] = useState<string | null>(null), raise = useRaise(m, projectId, byId)
  if (!m.packs.length) return <Empty><b style={{ display: 'block', marginBottom: 6 }}>هنوز بستهٔ کاری ساخته نشده است</b>سامانه بسته‌ها و مدارک لازم هر کدام را پیشنهاد می‌دهد.<br /><button className="im-btn im-btn-primary im-btn-sm" style={{ marginTop: 10 }} onClick={() => onGo('links')}><PackagePlus size={13} /> ساخت بسته‌های کاری</button></Empty>
  const live = m.packs.filter((v) => v.light !== 'done'), has = (v: PackView) => (!side || v.open.some((n) => { const x = byId.get(n.docId); return x && holderOf(x, n).side === side }))
  const rank: Light[] = ['red', 'amber', 'nodocs', 'green', 'nodate'], sort = (a: PackView, b: PackView) => rank.indexOf(a.light) - rank.indexOf(b.light) || (a.start ?? '').localeCompare(b.start ?? '')
  const near = live.filter((v) => v.start && (v.begun || v.start <= end)), now = near.filter((v) => v.begun || v.start! <= today), next = near.filter((v) => !now.includes(v)), later = live.filter((v) => !near.includes(v)), over = m.packs.length - live.length
  const row = (v: PackView) => <Row key={v.pack.id} v={v} today={today} on={open === v.pack.id} onOpen={() => setOpen(open === v.pack.id ? null : v.pack.id)} byId={byId} projectId={projectId} raise={raise} />
  const group = (title: string, vs: PackView[]) => { const s = vs.filter((v) => (!light || v.light === light) && has(v)).sort(sort); return s.length > 0 && <><h3 className="wk-grp">{title} ({fa(s.length)})</h3>{s.map(row)}</> }
  const none = ![...near, ...later].some((v) => (!light || v.light === light) && has(v)), fresh = near.filter((v) => !v.pack.reviewedAt).length
  return (
    <div className="pk">
      <div className="pk-bar im-card no-print">
        <div className="mt-pills" role="group" aria-label="وضعیت بسته‌ها"><button type="button" aria-pressed={!light} className={`mt-pill${light ? '' : ' on'}`} onClick={() => setLight('')}>همه <em>{fa(near.length)}</em></button>{(['red', 'amber', 'green'] as const).map((k) => <button key={k} type="button" aria-pressed={light === k} className={`mt-pill${light === k ? ' on' : ''}`} onClick={() => setLight(light === k ? '' : k)}><span className="wk-l" style={{ ['--c' as string]: LIGHT[k].c }}>{LIGHT[k].fa}</span> <em>{fa(near.filter((v) => v.light === k).length)}</em></button>)}</div>
        <label className="ex-lab" style={{ marginInlineStart: 'auto' }}>مدرک نزد<select value={side} onChange={(e) => setSide(e.target.value as Court | '')}><option value="">هر دو طرف</option><option value="contractor">{COURT_LABEL_FA.contractor}</option><option value="consultant">{COURT_LABEL_FA.consultant}</option></select></label>
      </div>
      {fresh > 0 && <p className="im-helper" style={{ margin: 0 }}>مدارک {fa(fresh)} بسته هنوز پیشنهاد سامانه است و مرور نشده. <button type="button" className="im-btn im-btn-sm" onClick={() => onGo('links')}>مرور بسته‌ها</button></p>}
      {raise.error && <p className="ex-bad" role="alert" style={{ margin: 0 }}>{raise.error}</p>}
      <section className="im-card pk-list">
        <div className="wk-h" aria-hidden><span>وضعیت</span><span>بستهٔ کاری</span><ol>{[0, 1, 2, 3, 4, 5].map((w) => <li key={w}>{w ? `از ${jalaliText(addDays(today, w * 7)).slice(5)}` : 'این هفته'}</li>)}</ol><span /></div>
        {group('در جریان یا موعد شروع رسیده', now)}{group('شروع در شش هفتهٔ آینده', next)}
        {none && <p className="im-empty" style={{ padding: 20, margin: 0 }}>بسته‌ای با این فیلتر نیست.</p>}
        {!near.length && !none && !light && !side && <p className="im-empty" style={{ padding: 20, margin: 0 }}>در شش هفتهٔ آینده کاری شروع نمی‌شود.</p>}
        {later.length > 0 && <details style={{ padding: '4px 12px' }}><summary>پس از شش هفته یا بدون تاریخ ({fa(later.length)})</summary>{later.filter((v) => (!light || v.light === light) && has(v)).sort(sort).map(row)}</details>}
      </section>
      <p className="im-helper" style={{ margin: 0 }}>نوار هر بسته، فرصت آماده‌شدن مدارک و خط پررنگ آن، روز شروع کار است. تاریخ پیش‌بینی مدرک از برنامهٔ تأیید و میانگین تأخیر همان رشته به دست می‌آید.{over > 0 && ` ${fa(over)} بستهٔ تمام‌شده نشان داده نمی‌شود.`}</p>
    </div>
  )
}

function Row({ v, today, on, onOpen, byId, projectId, raise }: { v: PackView; today: string; on: boolean; onOpen: () => void; byId: Map<string, EngDocRow>; projectId: string; raise: ReturnType<typeof useRaise> }) {
  const { days, unit } = useTurnRule(projectId), at = (x: string) => Math.max(0, Math.min(100, (daysBetween(today, x) / SPAN) * 100)), L = LIGHT[v.light]
  const s = v.start ? at(v.start) : 0, f = v.start ? at(addDays(v.start, -v.pack.lead)) : 0, past = !v.start || v.start <= today || v.begun, far = !!v.start && daysBetween(today, v.start) > SPAN
  const first = v.open[0] && byId.get(v.open[0].docId)
  return (
    <div className={`wk${on ? ' on' : ''}`} style={{ ['--c' as string]: L.c }}>
      <button type="button" aria-expanded={on} onClick={onOpen}>
        <span className="wk-l">{L.fa}</span>
        <span><b>{v.pack.title}</b><small>{v.why}{first && v.light !== 'green' ? <> · <bdi>{first.docNo}</bdi> نزد {COURT_LABEL_FA[holderOf(first, v.open[0]).side]}</> : null}</small></span>
        <span className="wk-run">{past || far ? <em style={{ insetInlineStart: 6 }}>{!v.start ? 'تاریخ شروع ندارد' : v.begun ? `در حال اجرا، ${v.pct < 0.01 ? 'کمتر از ۱' : fa(v.pct * 100)}٪` : far ? `شروع ${d(v.start)}` : `موعد شروع ${d(v.start)}`}</em>
          : <><i style={{ insetInlineStart: `${f}%`, width: `${Math.max(0, s - f)}%` }} /><u style={{ insetInlineStart: `${s}%` }} /><em style={s > 60 ? { insetInlineEnd: `calc(${100 - s}% + 8px)` } : { insetInlineStart: `calc(${s}% + 10px)` }}>{d(v.start)}</em></>}</span>
        <ChevronLeft size={15} aria-hidden />
      </button>
      {on && <div className="wk-in">
        {v.open.length ? <div className="pk-t"><table><thead><tr><th className="h">شماره</th><th>مدرک</th><th>وضعیت</th><th>نزد</th><th className="h">باید تا</th><th className="h">پیش‌بینی</th><th className="h">تأخیر از شروع کار</th>{raise.can && <th />}</tr></thead><tbody>{v.open.map((n) => { const x = byId.get(n.docId); if (!x) return null; const h = holderOf(x, n), wait = h.since ? days(h.since, today) : null; return (
          <tr key={n.docId}><td className="code h">{x.docNo}</td><td className="w"><small className="c">{x.docNo}</small>{x.title}</td><td style={{ whiteSpace: 'nowrap' }}>{NEED_FA[n.state]}</td><td style={{ whiteSpace: 'nowrap' }}><b style={{ color: COURT_COLOR[h.side] }}>{COURT_LABEL_FA[h.side]}</b>{wait != null && <small title={unit}> {fa(wait)} روز</small>}</td>
            <td className="h" style={{ whiteSpace: 'nowrap' }}>{d(n.due)}</td><td className="h" style={{ whiteSpace: 'nowrap' }}>{n.state !== 'open' ? '—' : n.expected ? d(n.expected) : 'نامشخص'}</td><td className="h" style={{ whiteSpace: 'nowrap' }}>{n.state !== 'open' ? '—' : n.late == null ? 'نامشخص' : n.late ? <b className="ex-bad">{fa(n.late)} روز</b> : 'پیش از شروع'}</td>
            {raise.can && <td style={{ whiteSpace: 'nowrap' }}>{n.state === 'open' && (['issue', 'risk'] as const).map((t) => { const s = raise.done.has(`${n.docId}:${t}`); return <button key={t} type="button" className="im-btn im-btn-sm" disabled={raise.busy} title={s ? 'قبلاً ثبت شده؛ دوباره زدن آن را به‌روز می‌کند' : undefined} onClick={() => void raise.go(v, n, t)}><AlertTriangle size={11} /> {t === 'issue' ? 'مسئله' : 'ریسک'}{s ? ' ✓' : ''}</button> })}</td>}</tr>) })}</tbody></table></div>
          : <p className="im-helper" style={{ margin: 0 }}>{v.needs.length ? `هر ${fa(v.needs.length)} مدرک این بسته آماده است.` : 'مدارک لازم این بسته را در «بسته‌های کاری» تعیین کنید.'}</p>}
      </div>}
    </div>
  )
}

/** a document that stops work, raised as an issue or a risk; the same document raised twice updates its record */
function useRaise(m: EpcModel, projectId: string, byId: Map<string, EngDocRow>) {
  const can = useExecutionStore((s) => s.can(projectId, 'raise')), raiseDoc = useEpcStore((s) => s.raiseDoc)
  const [done, setDone] = useState<Set<string>>(new Set()), [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => { void supabase.from('ex_links').select('source_id, target_type').eq('source_type', 'doc').eq('project_id', projectId).then(({ data }) => setDone(new Set(((data ?? []) as { source_id: string; target_type: string }[]).map((r) => `${r.source_id}:${r.target_type}`)))) }, [projectId])
  const go = async (v: PackView, n: PackNeed, target: 'issue' | 'risk') => {
    const x = byId.get(n.docId); if (!x) return
    setBusy(true); setError('')
    const slip = m.impacts.filter((i) => i.docId === n.docId).reduce<number | null>((a, i) => (i.projectSlipDays == null ? a : Math.max(a ?? 0, i.projectSlipDays)), null)
    const r = await raiseDoc({ projectId, docId: n.docId, target, title: `${target === 'issue' ? 'عدم آمادگی' : 'خطر تأخیر'} مدرک ${x.docNo} (${x.title}) برای «${v.pack.title}»`, severity: (n.late ?? 0) > 14 ? 'critical' : 'high', impactDays: slip ?? n.late,
      description: `شروع «${v.pack.title}» ${d(v.start)} است و مدرک باید تا ${d(n.due)} آماده باشد. مدرک نزد ${COURT_LABEL_FA[holderOf(x, n).side]} است.${n.expected ? ` تأیید پیش‌بینی‌شده: ${d(n.expected)}.` : ''} اثر بر شروع کار: ${n.late == null ? 'نامشخص' : `${fa(n.late)} روز`}.` })
    setBusy(false); if (r) setDone(new Set(done).add(`${n.docId}:${target}`)); else setError('ثبت نشد. دلیل در نوار بالای صفحه آمده است.')
  }
  return { can, done, busy, error, go }
}
