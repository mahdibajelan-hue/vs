import { useCallback, useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Check, CircleDashed, ExternalLink, Loader2, PenLine, Plus, Save, ShieldCheck, Signature, Smartphone, Trash2, Undo2, X } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { AUTH_FA, explainEsign, shortHash, verifyUrl } from '../../lib/esign'
import { LEVELS, setFinancial } from '../../lib/identityLevel'
import { tehranDateTime } from '../../lib/today'
import { fa } from '../execution/components/common'
import { useBdStore } from './useBdStore'
import type { BdStatement } from './bdCore'
import { flowProblems, type SignFlow, type SignStep } from './signCore'
import './basicdesign.css'

/** the turns of a statement under signature: who has signed, whose turn it is, and the signature itself for that person */
export function SignPanel({ s, onReturn, busy }: { s: BdStatement; onReturn: () => void; busy: boolean }) {
  const bd = useBdStore()
  const g = bd.signs.find((x) => x.statementId === s.id)
  const [agree, setAgree] = useState(false)
  const [note, setNote] = useState('')
  const [sending, setSending] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  if (!g) return s.status === 'submitted' ? <p className="bd-note">این صورت‌وضعیت پیش از فعال شدن گردش امضا ارسال شده است. ارسال را پس بگیرید و دوباره بفرستید تا برای امضا باز شود.</p>
    : s.status === 'approved' ? <p className="im-helper" style={{ margin: 0 }}>این صورت‌وضعیت پیش از فعال شدن گردش امضای الکترونیک تأیید شده است و امضای الکترونیک ندارد.</p> : null
  const now = g.signers.find((x) => x.state === 'pending')
  const sign = async () => {
    setSending(true); setMsg(null)
    const r = await bd.sign(s.id, g.versionId!, note)
    setSending(false)
    if ('error' in r) setMsg({ ok: false, text: r.error })
    else { setAgree(false); setNote(''); setMsg({ ok: true, text: r.result === 'approved' ? 'آخرین امضا ثبت و صورت‌وضعیت تأیید شد.' : 'امضای شما ثبت شد و نوبت به نفر بعد رسید.' }) }
  }
  return (
    <section className="im-card bd-form" aria-label="امضاهای صورت‌وضعیت">
      <div className="bd-head"><div><h2>امضاها</h2><p>کد سند <bdi>{g.code}</bdi> · اثر انگشت محتوا (SHA-256) <bdi title={g.sha256}>{shortHash(g.sha256)}</bdi></p></div>
        <a className="im-btn im-btn-sm" href={verifyUrl(g.code)} target="_blank" rel="noreferrer"><ShieldCheck size={13} /> بررسی اصالت <ExternalLink size={11} /></a></div>
      <ol className="bd-signs">{g.signers.map((x) => {
        const mine = s.status === 'submitted' && x === now
        return <li key={x.seq} className={x.state === 'signed' ? 'is-ok' : x.state === 'rejected' ? 'is-bad' : mine ? 'is-now' : undefined} aria-current={mine ? 'step' : undefined}>
          <i aria-hidden>{x.state === 'signed' ? <Check size={15} /> : x.state === 'rejected' ? <X size={15} /> : mine ? <PenLine size={14} /> : <CircleDashed size={14} />}</i>
          <span><small>{x.title}</small><b>{x.name || '—'}</b>
            <small>{x.at ? `${x.state === 'signed' ? 'امضا' : 'برگشت'} در ${tehranDateTime(x.at)}${x.auth ? ` با ${AUTH_FA[x.auth] ?? x.auth}` : ''}` : mine ? 'در انتظار امضا' : s.status === 'submitted' ? 'پس از نوبت قبل' : 'امضا نشده'}</small>
            {x.note && <small>«{x.note}»</small>}</span></li>
      })}</ol>
      {g.myTurn && g.versionId && <div className="bd-signbox">
        <label className="ex-lab">یادداشت (اختیاری)<input value={note} dir="auto" onChange={(e) => setNote(e.target.value)} /></label>
        <label className="bd-check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> صورت‌وضعیت و ریز مدارک را بررسی کردم و همین نسخه را امضا می‌کنم.</label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={!agree || sending || busy} onClick={() => void sign()}>{sending ? <Loader2 size={13} className="animate-spin" /> : <Signature size={14} />} امضا</button>
          {now && now.seq > 1 && <button type="button" className="im-btn im-btn-sm im-btn-danger" disabled={sending || busy} onClick={onReturn}><Undo2 size={13} /> برگشت برای اصلاح</button>}
          <span className="im-helper" style={{ margin: 0 }}><Smartphone size={13} style={{ display: 'inline', verticalAlign: -2 }} /> امضا با اثر انگشت یا چهره روی گوشی یا تبلت ثبت‌شدهٔ شما تأیید می‌شود.</span>
        </div>
      </div>}
      {msg && <p className={msg.ok ? 'im-helper' : 'ex-bad'} role="status" style={{ margin: 0 }}>{msg.text}</p>}
    </section>
  )
}

interface Pos { key: string; title: string }
interface Person { id: string; name: string }

/** «گردش امضای صورت‌وضعیت»: the turns and their signers; only the system administrator changes them */
export function SignFlowCard({ projectId }: { projectId: string }) {
  const [flow, setFlow] = useState<SignFlow | null>(null)
  const [edit, setEdit] = useState<SignStep[] | null>(null)
  const [lists, setLists] = useState<{ pos: Pos[]; people: Person[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('ex_bd_sign_flow', { p_project: projectId })
    if (error) setMsg({ ok: false, text: explainEsign(error.message) }); else setFlow(data as SignFlow)
  }, [projectId])
  useEffect(() => { setFlow(null); setEdit(null); setMsg(null); void load() }, [load])
  const start = async () => {
    if (!lists) {
      const [p, u] = await Promise.all([supabase.from('um_positions').select('key,title').eq('active', true).order('sort'), supabase.from('profiles').select('id,full_name,email').order('full_name')])
      if (p.error || u.error) { setMsg({ ok: false, text: 'فهرست سمت‌ها و کاربران خوانده نشد؛ دوباره بزنید.' }); return }
      setLists({ pos: (p.data ?? []) as Pos[], people: ((u.data ?? []) as { id: string; full_name: string | null; email: string | null }[]).map((x) => ({ id: x.id, name: x.full_name || x.email || 'کاربر' })) })
    }
    setMsg(null); setEdit(flow!.steps)
  }
  const run = async (f: () => Promise<{ error: string | null }>, ok: string) => { setBusy(true); const r = await f(); setBusy(false); setMsg({ ok: !r.error, text: r.error ?? ok }); if (!r.error) { setEdit(null); await load() } }
  const saveSteps = (steps: SignStep[] | null) => run(async () => { const { error } = await supabase.rpc('ex_bd_sign_steps_save', { p_project: projectId, p_steps: steps && steps.map((x) => ({ title: x.title, position_key: x.position_key, user_id: x.named })) }); return { error: error ? explainEsign(error.message) : null } }, steps ? 'گردش امضای این پروژه ذخیره شد.' : 'گردش عمومی برای این پروژه برقرار شد.')
  const grant = (x: SignStep) => { if (window.confirm(`به ${x.name} اختیار امضای اسناد مالی این پروژه داده شود؟`)) void run(async () => { try { await setFinancial(x.user_id!, projectId, true, 'گردش امضای صورت‌وضعیت طراحی پایه'); return { error: null } } catch (e) { return { error: explainEsign((e as Error).message) } } }, `اختیار امضای مالی به ${x.name} داده شد.`) }
  const set = (i: number, p: Partial<SignStep>) => setEdit((e) => e!.map((x, k) => (k === i ? { ...x, ...p } : x)))
  const move = (i: number, d: number) => setEdit((e) => { const a = [...e!]; [a[i], a[i + d]] = [a[i + d], a[i]]; return a })
  const bad = edit ? edit.some((x) => !x.title.trim() || (!x.named && !x.position_key)) : false
  return (
    <section className="im-card bd-form">
      <div className="bd-head"><div><h2>گردش امضای صورت‌وضعیت</h2><p>صورت‌وضعیت به همین ترتیب امضا می‌شود و با آخرین امضا تأیید و به امور مالی ارسال می‌شود. {flow && (flow.own ? 'این گردش ویژهٔ همین پروژه است.' : 'این گردش عمومی همهٔ پروژه‌هاست.')}</p></div>
        {flow?.admin && !edit && <button type="button" className="im-btn im-btn-sm" disabled={busy} onClick={() => void start()}><PenLine size={13} /> تعیین صاحبان امضا</button>}</div>
      {!flow && !msg && <div role="status"><Loader2 size={15} className="animate-spin" /></div>}
      {flow && !edit && <ol className="bd-signs is-flow">{flow.steps.map((x) => { const p = flowProblems(x); return (
        <li key={x.seq} className={p.length ? 'is-wait' : 'is-ok'}><i>{fa(x.seq)}</i><span><small>{x.title}</small><b>{x.name || 'تعیین نشده'}</b>
          {p.length ? p.map((t) => <small key={t} className="ex-bad">{t}</small>) : <small>آمادهٔ امضا</small>}
          {flow.admin && x.user_id && !x.authority && <button type="button" className="im-btn im-btn-sm" disabled={busy} onClick={() => grant(x)}>دادن اختیار امضای مالی</button>}</span></li>) })}</ol>}
      {edit && lists && <div style={{ display: 'grid', gap: 10 }}>
        {edit.map((x, i) => <fieldset key={i}><legend>نوبت {fa(i + 1)}</legend><div className="bd-row">
          <label className="ex-lab" style={{ flex: '2 1 240px' }}>عنوان در پای صورت‌وضعیت<input value={x.title} dir="auto" onChange={(e) => set(i, { title: e.target.value })} /></label>
          <label className="ex-lab" style={{ flex: '1 1 190px' }}>سمت<select value={x.position_key ?? ''} onChange={(e) => set(i, { position_key: e.target.value || null })}><option value="">—</option>{lists.pos.map((p) => <option key={p.key} value={p.key}>{p.title}</option>)}</select></label>
          <label className="ex-lab" style={{ flex: '1 1 190px' }}>شخص<select value={x.named ?? ''} onChange={(e) => set(i, { named: e.target.value || null })}><option value="">دارندهٔ همین سمت در تیم پروژه</option>{lists.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <span style={{ display: 'flex', gap: 4 }}><button type="button" className="im-btn im-btn-sm" aria-label="یک نوبت جلوتر" disabled={!i} onClick={() => move(i, -1)}><ArrowUp size={13} /></button><button type="button" className="im-btn im-btn-sm" aria-label="یک نوبت عقب‌تر" disabled={i === edit.length - 1} onClick={() => move(i, 1)}><ArrowDown size={13} /></button><button type="button" className="im-btn im-btn-sm im-btn-danger" aria-label={`حذف نوبت ${fa(i + 1)}`} disabled={edit.length <= 2} onClick={() => setEdit(edit.filter((_, k) => k !== i))}><Trash2 size={13} /></button></span>
        </div></fieldset>)}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={busy || bad} onClick={() => void saveSteps(edit)}><Save size={13} /> ذخیره برای این پروژه</button>
          <button type="button" className="im-btn im-btn-sm" disabled={edit.length >= 8} onClick={() => setEdit([...edit, { seq: edit.length + 1, title: '', position_key: null, named: null, user_id: null, name: '', people: 0, level: null, authority: false }])}><Plus size={13} /> نوبت تازه</button>
          {flow?.own && <button type="button" className="im-btn im-btn-sm" disabled={busy} onClick={() => { if (window.confirm('گردش ویژهٔ این پروژه حذف و گردش عمومی برقرار شود؟')) void saveSteps(null) }}>بازگشت به گردش عمومی</button>}
          <button type="button" className="im-btn im-btn-sm" disabled={busy} onClick={() => setEdit(null)}>انصراف</button>
        </div></div>}
      {msg && <p className={msg.ok ? 'im-helper' : 'ex-bad'} role="status" style={{ margin: 0 }}>{msg.text}</p>}
      <p className="im-helper" style={{ margin: 0 }}>هر صاحب امضا باید {LEVELS[3].fa} و اختیار امضای مالی این پروژه را داشته باشد و گوشی خود را در «حساب من ← احراز هویت من» ثبت کرده باشد.{flow && !flow.admin && ' تغییر گردش با مدیر سامانه است.'}</p>
    </section>
  )
}
