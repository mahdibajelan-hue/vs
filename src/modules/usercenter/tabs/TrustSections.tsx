import { useCallback, useEffect, useState } from 'react'
import { Ban, Building2, CalendarClock, Fingerprint, KeyRound, Loader2, ShieldAlert, ShieldCheck, Signature } from 'lucide-react'
import { ShamsiDate } from '../../../components/common/ShamsiField'
import { supabase } from '../../../lib/supabaseClient'
import { LevelShield } from '../../../components/common/LevelMark'
import { LEVELS, STEP_FA, type LevelDetail } from '../../../lib/identityLevel'
import { Badge, useToast } from '../components/ui'
import { faNum, relTime } from '../lib/format'
import { usePersonOverview } from '../lib/people'

/** um_person_trust (supabase/usermgmt/008): office, signing, identity level and the exceptions of one person */
export interface PersonTrust {
  office: { role: 'executive' | 'manager' | 'admin' | null; units: string[] }
  signing: { enrollment: string | null; authorities: { doc_class: string; note: string; granted_at: string; project: string }[] }
  identity: LevelDetail | null
  exceptions: {
    overrides: { permission_id: string; module: string; action: string; effect: 'allow' | 'deny'; note: string; at: string; by: string | null; expires_at: string | null; expired: boolean; used: boolean }[]
    closed_modules: { module: string; at: string; by: string | null; reason: string; expires_at: string | null; expired: boolean }[]
    level_override: number | null
  }
}

export function usePersonTrust(userId: string) {
  const [data, setData] = useState<PersonTrust | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    const { data: d, error: e } = await supabase.rpc('um_person_trust', { p_user: userId })
    if (e || !d) { setError(e?.message.includes('um_person_trust') ? 'به‌روزرسانی پایگاه داده هنوز روی سرور نصب نشده است.' : 'این بخش بارگذاری نشد.'); return }
    setError('')
    setData(d as PersonTrust)
  }, [userId])
  useEffect(() => { void load() }, [load])
  return { data, error, reload: load }
}

const OFFICE_FA = { executive: 'مجری طرح (صاحب دفتر)', manager: 'مسئول دفتر', admin: 'مدیر سامانه' } as const
const DOC_FA: Record<string, string> = { financial: 'امضای مالی', minutes: 'صورت‌جلسه', statement: 'صورت‌وضعیت', contract: 'پیمان', general: 'اسناد عمومی' }
const ENROLL_FA: Record<string, string> = { active: 'تعهدنامه پذیرفته شده', pending: 'در انتظار پذیرش تعهدنامه', suspended: 'امضا معلق شده', revoked: 'امضا لغو شده' }
const ACTION_FA: Record<string, string> = { view: 'مشاهده', create: 'ثبت', edit: 'ویرایش', delete: 'حذف', approve: 'تأیید', export: 'خروجی', import: 'ورود داده', configure: 'تنظیمات', manage: 'مدیریت', assign: 'واگذاری', review: 'بررسی', submit: 'ارسال', reject: 'رد کردن' }

function Loading({ text }: { text: string }) {
  return <div className="flex items-center gap-2 p-4 text-[12.5px]" style={{ color: 'var(--uc-muted)' }}><Loader2 size={14} className="animate-spin" /> {text}</div>
}

/**
 * «اعتماد، دفتر و امضا» inside «چه می‌بیند و چرا»: the identity level against the level the person's positions need,
 * what they can sign, their office duties and the fixed signing places (PSSR, supervision).
 */
export function TrustSection({ userId }: { userId: string }) {
  const { data, error, reload } = usePersonTrust(userId)
  const { data: ov } = usePersonOverview(userId)
  const idl = data?.identity ?? null
  const missing = idl ? idl.steps.filter((s) => !s.done && s.level <= Math.max(idl.required, 1)) : []
  return (
    <section className="uc-card">
      <header className="uc-sec-head">
        <span className="uc-sec-ico"><Fingerprint size={15} /></span>
        <div className="min-w-0 flex-1">
          <h2>احراز هویت، امضا و دفتر</h2>
          <p>سطح احراز هویت در برابر سطحی که سمت‌های این فرد لازم دارد، اسنادی که می‌تواند امضا کند و نقشش در دفتر و صورت‌جلسات.</p>
        </div>
      </header>
      {error ? <p className="uc-note is-bad">{error}</p> : !data ? <Loading text="بارگذاری…" /> : (
        <div className="uc-trust">
          <div className={`uc-trust-cell ${idl && !idl.ok ? 'is-short' : ''}`}>
            <p className="uc-eyebrow">سطح احراز هویت</p>
            {idl ? (
              <>
                <p className="uc-trust-big"><LevelShield level={idl.level} size={20} /> {idl.level ? LEVELS[idl.level as 1 | 2 | 3].short : 'بدون سطح'}</p>
                <p className="uc-trust-sub">لازم برای سمت‌هایش: {LEVELS[idl.required].short}{data.exceptions.level_override != null && ' (تعیین‌شده توسط مدیر)'}</p>
                {idl.suspended && <Badge tone="bad">امضای این فرد معلق است</Badge>}
                {missing.length > 0 && <p className="uc-trust-sub">مانده: {missing.map((s) => STEP_FA[s.key].title).join('، ')}</p>}
              </>
            ) : <p className="uc-trust-sub">برای این حساب محاسبه نشد.</p>}
          </div>
          <div className="uc-trust-cell">
            <p className="uc-eyebrow">امضا</p>
            <p className="uc-trust-big"><Signature size={18} /> {data.signing.enrollment ? ENROLL_FA[data.signing.enrollment] ?? data.signing.enrollment : 'تعهدنامه را نپذیرفته'}</p>
            <div className="flex flex-wrap gap-1.5">
              {data.signing.authorities.length === 0 && <span className="uc-trust-sub">اختیار امضای ویژه ندارد.</span>}
              {data.signing.authorities.map((a, i) => <Badge key={i} tone={a.doc_class === 'financial' ? 'warn' : 'info'}><KeyRound size={11} /> {DOC_FA[a.doc_class] ?? a.doc_class}{a.project && ` · ${a.project}`}</Badge>)}
              {ov?.signing.map((s, i) => <Badge key={`s${i}`}>{s.kind === 'pssr' ? 'PSSR' : 'نظارت'}: {s.label} · {s.project}</Badge>)}
              {ov?.projectRoles.map((r, i) => <Badge key={`r${i}`}><ShieldCheck size={11} /> {r.name} · {r.project}</Badge>)}
            </div>
          </div>
          <div className="uc-trust-cell">
            <p className="uc-eyebrow">دفتر و صورت‌جلسات</p>
            <p className="uc-trust-big"><Building2 size={18} /> {data.office.role ? OFFICE_FA[data.office.role] : 'نقش ثابتی در دفتر ندارد'}</p>
            {data.office.units.length > 0
              ? <div className="flex flex-wrap gap-1.5">{data.office.units.map((u) => <Badge key={u} tone="accent">مسئول واحد: {u}</Badge>)}</div>
              : <p className="uc-trust-sub">همه «جلسات من» را دارند؛ مسئول واحد نیست.</p>}
            <OfficeEditor userId={userId} role={data.office.role} unit={data.office.units[0] ?? ''} onSaved={() => void reload()} />
          </div>
        </div>
      )}
    </section>
  )
}

const faDay = (iso: string) => new Date(iso).toLocaleDateString('fa-IR-u-ca-persian', { year: 'numeric', month: 'long', day: 'numeric' })

/** the expiry mark of one exception: when it ends, that it already ended, or that it never ends (a warning) */
function Expiry({ at, expired }: { at: string | null; expired: boolean }) {
  if (expired) return <Badge>منقضی شده · بی‌اثر</Badge>
  if (at) return <Badge tone="info"><CalendarClock size={11} /> تا {faDay(at)}</Badge>
  return <Badge tone="warn" title="استثنای بی‌پایان را با تاریخ انقضا محدود کنید">بدون تاریخ انقضا</Badge>
}

interface ExRow { key: string; kind: 'override' | 'closure'; keys: string[]; deny: boolean; text: string; note: string; by: string | null; at: string; expiresAt: string | null; expired: boolean; used: boolean }

/** the office role and unit of one person, set here instead of in the office settings (usermgmt/011) */
function OfficeEditor({ userId, role, unit, onSaved }: { userId: string; role: PersonTrust['office']['role']; unit: string; onSaved: () => void }) {
  const notify = useToast()
  const [open, setOpen] = useState(false)
  const [r, setR] = useState<string>(role === 'executive' || role === 'manager' ? role : '')
  const [u, setU] = useState(unit)
  const [busy, setBusy] = useState(false)
  if (!open) return <button className="uc-btn uc-btn-sm uc-btn-ghost self-start" onClick={() => setOpen(true)}><Building2 size={12} /> تعیین نقش در دفتر</button>
  const save = async () => {
    setBusy(true)
    const errs: string[] = []
    if ((r || null) !== (role === 'admin' ? null : role)) {
      const { error } = await supabase.rpc('um_set_office_role', { p_user: userId, p_role: r || null })
      if (error) errs.push(error.message.includes('um_set_office_role') ? 'به‌روزرسانی پایگاه داده هنوز روی سرور نصب نشده است.' : 'نقش دفتر ذخیره نشد.')
    }
    if (u.trim() !== unit) {
      const { error } = u.trim() ? await supabase.rpc('ofc_unit_set', { p_user: userId, p_unit: u.trim() }) : await supabase.rpc('ofc_unit_remove', { p_user: userId })
      if (error) errs.push(error.message || 'مسئول واحد ذخیره نشد.')
    }
    setBusy(false)
    notify(errs.length ? errs.join(' ') : 'نقش در دفتر ذخیره شد', errs.length ? 'bad' : 'ok')
    if (!errs.length) { setOpen(false); onSaved() }
  }
  return (
    <div className="uc-exc-edit">
      <label><span className="uc-eyebrow">نقش در دفتر</span>
        <select className="uc-select" value={r} onChange={(e) => setR(e.target.value)}>
          <option value="">بدون نقش ثابت</option>
          <option value="manager">مسئول دفتر</option>
          <option value="executive">مجری طرح (صاحب دفتر؛ جای فرد قبلی را می‌گیرد)</option>
        </select>
      </label>
      <label><span className="uc-eyebrow">مسئول واحد (خالی = نیست)</span><input className="uc-input" value={u} onChange={(e) => setU(e.target.value)} placeholder="مثلاً: امور مالی" /></label>
      <div className="flex gap-1.5">
        <button className="uc-btn uc-btn-sm uc-btn-primary" disabled={busy} onClick={() => void save()}>{busy ? 'در حال ذخیره…' : 'ذخیره'}</button>
        <button className="uc-btn uc-btn-sm uc-btn-ghost" onClick={() => setOpen(false)}>انصراف</button>
      </div>
    </div>
  )
}

/** «استثناها»: everything that departs from what the positions give — allow/deny overrides, closures, a level override.
 *  Each has a reason and, ideally, an end date; an expired one stops applying by itself (usermgmt/010). */
export function ExceptionsSection({ userId, moduleName }: { userId: string; moduleName: (key: string) => string }) {
  const { data, error, reload } = usePersonTrust(userId)
  const [editing, setEditing] = useState<string | null>(null)
  const ex = data?.exceptions
  const rows: ExRow[] = []
  if (ex) {
    for (const c of ex.closed_modules) rows.push({ key: `c|${c.module}`, kind: 'closure', keys: [c.module], deny: true, text: `${moduleName(c.module)} برای این فرد بسته شده`, note: c.reason, by: c.by, at: c.at, expiresAt: c.expires_at, expired: c.expired, used: true })
    // one row per module, effect and end date: «آزمایش‌ها · مجاز: مشاهده، ثبت، تأیید»
    const g = new Map<string, ExRow & { actions: string[] }>()
    for (const o of ex.overrides) {
      const k = `o|${o.module}|${o.effect}|${o.expires_at ?? ''}|${o.expired}`
      const row = g.get(k) ?? { key: k, kind: 'override' as const, keys: [], deny: o.effect === 'deny', text: '', note: '', by: o.by, at: o.at, expiresAt: o.expires_at, expired: o.expired, used: false, actions: [] }
      row.keys.push(o.permission_id); row.actions.push(ACTION_FA[o.action] ?? o.action); row.used ||= o.used
      if (o.note && !row.note.includes(o.note)) row.note = row.note ? `${row.note}؛ ${o.note}` : o.note
      if (o.at > row.at) { row.at = o.at; row.by = o.by }
      row.text = `${moduleName(o.module)} · ${o.effect === 'deny' ? 'ممنوع' : 'مجاز'}: ${row.actions.join('، ')}`
      g.set(k, row)
    }
    rows.push(...g.values())
  }
  const live = rows.filter((r) => !r.expired).length + (ex?.level_override != null ? 1 : 0)
  return (
    <section className="uc-card">
      <header className="uc-sec-head">
        <span className="uc-sec-ico"><ShieldAlert size={15} /></span>
        <div className="min-w-0 flex-1">
          <h2>استثناها</h2>
          <p>هرچه این فرد بیرون از قالب سمت‌هایش دارد یا ندارد. هر استثنا دلیل و تاریخ انقضا می‌خواهد؛ پس از آن تاریخ خودبه‌خود بی‌اثر می‌شود.</p>
        </div>
        {ex && <Badge tone={live ? 'warn' : 'ok'}>{live ? `${faNum(live)} استثنای فعال` : 'بدون استثنای فعال'}</Badge>}
      </header>
      {error ? <p className="uc-note is-bad">{error}</p> : !ex ? <Loading text="بارگذاری…" /> : rows.length === 0 && ex.level_override == null ? (
        <p className="uc-note">دسترسی این فرد فقط از سمت‌هایش در پروژه‌ها می‌آید.</p>
      ) : (
        <ul className="uc-exc">
          {rows.map((r) => (
            <li key={r.key} className={`${r.deny ? 'is-deny' : 'is-allow'}${r.expired ? ' is-expired' : ''}`}>
              <div className="uc-exc-line">
                {r.deny ? <Ban size={13} aria-hidden /> : <KeyRound size={13} aria-hidden />}
                <span className="min-w-0 flex-1"><b>{r.text}</b>{r.note && <em> — {r.note}</em>}</span>
                {!r.used && <Badge title="هیچ بخشی از سامانه این مجوز را بررسی نمی‌کند">بی‌اثر</Badge>}
                <Expiry at={r.expiresAt} expired={r.expired} />
                <button className="uc-btn uc-btn-sm uc-btn-ghost" onClick={() => setEditing(editing === r.key ? null : r.key)} aria-expanded={editing === r.key}><CalendarClock size={12} /> مهلت و دلیل</button>
              </div>
              <small>{r.by ?? 'مدیر'} · {relTime(r.at)}</small>
              {editing === r.key && <ExpiryEditor row={r} userId={userId} onDone={() => { setEditing(null); void reload() }} />}
            </li>
          ))}
          {ex.level_override != null && (
            <li className="is-allow"><div className="uc-exc-line"><Fingerprint size={13} aria-hidden /><span className="min-w-0 flex-1">سطح احراز هویت لازم به‌دست مدیر روی <b>{LEVELS[ex.level_override as 1 | 2 | 3]?.short ?? ex.level_override}</b> گذاشته شده</span></div></li>
          )}
        </ul>
      )}
    </section>
  )
}

function ExpiryEditor({ row, userId, onDone }: { row: ExRow; userId: string; onDone: () => void }) {
  const notify = useToast()
  const [date, setDate] = useState(row.expiresAt && !row.expired ? row.expiresAt.slice(0, 10) : '')
  const [reason, setReason] = useState(row.note)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (!reason.trim()) return notify('دلیل استثنا را بنویسید', 'warn')
    // end of the chosen day, Tehran time
    const expires = date ? new Date(`${date}T23:59:00+03:30`).toISOString() : null
    setBusy(true)
    let err = ''
    for (const k of row.keys) {
      const { error } = await supabase.rpc('um_set_exception', { p_kind: row.kind, p_user: userId, p_key: k, p_expires_at: expires, p_reason: reason.trim() })
      if (error) { err = error.message.includes('expiry_in_past') ? 'تاریخ انقضا باید بعد از امروز باشد.' : error.message.includes('um_set_exception') ? 'به‌روزرسانی پایگاه داده هنوز روی سرور نصب نشده است.' : 'ذخیره نشد.'; break }
    }
    setBusy(false)
    notify(err || (expires ? `تا ${faDay(expires)} معتبر است` : 'بدون تاریخ انقضا ذخیره شد'), err ? 'bad' : 'ok')
    if (!err) onDone()
  }
  return (
    <div className="uc-exc-edit">
      <label><span className="uc-eyebrow">دلیل</span><input className="uc-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثلاً: جانشین موقت مدیر پروژه" /></label>
      <label><span className="uc-eyebrow">معتبر تا (خالی = بی‌پایان)</span><ShamsiDate value={date} onChange={setDate} clearable label="تاریخ انقضا" /></label>
      <button className="uc-btn uc-btn-sm uc-btn-primary" disabled={busy} onClick={() => void save()}>{busy ? 'در حال ذخیره…' : 'ذخیره'}</button>
    </div>
  )
}
