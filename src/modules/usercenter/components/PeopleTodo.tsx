import { useMemo, type CSSProperties } from 'react'
import { BriefcaseBusiness, KeySquare, PhoneOff, Search, UserPlus, UserX } from 'lucide-react'
import type { UcUser } from '../types'
import type { PersonRow } from '../lib/people'
import type { Quick } from '../pages/UserListPage'
import { faNum } from '../lib/format'
import { EmptyState } from './ui'
import { SideMark } from './SideMark'

const ORIGIN_FA: Record<PersonRow['origin'], string> = { user: 'کاربر', team: 'تیم پروژه', supervision: 'نیروهای نظارت' }

/**
 * «کار مانده»: the four lists support works through every day. Each chip is a filter of the list below and shows how
 * many people are on it; an empty one is shown quietly so the strip reads as a checklist, not an alarm.
 */
export function TodoStrip({ people, users, quick, onPick, error }: { people: PersonRow[]; users: UcUser[]; quick: Quick; onPick: (q: Quick) => void; error: string }) {
  const ids = useMemo(() => new Set(users.map((u) => u.id)), [users])
  const mine = people.filter((p) => p.userId && ids.has(p.userId))
  const items: { q: Quick; label: string; hint: string; n: number; icon: typeof UserX }[] = [
    { q: 'noposition', label: 'بدون سمت', hint: 'در هیچ پروژه یا طرحی سمت ندارد یا سمتش «سایر» است', n: mine.filter((p) => p.noPosition).length, icon: BriefcaseBusiness },
    { q: 'nophone', label: 'بدون موبایل', hint: 'پیامک و کد ورود به او نمی‌رسد', n: mine.filter((p) => p.noPhone).length, icon: PhoneOff },
    { q: 'override', label: 'استثنای دسترسی', hint: 'ماژولی دارد که به‌دست مدیر از سمتش جدا شده', n: mine.filter((p) => p.overrideCount > 0).length, icon: KeySquare },
    { q: 'noaccount', label: 'بدون حساب کاربری', hint: 'در تیم پروژه یا نظارت ثبت شده ولی هنوز حساب ندارد', n: people.filter((p) => !p.hasAccount).length, icon: UserX },
  ]
  return (
    <section className="uc-todo" aria-label="کار مانده">
      <p className="uc-todo-title">کار مانده</p>
      {error ? <p className="uc-eyebrow" role="alert" style={{ color: 'var(--uc-bad)' }}>{error}</p> : (
        <div className="uc-todo-list">
          {items.map(({ q, label, hint, n, icon: Icon }) => (
            <button key={q} type="button" className={`uc-todo-item ${n ? '' : 'is-clear'}`} aria-pressed={quick === q} title={hint} onClick={() => onPick(q)}>
              <Icon size={15} aria-hidden />
              <span>{label}</span>
              <b className="uc-num">{faNum(n)}</b>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

/** people known to the system who do not have an account yet — they get one later to fill in their own forms */
export function NoAccountTable({ rows, query, onQuery, onCreate }: { rows: PersonRow[]; query: string; onQuery: (q: string) => void; onCreate: (r: PersonRow) => void }) {
  const q = query.trim().toLowerCase()
  // the same name on the same project in both the team and the supervision staff is most likely one person
  const norm = (t: string) => t.replace(/^مهندس\s+/, '').replace(/\s+/g, ' ').trim()
  const seen = new Map<string, number>()
  for (const r of rows) { const k = `${norm(r.fullName)}|${r.originProject}`; seen.set(k, (seen.get(k) ?? 0) + 1) }
  const dup = (r: PersonRow) => (seen.get(`${norm(r.fullName)}|${r.originProject}`) ?? 0) > 1
  const shown = rows.filter((r) => !q || [r.fullName, r.phone, r.email, r.originProject, ...r.positions.map((p) => p.title)].some((v) => v.toLowerCase().includes(q)))
    .sort((a, b) => a.originProject.localeCompare(b.originProject, 'fa') || a.fullName.localeCompare(b.fullName, 'fa'))
  return (
    <div className="uc-card">
      <div className="flex flex-wrap items-center gap-2 p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search size={15} className="pointer-events-none absolute top-1/2 -translate-y-1/2" style={{ insetInlineStart: 12, color: 'var(--uc-muted)' }} />
          <input className="uc-input" style={{ paddingInlineStart: 36 }} value={query} onChange={(e) => onQuery(e.target.value)} placeholder="جستجو: نام، موبایل، پروژه یا سمت…" aria-label="جستجوی افراد بدون حساب" />
        </div>
        <p className="uc-eyebrow">«ساخت حساب» فرم کاربر تازه را با نام و موبایل همین فرد پر می‌کند و پس از ساخت، او را به ردیف خودش در پروژه وصل می‌کند.</p>
      </div>
      {shown.length === 0 ? (
        <EmptyState icon={<UserX size={20} />} title={rows.length ? 'کسی با این جستجو پیدا نشد' : 'همه حساب کاربری دارند'} text={rows.length ? 'عبارت جستجو را تغییر دهید.' : 'فرد بدون حسابی در تیم پروژه‌ها یا نیروهای نظارت ثبت نشده است.'} />
      ) : (
        <div className="overflow-x-auto border-t" style={{ borderColor: 'var(--uc-line)' }}>
          <table className="uc-table">
            <thead><tr><th>نام</th><th>پروژه</th><th>سمت و جایگاه</th><th>موبایل</th><th>ثبت‌شده در</th><th aria-label="عملیات" /></tr></thead>
            <tbody>
              {shown.map((r, i) => {
                const pos = r.positions[0]
                return (
                  <tr key={r.personKey} style={{ '--i': i } as CSSProperties}>
                    <td><span className="font-bold">{r.fullName || '—'}</span>{dup(r) && <span className="uc-badge is-warn ms-2" title="هم در تیم پروژه و هم در نیروهای نظارت با همین نام ثبت شده؛ هنگام ساخت حساب یکی می‌شوند">احتمالاً تکراری</span>}</td>
                    <td><span className="block max-w-[230px] truncate">{r.originProject || '—'}</span></td>
                    <td><div className="flex flex-col gap-1"><span>{pos?.title ?? '—'}</span><SideMark side={pos?.side ?? null} compact /></div></td>
                    <td dir="ltr" className="uc-num" style={{ textAlign: 'right', color: r.phone ? undefined : 'var(--uc-muted)' }}>{r.phone || 'ثبت نشده'}</td>
                    <td className="uc-eyebrow">{ORIGIN_FA[r.origin]}</td>
                    <td><button className="uc-btn uc-btn-sm" onClick={() => onCreate(r)}><UserPlus size={13} /> ساخت حساب</button></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="uc-eyebrow border-t px-4 py-3" style={{ borderColor: 'var(--uc-line)' }}>{faNum(shown.length)} نفر بدون حساب</p>
    </div>
  )
}
