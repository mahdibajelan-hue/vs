import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ArrowDown, ArrowUp, Check, ChevronLeft, CircleDashed, Fingerprint, Loader2, Lock, PenLine, Plus, ScanSearch, Send, ShieldCheck, Signature, Trash2, Undo2, X } from 'lucide-react'
import { LetterField } from '../../correspondence/components/LetterField'
import { JalaliDateInput } from '../../../components/common/JalaliDateInput'
import { SealedButton } from '../../../components/common/DocMark'
import { AUTH_FA, consent, shortHash, verifyUrl } from '../../../lib/esign'
import { tehranDateTime } from '../../../lib/today'
import { fa } from '../../execution/components/common'
import { jalaliText } from '../../execution/lib/periods'
import type { EngDocRow } from '../../execution/epcTypes'
import { Section } from '../../finance/components/fn'
import { Dlg, DocPick, Dot, refuse } from './bits'
import { answerOf, ANSWER_COLOR, ANSWER_FA, currentFreeze, FREEZE_COLOR, FREEZE_FA, GATE_FA, liveFreeze, OUTCOME_FA, type External, type Freeze, type FreezeData, type Gate, type GateKey, type StageNo } from './freezeCore'
import { useFreezeStore } from './useFreezeStore'
import { isDetail, T, W } from '../words'

type P = { projectId: string; data: FreezeData; docs: EngDocRow[]; byId: Map<string, EngDocRow>; today: string; go: (to: StageNo | string) => void }
export function CertStage(p: P) {
  const { data, docs, projectId, go } = p, now = currentFreeze(data.freezes), live = liveFreeze(data.freezes), rest = data.freezes.filter((f) => f !== now && f !== live), gates = useFreezeStore((s) => s.gates)
  const held = useMemo(() => new Set(now?.docs.map((d) => d.doc_id) ?? []), [now]), [sel, setSel] = useState<Set<string>>(() => new Set([...held, ...docs.filter((d) => now ? held.has(d.id) : true).map((d) => d.id)])), [g, setG] = useState<Gate[] | null>(null), [err, setErr] = useState(''), [dlg, setDlg] = useState(false), [pick, setPick] = useState(false)
  useEffect(() => { setSel((s) => new Set([...held, ...[...s].filter((i) => docs.some((d) => d.id === i))])) }, [held, docs])
  const ids = useMemo(() => [...sel].sort(), [sel])
  useEffect(() => { if (live) return; let on = true; void gates(projectId, ids).then((r) => { if (!on) return; if (typeof r === 'string') setErr(r); else { setG(r); setErr('') } }); return () => { on = false } }, [gates, projectId, ids, live, data])
  const moved = !now || docs.some((d) => sel.has(d.id) && now.docs.find((x) => x.doc_id === d.id)?.cycle_id !== [...d.cycles].reverse().find((c) => c.result === 'approved')?.id), hard = (g ?? []).filter((x) => x.hard && x.n > 0), soft = (g ?? []).filter((x) => !x.hard && x.n > 0)
  return (
    <>
      {live && <Certificate f={live} {...p} />}
      {now && <Certificate f={now} {...p} />}
      {!live && (now ? moved || data.changes.some((c) => c.released_at && !c.closed_by) : true) && <Section title={now ? `آمادگی گواهی بازنگری‌شده (Rev ${fa(now.no + 1)})` : 'آمادگی تثبیت'} hint={W`${fa(sel.size)} مدرک از ${fa(docs.length)} مدرک طراحی پایه`} action={<button type="button" className="im-btn im-btn-sm" aria-expanded={pick} onClick={() => setPick(!pick)}>{pick ? 'بستن فهرست' : 'انتخاب مدارک'}</button>}>
        {pick && <DocPick docs={docs} sel={sel} setSel={setSel} fixed={held} tag={(d) => { const a = answerOf(d.id, data.packs); return a ? <Dot c={ANSWER_COLOR[a.item.answer]}>{ANSWER_FA[a.item.answer]}</Dot> : d.status === 'approved' ? 'تأیید نهایی' : 'در گردش' }} />}
        {err ? <p className="ex-bad" role="alert">{err}</p> : !g ? <Loader2 size={16} className="animate-spin" aria-label="در حال بررسی شرط‌ها" /> : <>{g.some((x) => x.n > 0) && <ul className="fz-gates">{[...hard, ...soft].map((x) => <GateRow key={x.key} g={x} go={go} />)}</ul>}<ul className="fz-met">{g.filter((x) => !x.n).map((x) => <li key={x.key}><Check size={13} aria-hidden /> {GATE_FA[x.key].ok}</li>)}</ul></>}
        {data.head && g && <div className="bd-row"><button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={hard.length > 0 || !sel.size || !moved} onClick={() => setDlg(true)}><Lock size={13} /> آماده‌سازی گواهی تثبیت</button><span className="im-helper" style={{ margin: 0 }}>{!moved ? 'از گواهی جاری تا امروز مدرکی بازنگری نشده است.' : hard.length ? `${fa(hard.length)} شرط الزامی برقرار نیست.` : soft.length ? `${fa(soft.length)} شرط کامل نیست؛ با ذکر دلیل می‌توانید ادامه دهید و دلیل در گواهی چاپ می‌شود.` : 'همهٔ شرط‌ها برقرار است.'}</span></div>}
      </Section>}
      {rest.length > 0 && <Section title="گواهی‌های پیشین" hint="هیچ گواهی‌ای پاک یا بازنویسی نمی‌شود."><div className="fz-old">{rest.map((f) => <details key={f.id}><summary><ChevronLeft size={14} aria-hidden /><bdi dir="ltr">{f.code}</bdi><Dot c={FREEZE_COLOR[f.status]}>{FREEZE_FA[f.status]}</Dot><small>{f.frozen_on ? `تثبیت ${jalaliText(f.frozen_on)}` : f.reason}</small></summary><Certificate f={f} {...p} plain /></details>)}</div></Section>}
      {dlg && g && <OpenDialog {...p} ids={ids} gates={soft} prev={now ?? rest[0] ?? null} onClose={() => setDlg(false)} />}
    </>)
}
function GateRow({ g, go }: { g: Gate; go: P['go'] }) {
  const t = GATE_FA[g.key], nos = [...new Set(g.bad.map((b) => b.no))]
  return <li className={g.hard ? 'is-bad' : 'is-soft'}><i aria-hidden>{g.hard ? <X size={14} /> : <AlertTriangle size={13} />}</i>
    <div><b>{t.todo}</b> <small>{g.hard ? 'الزامی' : 'با ذکر دلیل قابل عبور'}{g.key !== 'meeting' && `، ${fa(g.n)} ${g.key === 'points' || g.key === 'applied' ? 'نظر' : 'مدرک'}`}</small>{g.key !== 'meeting' && <p>{nos.slice(0, 6).map((n) => <bdi key={n} dir="ltr">{n}</bdi>)}{nos.length > 6 && <span>و {fa(g.n - 6)} مورد دیگر</span>}</p>}</div>
    {t.tab && <button type="button" className="im-btn im-btn-sm" onClick={() => go(t.tab!)}>رسیدگی</button>}</li>
}

/** who signs, in this order; the head of the project last, on the strength of the others. The operator gives an opinion, not a signature */
const SIGNERS = () => (isDetail() ? [['contractor_pm', 'مدیر پروژهٔ پیمانکار EPC'], ['consultant_pm', 'مدیر پروژهٔ مشاور نظارت عالیه و کارگاهی'], ['engineering_head', 'رئیس مهندسی و طراحی طرح'], ['executive', 'مجری طرح']] : [['design_consultant_pm', 'مدیر پروژهٔ شرکت طراح'], ['engineering_head', 'رئیس مهندسی و طراحی'], ['executive', 'مجری طرح']]) as [string, string][]
function OpenDialog({ projectId, data, ids, gates, prev, onClose }: P & { ids: string[]; gates: Gate[]; prev: Freeze | null; onClose: () => void }) {
  const run = useFreezeStore((s) => s.run), people = (data.signers ?? []).filter((x) => x.key !== 'operator_rep'), isLead = (id: string) => people.some((x) => x.user_id === id && x.key === 'executive')
  const [sg, setSg] = useState<{ user_id: string; title: string }[]>(() => {
    const old = (prev?.people ?? []).filter((x) => people.some((y) => y.user_id === x.user_id)).map((x) => ({ user_id: x.user_id, title: x.title }))
    return old.length > 1 && isLead(old[old.length - 1].user_id) ? old : SIGNERS().map(([k, title]) => ({ user_id: people.find((x) => x.key === k)?.user_id ?? '', title }))
  })
  const [ext, setExt] = useState<External[]>([]), [w, setW] = useState<Partial<Record<GateKey, string>>>({}), [note, setNote] = useState('')
  const put = (i: number, x: Partial<{ user_id: string; title: string }>) => setSg(sg.map((s, j) => (j === i ? { ...s, ...x } : s))), move = (i: number, d: number) => { const a = [...sg]; [a[i], a[i + d]] = [a[i + d], a[i]]; setSg(a) }
  const early = sg.some((s, i) => i < sg.length - 1 && !!s.user_id && isLead(s.user_id))
  const bad = sg.length < 2 || early || sg.some((s) => !s.user_id || !s.title.trim()) || new Set(sg.map((s) => s.user_id)).size < sg.length || gates.some((x) => (w[x.key] ?? '').trim().length < 10) || ext.some((e) => !e.name.trim() || !e.letter_no.trim() || !e.letter_date)
  return (
    <Dlg wide title={W('آماده‌سازی گواهی تثبیت طراحی پایه')} sub={`${fa(ids.length)} مدرک با آخرین ویرایش تأییدشده`} action={<><Fingerprint size={13} /> آماده‌سازی و گرفتن اثر انگشت فایل‌ها</>} note="پس از این مرحله، پیش‌نویس گواهی را می‌بینید و برای امضا می‌فرستید." disabled={bad} onClose={onClose}
      onSubmit={async () => { const r = await run('ex_bd_freeze_open', { p_project: projectId, p: { docs: ids, note, signers: sg, external: ext, waived: w } }); if ('error' in r) return r.error; const f = useFreezeStore.getState().data?.freezes.find((x) => x.id === r.data); if (f) void useFreezeStore.getState().fingerprint(f, () => undefined); return null }}>
      <fieldset className="fz-sg"><legend>امضاکنندگان، به ترتیب نوبت</legend><p className={early ? 'ex-bad' : 'im-helper'} style={{ margin: 0 }}>مجری طرح آخرین امضاکننده است و امضای او در گواهی، بالاتر از دیگران می‌نشیند.{sg.some((s) => !s.user_id) && ' برای سمتی که شخص آن در تیم پروژه ثبت نشده، شخص را انتخاب یا ردیف را حذف کنید.'}</p>{sg.map((s, i) => { const c = people.find((x) => x.user_id === s.user_id); return <div key={i} className="bd-row"><b>{fa(i + 1)}</b><label className="ex-lab" style={{ flex: '1 1 190px' }}>شخص<select value={s.user_id} onChange={(e) => { const p = people.find((x) => x.user_id === e.target.value); put(i, { user_id: e.target.value, title: s.title.trim() ? s.title : p?.title ?? '' }) }}><option value="">انتخاب کنید</option>{people.map((x) => <option key={x.user_id} value={x.user_id}>{x.name}{x.title && ` — ${x.title}`}</option>)}</select></label><label className="ex-lab" style={{ flex: '1 1 190px' }}>سمت در گواهی<input dir="auto" value={s.title} onChange={(e) => put(i, { title: e.target.value })} /></label>
        <span style={{ display: 'flex', gap: 4 }}><button type="button" className="im-btn im-btn-sm" aria-label="یک نوبت جلوتر" disabled={!i} onClick={() => move(i, -1)}><ArrowUp size={13} /></button><button type="button" className="im-btn im-btn-sm" aria-label="یک نوبت عقب‌تر" disabled={i === sg.length - 1} onClick={() => move(i, 1)}><ArrowDown size={13} /></button><button type="button" className="im-btn im-btn-sm" aria-label="حذف نوبت" onClick={() => setSg(sg.filter((_, j) => j !== i))}><Trash2 size={13} /></button></span>{c && c.level < 2 && <small className="ex-bad">احراز هویت این شخص کامل نیست و تا سطح ۲ نمی‌تواند امضا کند.</small>}</div> })}
        <button type="button" className="im-btn im-btn-sm" disabled={sg.length >= 8} onClick={() => setSg([...sg, { user_id: '', title: '' }])}><Plus size={13} /> امضاکنندهٔ دیگر</button></fieldset>
      <fieldset className="fz-sg"><legend>تأیید مکتوب ذی‌نفعان بدون حساب کاربری</legend>{ext.map((e, i) => <div key={i} className="bd-row">{(['name', 'org', 'letter_no'] as const).map((k) => <label key={k} className="ex-lab" style={{ flex: '1 1 130px' }}>{{ name: 'نام و سمت', org: 'سازمان', letter_no: 'شمارهٔ نامه' }[k]}{k === 'letter_no' ? <LetterField projectId={projectId} dir="in" value={e.letter_no} onChange={(no, date) => setExt((all) => all.map((x, j) => (j === i ? { ...x, letter_no: no, letter_date: date ?? x.letter_date } : x)))} /> : <input dir="auto" value={e[k]} onChange={(v) => setExt(ext.map((x, j) => (j === i ? { ...x, [k]: v.target.value } : x)))} />}</label>)}<label className="ex-lab">تاریخ نامه<JalaliDateInput value={e.letter_date} onChange={(v) => setExt(ext.map((x, j) => (j === i ? { ...x, letter_date: v } : x)))} /></label><button type="button" className="im-btn im-btn-sm" aria-label="حذف" onClick={() => setExt(ext.filter((_, j) => j !== i))}><Trash2 size={13} /></button></div>)}
        <button type="button" className="im-btn im-btn-sm" onClick={() => setExt([...ext, { name: '', org: '', letter_no: '', letter_date: '' }])}><Plus size={13} /> تأیید مکتوب</button></fieldset>
      {gates.length > 0 && <fieldset className="fz-sg"><legend>شرط‌هایی که کامل نیستند؛ دلیل پذیرش در گواهی چاپ می‌شود</legend>{gates.map((x) => <label key={x.key} className="ex-lab">{GATE_FA[x.key].todo}{x.key !== 'meeting' && ` (${fa(x.n)} مدرک)`}<input dir="auto" value={w[x.key] ?? ''} placeholder="دلیل، دست‌کم ۱۰ نویسه" onChange={(e) => setW({ ...w, [x.key]: e.target.value })} /></label>)}</fieldset>}
      <label className="ex-lab">توضیح گواهی (اختیاری)<textarea dir="auto" rows={2} className="fz-text" value={note} onChange={(e) => setNote(e.target.value)} /></label>
    </Dlg>)
}

const CHG = { new: 'تازه', same: 'بدون تغییر', revised: 'بازنگری‌شده' } as const
function Certificate({ f, data, plain }: P & { f: Freeze; plain?: boolean }) {
  const st = useFreezeStore(), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null), [busy, setBusy] = useState(''), [agree, setAgree] = useState(false), [note, setNote] = useState(''), [back, setBack] = useState(false), [all, setAll] = useState(false)
  const missing = f.docs.reduce((n, d) => n + Number(d.has_file && !d.file_sha256) + Number(d.has_afd && !d.afd_sha256), 0), mine = f.my_turn || f.proxy, turn = f.people.find((x) => x.state === 'pending'), pts = data.points.filter((x) => x.outcome === 'reserved' && (!x.doc_id || f.docs.some((d) => d.doc_id === x.doc_id))), revised = f.docs.filter((d) => d.change === 'revised' || (f.prev_id && d.change === 'new'))
  const act = async (k: string, go: () => Promise<string | null>, done: string) => { setBusy(k); setMsg(null); const e = await go(); setBusy(''); setMsg(e ? { ok: false, text: e } : done ? { ok: true, text: done } : null) }
  const sign = () => act('sign', async () => { if (f.my_turn && f.version_id) try { await consent(f.version_id) } catch (e) { return (e as Error).message } const r = await st.run('ex_bd_freeze_sign', { p_id: f.id, p_note: note }); if ('error' in r) return r.error; setNote(''); setAgree(false); return null }, 'امضای شما ثبت شد.')
  const verify = () => act('verify', async () => { const r = await st.verify(f, () => undefined); if ('error' in r) return r.error; return r.bad.length ? `فایل ${r.bad.map((b) => `${b.no}${b.kind === 'afd' ? W(' (AFD)') : ''}: ${b.why === 'missing' ? 'پیدا نشد' : 'تغییر کرده است'}`).join('، ')}` : r.total ? null : 'فایل‌های این گواهی در انبارهٔ سرور نیستند (فایل نمونهٔ پروژهٔ آزمایشی).' }, 'همهٔ فایل‌ها با اثر انگشت ثبت‌شده در گواهی یکی هستند.')
  return (
    <section className={`fz-cert is-${f.status}${plain ? ' is-plain' : ' im-card'}`} aria-label={f.code}>
      <header><span className="fz-seal" aria-hidden>{f.status === 'frozen' ? <Lock size={20} /> : f.status === 'signing' ? <Signature size={20} /> : <Fingerprint size={20} />}</span>
        <div><h3>{W('گواهی تأیید و تثبیت طراحی پایه')}</h3><p><bdi dir="ltr">{f.code}</bdi> · <bdi dir="ltr">Rev {fa(f.no)}</bdi> · {fa(f.docs.length)} مدرک · <Dot c={FREEZE_COLOR[f.status]}>{FREEZE_FA[f.status]}</Dot>{f.frozen_on && ` · تاریخ تثبیت ${jalaliText(f.frozen_on)}`}</p></div>
        <span className="fz-acts">{(f.status === 'frozen' || f.status === 'superseded') && <><SealedButton table={T('ex_bd_freezes')} id={f.id} when={f.status} className="im-btn im-btn-sm im-btn-primary" />{f.esg && f.check && <a className="im-btn im-btn-sm" href={verifyUrl(f.esg, { version: f.version ?? 1, check: f.check })} target="_blank" rel="noreferrer"><ShieldCheck size={13} /> راستی‌آزمایی</a>}<button type="button" className="im-btn im-btn-sm" disabled={!!busy} onClick={() => void verify()}>{busy === 'verify' ? <Loader2 size={13} className="animate-spin" /> : <ScanSearch size={13} />} بررسی فایل‌ها</button></>}</span></header>
      {f.status === 'rejected' && <p className="bd-note is-bad">برگشت‌خورده: {f.reason}</p>}
      {f.checked_at && <p className={f.checked_bad?.length ? 'bd-note is-bad' : 'im-helper'} style={{ margin: 0 }}>آخرین بررسی فایل‌ها {tehranDateTime(f.checked_at)}: {f.checked_bad?.length ? `${fa(f.checked_bad.length)} فایل با گواهی یکی نیست` : 'بدون مغایرت'}</p>}
      <ol className="bd-signs">{f.people.map((x, i) => { const now = f.status === 'signing' && x === turn; return <li key={x.user_id} className={x.state === 'signed' ? 'is-ok' : x.state === 'rejected' ? 'is-bad' : now ? 'is-now' : undefined} aria-current={now ? 'step' : undefined}><i aria-hidden>{x.state === 'signed' ? <Check size={15} /> : now ? <PenLine size={14} /> : <CircleDashed size={14} />}</i><span><small>{x.title}</small><b>{x.name}</b><small>{x.at ? `امضا در ${tehranDateTime(x.at)}${x.auth ? ` با ${AUTH_FA[x.auth] ?? x.auth}` : ''}` : now ? 'در انتظار امضا' : f.status === 'signing' || f.status === 'preparing' ? `نوبت ${fa(i + 1)}` : 'امضا نشده'}</small>{x.note && <small>«{x.note}»</small>}{x.level < 2 && (f.status === 'signing' || f.status === 'preparing') && x.state === 'pending' && <small className="ex-bad">احراز هویت سطح ۲ کامل نیست</small>}</span></li> })}</ol>
      <dl className="fz-facts">
        {f.sha256 && <><dt>اثر انگشت محتوا</dt><dd><bdi title={f.sha256}>{shortHash(f.sha256)}</bdi></dd></>}
        {f.note && <><dt>توضیح</dt><dd>{f.note}</dd></>}
        {pts.length > 0 && <><dt>تحفظات</dt><dd><ul>{pts.map((x) => <li key={x.id}>{x.by_name}: {x.body} <small>({OUTCOME_FA.reserved}: {x.decision})</small></li>)}</ul></dd></>}
        {Object.entries(f.waived).map(([k, v]) => <FactRow key={k} k={GATE_FA[k as GateKey]?.todo ?? k} v={v} />)}
        {f.external.map((e, i) => <FactRow key={i} k="تأیید مکتوب" v={`${[e.name, e.org].filter(Boolean).join('، ')}، نامهٔ ${e.letter_no} مورخ ${jalaliText(e.letter_date)}`} />)}
        {f.prev_id && <><dt>تغییرات</dt><dd>{revised.length ? <ul>{revised.map((d) => <li key={d.doc_id}><bdi dir="ltr">{d.doc_no}</bdi>: {d.prev_rev ? `${d.prev_rev} ← ` : ''}{d.rev}{d.cr && <> با <bdi>{d.cr}</bdi></>}{d.change_note && `، ${d.change_note}`}</li>)}</ul> : 'بدون تغییر'}</dd></>}
      </dl>
      <details className="bd-more" open={all || (mine && f.status === 'signing')} onToggle={(e) => setAll((e.target as HTMLDetailsElement).open)}><summary>{fa(f.docs.length)} مدرک و ویرایش {f.status === 'preparing' ? 'در پیش‌نویس' : 'تثبیت‌شده'}</summary><div className="bd-wl"><div className="bd-wl-wrap"><table className="bd-wl-t"><thead><tr><th>شماره</th><th className="w">عنوان</th><th>Rev</th><th className="h">تأیید نهایی</th>{f.prev_id && <th>نسبت به قبل</th>}<th className="h">SHA-256 فایل</th><th className="h">{W('SHA-256 نسخهٔ AFD')}</th></tr></thead>
        <tbody>{f.docs.map((d) => <tr key={d.doc_id}><td className="code" dir="ltr">{d.doc_no}</td><td className="w" title={d.title}>{d.title}</td><td>{d.rev}</td><td className="h">{d.approved_on ? jalaliText(d.approved_on) : '—'}</td>{f.prev_id && <td>{CHG[d.change]}</td>}<td className="h code" title={d.file_sha256 ?? undefined}>{d.has_file ? d.file_sha256 ? shortHash(d.file_sha256) : '…' : 'بدون فایل'}</td><td className="h code" title={d.afd_sha256 ?? undefined}>{d.has_afd ? d.afd_sha256 ? shortHash(d.afd_sha256) : '…' : '—'}</td></tr>)}</tbody></table></div></div></details>
      {f.status === 'preparing' && data.head && <div className="bd-signbox"><p className="im-helper" style={{ margin: 0 }}>{missing ? `اثر انگشت ${fa(missing)} فایل هنوز گرفته نشده است.` : 'اثر انگشت همهٔ فایل‌ها گرفته شد. پس از ارسال، محتوای گواهی و مدارک آن ثابت می‌ماند.'}</p><div className="bd-row">
        {missing > 0 && <button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={!!busy} onClick={() => void act('hash', () => st.fingerprint(f, () => undefined), '')}>{busy === 'hash' ? <Loader2 size={13} className="animate-spin" /> : <Fingerprint size={13} />} گرفتن اثر انگشت فایل‌ها</button>}
        <button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={!!busy || missing > 0} onClick={() => void act('send', async () => refuse(await st.run('ex_bd_freeze_send', { p_id: f.id })), 'گواهی برای امضا ارسال شد.')}>{busy === 'send' ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />} ارسال برای امضا</button>
        <button type="button" className="im-btn im-btn-sm" disabled={!!busy} onClick={() => { if (window.confirm('پیش‌نویس گواهی حذف شود؟')) void act('del', async () => refuse(await st.run('ex_bd_freeze_act', { p_id: f.id, p_act: 'delete' })), '') }}><Trash2 size={13} /> حذف پیش‌نویس</button></div></div>}
      {f.status === 'signing' && (mine || data.head) && <div className="bd-signbox">
        {mine && <>{f.proxy && <p className="bd-note" role="note">این نوبت با {turn?.name} است. اگر امضا کنید، «امضا به نیابت از {turn?.name}» با نام خود شما ثبت و روی گواهی چاپ می‌شود.</p>}
          <label className="bd-check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> فهرست مدارک، ویرایش‌ها، تحفظات و توضیح‌های این گواهی را دیده‌ام و با آگاهی آن را امضا می‌کنم.</label>
          <label className="ex-lab">یادداشت (اختیاری)<input dir="auto" value={note} onChange={(e) => setNote(e.target.value)} /></label></>}
        <div className="bd-row">{mine && <button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={!agree || !!busy} onClick={() => void sign()}>{busy === 'sign' ? <Loader2 size={13} className="animate-spin" /> : <Signature size={14} />} {f.proxy ? 'امضا به نیابت' : 'امضا با کد یک‌بارمصرف'}</button>}<button type="button" className="im-btn im-btn-sm im-btn-danger" disabled={!!busy} onClick={() => setBack(true)}><Undo2 size={13} /> برگشت برای اصلاح</button></div></div>}
      {msg && <p className={msg.ok ? 'im-helper' : 'ex-bad'} role="status" style={{ margin: 0 }}>{msg.text}</p>}
      {back && <ReturnDialog f={f} onClose={() => setBack(false)} />}
    </section>)
}
const FactRow = ({ k, v }: { k: string; v: string }) => <><dt>{k}</dt><dd>{v}</dd></>
function ReturnDialog({ f, onClose }: { f: Freeze; onClose: () => void }) {
  const run = useFreezeStore((s) => s.run), [t, setT] = useState('')
  return <Dlg title="برگشت گواهی برای اصلاح" sub="امضاهای ثبت‌شده در سوابق می‌ماند و گواهی تازه از نو امضا می‌شود." danger action="برگشت" disabled={t.trim().length < 5} onClose={onClose} onSubmit={async () => refuse(await run('ex_bd_freeze_act', { p_id: f.id, p_act: 'return', p_reason: t }))}><label className="ex-lab">دلیل<textarea dir="auto" rows={3} autoFocus className="fz-text" value={t} onChange={(e) => setT(e.target.value)} /></label></Dlg>
}
