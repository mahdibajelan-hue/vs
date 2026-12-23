import { useEffect, useMemo, useState } from 'react'
import { ExternalLink, GitPullRequestArrow, LockOpen, Unlink } from 'lucide-react'
import { useDeepLinkStore } from '../../../store/useDeepLinkStore'
import { useModuleStore } from '../../../store/useModuleStore'
import { fa } from '../../execution/components/common'
import { jalaliText } from '../../execution/lib/periods'
import type { EngDocRow } from '../../execution/epcTypes'
import { NumInput, Section } from '../../finance/components/fn'
import { Dlg, DocPick, Dot, refuse } from './bits'
import { changeStage, CHANGE_FA, CR_FA, currentFreeze, liveFreeze, type Change, type FreezeData, type ImpactRow } from './freezeCore'
import { useFreezeStore } from './useFreezeStore'
import { W } from '../words'

type P = { projectId: string; data: FreezeData; docs: EngDocRow[]; byId: Map<string, EngDocRow> }
const toChange = (id: string) => { useDeepLinkStore.getState().request({ module: 'change', recordId: id }); useModuleStore.getState().enterModule('change') }
const COLOR = { dead: '#94a3b8', deciding: '#0284c7', approved: '#d97706', revising: '#7c3aed', done: '#16a34a' } as const
export function ChangesStage(p: P) {
  const { data } = p, now = currentFreeze(data.freezes), [make, setMake] = useState(false), signing = liveFreeze(data.freezes)?.status === 'signing', can = (data.write || data.approve) && now && !signing
  return (
    <Section title="تغییرات پس از تثبیت" hint="مدرک تثبیت‌شده فقط با درخواست تغییرِ مصوب بازنگری می‌شود. ارزیابی هزینه و زمان و تصویب در «مدیریت تغییر» انجام می‌شود و در پایان گواهی بازنگری‌شده صادر می‌شود." action={can && <button type="button" className="im-btn im-btn-primary im-btn-sm" onClick={() => setMake(true)}><GitPullRequestArrow size={13} /> درخواست تغییر</button>}>
      {!now ? <p className="bd-wl-none">پس از صدور نخستین گواهی تثبیت، تغییر مدارک از این مسیر دنبال می‌شود.</p> : !data.changes.length ? <p className="bd-wl-none">از زمان تثبیت، تغییری درخواست نشده است.</p> : <div className="fz-chs">{data.changes.map((c) => <Row key={c.cr_id} c={c} {...p} />)}</div>}
      {make && <NewChange {...p} onClose={() => setMake(false)} />}
    </Section>)
}
const STEPS = ['deciding', 'approved', 'revising', 'done'] as const
function Row({ c, data, byId }: P & { c: Change }) {
  const run = useFreezeStore((s) => s.run), st = changeStage(c), [ask, setAsk] = useState<'open' | 'unlink' | null>(null), done = c.closed_by ? data.freezes.find((f) => f.id === c.closed_by) : null, i = STEPS.indexOf(st as 'done')
  return (
    <article className="fz-ch"><header><div><h3><bdi>{c.number}</bdi> {c.title}</h3><p>{c.reason}</p></div><Dot c={COLOR[st]}>{done ? `گواهی ${done.code}` : st === 'deciding' ? `${CHANGE_FA[st]}: ${CR_FA[c.status] ?? c.status}` : CHANGE_FA[st]}</Dot></header>
      {st !== 'dead' && <ol className="fz-mini" aria-label="مرحله">{['بررسی و تصویب', 'بازگشایی مدارک', 'بازنگری و تأیید', 'گواهی تازه'].map((t, n) => <li key={t} className={n < i || st === 'done' ? 'is-done' : n === i ? 'is-now' : undefined}>{t}</li>)}</ol>}
      <p className="fz-src">تغییر در: {c.docs.map((d) => byId.get(d)?.docNo).filter(Boolean).map((n) => <bdi key={n} dir="ltr">{n}</bdi>)} · هزینه {fa(Math.round(c.approved_cost ?? c.proposed_cost))} ریال، زمان {fa(c.approved_days ?? c.proposed_days)} روز {c.approved_at ? '(مصوب)' : '(پیشنهادی)'}{c.released_at && ` · بازگشایی ${jalaliText(c.released_at.slice(0, 10))}، ${c.released_name}`}</p>
      <details className="bd-more"><summary>{fa(Math.max(0, c.impact.length - c.docs.length))} مدرک وابسته در دامنهٔ اثر</summary><Impact rows={c.impact} /></details>
      <div className="bd-row"><button type="button" className="im-btn im-btn-sm" onClick={() => toChange(c.cr_id)}><ExternalLink size={13} /> باز کردن در مدیریت تغییر</button>
        {data.head && st === 'approved' && <button type="button" className="im-btn im-btn-primary im-btn-sm" onClick={() => setAsk('open')}><LockOpen size={13} /> بازگشایی مدارک برای بازنگری</button>}
        {data.head && !c.released_at && (st === 'dead' || c.status === 'draft') && <button type="button" className="im-btn im-btn-sm" onClick={() => setAsk('unlink')}><Unlink size={13} /> حذف پیوند</button>}</div>
      {ask && <Dlg title={ask === 'open' ? 'بازگشایی مدارک تثبیت‌شده' : 'حذف پیوند درخواست تغییر'} danger={ask === 'unlink'} action={ask === 'open' ? 'بازگشایی' : 'حذف پیوند'} onClose={() => setAsk(null)} onSubmit={async () => refuse(await run(ask === 'open' ? 'ex_bd_change_release' : 'ex_bd_change_unlink', { p_cr: c.cr_id }))}>
        <p style={{ margin: 0, lineHeight: 2 }}>{ask === 'open' ? `${fa(c.docs.length)} مدرک برای تهیهٔ ویرایش تازه باز می‌شود. گواهی جاری تا صدور گواهی بازنگری‌شده معتبر می‌ماند و پس از تأیید ویرایش تازه، اثر آن بر مدارک وابسته در «اعتبار فنی» ارزیابی می‌شود.` : 'خود درخواست در «مدیریت تغییر» می‌ماند و فقط پیوند آن با مدارک تثبیت‌شده حذف می‌شود.'}</p></Dlg>}
    </article>)
}
export function Impact({ rows }: { rows: ImpactRow[] }) {
  return <div className="bd-wl"><div className="bd-wl-wrap"><table className="bd-wl-t"><thead><tr><th>مدرک</th><th className="w">عنوان</th><th>Rev</th><th>وابستگی</th><th className="h">دور بررسی</th><th className="h">پیشرفت کسب‌شده</th><th>{W('AFD')}</th></tr></thead><tbody>{rows.map((r) => <tr key={r.id}><td className="code" dir="ltr">{r.no}</td><td className="w" title={r.title}>{r.critical && <b className="crit" title="بحرانی">●</b>}{r.title}</td><td>{r.rev ?? '—'}</td><td>{r.depth === 0 ? <b>تغییر می‌کند</b> : <>سطح {fa(r.depth)} <small dir="ltr">{r.via}</small></>}</td><td className="h">{fa(r.rounds)}</td><td className="h">{fa(Math.round(r.earned))}٪</td><td>{r.afd ? 'صادر شده' : '—'}</td></tr>)}</tbody></table></div></div>
}
function NewChange({ projectId, data, docs, onClose }: P & { onClose: () => void }) {
  const { run, impact } = useFreezeStore(), now = currentFreeze(data.freezes)!, busy = useMemo(() => new Set(data.changes.filter((c) => !['done', 'dead'].includes(changeStage(c))).flatMap((c) => c.docs)), [data.changes]), list = docs.filter((d) => now.docs.some((x) => x.doc_id === d.id) && !busy.has(d.id))
  const [sel, setSel] = useState<Set<string>>(new Set()), [im, setIm] = useState<ImpactRow[]>([]), [f, setF] = useState({ title: '', description: '', reason: '', cost: 0, days: 0 }), [err, setErr] = useState('')
  useEffect(() => { let on = true; if (!sel.size) { setIm([]); return } void impact(projectId, [...sel]).then((r) => { if (!on) return; if (typeof r === 'string') setErr(r); else { setIm(r); setErr('') } }); return () => { on = false } }, [sel, impact, projectId])
  const dep = im.filter((x) => x.depth > 0), none = im.filter((x) => x.depth === 0 && !dep.length).length > 0
  return (
    <Dlg wide title="درخواست تغییر در طراحی تثبیت‌شده" sub={`${now.code} · پیش‌نویس در «مدیریت تغییر» ساخته می‌شود و همان‌جا ارزیابی و تصویب می‌شود.`} onClose={onClose} action={<><GitPullRequestArrow size={13} /> ساخت درخواست تغییر</>} disabled={!sel.size || f.title.trim().length < 3 || f.description.trim().length < 10 || f.reason.trim().length < 10} onSubmit={async () => { const r = await run('ex_bd_change_open', { p_project: projectId, p: { docs: [...sel], ...f } }); if ('error' in r) return r.error; toChange(r.data as string); return null }}>
      <DocPick docs={list} sel={sel} setSel={setSel} />
      {err && <p className="ex-bad" role="alert" style={{ margin: 0 }}>{err}</p>}
      {sel.size > 0 && <section className="fz-im"><h3>اثر تغییر: {dep.length ? W`${fa(dep.length)} مدرک وابسته، ${fa(dep.filter((x) => x.afd).length)} مدرک با نسخهٔ AFD صادرشده` : 'مدرک وابسته‌ای ثبت نشده است'}</h3>{none ? <p className="bd-note">اگر مراجع مدارک در «اعتبار فنی» کامل ثبت نشده باشد، این فهرست ناقص است.</p> : <Impact rows={im} />}</section>}
      <label className="ex-lab">عنوان<input dir="auto" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
      <label className="ex-lab">شرح تغییر<textarea dir="auto" rows={3} className="fz-text" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
      <label className="ex-lab">دلیل و ضرورت<textarea dir="auto" rows={2} className="fz-text" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></label>
      <div className="bd-row"><label className="ex-lab">برآورد اثر هزینه (ریال)<NumInput label="برآورد اثر هزینه" value={f.cost} onCommit={(v) => setF({ ...f, cost: v })} /></label><label className="ex-lab">برآورد اثر زمان (روز)<NumInput label="برآورد اثر زمان" value={f.days} onCommit={(v) => setF({ ...f, days: Math.round(v) })} /></label></div>
    </Dlg>)
}
