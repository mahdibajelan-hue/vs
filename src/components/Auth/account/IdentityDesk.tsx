import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { ArrowRight, BadgeCheck, CalendarClock, Check, Fingerprint, Landmark, Loader2, RotateCcw, Search, ShieldAlert, UserCheck, UserRound } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { formatJalaliFa } from '../../../lib/jalali'
import { LEVELS, STEP_FA, levelBoard, setFinancial, setRequiredLevel, verifyIdentity, type LevelDetail, type StepKey } from '../../../lib/identityLevel'
import { useIdentityLevels } from '../../../store/useIdentityLevels'
import { WithLevel } from '../../common/LevelMark'

const fa = (n: number | string) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const day = (iso?: string | null) => (iso ? formatJalaliFa(iso.slice(0, 10)) : '')
type Filter = 'short' | 'waiting' | 'expiring' | 'all'
type Row = LevelDetail & { avatar?: string }
/** the steps the person does himself on «احراز هویت من», and the one the officer does */
const SELF: StepKey[] = ['contact', 'identity', 'two_step', 'commitment', 'signature', 'device']
const hue = (id: string) => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7)
const initials = (n: string) => { const p = n.trim().split(/\s+/); return ((p[0]?.[0] ?? '') + (p.length > 1 ? p[p.length - 1][0] : '')) || '؟' }
const review = (r: Row) => r.steps.find((s) => s.key === 'in_person')
const soon = (r: Row) => { const e = review(r)?.expires_at; return !!e && review(r)?.done && Date.parse(e) - Date.now() < 30 * 86400000 }

/**
 * «میز تأیید حضوری» — for the administrative affairs of the project, the executive and the system admin. At the top,
 * how the people stand: the share of each level and who needs attention. Each person is a row with his photo (level on
 * its corner), the seven steps as a track and his level against the level his position needs; opened, it says plainly
 * what is the person's own to do and what is the officer's: the in-person check (once done it shows as done, with its
 * date and expiry, and can be renewed), the activation of a waiting device key, and for the admin, the required level
 * and the financial authority per project.
 */
export function IdentityDesk({ onBack }: { onBack?: () => void }) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [f, setF] = useState<Filter>('short')
  const [lvl, setLvl] = useState<number | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [admin, setAdmin] = useState(false)
  const load = useCallback(() => { levelBoard().then((r) => setRows(r as Row[])).catch((e: Error) => setErr(e.message)); void useIdentityLevels.getState().refresh() }, [])
  useEffect(() => { load(); void supabase.rpc('is_admin_user').then(({ data }) => setAdmin(!!data)) }, [load])

  const waiting = (r: Row) => r.devices.some((v) => v.status === 'pending')
  const all = rows ?? []
  const counts = useMemo(() => ({
    short: all.filter((r) => !r.ok).length, waiting: all.filter(waiting).length, expiring: all.filter(soon).length, all: all.length,
    by: [0, 1, 2, 3].map((l) => all.filter((r) => r.level === l).length),
  }), [all])
  const list = useMemo(() => all.filter((r) => (f === 'all' || (f === 'short' ? !r.ok : f === 'waiting' ? waiting(r) : soon(r)))
    && (lvl === null || r.level === lvl)
    && (!q.trim() || `${r.name} ${r.email ?? ''} ${r.position ?? ''}`.includes(q.trim()))), [all, f, q, lvl])

  return (
    <div className="idl idd">
      <header className="idd-head">
        {onBack && <button type="button" className="idl-back" onClick={onBack} aria-label="بازگشت"><ArrowRight size={16} /></button>}
        <div className="idd-title">
          <b>میز تأیید حضوری</b>
          <small>کارت ملی را با خود فرد تطبیق دهید و کلید دستگاهی را که همراه دارد فعال کنید. کارهای دیگر را خود فرد در «احراز هویت من» انجام می‌دهد.</small>
        </div>
      </header>

      {rows && <section className="idd-dist" aria-label="پراکندگی سطح‌ها">
        <div className="idd-bar" role="img" aria-label={`سطح ۰: ${counts.by[0]}، سطح ۱: ${counts.by[1]}، سطح ۲: ${counts.by[2]}، سطح ۳: ${counts.by[3]}`}>
          {counts.by.map((n, l) => n > 0 && <i key={l} className={`is-l${l}`} style={{ flexGrow: n }} />)}
        </div>
        <div className="idd-legend">
          {counts.by.map((n, l) => (
            <button key={l} type="button" className={`is-l${l} ${lvl === l ? 'is-on' : ''}`} aria-pressed={lvl === l} onClick={() => setLvl((x) => (x === l ? null : l))}>
              <i /><span>{l ? LEVELS[l as 1 | 2 | 3].short : 'بدون سطح'}</span><b>{fa(n)}</b>
            </button>
          ))}
        </div>
      </section>}

      <div className="idl-desk-tools">
        <div className="idl-seg" role="tablist" aria-label="فیلتر">
          {([['short', 'کمتر از لازم'], ['waiting', 'کلید منتظر'], ['expiring', 'تمدید نزدیک'], ['all', 'همه']] as [Filter, string][]).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={f === k} className={f === k ? 'is-on' : ''} onClick={() => setF(k)}>{l}<small>{fa(counts[k])}</small></button>
          ))}
        </div>
        <label className="idl-search"><Search size={14} aria-hidden /><input type="search" placeholder="نام، ایمیل یا سمت…" aria-label="جستجو" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      </div>

      {err && <p className="idl-err" role="alert">{err}</p>}
      {!rows ? <div className="idl-sk-rows">{[0, 1, 2, 3, 4].map((i) => <i key={i} />)}</div>
        : !list.length ? <div className="idl-empty"><BadgeCheck size={22} aria-hidden /><b>{f === 'waiting' ? 'کلید منتظری نیست' : f === 'short' ? 'سطح همه به اندازهٔ سمتشان است' : f === 'expiring' ? 'تأییدی تا یک ماه آینده منقضی نمی‌شود' : 'کسی پیدا نشد'}</b></div>
        : <ul className="idd-people">{list.map((r, i) => (
          <li key={r.user_id} className={`${open === r.user_id ? 'is-open' : ''} ${r.ok ? 'is-ok' : 'is-short'}`} style={{ ['--i' as string]: Math.min(i, 12) }}>
            <button type="button" className="idd-row" aria-expanded={open === r.user_id} onClick={() => setOpen((o) => (o === r.user_id ? null : r.user_id))}>
              <WithLevel size={40} level={r.level}>
                {r.avatar ? <img className="idd-av" src={r.avatar} alt="" /> : <span className="idd-av" style={{ '--h': hue(r.user_id) } as CSSProperties}>{initials(r.name)}</span>}
              </WithLevel>
              <span className="idd-who"><b>{r.name}</b><small>{r.position || r.positions.map((p) => p.title).join('، ') || r.email}</small></span>
              <span className="idd-track" aria-label={`${r.steps.filter((s) => s.done).length} از ${r.steps.length} مرحله`}>
                {r.steps.map((s) => <i key={s.key} className={`is-l${s.level} ${s.done ? 'is-done' : ''}`} title={`${STEP_FA[s.key].title}${s.done ? '' : ' — مانده'}`} />)}
              </span>
              {waiting(r) && <em className="idl-pill is-wait"><Fingerprint size={12} aria-hidden /> کلید منتظر</em>}
              <span className={`idd-lv ${r.ok ? 'is-ok' : 'is-short'}`} title={`سطح ${r.level} از سطح لازم ${r.required}`}>
                <b>{fa(r.level)}</b><small>از {fa(r.required)}</small>
              </span>
            </button>
            {open === r.user_id && <PersonPanel r={r} admin={admin} reload={load} />}
          </li>
        ))}</ul>}
    </div>
  )
}

function PersonPanel({ r, admin, reload }: { r: Row; admin: boolean; reload: () => void }) {
  const rv = review(r)
  const verified = !!rv?.done
  const pending = r.devices.filter((v) => v.status === 'pending').length
  const [renew, setRenew] = useState(false)
  const [seen, setSeen] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const [lv, setLv] = useState<string>(r.override ? String(r.override.level) : '')
  const [why, setWhy] = useState(r.override?.reason ?? '')
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([])
  const [proj, setProj] = useState('')
  useEffect(() => { if (admin) void supabase.from('master_projects').select('id, official_name').order('official_name').then(({ data }) => setProjects(((data ?? []) as { id: string; official_name: string }[]).map((x) => ({ id: x.id, name: x.official_name })))) }, [admin])
  const selfMissing = r.steps.filter((s) => SELF.includes(s.key) && !s.done)
  const identityOk = r.steps.find((s) => s.key === 'identity')?.done
  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key); setMsg(null)
    try { await fn(); setMsg({ ok: true, t: ok }); setRenew(false); setSeen(false); setNote(''); reload() } catch (e) { setMsg({ ok: false, t: e instanceof Error ? e.message : String(e) }) } finally { setBusy(null) }
  }
  const showForm = !verified || renew || pending > 0
  return (
    <div className="idd-panel">
      <section className="idd-card">
        <h4><UserRound size={15} aria-hidden /> بر عهدهٔ خود فرد</h4>
        {selfMissing.length ? <>
          <ul className="idd-todo">{selfMissing.map((s) => <li key={s.key} className={`is-l${s.level}`}><i />{STEP_FA[s.key].title}{s.key === 'device' && (s.pending ?? 0) > 0 ? <em>ثبت شده، منتظر فعال‌سازی شما</em> : null}</li>)}</ul>
          <p className="idd-note">این‌ها را خود فرد در «پروفایل من ← احراز هویت من» انجام می‌دهد؛ تأیید حضوری شما جای آن‌ها را نمی‌گیرد.</p>
        </> : <p className="idd-done"><Check size={14} aria-hidden /> همهٔ کارهای خودش انجام شده است.</p>}
      </section>

      <section className={`idd-card ${verified && !renew ? 'is-verified' : ''}`}>
        <h4><UserCheck size={15} aria-hidden /> تأیید حضوری هویت</h4>
        {verified && (
          <div className="idd-stamp" key={rv?.at ?? ''}>
            <span className="idd-stamp-ico" aria-hidden><Check size={18} strokeWidth={3} /></span>
            <span><b>تأیید شده</b><small>{rv?.by ? `${rv.by} · ` : ''}{day(rv?.at)}</small><small><CalendarClock size={12} aria-hidden /> معتبر تا {day(rv?.expires_at)}{soon(r) ? ' — به‌زودی تمدید شود' : ''}</small></span>
            {!renew && !pending && <button type="button" className="idl-act" onClick={() => setRenew(true)}><RotateCcw size={13} aria-hidden /> تمدید</button>}
          </div>
        )}
        {showForm && (
          <form className="idd-verify" onSubmit={(e) => { e.preventDefault(); void act('verify', () => verifyIdentity(r.user_id, note), pending ? 'تأیید ثبت و کلید دستگاه فعال شد' : 'تأیید حضوری ثبت شد') }}>
            {verified && pending > 0 && <p className="idd-note is-wait"><Fingerprint size={13} aria-hidden /> {fa(pending)} کلید دستگاه منتظر است؛ با دیدن دوبارهٔ کارت ملی و دستگاه، آن را فعال کنید.</p>}
            {!identityOk && <p className="idl-err"><ShieldAlert size={13} aria-hidden /> کد ملی و تاریخ تولد این فرد هنوز ثبت نشده است.</p>}
            <label className="idl-check"><input type="checkbox" checked={seen} onChange={(e) => setSeen(e.target.checked)} /> کارت ملی را دیدم و با خود فرد تطبیق دادم</label>
            <input className="idl-in" placeholder="یادداشت (اختیاری)، مثلاً شمارهٔ سریال کارت" value={note} onChange={(e) => setNote(e.target.value)} />
            <span className="idd-row-acts">
              <button type="submit" className="idl-act is-primary" disabled={!seen || !identityOk || busy !== null}>
                {busy === 'verify' ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Check size={14} aria-hidden />} {pending ? 'ثبت تأیید و فعال‌سازی کلید' : verified ? 'تمدید تأیید' : 'ثبت تأیید'}
              </button>
              {renew && <button type="button" className="idl-act" onClick={() => setRenew(false)}>انصراف</button>}
            </span>
          </form>
        )}
      </section>

      {admin && <section className="idd-card idd-admin">
        <h4><Landmark size={15} aria-hidden /> مدیر سامانه</h4>
        <div className="idl-admin-row">
          <b>سطح لازم</b>
          <select className="idl-in" value={lv} onChange={(e) => setLv(e.target.value)} aria-label="سطح لازم">
            <option value="">بر اساس سمت</option>{([1, 2, 3] as const).map((l) => <option key={l} value={l}>{LEVELS[l].fa}</option>)}
          </select>
          {lv && <input className="idl-in" placeholder="دلیل" value={why} onChange={(e) => setWhy(e.target.value)} />}
          <button type="button" className="idl-act" disabled={busy !== null || (!!lv && why.trim().length < 3)} onClick={() => void act('lv', () => setRequiredLevel(r.user_id, lv ? Number(lv) : null, why), 'سطح لازم ذخیره شد')}>ذخیره</button>
        </div>
        <div className="idl-admin-row">
          <b>اختیار امضای مالی</b>
          <span className="idl-fins">{r.financial.length ? r.financial.map((x) => (
            <span key={x.project_id ?? 'all'}>{x.project}<button type="button" aria-label={`برداشتن اختیار ${x.project}`} disabled={busy !== null}
              onClick={() => void act('fin', () => setFinancial(r.user_id, x.project_id, false, ''), 'اختیار مالی برداشته شد')}>×</button></span>
          )) : <span className="idl-hint">ندارد</span>}</span>
        </div>
        <div className="idl-admin-row">
          <select className="idl-in" value={proj} onChange={(e) => setProj(e.target.value)} aria-label="پروژه">
            <option value="">انتخاب پروژه…</option><option value="*">همهٔ پروژه‌ها</option>
            {projects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <button type="button" className="idl-act" disabled={!proj || busy !== null}
            onClick={() => void act('fin', () => setFinancial(r.user_id, proj === '*' ? null : proj, true, ''), 'اختیار امضای مالی داده شد').then(() => setProj(''))}>اعطای اختیار مالی</button>
        </div>
      </section>}
      {msg && <p className={`idd-msg ${msg.ok ? 'is-ok' : 'is-bad'}`} role="status">{msg.ok ? <Check size={14} aria-hidden /> : <ShieldAlert size={14} aria-hidden />} {msg.t}</p>}
    </div>
  )
}
