import { useEffect, useState } from 'react'
import { CalendarPlus, ExternalLink, Gavel, Link2, MessageSquareReply, Plus, RotateCcw, Unlink, UserRound } from 'lucide-react'
import { JalaliDateInput } from '../../../components/common/JalaliDateInput'
import { supabase } from '../../../lib/supabaseClient'
import { useDeepLinkStore } from '../../../store/useDeepLinkStore'
import { useModuleStore } from '../../../store/useModuleStore'
import { useAuthStore } from '../../../store/useAuthStore'
import { fa } from '../../execution/components/common'
import { jalaliText } from '../../execution/lib/periods'
import type { EngDocRow } from '../../execution/epcTypes'
import { Section } from '../../finance/components/fn'
import { Dlg, Dot, refuse } from './bits'
import { ORIGIN_FA, OUTCOME_FA, type FreezeData, type Outcome, type Point, type Review } from './freezeCore'
import { useFreezeStore } from './useFreezeStore'
import { T, W, WT } from '../words'

type P = { projectId: string; data: FreezeData; docs: EngDocRow[]; byId: Map<string, EngDocRow>; today: string }
interface Choices { minutes: { id: string; code: string; title: string; held_on: string; status: string }[]; people: { user_id: string; name: string; position: string }[] }
const MN: Record<string, string> = { draft: 'پیش‌نویس', chair_review: 'نزد رئیس جلسه', chair_returned: 'برگشت از رئیس جلسه', signing: 'در گردش امضا', final: 'نهایی' }
const openOffice = (id: string) => { useDeepLinkStore.getState().request({ module: 'office', recordId: id }); useModuleStore.getState().enterModule('office') }
const tehran = (iso: string) => new Date(iso).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' })
const dayOf = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Tehran' })

export function ReviewStage(p: P) {
  const { data, projectId } = p, [dlg, setDlg] = useState<'plan' | 'link' | 'point' | null>(null), [target, setTarget] = useState<string | null>(null), [ch, setCh] = useState<Choices | null>(null), [err, setErr] = useState('')
  const run = useFreezeStore((s) => s.run)
  useEffect(() => { if (!data.head) return; let live = true; void supabase.rpc(T('ex_bd_review_choices'), { p_project: projectId }).then(({ data: x }) => { if (live && x) setCh(x as Choices) }); return () => { live = false } }, [data.head, data.reviews, projectId])
  const drop = async (r: Review) => { if (!window.confirm(`پیوند «${r.title}» با تثبیت طراحی حذف شود؟ خود جلسه و صورت‌جلسه می‌ماند.`)) return; setErr(refuse(await run('ex_bd_review_link', { p_project: projectId, p_minutes: null, p_review: r.id })) ?? '') }
  return (
    <>
      <Section title="جلسات بازبینی طراحی" hint="جلسه، دعوت‌نامه، صورت‌جلسه و امضای آن در «دفاتر و صورت‌جلسات» انجام می‌شود و اینجا به فرآیند تثبیت پیوند می‌خورد." action={data.head && <span style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}><button type="button" className="im-btn im-btn-sm" disabled={!ch?.minutes.length} title={ch?.minutes.length ? undefined : 'صورت‌جلسهٔ پیوندنشده‌ای برای این پروژه نیست'} onClick={() => { setTarget(null); setDlg('link') }}><Link2 size={13} /> پیوند صورت‌جلسهٔ موجود</button><button type="button" className="im-btn im-btn-primary im-btn-sm" onClick={() => setDlg('plan')}><CalendarPlus size={13} /> برنامه‌ریزی جلسه</button></span>}>
        {err && <p className="ex-bad" role="alert">{err}</p>}
        {!data.reviews.length ? <p className="bd-wl-none">هنوز جلسه‌ای ثبت نشده است. پس از دریافت نظرها، جلسه را با بهره‌بردار و ذی‌نفعان برگزار کنید تا نظرهای اختلافی تعیین تکلیف شوند.</p>
          : <ul className="fz-meet">{data.reviews.map((r) => { const n = data.points.filter((x) => x.review_id === r.id).length; return (
            <li key={r.id}><time dateTime={r.held_on ?? r.starts_at ?? undefined}><b>{r.held_on ? jalaliText(r.held_on) : r.starts_at ? jalaliText(dayOf(r.starts_at)) : '—'}</b>{!r.held_on && r.starts_at && <small>ساعت {tehran(r.starts_at)}</small>}</time>
              <div><h3>{r.title}</h3><p>{r.minutes_id ? <>صورت‌جلسهٔ {r.code}: <Dot c={r.status === 'final' ? '#16a34a' : '#d97706'}>{MN[r.status ?? ''] ?? r.status}</Dot></> : 'صورت‌جلسه هنوز نوشته نشده است'}{r.location && ` · ${r.location}`}{n > 0 && ` · تصمیم ${fa(n)} نظر به این جلسه مستند است`}</p>
                {!!r.resolutions?.length && <details className="bd-more"><summary>{fa(r.resolutions.length)} مصوبه</summary><ul>{r.resolutions.map((x, i) => <li key={i}>{x.title}{x.owner && ` — ${x.owner}`}{x.due && `، ${jalaliText(x.due)}`}</li>)}</ul></details>}</div>
              <span>{(r.minutes_id ? r.can_see : r.meeting_id) && <button type="button" className="im-btn im-btn-sm" onClick={() => openOffice(r.minutes_id ?? r.meeting_id!)}><ExternalLink size={13} /> {r.minutes_id ? 'صورت‌جلسه' : 'جلسه'}</button>}{data.head && !r.minutes_id && !!ch?.minutes.length && <button type="button" className="im-btn im-btn-sm" onClick={() => { setTarget(r.id); setDlg('link') }}><Link2 size={13} /> صورت‌جلسه</button>}{data.head && !n && <button type="button" className="im-btn im-btn-sm" aria-label="حذف پیوند" title="حذف پیوند" onClick={() => void drop(r)}><Unlink size={13} /></button>}</span></li>) })}</ul>}
      </Section>
      <Points {...p} people={ch?.people ?? []} onNew={() => setDlg('point')} />
      {dlg === 'plan' && <PlanDialog {...p} people={ch?.people ?? []} onClose={() => setDlg(null)} />}
      {dlg === 'link' && ch && <LinkDialog projectId={projectId} list={ch.minutes} target={target} onClose={() => setDlg(null)} />}
      {dlg === 'point' && <PointDialog {...p} onClose={() => setDlg(null)} />}
    </>)
}

function PlanDialog({ projectId, data, byId, people, onClose }: P & { people: Choices['people']; onClose: () => void }) {
  const run = useFreezeStore((s) => s.run), me = useAuthStore((s) => s.profile?.id), open = data.points.filter((x) => x.status !== 'settled')
  const [f, setF] = useState({ title: W('جلسهٔ بازبینی طراحی پایه (Design Review)'), day: '', from: '09:00', to: '12:00', location: '', agenda: [W('مرور پاسخ بهره‌بردار به مدارک طراحی پایه'), ...open.slice(0, 40).map((x) => `نظر ${fa(x.no)}${x.doc_id ? ` (${byId.get(x.doc_id)?.docNo ?? ''})` : ''}: ${x.body.slice(0, 120)}`), 'جمع‌بندی تحفظات و آمادگی تثبیت طراحی'].join('\n') }), [who, setWho] = useState<Set<string>>(new Set()), [guests, setGuests] = useState<{ name: string; phone: string; org: string }[]>([])
  const at = (t: string) => `${f.day}T${t}:00+03:30`
  const send = async () => refuse(await run('ex_bd_review_plan', { p_project: projectId, p: { title: f.title, starts_at: at(f.from), ends_at: at(f.to), location: f.location, agenda: f.agenda, invitees: [...people.filter((x) => who.has(x.user_id)).map((x) => ({ user_id: x.user_id, name: x.name, position: x.position })), ...guests.filter((g) => g.name.trim())] } }))
  return (
    <Dlg wide title="برنامه‌ریزی جلسهٔ بازبینی طراحی" sub="جلسه در «جلسات من» ثبت می‌شود و دعوت‌نامه برای مدعوین ارسال می‌شود. نظرهای باز، دستور جلسه‌اند." onClose={onClose} onSubmit={send} action={<><CalendarPlus size={13} /> ثبت جلسه و ارسال دعوت‌نامه</>} disabled={!f.title.trim() || !f.day || f.to <= f.from || guests.some((g) => g.name.trim() && !g.phone.trim())}>
      <label className="ex-lab">عنوان<input dir="auto" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
      <div className="bd-row"><label className="ex-lab">تاریخ<JalaliDateInput value={f.day} onChange={(v) => setF({ ...f, day: v })} /></label><label className="ex-lab">از<input type="time" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></label><label className="ex-lab">تا<input type="time" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></label><label className="ex-lab" style={{ flex: '1 1 200px' }}>محل<input dir="auto" value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} /></label></div>
      <label className="ex-lab">دستور جلسه<textarea dir="auto" rows={5} className="fz-text" value={f.agenda} onChange={(e) => setF({ ...f, agenda: e.target.value })} /></label>
      <fieldset className="fz-people"><legend>مدعوین از تیم پروژه</legend>{people.filter((x) => x.user_id !== me).map((x) => <label key={x.user_id} className="bd-check"><input type="checkbox" checked={who.has(x.user_id)} onChange={() => setWho((s) => { const n = new Set(s); if (n.has(x.user_id)) n.delete(x.user_id); else n.add(x.user_id); return n })} /> {x.name}{x.position && <small> {x.position}</small>}</label>)}</fieldset>
      {guests.map((g, i) => <div key={i} className="bd-row">{(['name', 'org', 'phone'] as const).map((k) => <label key={k} className="ex-lab">{{ name: 'نام مهمان', org: 'سازمان', phone: 'تلفن همراه (بله)' }[k]}<input dir="auto" value={g[k]} onChange={(e) => setGuests(guests.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))} /></label>)}</div>)}
      <div className="bd-row"><button type="button" className="im-btn im-btn-sm" onClick={() => setGuests([...guests, { name: '', phone: '', org: '' }])}><Plus size={13} /> مهمان بیرون از سامانه</button></div>
    </Dlg>)
}
function LinkDialog({ projectId, list, target, onClose }: { projectId: string; list: Choices['minutes']; target: string | null; onClose: () => void }) {
  const run = useFreezeStore((s) => s.run), [id, setId] = useState(list[0]?.id ?? '')
  return <Dlg title="پیوند صورت‌جلسه" sub="فقط صورت‌جلسهٔ نهایی و امضاشده شرط جلسهٔ بازبینی را برقرار می‌کند." onClose={onClose} action={<><Link2 size={13} /> پیوند</>} disabled={!id} onSubmit={async () => refuse(await run('ex_bd_review_link', { p_project: projectId, p_minutes: id, p_review: target }))}>
    <label className="ex-lab">صورت‌جلسه<select value={id} onChange={(e) => setId(e.target.value)}>{list.map((m) => <option key={m.id} value={m.id}>{m.code} · {jalaliText(m.held_on)} · {m.title} ({MN[m.status] ?? m.status})</option>)}</select></label></Dlg>
}
function PointDialog({ projectId, data, docs, onClose }: P & { onClose: () => void }) {
  const run = useFreezeStore((s) => s.run), [f, setF] = useState({ doc: '', body: '', kind: 'comment', by: '', review: '' })
  return (
    <Dlg title="ثبت نظر ذی‌نفع یا جلسه" sub="نظر بهره‌بردار دربارهٔ مدارک ارسال‌شده در مرحلهٔ «نظر بهره‌بردار» ثبت می‌شود." onClose={onClose} action="ثبت نظر" disabled={f.body.trim().length < 3 || !f.by.trim()} onSubmit={async () => refuse(await run('ex_bd_point_save', { p_project: projectId, p: { doc_id: f.doc || null, body: f.body, kind: f.kind, by_name: f.by, review_id: f.review || null } }))}>
      <label className="ex-lab">متن نظر<textarea dir="auto" rows={3} autoFocus className="fz-text" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></label>
      <div className="bd-row"><label className="ex-lab" style={{ flex: '1 1 200px' }}>اعلام‌کننده<input dir="auto" value={f.by} placeholder="نام و سازمان" onChange={(e) => setF({ ...f, by: e.target.value })} /></label><label className="ex-lab">نوع<select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="comment">نظر</option><option value="reservation">تحفظ</option></select></label></div>
      <div className="bd-row"><label className="ex-lab" style={{ flex: '1 1 220px' }}>مدرک<select value={f.doc} onChange={(e) => setF({ ...f, doc: e.target.value })}><option value="">{W('کل طراحی پایه')}</option>{docs.map((d) => <option key={d.id} value={d.id}>{d.docNo} — {d.title}</option>)}</select></label>
        <label className="ex-lab" style={{ flex: '1 1 200px' }}>جلسه<select value={f.review} onChange={(e) => setF({ ...f, review: e.target.value })}><option value="">بیرون از جلسه</option>{data.reviews.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}</select></label></div>
    </Dlg>)
}

const ST = { open: ['باز', '#dc2626'], answered: ['پاسخ داده شده', '#0284c7'], settled: ['تعیین تکلیف شده', '#16a34a'] } as const
function Points({ data, byId, today, people, onNew }: P & { people: Choices['people']; onNew: () => void }) {
  const uid = useAuthStore((s) => s.profile?.id), live = data.points.some((x) => x.status !== 'settled'), [f, setF] = useState<'' | keyof typeof ST | 'reserved'>(live ? 'open' : ''), [act, setAct] = useState<{ p: Point; kind: 'owner' | 'answer' | 'settle' | 'reopen' } | null>(null)
  const n = (k: typeof f) => data.points.filter((x) => !k || (k === 'reserved' ? x.outcome === 'reserved' : x.status === k)).length, on = f && !n(f) ? '' : f, shown = data.points.filter((x) => !on || (on === 'reserved' ? x.outcome === 'reserved' : x.status === on))
  return (
    <Section title="نظرها و تحفظات" hint="هر نظر مسئول، پاسخ و تصمیم مستند دارد. تا وقتی نظری باز است، تثبیت انجام نمی‌شود." action={data.head && <button type="button" className="im-btn im-btn-sm" onClick={onNew}><Plus size={13} /> ثبت نظر ذی‌نفع یا جلسه</button>}>
      {!data.points.length ? <p className="bd-wl-none">نظری ثبت نشده است.</p> : <>
        <div className="mt-pills" role="group" aria-label="وضعیت نظر">{(['', 'open', 'answered', 'settled', 'reserved'] as const).map((k) => (!k || n(k) > 0) && <button key={k || 'all'} type="button" aria-pressed={on === k} className={`mt-pill${on === k ? ' on' : ''}`} onClick={() => setF(k)}>{k === '' ? 'همه' : k === 'reserved' ? 'تحفظات' : ST[k][0]}<em>{fa(n(k))}</em></button>)}</div>
        <ul className="fz-points">{shown.map((x) => { const d = x.doc_id ? byId.get(x.doc_id) : null; return (
          <li key={x.id} data-rec={x.id}>
            <div className="fz-pno"><b>{fa(x.no)}</b><Dot c={ST[x.status][1]}>{ST[x.status][0]}</Dot></div>
            <div className="fz-pb"><p className="fz-src">{d ? <bdi title={d.title}>{d.docNo} Rev {x.rev}</bdi> : W('کل طراحی پایه')} · {ORIGIN_FA[x.origin]}: {x.by_name}{x.kind === 'reservation' && <em>تحفظ</em>}</p>
              <p className="fz-q">{x.body}</p>
              {x.answer && <p><b>پاسخ {x.answer_name}:</b> {x.answer}</p>}
              {x.status === 'settled' && x.outcome && <p><b>{OUTCOME_FA[x.outcome]}.</b> {x.decision} <small>{x.decided_name}، {x.decided_at && jalaliText(x.decided_at.slice(0, 10))}{x.review_id && `، مستند به ${data.reviews.find((r) => r.id === x.review_id)?.code ?? 'جلسهٔ بازبینی'}`}</small></p>}
              {x.status !== 'settled' && x.owner_name && <p><small>مسئول: {x.owner_name}{x.due_on && <> تا <span className={x.due_on < today ? 'fz-late' : undefined}>{jalaliText(x.due_on)}</span></>}</small></p>}</div>
            <div className="fz-pa">{x.status !== 'settled' ? <>
              {(data.write || data.approve || x.owner_id === uid) && <button type="button" className="im-btn im-btn-sm" onClick={() => setAct({ p: x, kind: 'answer' })}><MessageSquareReply size={13} /> پاسخ</button>}
              {data.head && <button type="button" className="im-btn im-btn-sm" onClick={() => setAct({ p: x, kind: 'owner' })}><UserRound size={13} /> مسئول</button>}
              {data.head && <button type="button" className="im-btn im-btn-sm im-btn-primary" onClick={() => setAct({ p: x, kind: 'settle' })}><Gavel size={13} /> تصمیم</button>}</>
              : data.head && <button type="button" className="im-btn im-btn-sm" onClick={() => setAct({ p: x, kind: 'reopen' })}><RotateCcw size={13} /> بازگشایی</button>}</div></li>) })}</ul></>}
      {act && <PointAct {...act} data={data} doc={act.p.doc_id ? byId.get(act.p.doc_id) : undefined} people={people} onClose={() => setAct(null)} />}
    </Section>)
}
const HINT: Record<Outcome, string> = WT({ clarified: 'پاسخ مشاور کافی است و مدرک تغییر نمی‌کند.', apply: 'مدرک برای ویرایش تازه باز می‌شود و پیش از تثبیت باید دوباره تأیید شود.', reserved: 'متن تحفظ و این تصمیم در گواهی تثبیت چاپ می‌شود.', rejected: 'برای نظر بهره‌بردار باید به صورت‌جلسهٔ نهایی مستند باشد.' })
function PointAct({ p, kind, data, doc, people, onClose }: { p: Point; kind: 'owner' | 'answer' | 'settle' | 'reopen'; data: FreezeData; doc?: EngDocRow; people: Choices['people']; onClose: () => void }) {
  const run = useFreezeStore((s) => s.run), final = data.reviews.filter((r) => r.status === 'final'), [t, setT] = useState(''), [o, setO] = useState<Outcome | ''>(p.kind === 'reservation' ? 'reserved' : ''), [rv, setRv] = useState(p.review_id ?? ''), [who, setWho] = useState(p.owner_id ?? ''), [due, setDue] = useState(p.due_on ?? '')
  const T = { owner: 'مسئول رفع نظر', answer: 'پاسخ به نظر', settle: 'تصمیم دربارهٔ نظر', reopen: 'بازگشایی نظر' }[kind], must = o === 'rejected' && p.origin === 'operator'
  return (
    <Dlg title={`${T} ${fa(p.no)}`} sub={doc && <><bdi>{doc.docNo}</bdi> — {doc.title}</>} action={kind === 'settle' ? 'ثبت تصمیم' : 'ثبت'} onClose={onClose} disabled={kind === 'owner' ? !who : kind === 'settle' ? !o || t.trim().length < 10 || (must && !final.some((r) => r.id === rv)) : t.trim().length < 3} onSubmit={async () => refuse(await run('ex_bd_point_act', { p_id: p.id, p_act: kind, p: { text: t, outcome: o || null, review_id: rv || null, user_id: who || null, due_on: due || null } }))}>
      <p className="fz-q">{p.body}</p>{p.answer && kind === 'settle' && <p style={{ margin: 0 }}><b>پاسخ {p.answer_name}:</b> {p.answer}</p>}
      {kind === 'owner' && <div className="bd-row"><label className="ex-lab" style={{ flex: '1 1 220px' }}>مسئول<select value={who} onChange={(e) => setWho(e.target.value)}><option value="">انتخاب کنید</option>{people.map((x) => <option key={x.user_id} value={x.user_id}>{x.name}{x.position && ` — ${x.position}`}</option>)}</select></label><label className="ex-lab">مهلت<JalaliDateInput value={due} onChange={setDue} /></label></div>}
      {kind === 'settle' && <><div className="fz-opts" role="radiogroup" aria-label="نتیجه">{(Object.keys(OUTCOME_FA) as Outcome[]).filter((k) => k !== 'apply' || p.doc_id).map((k) => <label key={k} className={o === k ? 'on' : undefined}><input type="radio" name="outcome" checked={o === k} onChange={() => setO(k)} /><span><b>{OUTCOME_FA[k]}</b><small>{HINT[k]}</small></span></label>)}</div>
        <label className="ex-lab">مستند به جلسهٔ {must ? '(لازم)' : '(اختیاری)'}<select value={rv} onChange={(e) => setRv(e.target.value)}><option value="">بدون جلسه</option>{(must ? final : data.reviews).map((r) => <option key={r.id} value={r.id}>{r.code ? `${r.code} — ` : ''}{r.title}</option>)}</select></label>{must && !final.length && <p className="bd-note is-bad">هنوز صورت‌جلسهٔ نهایی بازبینی طراحی ثبت نشده است.</p>}</>}
      {kind !== 'owner' && <label className="ex-lab">{kind === 'settle' ? 'متن تصمیم (در گواهی می‌آید)' : kind === 'answer' ? 'پاسخ' : 'دلیل بازگشایی'}<textarea dir="auto" rows={3} className="fz-text" autoFocus value={t} onChange={(e) => setT(e.target.value)} /></label>}
    </Dlg>)
}
