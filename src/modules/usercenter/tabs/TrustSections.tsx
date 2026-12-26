import { useCallback, useEffect, useState } from 'react'
import { Building2, Fingerprint, KeyRound, Loader2, ShieldCheck, Signature } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { LevelShield } from '../../../components/common/LevelMark'
import { LEVELS, STEP_FA, type LevelDetail } from '../../../lib/identityLevel'
import { Badge, useToast } from '../components/ui'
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

function Loading({ text }: { text: string }) {
  return <div className="flex items-center gap-2 p-4 text-[12.5px]" style={{ color: 'var(--uc-muted)' }}><Loader2 size={14} className="animate-spin" /> {text}</div>
}

/**
 * «اعتماد، دفتر و امضا» of the person file: the identity level against the level the person's positions need,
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
