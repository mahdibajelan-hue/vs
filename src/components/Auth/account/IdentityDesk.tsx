import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowRight, Check, Fingerprint, Landmark, Loader2, Search, ShieldAlert, UserCheck } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { LEVELS, STEP_FA, levelBoard, setFinancial, setRequiredLevel, verifyIdentity, type LevelDetail } from '../../../lib/identityLevel'

const fa = (n: number | string) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
type Filter = 'short' | 'waiting' | 'all'

/**
 * «میز تأیید حضوری» — for the administrative affairs of the project, the executive and the system admin: everyone's
 * level against the level his position needs; the person stands in front of the officer with his national card and
 * the device he registered, and «تأیید حضوری» records the check (one year) and activates that device key.
 * The system admin also sets a person's required level and his financial signing authority.
 */
export function IdentityDesk({ onBack }: { onBack?: () => void }) {
  const [rows, setRows] = useState<LevelDetail[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [f, setF] = useState<Filter>('short')
  const [open, setOpen] = useState<string | null>(null)
  const [admin, setAdmin] = useState(false)
  const load = useCallback(() => { levelBoard().then(setRows).catch((e: Error) => setErr(e.message)) }, [])
  useEffect(() => { load(); void supabase.rpc('is_admin_user').then(({ data }) => setAdmin(!!data)) }, [load])

  const waiting = (r: LevelDetail) => r.devices.some((v) => v.status === 'pending')
  const list = useMemo(() => (rows ?? []).filter((r) => (f === 'all' || (f === 'short' ? !r.ok : waiting(r)))
    && (!q.trim() || `${r.name} ${r.email ?? ''} ${r.position ?? ''}`.includes(q.trim()))), [rows, f, q])
  const counts = useMemo(() => ({ short: (rows ?? []).filter((r) => !r.ok).length, waiting: (rows ?? []).filter(waiting).length, all: rows?.length ?? 0 }), [rows])

  return (
    <div className="idl idl-desk">
      <div className="idl-desk-h">
        {onBack && <button type="button" className="idl-back" onClick={onBack} aria-label="بازگشت"><ArrowRight size={16} /></button>}
        <div><b>میز تأیید حضوری</b><small>کارت ملی را با خود فرد تطبیق دهید و کلید دستگاهی را که همراه دارد فعال کنید.</small></div>
      </div>
      <div className="idl-desk-tools">
        <div className="idl-seg" role="tablist" aria-label="فیلتر">
          {([['short', 'سطح کمتر از لازم'], ['waiting', 'منتظر تأیید حضوری'], ['all', 'همه']] as [Filter, string][]).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={f === k} className={f === k ? 'is-on' : ''} onClick={() => setF(k)}>{l}<small>{fa(counts[k])}</small></button>
          ))}
        </div>
        <label className="idl-search"><Search size={14} aria-hidden /><input type="search" placeholder="نام، ایمیل یا سمت…" aria-label="جستجو" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      </div>
      {err && <p className="idl-err" role="alert">{err}</p>}
      {!rows ? <div className="idl-sk-rows">{[0, 1, 2, 3, 4].map((i) => <i key={i} />)}</div>
        : !list.length ? <p className="idl-empty">{f === 'waiting' ? 'کسی منتظر تأیید حضوری نیست.' : f === 'short' ? 'سطح همه به اندازهٔ سمتشان است.' : 'کسی پیدا نشد.'}</p>
        : <ul className="idl-people">{list.map((r) => (
          <li key={r.user_id} className={open === r.user_id ? 'is-open' : ''}>
            <button type="button" className="idl-person" aria-expanded={open === r.user_id} onClick={() => setOpen((o) => (o === r.user_id ? null : r.user_id))}>
              <span className="idl-person-t"><b>{r.name}</b><small>{r.position || r.positions.map((p) => p.title).join('، ') || r.email}</small></span>
              {waiting(r) && <em className="idl-pill is-wait"><Fingerprint size={12} aria-hidden /> کلید منتظر</em>}
              <span className={`idl-lv ${r.ok ? 'is-ok' : 'is-short'}`} title={`سطح ${r.level} از لازم ${r.required}`}><b>{fa(r.level)}</b><i>/</i>{fa(r.required)}</span>
            </button>
            {open === r.user_id && <PersonPanel r={r} admin={admin} reload={load} />}
          </li>
        ))}</ul>}
    </div>
  )
}

function PersonPanel({ r, admin, reload }: { r: LevelDetail; admin: boolean; reload: () => void }) {
  const [seen, setSeen] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const [lv, setLv] = useState<string>(r.override ? String(r.override.level) : '')
  const [why, setWhy] = useState(r.override?.reason ?? '')
  const missing = r.steps.filter((s) => !s.done)
  const identityOk = r.steps.find((s) => s.key === 'identity')?.done
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([])
  const [proj, setProj] = useState('')
  useEffect(() => { if (admin) void supabase.from('master_projects').select('id, official_name').order('official_name').then(({ data }) => setProjects(((data ?? []) as { id: string; official_name: string }[]).map((x) => ({ id: x.id, name: x.official_name })))) }, [admin])
  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key); setMsg(null)
    try { await fn(); setMsg({ ok: true, t: ok }); reload() } catch (e) { setMsg({ ok: false, t: e instanceof Error ? e.message : String(e) }) } finally { setBusy(null) }
  }
  return (
    <div className="idl-panel">
      <div className="idl-miss">
        {missing.length ? missing.map((s) => <span key={s.key} className={`is-l${s.level}`}>{STEP_FA[s.key].title}</span>) : <span className="is-done"><Check size={12} aria-hidden /> همهٔ مراحل کامل است</span>}
      </div>

      <form className="idl-verify" onSubmit={(e) => { e.preventDefault(); void act('verify', () => verifyIdentity(r.user_id, note), 'تأیید حضوری ثبت شد') }}>
        <b><UserCheck size={15} aria-hidden /> تأیید حضوری هویت</b>
        {!identityOk && <p className="idl-err"><ShieldAlert size={13} aria-hidden /> کد ملی و تاریخ تولد این فرد هنوز ثبت نشده است.</p>}
        <label className="idl-check"><input type="checkbox" checked={seen} onChange={(e) => setSeen(e.target.checked)} /> کارت ملی را دیدم و با خود فرد تطبیق دادم</label>
        <input className="idl-in" placeholder="یادداشت (اختیاری)، مثلاً شمارهٔ سریال کارت" value={note} onChange={(e) => setNote(e.target.value)} />
        <button type="submit" className="idl-act is-primary" disabled={!seen || !identityOk || busy !== null}>
          {busy === 'verify' ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Check size={14} aria-hidden />} ثبت تأیید{r.devices.some((v) => v.status === 'pending') ? ' و فعال‌سازی کلید' : ''}
        </button>
      </form>

      {admin && <div className="idl-admin">
        <div className="idl-admin-row">
          <b>سطح لازم</b>
          <select className="idl-in" value={lv} onChange={(e) => setLv(e.target.value)} aria-label="سطح لازم">
            <option value="">بر اساس سمت</option>{([1, 2, 3] as const).map((l) => <option key={l} value={l}>{LEVELS[l].fa}</option>)}
          </select>
          {lv && <input className="idl-in" placeholder="دلیل" value={why} onChange={(e) => setWhy(e.target.value)} />}
          <button type="button" className="idl-act" disabled={busy !== null || (!!lv && why.trim().length < 3)} onClick={() => void act('lv', () => setRequiredLevel(r.user_id, lv ? Number(lv) : null, why), 'سطح لازم ذخیره شد')}>ذخیره</button>
        </div>
        <div className="idl-admin-row">
          <b><Landmark size={14} aria-hidden /> اختیار امضای مالی</b>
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
          <button type="button" className="idl-act is-primary" disabled={!proj || busy !== null}
            onClick={() => void act('fin', () => setFinancial(r.user_id, proj === '*' ? null : proj, true, ''), 'اختیار امضای مالی داده شد').then(() => setProj(''))}>اعطای اختیار مالی</button>
        </div>
      </div>}
      {msg && <p className={msg.ok ? 'idl-ok' : 'idl-err'} role="status">{msg.t}</p>}
    </div>
  )
}
