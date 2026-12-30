import { useCallback, useEffect, useMemo, useState } from 'react'
import { Ban, CheckCircle2, Eye, Loader2, Pencil, ScanFace, TriangleAlert } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { formatJalali } from '../../../lib/jalali'
import { useSupervisionStore } from '../store/useSupervisionStore'
import { fa } from '../lib/svMonth'
import { faceError, facePhotos, readyEngine, type FacePhotos, type FaceResult } from '../lib/face'
import type { SvFace, SvSettings } from '../types'
import { Flash } from './common'

interface Check { id: string; person_id: string; result: FaceResult; score: number | null; detail: string; created_at: string; review: '' | 'same' | 'other'; photo: string }
const RESULT: Record<FaceResult, { t: string; c: string }> = { match: { t: 'یکی است', c: '#22c55e' }, unsure: { t: 'نامطمئن', c: '#f59e0b' }, mismatch: { t: 'یکی نیست', c: '#ef4444' }, not_live: { t: 'حرکت دیده نشد', c: '#ef4444' }, unchecked: { t: 'مقایسه نشد', c: '#64748b' } }
const MODE: { k: SvSettings['faceMode']; t: string; d: string }[] = [
  { k: 'off', t: 'خاموش', d: 'چهره خواسته نمی‌شود.' },
  { k: 'trial', t: 'آزمایشی', d: 'مقایسه و علامت‌گذاری می‌شود، ولی ورود و خروج هیچ‌کس رد نمی‌شود.' },
  { k: 'on', t: 'اجباری', d: 'بدون چهرهٔ تأییدشده و همخوان، ورود و خروج ثبت نمی‌شود.' },
]
const TRIAL_DAYS = 14
interface Opinion { check_id: string; review: 'same' | 'other'; by_name: string; given_at: string }
const OPINION = { same: 'خودش بود', other: 'فرد دیگری بود' }
const modeName = (k: string) => MODE.find((m) => m.k === k)?.t ?? k
const when = (iso: string) => `${fa(formatJalali(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(new Date(iso))))} ${fa(new Date(iso).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' }))}`

function Pictures({ p }: { p: FacePhotos }) {
  const list = ([['taken', 'هنگام ثبت'], ['front', 'ثبت‌شده'], ['right', 'راست'], ['left', 'چپ'], ['near', 'نزدیک']] as const).filter(([k]) => p[k])
  const [lost, setLost] = useState<string[]>([])
  if (!list.length) return <p className="sv-note" style={{ margin: 0 }}>عکسی نمانده است (عکس‌ها پس از ۶۰ روز پاک می‌شوند).</p>
  return <div className="sv-face-pics">{list.map(([k, t]) => <figure key={k}>{lost.includes(k) ? <span className="sv-face-lost" role="img" aria-label={`${t}: باز نشد`}>عکس باز نشد؛ یک بار ببندید و دوباره باز کنید</span> : <img src={p[k]!} alt={t} onError={() => setLost((x) => [...x, k])} />}<figcaption>{t}</figcaption></figure>)}</div>
}

/**
 * تشخیص چهره — the head approves each person's recorded face with that person in front of them, decides when the check
 * becomes obligatory, and looks at the comparisons that did not agree.
 */
export function FacesCard() {
  const projectId = useSupervisionStore((s) => s.projectId)
  const people = useSupervisionStore((s) => s.people)
  const faces = useSupervisionStore((s) => s.faces)
  const settings = useSupervisionStore((s) => s.settings)
  const saveSettings = useSupervisionStore((s) => s.saveSettings)
  const decideFace = useSupervisionStore((s) => s.decideFace)
  const canHand = useSupervisionStore((s) => s.canHand())
  const [checks, setChecks] = useState<Check[]>([])
  const [opinions, setOpinions] = useState<Opinion[]>([])
  /** the check whose opinion is being changed */
  const [turn, setTurn] = useState('')
  const [pics, setPics] = useState<Record<string, FacePhotos | 'wait'>>({})
  const [busy, setBusy] = useState('')
  const [all, setAll] = useState(false)
  const [turns, setTurns] = useState<{ was: string; now_is: string; changed_at: string; by_name: string }[]>([])
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const name = useMemo(() => new Map(people.map((p) => [p.id, p.fullName])), [people])

  const load = useCallback(async () => {
    if (!projectId) return
    const { data } = await supabase.from('sv_face_checks').select('id,person_id,result,score,detail,created_at,review,photo').eq('master_project_id', projectId).neq('result', '').gte('created_at', new Date(Date.now() - 30 * 86400_000).toISOString()).order('created_at', { ascending: false }).limit(1000)
    setChecks((data ?? []) as Check[])
    const { data: o } = await supabase.from('sv_face_reviews').select('check_id,review,by_name,given_at').eq('master_project_id', projectId).gte('given_at', new Date(Date.now() - 60 * 86400_000).toISOString()).order('given_at').limit(1000)
    setOpinions((o ?? []) as Opinion[])
  }, [projectId])
  useEffect(() => { void load() }, [load])
  // who turned it on or off, and when
  useEffect(() => {
    let on = true
    if (projectId) void supabase.from('sv_rule_log').select('was,now_is,changed_at,by_name').eq('master_project_id', projectId).eq('rule', 'face').order('changed_at', { ascending: false }).limit(5).then(({ data }) => { if (on) setTurns(data ?? []) })
    return () => { on = false }
  }, [projectId, settings.faceMode])
  // the comparison files are handed to the server ahead of the first check-in
  useEffect(() => { if (canHand) void readyEngine().catch(() => undefined) }, [canHand])

  const linked = people.filter((p) => p.active && p.userId)
  const activeOf = new Set(faces.filter((f) => f.status === 'active').map((f) => f.personId))
  const missing = linked.filter((p) => !activeOf.has(p.id))
  const waiting = faces.filter((f) => f.status === 'pending')
  const n = checks.length, agree = checks.filter((c) => c.result === 'match').length, wrong = checks.filter((c) => (c.result === 'mismatch' || c.result === 'not_live') && c.review === 'same').length
  const look = checks.filter((c) => c.result !== 'match'), open = look.filter((c) => !c.review), shown = all ? look : open.slice(0, 8)
  const day = settings.faceSince ? Math.floor((Date.now() - new Date(settings.faceSince).getTime()) / 86400_000) + 1 : 1

  const setMode = async (k: SvSettings['faceMode']) => {
    if (k === settings.faceMode) return
    if (k === 'on' && !window.confirm(`${missing.length ? `${fa(missing.length)} نفر هنوز چهرهٔ تأییدشده ندارند (${missing.map((p) => p.fullName).join('، ')}) و دیگر نمی‌توانند با گوشی ورود و خروج بزنند.\n\n` : ''}${day <= TRIAL_DAYS && settings.faceMode === 'trial' ? `دورهٔ آزمایشی هنوز در روز ${fa(day)} از ${fa(TRIAL_DAYS)} است.\n\n` : ''}تشخیص چهره اجباری شود؟`)) return
    const r = await saveSettings({ ...settings, faceMode: k, ...(k === 'trial' ? { faceSince: new Date().toISOString() } : {}) })
    setMsg(r.ok ? { ok: true, text: `تشخیص چهره: ${MODE.find((m) => m.k === k)!.t}` } : { ok: false, text: r.error ?? '' })
  }
  const show = async (key: string, x: { faceId?: string; checkId?: string }) => {
    if (pics[key]) { setPics(({ [key]: _, ...rest }) => rest); return } // eslint-disable-line @typescript-eslint/no-unused-vars
    setPics((p) => ({ ...p, [key]: 'wait' }))
    try { const r = await facePhotos(x); setPics((p) => ({ ...p, [key]: r })) } catch (e) { setPics(({ [key]: _, ...rest }) => rest); setMsg({ ok: false, text: (e as Error).message === 'not_allowed' ? 'عکس‌ها را فقط سرپرست نظارت، مدیر پروژه و مدیر سامانه می‌بینند.' : faceError(e) }) } // eslint-disable-line @typescript-eslint/no-unused-vars
  }
  const act = async (f: SvFace, status: 'active' | 'revoked') => {
    if (status === 'revoked' && f.status === 'active' && !window.confirm(`چهرهٔ ثبت‌شدهٔ ${name.get(f.personId) ?? ''} حذف شود؟ باید دوباره ثبت کند.`)) return
    setBusy(f.id); setMsg(null)
    const r = await decideFace(f.id, status)
    setBusy('')
    setMsg(r.ok ? { ok: true, text: status === 'active' ? `چهرهٔ ${name.get(f.personId) ?? ''} تأیید شد.` : 'چهره رد شد.' } : { ok: false, text: r.error ?? '' })
  }
  const review = async (c: Check, v: 'same' | 'other') => {
    setBusy(c.id)
    const { error } = await supabase.rpc('sv_review_face', { p_check: c.id, p_review: v })
    setBusy('')
    if (error) setMsg({ ok: false, text: 'نظر شما ثبت نشد؛ دوباره امتحان کنید.' }); else { setTurn(''); setMsg(c.review ? { ok: true, text: `نظر شما دربارهٔ ${name.get(c.person_id) ?? 'این مورد'} به «${OPINION[v]}» تغییر کرد.` } : null); await load(); const r = useSupervisionStore.getState().range; if (r) void useSupervisionStore.getState().loadRange(r.from, r.to, true) }
  }
  // the pictures are opened with it: an opinion is changed by looking again
  const change = (c: Check) => { setTurn(c.id); if (!pics[c.id]) void show(c.id, { checkId: c.id }) }
  const history = (c: Check) => { const l = opinions.filter((o) => o.check_id === c.id); return l.length > 0 && <small className="sv-face-opinions">{l.map((o, i) => <span key={o.given_at}>{i ? 'تغییر به' : 'نظر'} «{OPINION[o.review]}»: {o.by_name || 'نامشخص'}، {when(o.given_at)}</span>)}</small> }
  const viewer = (key: string) => pics[key] === 'wait' ? <Loader2 size={16} className="animate-spin" /> : pics[key] ? <Pictures p={pics[key] as FacePhotos} /> : null

  return (
    <div className="im-card sv-devices sv-facecard">
      <h2 style={{ fontSize: 16, fontWeight: 900, margin: '0 0 6px' }}><ScanFace size={17} style={{ display: 'inline', verticalAlign: -3 }} /> تشخیص چهره</h2>
      <p className="sv-note" style={{ margin: '0 0 10px' }}>هر نفر یک بار چهره‌اش را با چرخاندن سر ثبت می‌کند و شما با دیدن خود او تأیید می‌کنید. از آن پس هنگام هر ورود و خروج دو حرکت تصادفی خواسته و چهره روی همین سرور مقایسه می‌شود. دوربین معمولی مانند Face ID عمق را نمی‌سنجد؛ برای همین موارد نامطمئن را شما می‌بینید.</p>
      <div className="sv-face-modes" role="radiogroup" aria-label="تشخیص چهره">
        {MODE.map((m) => <button key={m.k} type="button" role="radio" aria-checked={settings.faceMode === m.k} className={settings.faceMode === m.k ? 'on' : ''} disabled={!canHand} onClick={() => void setMode(m.k)}><b>{m.t}</b><small>{m.d}</small></button>)}
      </div>
      <p className="sv-dev-count" style={{ margin: '10px 0 0' }}>{fa(linked.length - missing.length)} از {fa(linked.length)} نفر چهرهٔ تأییدشده دارند{settings.faceMode === 'trial' ? ` · روز ${fa(day)} از ${fa(TRIAL_DAYS)} دورهٔ آزمایشی` : ''}</p>
      {n > 0 && <p className="sv-note" style={{ margin: 0 }}>در ۳۰ روز گذشته {fa(n)} مقایسه: {fa(Math.round((agree / n) * 100))}٪ بی‌تردید یکی بود، {fa(look.length)} مورد نیاز به نگاه داشت و {fa(wrong)} مورد به گفتهٔ شما خود فرد بود و اشتباه رد شده بود.</p>}
      {turns.length > 0 && <ul className="sv-note sv-face-turns" aria-label="سابقهٔ تغییر حالت">{turns.map((x) => <li key={x.changed_at}>{when(x.changed_at)}: از «{modeName(x.was)}» به «{modeName(x.now_is)}»{x.by_name ? ` — ${x.by_name}` : ''}</li>)}</ul>}
      {missing.length > 0 && <p className="sv-note" style={{ margin: 0 }}>بدون چهرهٔ تأییدشده: {missing.map((p) => p.fullName).join('، ')}</p>}
      <Flash msg={msg} />

      {waiting.length > 0 && <h3>منتظر تأیید شما</h3>}
      <ul className="sv-dev-list">
        {[...waiting, ...faces.filter((f) => f.status === 'active')].map((f) => (
          <li key={f.id} style={{ ['--c' as string]: f.status === 'pending' ? '#f59e0b' : '#22c55e' }}>
            <span className="sv-dev-main"><b>{name.get(f.personId) ?? 'نفر نامشخص'}</b><small>ثبت {when(f.createdAt)}{f.status === 'active' && f.decidedAt ? ` · تأیید ${when(f.decidedAt)}` : ''}</small>{f.warning && f.status === 'pending' && <em><TriangleAlert size={13} /> {f.warning}</em>}</span>
            <span className="sv-dev-state">{f.status === 'pending' ? 'منتظر تأیید' : 'تأییدشده'}</span>
            <span className="sv-dev-btns">
              <button className="im-btn im-btn-ghost" onClick={() => void show(f.id, { faceId: f.id })} aria-expanded={!!pics[f.id]}><Eye size={14} /> عکس‌ها</button>
              {f.status === 'pending' && <button className="im-btn im-btn-primary" disabled={!!busy} onClick={() => void act(f, 'active')}>{busy === f.id ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />} خودش است</button>}
              <button className="im-btn im-btn-ghost" disabled={!!busy} onClick={() => void act(f, 'revoked')}><Ban size={14} /> {f.status === 'pending' ? 'رد' : 'حذف'}</button>
            </span>
            {viewer(f.id)}
          </li>
        ))}
      </ul>

      {look.length > 0 && <>
        <h3>مقایسه‌هایی که باید دید {open.length ? `(${fa(open.length)})` : ''}</h3>
        <ul className="sv-dev-list">
          {shown.map((c) => (
            <li key={c.id} style={{ ['--c' as string]: c.review === 'same' ? '#22c55e' : c.review === 'other' ? '#ef4444' : RESULT[c.result].c }}>
              <span className="sv-dev-main"><b>{name.get(c.person_id) ?? 'نفر نامشخص'}</b><small>{when(c.created_at)}{c.score != null ? ` · شباهت ${fa(Math.max(0, Math.round(Number(c.score) * 100)))} از ۱۰۰` : ''}{c.result !== 'unchecked' && c.detail ? ` · ${c.detail}` : ''}</small></span>
              <span className="sv-dev-state">{c.review === 'same' ? 'خودش بود' : c.review === 'other' ? 'فرد دیگری بود' : RESULT[c.result].t}</span>
              <span className="sv-dev-btns">
                <button className="im-btn im-btn-ghost" onClick={() => void show(c.id, { checkId: c.id })} aria-expanded={!!pics[c.id]}><Eye size={14} /> عکس‌ها</button>
                {c.review && turn !== c.id && <button className="im-btn im-btn-ghost" disabled={!!busy} onClick={() => change(c)}><Pencil size={14} /> تغییر نظر</button>}
                {(!c.review || turn === c.id) && (['same', 'other'] as const).filter((v) => v !== c.review).map((v) => <button key={v} className="im-btn im-btn-ghost" disabled={!!busy} onClick={() => void review(c, v)}>{busy === c.id && <Loader2 size={14} className="animate-spin" />}{v === 'same' ? 'خودش است' : 'فرد دیگری است'}</button>)}
                {turn === c.id && <button className="im-btn im-btn-ghost" disabled={!!busy} onClick={() => setTurn('')}>انصراف</button>}
              </span>
              {history(c)}
              {viewer(c.id)}
            </li>
          ))}
        </ul>
        {look.length > shown.length && <button className="im-btn im-btn-ghost" onClick={() => setAll(true)}>{look.length > open.length ? `نمایش همه، با بررسی‌شده‌ها (${fa(look.length)})` : `نمایش همه (${fa(look.length)})`}</button>}
      </>}
    </div>
  )
}
