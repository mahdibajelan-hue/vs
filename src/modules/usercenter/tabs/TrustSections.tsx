import { useCallback, useEffect, useState } from 'react'
import { Ban, Building2, Fingerprint, KeyRound, Loader2, ShieldAlert, ShieldCheck, Signature } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { LevelShield } from '../../../components/common/LevelMark'
import { LEVELS, STEP_FA, type LevelDetail } from '../../../lib/identityLevel'
import { Badge } from '../components/ui'
import { faNum, relTime } from '../lib/format'
import { usePersonOverview } from '../lib/people'

/** um_person_trust (supabase/usermgmt/008): office, signing, identity level and the exceptions of one person */
export interface PersonTrust {
  office: { role: 'executive' | 'manager' | 'admin' | null; units: string[] }
  signing: { enrollment: string | null; authorities: { doc_class: string; note: string; granted_at: string; project: string }[] }
  identity: LevelDetail | null
  exceptions: {
    overrides: { module: string; action: string; effect: 'allow' | 'deny'; note: string; at: string; by: string | null }[]
    closed_modules: { module: string; at: string; by: string | null }[]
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
  const { data, error } = usePersonTrust(userId)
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
          </div>
        </div>
      )}
    </section>
  )
}

/** «استثناها»: everything that departs from what the positions give — allow/deny overrides, closures, a level override */
export function ExceptionsSection({ userId, moduleName }: { userId: string; moduleName: (key: string) => string }) {
  const { data, error } = usePersonTrust(userId)
  const ex = data?.exceptions
  const total = ex ? ex.overrides.length + ex.closed_modules.length + (ex.level_override != null ? 1 : 0) : 0
  // one row per module and effect: «آزمایش‌ها · مجاز: مشاهده، ثبت، تأیید»
  const groups = ex ? Object.values(ex.overrides.reduce<Record<string, { module: string; effect: 'allow' | 'deny'; actions: string[]; notes: string[]; by: string | null; at: string }>>((acc, o) => {
    const g = (acc[`${o.module}|${o.effect}`] ??= { module: o.module, effect: o.effect, actions: [], notes: [], by: o.by, at: o.at })
    g.actions.push(ACTION_FA[o.action] ?? o.action)
    if (o.note && !g.notes.includes(o.note)) g.notes.push(o.note)
    if (o.at > g.at) { g.at = o.at; g.by = o.by }
    return acc
  }, {})) : []
  return (
    <section className="uc-card">
      <header className="uc-sec-head">
        <span className="uc-sec-ico"><ShieldAlert size={15} /></span>
        <div className="min-w-0 flex-1">
          <h2>استثناها</h2>
          <p>هرچه این فرد بیرون از قالب سمت‌هایش دارد یا ندارد. هر استثنا باید دلیل داشته باشد؛ اگر دیگر لازم نیست، برش دارید.</p>
        </div>
        {ex && <Badge tone={total ? 'warn' : 'ok'}>{total ? `${faNum(total)} مجوز استثنا` : 'بدون استثنا'}</Badge>}
      </header>
      {error ? <p className="uc-note is-bad">{error}</p> : !ex ? <Loading text="بارگذاری…" /> : total === 0 ? (
        <p className="uc-note">دسترسی این فرد فقط از سمت‌هایش در پروژه‌ها می‌آید.</p>
      ) : (
        <ul className="uc-exc">
          {ex.closed_modules.map((c) => (
            <li key={`c${c.module}`} className="is-deny"><Ban size={13} aria-hidden /><span className="min-w-0 flex-1"><b>{moduleName(c.module)}</b> برای این فرد بسته شده</span><small>{c.by ?? 'مدیر'} · {relTime(c.at)}</small></li>
          ))}
          {groups.map((g) => (
            <li key={`${g.module}|${g.effect}`} className={g.effect === 'deny' ? 'is-deny' : 'is-allow'}>
              {g.effect === 'deny' ? <Ban size={13} aria-hidden /> : <KeyRound size={13} aria-hidden />}
              <span className="min-w-0 flex-1"><b>{moduleName(g.module)}</b> · {g.effect === 'deny' ? 'ممنوع' : 'مجاز'}: {g.actions.join('، ')}{g.notes.length > 0 && <em> — {g.notes.join('؛ ')}</em>}</span>
              <small>{g.by ?? 'مدیر'} · {relTime(g.at)}</small>
            </li>
          ))}
          {ex.level_override != null && (
            <li className="is-allow"><Fingerprint size={13} aria-hidden /><span className="min-w-0 flex-1">سطح احراز هویت لازم به‌دست مدیر روی <b>{LEVELS[ex.level_override as 1 | 2 | 3]?.short ?? ex.level_override}</b> گذاشته شده</span></li>
          )}
        </ul>
      )}
    </section>
  )
}
