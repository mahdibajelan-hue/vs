import { useEffect, useState } from 'react'
import { Sparkles, Users } from 'lucide-react'
import type { LandRole, RoleSuggestion } from '../types'
import { useLandStore } from '../store/useLandStore'
import { ROLE_HINT, ROLE_LABEL } from '../lib/approval'
import { faNum } from '../lib/fa'
import { Card } from './ui'

const NONE: never[] = []
const ROLES = Object.keys(ROLE_LABEL) as LandRole[]

/** Who plays which part in this project: the contractor enters, the consultant approves, employer legal attests, the project manager signs off. */
export function RolesCard() {
  const rolesRaw = useLandStore((s) => s.data?.roles)
  const roles = rolesRaw ?? NONE
  const myRole = useLandStore((s) => s.data?.myRole ?? null)
  const people = useLandStore((s) => s.people)
  const loadPeople = useLandStore((s) => s.loadPeople)
  const setRole = useLandStore((s) => s.setRole)
  const caps = useLandStore((s) => s.data?.caps)
  const suggest = useLandStore((s) => s.roleSuggestions)
  const apply = useLandStore((s) => s.applyRoleSuggestions)
  const [sug, setSug] = useState<RoleSuggestion[] | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { void loadPeople() }, [loadPeople])
  useEffect(() => { if (caps?.configure) void suggest().then(setSug) }, [caps?.configure, suggest, rolesRaw])
  const pendingSug = (sug ?? []).filter((x) => !x.assigned)
  const canAssign = people.length > 0
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? 'کاربر'
  return (
    <Card title="نقش‌های پروژه و زنجیرهٔ تأیید" hint="ورود اطلاعات با پیمانکار، بررسی و تأیید با مشاور، صحه‌گذاری با حقوقی کارفرما، تأیید نهایی با مدیر پروژه (مجری طرح هم می‌تواند تأیید نهایی کند)">
      <ChainGapAlert />
      {caps?.configure && pendingSug.length > 0 && (
        <div className="la-card-flat mb-3 flex flex-col gap-2 p-3" style={{ borderColor: 'color-mix(in srgb, var(--la-accent) 45%, var(--la-line))' }}>
          <p className="la-title m-0 flex items-center gap-2"><Sparkles size={15} aria-hidden /> پیشنهاد نقش از روی «تیم پروژه»</p>
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[12.5px]">
            {pendingSug.map((x) => <li key={x.userId}>{x.name}<span className="la-eyebrow"> · {x.position}</span> ← <b>{ROLE_LABEL[x.suggested]}</b></li>)}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <button className="la-btn la-btn-primary la-btn-sm" disabled={busy} onClick={async () => { setBusy(true); await apply(); setBusy(false) }}>{busy ? 'در حال ثبت…' : `ثبت ${faNum(pendingSug.length)} نقش پیشنهادی`}</button>
            <span className="la-eyebrow">نقشی که دستی تعیین شده تغییر نمی‌کند؛ بعداً از فهرست پایین قابل اصلاح است.</span>
          </div>
        </div>
      )}
      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {ROLES.map((r, i) => {
          const holders = roles.filter((x) => x.role === r)
          return (
            <li key={r} className="la-card-flat flex items-start gap-3 p-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold" style={{ background: 'var(--la-accent-soft)', color: 'var(--la-accent)' }}>{r === 'executive' ? '★' : faNum(i + 1)}</span>
              <div className="min-w-0 flex-1">
                <p className="m-0 text-[13px] font-bold">{ROLE_LABEL[r]}{myRole === r && <span className="la-eyebrow font-normal"> · شما</span>}</p>
                <p className="la-eyebrow m-0 leading-6">{ROLE_HINT[r]}</p>
                {holders.length > 0 && <p className="m-0 mt-1 text-[12px]">{holders.map((h) => nameOf(h.userId)).join('، ')}</p>}
              </div>
            </li>
          )
        })}
      </ol>
      {canAssign ? (
        <div className="mt-4">
          <p className="la-title m-0 flex items-center gap-2"><Users size={15} /> تعیین نقش کاربران در این پروژه</p>
          <ul className="m-0 mt-2 flex max-h-72 list-none flex-col gap-1.5 overflow-y-auto p-0">
            {people.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate text-[12.5px]">{p.name}{p.position && <span className="la-eyebrow"> · {p.position}</span>}</span>
                <select className="la-select" style={{ width: 190 }} value={roles.find((x) => x.userId === p.id)?.role ?? ''} onChange={(e) => void setRole(p.id, (e.target.value || null) as LandRole | null)} aria-label={`نقش ${p.name}`}>
                  <option value="">بدون نقش</option>
                  {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                </select>
              </li>
            ))}
          </ul>
          <p className="la-hint">پیمانکار (و کاربر بدون نقش اما دارای مجوز ویرایش) اطلاعات قطعه را فقط تا پیش از ارسال برای بررسی تغییر می‌دهد؛ پیشبرد مراحل و ثبت پرداخت پس از تأیید هم ادامه دارد. مشاور، حقوقی کارفرما و مدیر پروژه فقط بررسی و تأیید می‌کنند.</p>
        </div>
      ) : (
        <p className="la-hint">تعیین نقش کاربران را مدیر سامانه یا کاربر دارای مجوز «تنظیمات» انجام می‌دهد.</p>
      )}
    </Card>
  )
}

/** Steps of the approval chain that nobody holds in this project: parcels sent there would wait forever (only the executive can step in). */
export function ChainGapAlert({ compact = false }: { compact?: boolean }) {
  const caps = useLandStore((s) => s.data?.caps)
  const setTab = useLandStore((s) => s.setTab)
  if (!caps || caps.missing.length === 0) return null
  const none = caps.roles === 0
  return (
    <div role="alert" className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl p-3 text-[12.5px] leading-7" style={{ background: 'color-mix(in srgb, #f59e0b 12%, var(--la-surface))', border: '1px solid color-mix(in srgb, #f59e0b 45%, transparent)' }}>
      <span className="min-w-0 flex-1">
        <b>{none ? 'زنجیرهٔ تأیید هنوز راه نیفتاده است.' : 'زنجیرهٔ تأیید کامل نیست.'}</b>{' '}
        {none ? 'در این پروژه برای هیچ‌کس نقش تملک تعیین نشده؛ ارسال و تأیید قطعه‌ها فقط از دست مجری طرح و مدیر سامانه برمی‌آید.' : `این مرحله‌ها مسئول ندارند: ${caps.missing.map((r) => ROLE_LABEL[r]).join('، ')}. قطعه‌هایی که به این مرحله برسند فقط با اقدام مجری طرح جلو می‌روند.`}
      </span>
      {compact && caps.configure && <button className="la-btn la-btn-sm" onClick={() => setTab('settings')}>تعیین نقش‌ها</button>}
    </div>
  )
}
