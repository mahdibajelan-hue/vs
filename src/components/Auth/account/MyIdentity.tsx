import { AppleKeyHelp } from '../../common/AppleKeyHelp'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Building2, Check, ChevronLeft, Fingerprint, IdCard, KeyRound, Landmark, Loader2, Lock, PenLine, ScrollText,
  ShieldCheck, Smartphone, Trash2, UserCheck, UsersRound,
} from 'lucide-react'
import { formatJalaliFa } from '../../../lib/jalali'
import {
  LEVELS, STEP_FA, deviceKeyError, deviceKeySupported, myLevel, onPhoneNow, registerDeviceKey, revokeDevice,
  type LevelDetail, type LevelStep, type StepKey,
} from '../../../lib/identityLevel'
import type { ProfileTab } from '../../../store/useProfileModal'
import { IdentityDesk } from './IdentityDesk'
import './identity.css'

const fa = (n: number | string) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const day = (iso?: string | null) => (iso ? formatJalaliFa(iso.slice(0, 10)) : '')
const ICON: Record<StepKey, typeof Check> = {
  contact: Smartphone, identity: IdCard, two_step: KeyRound, commitment: ScrollText, signature: PenLine, device: Fingerprint, in_person: UserCheck,
}

/**
 * «احراز هویت من»: the person's level of identity assurance as a gauge (the needle on his level, a notch on the level
 * his position needs), and below it the pipe of steps from level 1 to 3 — what is done, what is next and where to do it.
 */
export function MyIdentity({ onGo }: { onGo: (tab: ProfileTab) => void }) {
  const [d, setD] = useState<LevelDetail | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [desk, setDesk] = useState(false)
  const load = useCallback(() => { myLevel().then(setD).catch((e: Error) => setErr(e.message)) }, [])
  useEffect(load, [load])

  if (err) return <p className="idl-err" role="alert">{err}</p>
  if (!d) return <IdentitySkeleton />
  if (desk) return <IdentityDesk onBack={() => setDesk(false)} />
  const lvl = d.level, req = d.required
  const next = d.steps.find((s) => !s.done)
  return (
    <div className="idl">
      <section className={`idl-hero ${d.ok ? 'is-ok' : 'is-short'}`}>
        <Gauge level={lvl} required={req} />
        <div className="idl-hero-t">
          <small>سطح احراز هویت شما</small>
          <b>{lvl ? LEVELS[lvl as 1 | 2 | 3].fa : 'هنوز سطح ۱ کامل نشده'}</b>
          <p>{d.ok
            ? <>سمت شما {fa(req)} سطح می‌خواهد و همهٔ امضاهای شما مجاز است.</>
            : <>سمت شما <em>سطح {fa(req)}</em> می‌خواهد{d.positions.length ? <> ({d.positions.map((p) => p.title).join('، ')})</> : null}. تا آن را کامل نکنید، {req === 3 ? 'اسناد مالی' : 'صورت‌جلسات'} را نمی‌توانید امضا کنید.</>}</p>
          {d.override && <p className="idl-note">سطح لازم را مدیر سامانه تعیین کرده است: {d.override.reason}</p>}
          {d.suspended && <p className="idl-err">امضای الکترونیکی شما تعلیق یا ابطال شده است؛ با مدیر سامانه تماس بگیرید.</p>}
          {next && <a className="idl-next" href={`#idl-${next.key}`}><span>قدم بعد</span><b>{STEP_FA[next.key].title}</b><ChevronLeft size={15} aria-hidden /></a>}
        </div>
      </section>

      <Pipe d={d} onGo={onGo} reload={load} />

      {d.financial.length > 0 && (
        <section className="idl-fin">
          <Landmark size={16} aria-hidden />
          <div><b>اختیار امضای اسناد مالی</b><small>{d.financial.map((f) => f.project).join('، ')}</small></div>
        </section>
      )}

      {d.officer && (
        <button type="button" className="idl-desk-open" onClick={() => setDesk(true)}>
          <UsersRound size={17} aria-hidden />
          <span><b>میز تأیید حضوری</b><small>سطح همکاران، تأیید هویت و فعال‌سازی گوشی</small></span>
          <ChevronLeft size={16} aria-hidden />
        </button>
      )}
    </div>
  )
}

// ── the gauge: three segments over a half circle (level 1 on the right, as Persian reads), the needle swings in
export function Gauge({ level, required, size = 168 }: { level: number; required: number; size?: number }) {
  const [on, setOn] = useState(false)
  useEffect(() => { const t = requestAnimationFrame(() => setOn(true)); return () => cancelAnimationFrame(t) }, [])
  const pt = (a: number, r: number) => [100 + r * Math.cos((a * Math.PI) / 180), 100 - r * Math.sin((a * Math.PI) / 180)]
  const arc = (a1: number, a2: number, r: number) => { const [x1, y1] = pt(a1, r), [x2, y2] = pt(a2, r); return `M${x1.toFixed(2)} ${y1.toFixed(2)} A${r} ${r} 0 0 0 ${x2.toFixed(2)} ${y2.toFixed(2)}` }
  const angle = level ? level * 60 - 30 : 4
  const [rx, ry] = pt(required * 60 - 30, 97)
  return (
    <svg className="idl-gauge" viewBox="0 0 200 118" width={size} role="img" aria-label={`سطح فعلی ${level} از ۳، سطح لازم ${required}`}>
      {[1, 2, 3].map((l) => (
        <path key={l} d={arc((l - 1) * 60 + 2, l * 60 - 2, 80)} className={`idl-seg is-l${l} ${l <= level ? 'is-on' : ''}`} style={{ ['--i' as string]: l }} />
      ))}
      {[1, 2, 3].map((l) => { const [x, y] = pt(l * 60 - 30, 58); return <text key={l} x={x} y={y + 4} className={`idl-tick ${l === level ? 'is-cur' : ''}`}>{fa(l)}</text> })}
      <circle cx={rx} cy={ry} r="4.6" className="idl-req"><title>{`سطح لازم برای سمت شما: ${fa(required)}`}</title></circle>
      <g className="idl-needle" style={{ transform: `rotate(${on ? -angle : -4}deg)` }}>
        <path d="M100 96 L176 100 L100 104 Z" />
      </g>
      <circle cx="100" cy="100" r="9" className="idl-hub" />
      <circle cx="100" cy="100" r="3.4" className="idl-hub-dot" />
    </svg>
  )
}

// ── the pipe: the steps from level 1 to 3; the pipe fills up to the first missing step
function Pipe({ d, onGo, reload }: { d: LevelDetail; onGo: (tab: ProfileTab) => void; reload: () => void }) {
  const firstMissing = d.steps.findIndex((s) => !s.done)
  const fill = firstMissing < 0 ? 1 : firstMissing / d.steps.length
  const byLevel = useMemo(() => [1, 2, 3].map((l) => ({ l: l as 1 | 2 | 3, steps: d.steps.filter((s) => s.level === l) })), [d.steps])
  return (
    <ol className="idl-pipe" style={{ ['--fill' as string]: fill }}>
      {byLevel.map(({ l, steps }) => {
        const done = l <= d.level
        return (
          <li key={l} className={`idl-lvl is-l${l} ${done ? 'is-done' : ''} ${l === d.required ? 'is-req' : ''}`}>
            <div className="idl-lvl-h">
              <span className="idl-badge">{done ? <Check size={15} strokeWidth={3} aria-hidden /> : fa(l)}</span>
              <div><b>{LEVELS[l].fa}</b><small>{LEVELS[l].can.join(' · ')}</small></div>
              {l === d.required && <em className="idl-req-chip">لازم برای سمت شما</em>}
            </div>
            <ul>{steps.map((s) => <Step key={s.key} n={d.steps.indexOf(s)} s={s} isNext={d.steps[firstMissing]?.key === s.key} d={d} onGo={onGo} reload={reload} />)}</ul>
          </li>
        )
      })}
    </ol>
  )
}

function Step({ n, s, isNext, d, onGo, reload }: { n: number; s: LevelStep; isNext: boolean; d: LevelDetail; onGo: (tab: ProfileTab) => void; reload: () => void }) {
  const I = ICON[s.key]
  const t = STEP_FA[s.key]
  return (
    <li id={`idl-${s.key}`} className={`idl-step ${s.done ? 'is-done' : ''} ${isNext ? 'is-next' : ''}`} style={{ ['--n' as string]: n }}>
      <span className="idl-node" aria-hidden>{s.done ? <Check size={11} strokeWidth={3.4} /> : null}</span>
      <span className="idl-step-ico" aria-hidden><I size={16} /></span>
      <div className="idl-step-t">
        <b>{t.title}<span className="sr-only">{s.done ? ' — انجام شده' : ' — مانده'}</span></b>
        <small>{detailOf(s) ?? t.why}</small>
        {s.key === 'device' && <Devices d={d} reload={reload} />}
      </div>
      {!s.done && <StepAction s={s} onGo={onGo} reload={reload} />}
    </li>
  )
}

function detailOf(s: LevelStep): string | null {
  if (s.key === 'two_step' && s.done) return s.totp ? 'فعال با Google Authenticator' : 'فعال با کد پیامکی'
  if (s.key === 'in_person' && s.done) return `تأیید ${s.by ?? ''} در ${day(s.at)} · معتبر تا ${day(s.expires_at)}`
  if (s.key === 'in_person' && !s.done) return 'با کارت ملی و گوشی خود به امور اداری طرح یا مجری طرح مراجعه کنید؛ گوشی همان‌جا فعال می‌شود'
  return null
}

function StepAction({ s, onGo, reload }: { s: LevelStep; onGo: (tab: ProfileTab) => void; reload: () => void }) {
  const go = (tab: ProfileTab, label: string) => <button type="button" className="idl-act" onClick={() => onGo(tab)}>{label}<ChevronLeft size={14} aria-hidden /></button>
  switch (s.key) {
    case 'contact': return go('neda', 'تأیید')
    case 'identity': return go('info', 'ثبت')
    case 'signature': return go('info', 'ثبت امضا')
    case 'two_step': return go('security', 'فعال‌سازی')
    case 'commitment': return go('security', 'پذیرش')
    case 'device': return (s.pending ?? 0) > 0 ? <em className="idl-wait">منتظر تأیید حضوری</em> : <RegisterDevice reload={reload} />
    default: return <em className="idl-wait"><Building2 size={13} aria-hidden /> حضوری</em>
  }
}

function RegisterDevice({ reload }: { reload: () => void }) {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [ok, setOk] = useState<boolean | null>(null)
  useEffect(() => { void deviceKeySupported().then(setOk) }, [])
  const run = async () => {
    setBusy(true); setMsg(null)
    try { await registerDeviceKey(); reload() } catch (e) { setMsg(deviceKeyError(e, true)) } finally { setBusy(false) }
  }
  if (ok === false) return <em className="idl-wait" title="این دستگاه اثر انگشت، چهره یا قفل صفحه ندارد یا مرورگر آن را پشتیبانی نمی‌کند">این مرورگر پشتیبانی نمی‌کند؛ فرین را روی گوشی باز کنید</em>
  return (
    <span className="idl-reg">
      <button type="button" className="idl-act is-primary" disabled={busy || ok === null} onClick={() => void run()}>
        {busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : onPhoneNow() ? <Fingerprint size={14} aria-hidden /> : <Smartphone size={14} aria-hidden />} {onPhoneNow() ? 'ثبت همین گوشی' : 'ثبت گوشی با QR'}
      </button>
      {!onPhoneNow() && <small>بلوتوث رایانه و گوشی روشن باشد؛ یا فرین را روی گوشی باز و همان‌جا ثبت کنید.</small>}
      {msg && <small className="idl-err" role="alert">{msg}</small>}
      <AppleKeyHelp open={!!msg} />
    </span>
  )
}

function Devices({ d, reload }: { d: LevelDetail; reload: () => void }) {
  const [busy, setBusy] = useState<string | null>(null)
  if (!d.devices.length) return null
  const drop = async (id: string) => {
    if (!window.confirm('این گوشی حذف شود؟ برای گوشی تازه دوباره باید حضوری تأیید شوید.')) return
    setBusy(id)
    try { await revokeDevice(id, 'حذف توسط صاحب دستگاه'); reload() } finally { setBusy(null) }
  }
  return (
    <ul className="idl-devs">{d.devices.map((v) => (
      <li key={v.id} className={`is-${v.status}`}>
        {v.status === 'active' ? <ShieldCheck size={14} aria-hidden /> : <Lock size={14} aria-hidden />}
        <span>{v.label || 'دستگاه'}{v.kind === 'computer' && ' — رایانه؛ برای امضا پذیرفته نیست'}<small>{v.status === 'active' ? `فعال از ${day(v.activated_at)}${v.last_used_at ? ` · آخرین امضا ${day(v.last_used_at)}` : ''}` : `ثبت ${day(v.registered_at)} · منتظر تأیید حضوری`}</small></span>
        <button type="button" className="idl-x" aria-label={`حذف ${v.label}`} disabled={busy === v.id} onClick={() => void drop(v.id)}>{busy === v.id ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}</button>
      </li>
    ))}</ul>
  )
}

function IdentitySkeleton() {
  return (
    <div className="idl" aria-busy="true" aria-label="در حال بارگذاری">
      <div className="idl-hero idl-sk"><span className="idl-sk-g" /><span className="idl-sk-l"><i /><i /><i /></span></div>
      <div className="idl-sk-rows">{[0, 1, 2, 3].map((i) => <i key={i} />)}</div>
    </div>
  )
}

