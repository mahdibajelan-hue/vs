import { minutesParties } from './minutesParties'
import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, AudioLines, BellRing, Check, CheckCircle2, ClipboardList, Copy, Edit3, ExternalLink, FileDown, FilePlus2, History, Loader2, PenLine, Printer, RotateCcw, Send, ShieldCheck, Trash2, X, XCircle } from 'lucide-react'
import { JalaliDateInput } from '../../../components/common/JalaliDateInput'
import { formatJalaliFa } from '../../../lib/jalali'
import { supabase } from '../../../lib/supabaseClient'
import { useDeepLinkStore } from '../../../store/useDeepLinkStore'
import { useModuleStore } from '../../../store/useModuleStore'
import { Chip, Note } from '../components/ui'
import { ATTEND, MODE, MTYPE, M_STATUS, P_ROLE, R_PRIORITY, R_STATUS, R_TYPE, SIGN, STEP_KIND, STEP_RESULT, effStatus } from './labels'
import { UserPick, UsersPick } from './pickers'
import { downloadMinutesWord, printMinutes, type PaperInput } from './minutesPaper'
import { useSources } from '../voice/useSources'
import { useMinutesStore, type Draft, type MRes, type MSign, type MTopic } from './useMinutesStore'
import { consent, explainEsign, openVersionOf, proxyState, shortHash, verifyUrl, type OpenVersion } from '../../../lib/esign'

const VoicePanel = lazy(() => import('../voice/VoicePanel').then((x) => ({ default: x.VoicePanel })))
const fa = (n: number | string) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const dt = (iso: string) => `${formatJalaliFa(iso.slice(0, 10))}، ${new Date(iso).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })}`
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const TL = [{ k: 0, fa: 'پیش‌نویس دبیر' }, { k: 1, fa: 'تأیید رئیس جلسه' }, { k: 2, fa: 'تأیید شرکت‌کنندگان' }, { k: 3, fa: 'نهایی و ابلاغ' }]

/**
 * One set of minutes: the workflow line, what the signed-in person can do now (send, approve or return as chair,
 * approve or object as a participant, publish, remind, amend a resolution, open a new version), the people with their
 * approvals, the topics, the resolutions with the live state of their actions, and the full history.
 */
export function MinutesView({ id, onEdit, onClose, onOpen }: { id: string; onEdit: (d: Draft, talk?: boolean) => void; onClose: () => void; onOpen: (id: string) => void }) {
  const st = useMinutesStore()
  const m = st.minutes.find((x) => x.id === id)
  const [detail, setDetail] = useState<{ topics: MTopic[]; signs: MSign[]; versions: { version: number; created_at: string }[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const [ok, setOk] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [ask, setAsk] = useState<null | { kind: 'return' | 'object' | 'exception' | 'version' | 'cancel' | 'delete'; text: string }>(null)
  const [amend, setAmend] = useState<MRes | null>(null)
  const [cancelRes, setCancelRes] = useState<{ r: MRes; text: string } | null>(null)
  const [hist, setHist] = useState(false)
  /** the talk behind the minutes, for those who may hear it */
  const [talk, setTalk] = useState<{ focus: string | null } | null>(null)
  const sources = useSources(id, m?.updated_at)
  const reload = useCallback(async () => { setDetail(await st.loadDetail(id)) }, [id, st])
  useEffect(() => { void reload() }, [reload, m?.updated_at])
  // the version open for signature in the trust center (its hash), and the signer's explicit consent to it
  const [esg, setEsg] = useState<OpenVersion | null>(null)
  const [agree, setAgree] = useState(false)
  /** the one person who may sign in the place of others (esign/008) */
  const [proxy, setProxy] = useState(false)
  useEffect(() => { void proxyState().then((x) => setProxy(x.me)).catch(() => undefined) }, [])
  useEffect(() => {
    setAgree(false)
    if (m?.status !== 'chair_review' && m?.status !== 'signing') { setEsg(null); return }
    void openVersionOf('ofc_minutes', id).then(setEsg).catch(() => setEsg(null))
  }, [id, m?.status, m?.updated_at])

  const people = useMemo(() => st.people.filter((p) => p.minutes_id === id).sort((a, b) => a.sort - b.sort), [st.people, id])
  const res = useMemo(() => st.res.filter((r) => r.minutes_id === id).sort((a, b) => a.sort - b.sort || a.seq - b.seq), [st.res, id])
  const projects = useMemo(() => st.mProjects.filter((x) => x.minutes_id === id).map((x) => st.projectNames[x.project_id]).filter(Boolean), [st.mProjects, st.projectNames, id])
  if (!m) return <div className="ofc-empty"><b>صورت‌جلسه پیدا نشد یا به آن دسترسی ندارید</b><button type="button" className="ofc-btn" onClick={onClose}>بازگشت</button></div>

  const me = st.me
  const name = (uid: string | null | undefined, fb?: string | null) => (uid ? st.directory.find((p) => p.user_id === uid)?.name : null) ?? fb ?? '—'
  const isChair = me === m.chair_id, isSec = me === m.secretary_id, isCreator = me === m.created_by
  const canEdit = (m.status === 'draft' || m.status === 'chair_returned') && (st.office || isSec || isCreator)
  const mine = people.find((p) => p.user_id === me)
  const pending = people.filter((p) => p.sign_state === 'pending').length
  const canPublish = m.status === 'signing' && (st.office || isChair || isSec || isCreator)
  const policyMet = st.settings?.finalize_policy === 'chair_only' || (pending === 0 && (st.settings?.finalize_policy !== 'all_approved' || !people.some((p) => p.sign_state === 'rejected')))
  const canManageFinal = m.status === 'final' && (st.office || isChair || isSec)
  const today = todayIso()
  const step = M_STATUS[m.status]?.step ?? 0

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true); setErr(null); setOk(null)
    try { await fn(); setOk(done); setAsk(null); await st.load(); await reload() } catch (e) { setErr(explainEsign((e as Error).message)) } finally { setBusy(false) }
  }
  // a signature (the chair's or a participant's decision): consent to the exact version first, then the sign function
  // (which asks for the second step and is checked again on the server)
  const mustAgree = !!esg && esg.my_state === 'pending'
  const signed = (fn: () => Promise<unknown>) => async () => {
    if (esg?.my_state === 'pending') await consent(esg.version_id)
    await fn()
  }
  const draftOf = async (): Promise<Draft> => {
    const d = detail ?? (await st.loadDetail(id))
    return { m: { ...m }, projects: st.mProjects.filter((x) => x.minutes_id === id).map((x) => x.project_id), people: people.map((p) => ({ ...p })), topics: d.topics.map((t) => ({ ...t, attachments: t.attachments ?? [] })), res: res.map((r) => ({ ...r })) }
  }
  const paper = async (): Promise<PaperInput> => {
    const d = detail ?? (await st.loadDetail(id))
    let logoUrl: string | null = null
    if (st.settings?.logo_path) { const { data } = await supabase.storage.from('office-minutes').createSignedUrl(st.settings.logo_path, 3600); logoUrl = data?.signedUrl ?? null }
    // the saved signatures of those who approved (people without one show «تأیید الکترونیکی» alone)
    const { data: sg } = await supabase.rpc('ofc_mn_signatures', { p_minutes: m.id })
    const signatures = Object.fromEntries(((sg ?? []) as { user_id: string; image: string }[]).map((x) => [x.user_id, x.image]))
    return { m, projects, people, topics: d.topics, res, dir: st.directory, settings: st.settings, logoUrl, signatures, parties: await minutesParties(st.mProjects, m.id) }
  }
  const openIssue = (issueId: string) => { useDeepLinkStore.getState().request({ module: 'issues', recordId: issueId }); useModuleStore.getState().enterModule('issues') }
  const actOf = (r: MRes) => st.actions.find((a) => a.resolution_id === r.id)

  return (
    <section className="mn-view">
      <header className="ofc-card mn-view-head">
        <div className="mn-view-title">
          <small>{fa(m.code)} · نسخهٔ {fa(m.version)} · {MTYPE[m.mtype]}</small>
          <h2>{m.title}</h2>
          <div className="ofc-row is-wrap"><Chip label={M_STATUS[m.status]?.fa ?? m.status} c={M_STATUS[m.status]?.c ?? '#64748b'} />
            <span className="ofc-hint">{formatJalaliFa(m.held_on)}{m.starts_at ? ` · ${fa(m.starts_at.slice(0, 5))}${m.ends_at ? ` تا ${fa(m.ends_at.slice(0, 5))}` : ''}` : ''}{m.location ? ` · ${m.location}` : ''} · {MODE[m.mode]}</span></div>
        </div>
        <div className="ofc-row is-wrap mn-view-tools">
          <button type="button" className="ofc-btn" title="با امضاهای الکترونیکی ثبت‌شده" onClick={() => void paper().then((p) => { if (!printMinutes(p)) setErr('پنجرهٔ چاپ باز نشد؛ اجازهٔ پنجرهٔ تازه را در مرورگر بدهید') })}><Printer size={15} /> PDF با امضاها</button>
          <button type="button" className="ofc-btn" title="نسخهٔ کاغذی با خانه‌های خالی برای امضای دستی همهٔ حاضرین" onClick={() => void paper().then((p) => { if (!printMinutes(p, { manual: true })) setErr('پنجرهٔ چاپ باز نشد؛ اجازهٔ پنجرهٔ تازه را در مرورگر بدهید') })}><PenLine size={15} /> چاپ برای امضای دستی</button>
          <button type="button" className="ofc-btn" onClick={() => void paper().then(downloadMinutesWord)}><FileDown size={15} /> Word</button>
          {st.canCreate && <button type="button" className="ofc-btn is-ghost" disabled={busy} onClick={() => void run(async () => { const nid = await st.rpc<string>('ofc_mn_copy', { p_minutes: id, p_with_open: window.confirm('مصوبات باز این جلسه هم به رونوشت منتقل شود؟') }); setTimeout(() => onOpen(nid), 300) }, 'رونوشت ساخته شد')}><Copy size={15} /> رونوشت</button>}
          {sources.any && <button type="button" className="ofc-btn is-ghost" aria-expanded={!!talk} onClick={() => setTalk((x) => (x ? null : { focus: null }))}><AudioLines size={15} /> گفت‌وگوها و صدا</button>}
          <button type="button" className="ofc-btn is-ghost" aria-expanded={hist} onClick={() => setHist((h) => !h)}><History size={15} /> تاریخچه</button>
          {st.boss && <button type="button" className="ofc-btn is-danger" title="فقط مجری طرح و مدیر سامانه" onClick={() => setAsk({ kind: 'delete', text: '' })}><Trash2 size={15} /> حذف</button>}
          <button type="button" className="ofc-btn is-ghost" onClick={onClose}><X size={15} /> بستن</button>
        </div>
      </header>

      {/* the workflow line */}
      <ol className="mn-flow" aria-label="گردش تأیید">
        {TL.map((s) => <li key={s.k} className={m.status === 'cancelled' ? '' : step > s.k ? 'is-done' : step === s.k ? 'is-now' : ''}><span>{step > s.k ? <Check size={13} /> : fa(s.k + 1)}</span>{s.fa}</li>)}
      </ol>
      <Note ok={ok} err={err} />
      {m.chair_note && (m.status === 'chair_returned' || m.status === 'signing') && <div className={`ofc-callout ${m.status === 'chair_returned' ? 'is-warn' : 'is-info'}`}><b>{m.status === 'chair_returned' ? 'برگشت از رئیس جلسه' : 'یادداشت رئیس جلسه'}</b><span>{m.chair_note}</span></div>}
      {m.cancel_reason && <div className="ofc-callout is-bad"><b>لغو شده</b><span>{m.cancel_reason}</span></div>}
      {m.exception_note && <div className="ofc-callout is-warn"><b>ابلاغ با وجود تأییدنشده‌ها</b><span>{m.exception_note}</span></div>}

      {/* the version to be signed: its code and SHA-256, and the signer's explicit consent */}
      {esg && esg.my_state === 'pending' && (
        <div className="mn-consent">
          <div className="mn-consent-id">
            <ShieldCheck size={18} aria-hidden />
            <span><b>امضای الکترونیکی — سند {esg.code}، نسخهٔ {fa(esg.version)}</b>
              <small>اثر انگشت محتوا (SHA-256): <code dir="ltr" title={esg.content_sha256}>{shortHash(esg.content_sha256)}</code> · <a href={verifyUrl(esg.code)} target="_blank" rel="noopener noreferrer">بررسی اصالت</a></small></span>
          </div>
          <label className="mn-consent-ok"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>متن همین نسخه را خوانده‌ام و با آگاهی {isChair && m.status === 'chair_review' ? 'تصمیم خود را به‌عنوان رئیس جلسه' : 'نظر خود را'} ثبت و امضا می‌کنم. امضای من به همین نسخه بسته است و اگر متن تغییر کند، باید دوباره امضا شود.</span></label>
        </div>
      )}

      {/* what the person can do now */}
      <div className="ofc-card mn-acts">
        {canEdit && <>
          <button type="button" className="ofc-btn" disabled={busy} onClick={() => void draftOf().then((d) => onEdit(d))}><Edit3 size={15} /> ویرایش پیش‌نویس</button>
          <button type="button" className="ofc-btn is-primary" disabled={busy} onClick={() => void run(() => st.rpc('ofc_mn_submit', { p_minutes: id }), 'برای رئیس جلسه فرستاده شد')}><Send size={15} /> ارسال برای رئیس جلسه</button>
          <button type="button" className="ofc-btn is-ghost" onClick={() => setAsk({ kind: 'cancel', text: '' })}><XCircle size={15} /> لغو</button>
        </>}
        {m.status === 'chair_review' && isChair && <>
          <button type="button" className="ofc-btn is-ok" disabled={busy || (mustAgree && !agree)} onClick={() => void run(signed(() => st.rpc('ofc_mn_chair_decide', { p_minutes: id, p_approve: true, p_note: null })), 'تأیید و امضا شد؛ تأیید شرکت‌کنندگان خواسته شد')}><CheckCircle2 size={15} /> تأیید رئیس جلسه</button>
          <button type="button" className="ofc-btn is-danger" disabled={mustAgree && !agree} onClick={() => setAsk({ kind: 'return', text: '' })}><RotateCcw size={15} /> برگشت به دبیر</button>
        </>}
        {m.status === 'chair_review' && !isChair && <p className="ofc-hint">منتظر تأیید {name(m.chair_id, m.chair_name)} (رئیس جلسه)</p>}
        {m.status === 'chair_review' && !isChair && proxy && m.chair_id && <button type="button" className="ofc-btn" disabled={busy} onClick={() => { const n = name(m.chair_id, m.chair_name); if (window.confirm(`به نیابت از ${n} امضا می‌کنید؟ «به نیابت از ${n}» با نام شما ثبت و چاپ می‌شود.`)) void run(() => st.rpc('ofc_mn_chair_decide', { p_minutes: id, p_approve: true, p_note: null }), 'به نیابت از رئیس جلسه امضا شد') }}><ShieldCheck size={15} /> امضا به نیابت از رئیس جلسه</button>}
        {m.status === 'signing' && mine && ['pending', 'approved', 'rejected'].includes(mine.sign_state) && <>
          <span className="ofc-hint">تأیید شما: <Chip label={SIGN[mine.sign_state].fa} c={SIGN[mine.sign_state].c} /></span>
          {mine.sign_state !== 'approved' && <button type="button" className="ofc-btn is-ok" disabled={busy || (mustAgree && !agree)} onClick={() => void run(signed(() => st.rpc('ofc_mn_sign', { p_minutes: id, p_approve: true, p_note: null })), 'تأیید و امضای شما ثبت شد')}><ShieldCheck size={15} /> تأیید می‌کنم</button>}
          {mine.sign_state !== 'rejected' && <button type="button" className="ofc-btn is-danger" disabled={mustAgree && !agree} onClick={() => setAsk({ kind: 'object', text: '' })}><XCircle size={15} /> مخالفت (با ذکر علت)</button>}
        </>}
        {canPublish && <>
          <button type="button" className="ofc-btn is-primary" disabled={busy || (!policyMet && !st.boss)} title={!policyMet && !st.boss ? 'هنوز همهٔ تأییدها نرسیده است' : undefined}
            onClick={() => (policyMet ? void run(async () => { const n = await st.rpc<number>('ofc_mn_publish', { p_minutes: id, p_exception: null }); setOk(`ابلاغ شد؛ ${fa(n)} اقدام در مدیریت موانع و اقدامات ساخته یا به‌روز شد`) }, 'ابلاغ شد') : setAsk({ kind: 'exception', text: '' }))}>
            <Send size={15} /> نهایی‌سازی و ابلاغ</button>
          {pending > 0 && <button type="button" className="ofc-btn" disabled={busy} onClick={() => void run(async () => { const n = await st.rpc<number>('ofc_mn_remind', { p_minutes: id }); setOk(`یادآوری برای ${fa(n)} نفر فرستاده شد`) }, 'یادآوری فرستاده شد')}><BellRing size={15} /> یادآوری به {fa(pending)} نفر</button>}
          {!policyMet && <span className="ofc-hint">{fa(pending)} نفر هنوز پاسخ نداده‌اند{st.boss ? '؛ ابلاغ با ثبت استثنا ممکن است' : ''}</span>}
        </>}
        {canManageFinal && <button type="button" className="ofc-btn" onClick={() => setAsk({ kind: 'version', text: '' })}><FilePlus2 size={15} /> اصلاح متن (نسخهٔ تازه)</button>}
        {m.status === 'final' && <span className="ofc-hint"><Check size={14} aria-hidden /> ابلاغ: {m.finalized_at ? dt(m.finalized_at) : ''}{m.finalized_by ? ` · ${name(m.finalized_by)}` : ''}</span>}
      </div>

      {ask && (
        <div className="ofc-callout is-info">
          <b>{ask.kind === 'return' ? 'دلیل برگشت به دبیر' : ask.kind === 'object' ? 'علت مخالفت شما (متن صورت‌جلسه تغییر نمی‌کند)' : ask.kind === 'exception' ? 'ابلاغ با وجود تأییدنشده‌ها — دلیل استثنا' : ask.kind === 'version' ? 'دلیل اصلاح صورت‌جلسهٔ ابلاغ‌شده (نسخهٔ قبلی نگه داشته می‌شود)' : ask.kind === 'delete' ? 'حذف صورت‌جلسه — دلیل حذف (از همهٔ فهرست‌ها برداشته می‌شود و در تاریخچه می‌ماند)' : 'دلیل لغو صورت‌جلسه'}</b>
          <textarea className="ofc-input" rows={2} value={ask.text} autoFocus onChange={(e) => setAsk({ ...ask, text: e.target.value })} aria-label="توضیح" />
          <div className="ofc-row">
            <button type="button" className="ofc-btn is-primary" disabled={busy || ask.text.trim().length < 3} onClick={() => {
              const t = ask.text.trim()
              if (ask.kind === 'return') void run(signed(() => st.rpc('ofc_mn_chair_decide', { p_minutes: id, p_approve: false, p_note: t })), 'به دبیر برگشت داده شد')
              else if (ask.kind === 'object') void run(signed(() => st.rpc('ofc_mn_sign', { p_minutes: id, p_approve: false, p_note: t })), 'مخالفت شما ثبت شد')
              else if (ask.kind === 'exception') void run(async () => { const n = await st.rpc<number>('ofc_mn_publish', { p_minutes: id, p_exception: t }); setOk(`ابلاغ شد؛ ${fa(n)} اقدام ساخته یا به‌روز شد`) }, 'ابلاغ شد')
              else if (ask.kind === 'version') void run(() => st.rpc('ofc_mn_new_version', { p_minutes: id, p_reason: t }), 'نسخهٔ تازه باز شد؛ پس از اصلاح دوباره برای تأیید بفرستید')
              else if (ask.kind === 'delete') {
                if (!window.confirm(`صورت‌جلسهٔ «${m.title}» حذف شود؟`)) return
                setBusy(true); setErr(null)
                void st.rpc('ofc_mn_delete', { p_minutes: id, p_reason: t }).then(async () => { await st.load(); onClose() }).catch((e: Error) => setErr(e.message)).finally(() => setBusy(false))
              }
              else void run(() => st.rpc('ofc_mn_cancel', { p_minutes: id, p_reason: t }), 'لغو شد')
            }}>ثبت</button>
            <button type="button" className="ofc-btn is-ghost" onClick={() => setAsk(null)}>انصراف</button>
          </div>
        </div>
      )}

      {talk && <section className="ofc-card"><div className="ofc-card-head"><b><AudioLines size={15} aria-hidden /> گفت‌وگوها و صدای جلسه</b><button type="button" className="ofc-x" aria-label="بستن" onClick={() => setTalk(null)}><X size={15} /></button></div>
        <Suspense fallback={<p className="ofc-hint">…</p>}><VoicePanel key={talk.focus ?? ''} minutesId={id} people={people} topics={(detail?.topics ?? []).map((t) => ({ id: t.id, title: t.title }))} focus={talk.focus} boss={st.boss} onWork={canEdit ? () => void draftOf().then((d) => onEdit(d, true)) : undefined} /></Suspense></section>}

      <div className="mn-view-grid">
        <section className="ofc-card">
          <div className="ofc-card-head"><b>مشخصات</b></div>
          <dl className="mn-summary">
            <div><dt>پروژه‌ها</dt><dd>{m.scope === 'general' ? 'جلسهٔ عمومی / ستادی' : projects.map((p) => p.name).join('، ') || '—'}</dd></div>
            <div><dt>رئیس جلسه</dt><dd>{name(m.chair_id, m.chair_name)}</dd></div>
            <div><dt>دبیر جلسه</dt><dd>{name(m.secretary_id, m.secretary_name)}</dd></div>
            {m.sign_due && m.status === 'signing' && <div><dt>مهلت تأیید</dt><dd>{formatJalaliFa(m.sign_due)}</dd></div>}
            {m.source_minutes_id && <div><dt>ساخته‌شده از</dt><dd><button type="button" className="ofc-link" onClick={() => onOpen(m.source_minutes_id!)}>{fa(st.minutes.find((x) => x.id === m.source_minutes_id)?.code ?? '…')}</button></dd></div>}
          </dl>
          {m.agenda && <><h4 className="mn-h4">دستور جلسه</h4><p className="mn-pre">{m.agenda}</p></>}
          {m.intro && <p className="mn-pre ofc-hint">{m.intro}</p>}
        </section>
        <section className="ofc-card">
          <div className="ofc-card-head"><b>شرکت‌کنندگان و تأییدها</b><small className="ofc-hint">{fa(people.filter((p) => p.attendance === 'present' || p.attendance === 'online').length)} حاضر از {fa(people.length)}</small></div>
          <ul className="mn-ppl">
            {people.map((p) => (
              <li key={p.id}>
                <span><b>{p.name}</b><small>{[P_ROLE[p.role], p.position, p.org].filter(Boolean).join(' · ')}</small></span>
                <Chip label={ATTEND[p.attendance]?.fa} c={ATTEND[p.attendance]?.c} />
                {p.sign_state !== 'none' && <Chip label={SIGN[p.sign_state]?.fa} c={SIGN[p.sign_state]?.c} title={p.sign_note ?? undefined} />}
                {p.signed_by && <small className="mn-note">به نیابت، با امضای {name(p.signed_by)}</small>}
                {proxy && m.status === 'signing' && p.sign_state === 'pending' && p.user_id && p.user_id !== me && <button type="button" className="ofc-btn is-sm" disabled={busy} onClick={() => { if (window.confirm(`به نیابت از ${p.name} امضا می‌کنید؟ «به نیابت از ${p.name}» با نام شما ثبت و چاپ می‌شود.`)) void run(() => st.rpc('ofc_mn_sign_for', { p_minutes: id, p_user: p.user_id, p_note: null }), `به نیابت از ${p.name} امضا شد`) }}>امضا به نیابت</button>}
                {p.sign_note && <small className="mn-note">«{p.sign_note}»</small>}
                {p.absence_reason && <small className="mn-note">دلیل غیبت: {p.absence_reason}</small>}
              </li>
            ))}
          </ul>
        </section>
      </div>

      {(detail?.topics.length ?? 0) > 0 && (
        <section className="ofc-card">
          <div className="ofc-card-head"><b>موضوعات و شرح مذاکرات</b></div>
          {detail!.topics.map((t, i) => <TopicView key={t.id} i={i} t={t} project={t.project_id ? st.projectNames[t.project_id]?.name : null} />)}
        </section>
      )}

      <section className="ofc-card">
        <div className="ofc-card-head"><b><ClipboardList size={15} aria-hidden /> مصوبات و اقدامات</b><small className="ofc-hint">{fa(res.filter((r) => r.needs_followup).length)} مصوبهٔ نیازمند پیگیری</small></div>
        <div className="ofc-table-wrap">
          <table className="ofc-table">
            <thead><tr><th>شماره</th><th>مصوبه</th><th>مسئول</th><th>مهلت</th><th>وضعیت</th><th>اقدام</th>{canManageFinal && <th aria-label="عملیات" />}</tr></thead>
            <tbody>{res.map((r) => {
              const a = actOf(r), es = effStatus(r, today)
              return (
                <tr key={r.id}>
                  <td className="ofc-num">{fa(r.code)}</td>
                  <td><b>{r.title}</b><small>{R_TYPE[r.rtype]}{r.project_id ? ` · ${st.projectNames[r.project_id]?.name ?? ''}` : ''} · اولویت {R_PRIORITY[r.priority]?.fa}{r.needs_followup ? '' : ' · بدون پیگیری'}</small>{r.body && <small className="mn-pre">{r.body}</small>}{r.cancel_reason && <small className="ofc-bad-t">علت لغو: {r.cancel_reason}</small>}{sources.of.has(r.id) && <button type="button" className="ofc-link vc-src" onClick={() => { setTalk({ focus: sources.of.get(r.id)!.segment }); window.scrollTo({ top: 0 }) }}><AudioLines size={12} aria-hidden /> منبع در مذاکرات</button>}</td>
                  <td>{name(r.owner_id, r.owner_name)}{r.collaborators.length > 0 && <small>همکاران: {r.collaborators.map((c) => name(c)).join('، ')}</small>}{r.follow_up_id && <small>پیگیری: {name(r.follow_up_id)}</small>}</td>
                  <td className="ofc-num">{r.due_date ? formatJalaliFa(r.due_date) : '—'}</td>
                  <td><Chip label={R_STATUS[es]?.fa ?? es} c={R_STATUS[es]?.c ?? '#64748b'} /></td>
                  <td>{a ? <button type="button" className="ofc-link" onClick={() => openIssue(a.issue_id)}><ExternalLink size={12} aria-hidden />{a.issue_code ?? 'اقدام'} · {fa(a.progress)}٪</button> : r.needs_followup ? <small>{m.status === 'final' ? '—' : 'پس از ابلاغ ساخته می‌شود'}</small> : <small>ندارد</small>}</td>
                  {canManageFinal && <td className="mn-row-acts">{!['approved', 'cancelled'].includes(r.status) && <>
                    <button type="button" className="ofc-btn is-sm is-ghost" onClick={() => setAmend(r)}>اصلاح</button>
                    {(st.boss || isChair || st.office) && <button type="button" className="ofc-btn is-sm is-ghost" onClick={() => setCancelRes({ r, text: '' })}>لغو</button>}
                  </>}</td>}
                </tr>
              )
            })}</tbody>
          </table>
        </div>
        {amend && <AmendBox r={amend} onDone={(msg) => { setAmend(null); void st.load(); setOk(msg) }} onCancel={() => setAmend(null)} />}
        {cancelRes && (
          <div className="ofc-callout is-warn">
            <b>لغو مصوبهٔ {fa(cancelRes.r.code)} — اقدام مرتبط هم لغو می‌شود</b>
            <textarea className="ofc-input" rows={2} value={cancelRes.text} onChange={(e) => setCancelRes({ ...cancelRes, text: e.target.value })} aria-label="دلیل لغو مصوبه" />
            <div className="ofc-row"><button type="button" className="ofc-btn is-danger" disabled={busy || cancelRes.text.trim().length < 3} onClick={() => void run(() => st.rpc('ofc_mn_cancel_resolution', { p_res: cancelRes.r.id, p_reason: cancelRes.text.trim() }), 'مصوبه و اقدام آن لغو شد').then(() => setCancelRes(null))}>لغو مصوبه</button>
              <button type="button" className="ofc-btn is-ghost" onClick={() => setCancelRes(null)}>انصراف</button></div>
          </div>
        )}
      </section>

      {m.closing && <section className="ofc-card"><div className="ofc-card-head"><b>توضیحات</b></div><p className="mn-pre">{m.closing}</p></section>}

      <section className="ofc-card">
        <div className="ofc-card-head"><b>گردش تأیید و امضاها</b>{(detail?.versions.length ?? 0) > 0 && <small className="ofc-hint">نسخه‌های ابلاغ‌شده: {detail!.versions.map((v) => `${fa(v.version)} (${formatJalaliFa(v.created_at.slice(0, 10))})`).join('، ')}</small>}</div>
        <ol className="mn-timeline">
          {(detail?.signs ?? []).map((s) => (
            <li key={s.id} className={`is-${s.result}`}>
              <b>{STEP_KIND[s.kind] ?? s.kind}: {STEP_RESULT[s.result] ?? s.result}</b>
              <small>{name(s.user_id)}{s.kind === 'chair' && m.chair_id && s.user_id !== m.chair_id && s.result !== 'sent' ? ` به نیابت از ${name(m.chair_id, m.chair_name)}` : ''} · {dt(s.at)} · نسخهٔ {fa(s.version)}</small>
              {s.note && <span className="mn-note">{s.note.split(' | پیش از اصلاح:')[0]}</span>}
            </li>
          ))}
          {!detail?.signs.length && <li className="ofc-hint">هنوز گامی ثبت نشده است.</li>}
        </ol>
      </section>

      {hist && <MinutesHistory minutesId={id} childIds={[...people.map((p) => p.id), ...res.map((r) => r.id), ...(detail?.topics ?? []).map((t) => t.id)]} />}
    </section>
  )
}

function TopicView({ i, t, project }: { i: number; t: MTopic; project: string | null | undefined }) {
  const open = async (path: string) => { const { data } = await supabase.storage.from('office-minutes').createSignedUrl(path, 600); if (data?.signedUrl) window.open(data.signedUrl, '_blank', 'noopener') }
  return (
    <article className="mn-topic-view">
      <h4 className="mn-h4">{fa(i + 1)}. {t.title}{project && <small> ({project})</small>}</h4>
      {t.discussion && <p className="mn-pre">{t.discussion}</p>}
      {t.notes && <p className="mn-pre ofc-hint">{t.notes}</p>}
      {(t.attachments ?? []).length > 0 && <div className="mn-attach">{t.attachments.map((a) => <button key={a.path} type="button" className="ofc-link" onClick={() => void open(a.path)}>{a.name}</button>)}</div>}
    </article>
  )
}

/** after publication: new owner, people or deadline — with a reason; the action in the issues module follows */
function AmendBox({ r, onDone, onCancel }: { r: MRes; onDone: (msg: string) => void; onCancel: () => void }) {
  const st = useMinutesStore()
  const [f, setF] = useState({ owner_id: r.owner_id, follow_up_id: r.follow_up_id, approver_id: r.approver_id, collaborators: r.collaborators, due_date: r.due_date ?? '', reason: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  return (
    <div className="ofc-callout is-info">
      <b>اصلاح مصوبهٔ {fa(r.code)} پس از ابلاغ</b>
      <small>تغییر مسئول، همکاران یا مهلت در اقدام مرتبط هم اعمال و با دلیل در تاریخچه ثبت می‌شود؛ به مسئول در بله اطلاع داده می‌شود.</small>
      <div className="ofc-form">
        <label className="ofc-field"><span className="ofc-field-l">مسئول اصلی</span><UserPick dir={st.directory} label="مسئول اصلی" value={f.owner_id} allowNone={false} onChange={(v) => setF({ ...f, owner_id: v })} /></label>
        <label className="ofc-field"><span className="ofc-field-l">مسئول پیگیری</span><UserPick dir={st.directory} label="مسئول پیگیری" value={f.follow_up_id} onChange={(v) => setF({ ...f, follow_up_id: v })} /></label>
        <label className="ofc-field"><span className="ofc-field-l">تأییدکننده</span><UserPick dir={st.directory} label="تأییدکننده" value={f.approver_id} onChange={(v) => setF({ ...f, approver_id: v })} /></label>
        <label className="ofc-field"><span className="ofc-field-l">مهلت انجام</span><JalaliDateInput value={f.due_date} onChange={(v) => setF({ ...f, due_date: v })} /></label>
        <div className="ofc-field is-wide"><span className="ofc-field-l">همکاران</span><UsersPick dir={st.directory} label="افزودن همکار" value={f.collaborators} exclude={[f.owner_id]} onChange={(v) => setF({ ...f, collaborators: v })} /></div>
        <label className="ofc-field is-wide"><span className="ofc-field-l">دلیل اصلاح *</span><input className="ofc-input" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></label>
      </div>
      {err && <p className="ofc-err"><AlertTriangle size={14} aria-hidden /> {err}</p>}
      <div className="ofc-row">
        <button type="button" className="ofc-btn is-primary" disabled={busy || f.reason.trim().length < 3} onClick={async () => {
          setBusy(true); setErr(null)
          try {
            await st.rpc('ofc_mn_amend_resolution', { p_res: r.id, p_patch: { owner_id: f.owner_id ?? '', follow_up_id: f.follow_up_id ?? '', approver_id: f.approver_id ?? '', collaborators: f.collaborators, due_date: f.due_date }, p_reason: f.reason.trim() })
            onDone('مصوبه اصلاح شد و اقدام مرتبط به‌روز شد')
          } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
        }}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} ثبت اصلاح</button>
        <button type="button" className="ofc-btn is-ghost" onClick={onCancel}>انصراف</button>
      </div>
    </div>
  )
}

const FIELD_FA: Record<string, string> = {
  title: 'عنوان', held_on: 'تاریخ', starts_at: 'شروع', ends_at: 'پایان', location: 'محل', chair_id: 'رئیس جلسه', secretary_id: 'دبیر جلسه', status: 'وضعیت',
  version: 'نسخه', agenda: 'دستور جلسه', owner_id: 'مسئول اصلی', due_date: 'مهلت', follow_up_id: 'مسئول پیگیری', collaborators: 'همکاران', body: 'شرح',
  attendance: 'حضور', sign_state: 'تأیید', role: 'نقش', discussion: 'مذاکرات', task_id: 'اقدام', priority: 'اولویت', needs_followup: 'نیازمند پیگیری', name: 'نام',
}
const TBL_FA: Record<string, string> = { ofc_minutes: 'صورت‌جلسه', ofc_minutes_people: 'شرکت‌کننده', ofc_minutes_topics: 'موضوع', ofc_minutes_resolutions: 'مصوبه', ofc_minutes_projects: 'پروژه' }

/** every recorded change of these minutes and their people, topics and resolutions (read-only) */
function MinutesHistory({ minutesId, childIds }: { minutesId: string; childIds: string[] }) {
  const st = useMinutesStore()
  const [rows, setRows] = useState<{ id: number; tbl: string; action: string; changed: Record<string, unknown>; by_user: string | null; at: string }[] | null>(null)
  useEffect(() => {
    void supabase.from('ofc_log').select('id, tbl, action, changed, by_user, at').like('tbl', 'ofc_minutes%').in('record_id', [minutesId, ...childIds]).order('at', { ascending: false }).limit(300)
      .then(({ data }) => setRows((data ?? []) as never))
  }, [minutesId, childIds.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps
  const name = (uid: string | null) => (uid ? st.directory.find((p) => p.user_id === uid)?.name : null) ?? 'سامانه'
  const show = (v: unknown) => (Array.isArray(v) ? (v.length === 2 ? `${String(v[0] ?? '—')} ← ${String(v[1] ?? '—')}` : '') : '')
  return (
    <section className="ofc-card">
      <div className="ofc-card-head"><b><History size={15} aria-hidden /> تاریخچهٔ تغییرات</b><small className="ofc-hint">ثبت خودکار؛ قابل ویرایش یا حذف نیست</small></div>
      {!rows ? <p className="ofc-hint"><Loader2 size={14} className="animate-spin" /> در حال خواندن…</p> : (
        <ol className="mn-timeline is-log">{rows.map((r) => (
          <li key={r.id}>
            <b>{TBL_FA[r.tbl] ?? r.tbl}: {r.action === 'insert' ? 'افزوده شد' : r.action === 'delete' ? 'حذف شد' : 'تغییر کرد'}</b>
            <small>{name(r.by_user)} · {dt(r.at)}</small>
            {r.action === 'update' && <span className="mn-note">{Object.entries(r.changed).filter(([k]) => FIELD_FA[k]).map(([k, v]) => `${FIELD_FA[k]}: ${show(v)}`).join(' | ')}</span>}
            {r.action !== 'update' && typeof r.changed.title === 'string' && <span className="mn-note">{r.changed.title as string}</span>}
            {r.action !== 'update' && typeof r.changed.name === 'string' && <span className="mn-note">{r.changed.name as string}</span>}
          </li>
        ))}{rows.length === 0 && <li className="ofc-hint">تغییری ثبت نشده است.</li>}</ol>
      )}
    </section>
  )
}
