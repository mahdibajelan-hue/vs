import { useEffect, useMemo, useState } from 'react'
import { Check, ClipboardCheck, Headset, Pencil, Plane, RefreshCw, Search, UserMinus, UserRound, X } from 'lucide-react'
import { useMissionStore } from '../store/useMissionStore'
import { Avatar, Card, Pill, SectionHead } from '../components/ui'
import { faNum } from '../lib/fa'
import { BaleConnect } from '../components/travel/BaleConnect'
import { CarrierLogos } from '../components/travel/CarrierLogos'
import type { MissionRole } from '../repo/types'

const ROLE_INFO: { role: MissionRole; label: string; icon: typeof Plane; text: string }[] = [
  { role: 'employee', label: 'کارمند', icon: UserRound, text: 'درخواست مأموریت می‌دهد و پس از بازگشت، گزارش بازدید را با گفت‌وگو ثبت می‌کند. هر کاربر بدون نقش دیگر هم کارمند حساب می‌شود؛ ثبت صریح این نقش فقط برای مشخص‌کردن فهرست کارمندان (مثلاً پیشنهاد همراهان) است.' },
  { role: 'executive', label: 'مجری طرح', icon: ClipboardCheck, text: 'درخواست مأموریت را تأیید اولیه می‌کند و پس از بازگشت، گزارش بازدید را تأیید یا برای اصلاح برمی‌گرداند. Issue/Risk پیشنهادی را هم او به سامانه‌های اصلی منتقل می‌کند.' },
  { role: 'support', label: 'پشتیبانی', icon: Headset, text: 'فرم درخواست بلیتی را که امور اداری فرستاده تحویل می‌گیرد، بلیت هواپیما، قطار یا اتوبوس هر مسافر یا خودروی شرکتی/پیمانکار را تهیه و ثبت می‌کند تا متقاضی در کارتابل باخبر شود.' },
  { role: 'admin_affairs', label: 'امور اداری', icon: Plane, text: 'پس از تأیید مجری طرح، فرم درخواست تهیهٔ بلیت را امضا و برای پشتیبانی ارسال می‌کند؛ پس از تأیید گزارش، کلیم مأموریت را بررسی، تأیید و امضا می‌کند. در نبود پشتیبانی، بلیت را هم می‌تواند ثبت کند.' },
]

type Filter = 'all' | 'roles' | 'noname'

/**
 * System-admin page: the workflow roles of the users. The users are every account of the system — read from the user
 * centre (profiles), the same list as «مدیریت کاربران». Names and job titles are corrected here or there (one record);
 * accounts themselves are created, suspended or deleted only in the user centre.
 */
export function RolesPage() {
  const people = useMissionStore((s) => s.people)
  const roles = useMissionStore((s) => s.roles)
  const user = useMissionStore((s) => s.user)
  const repo = useMissionStore((s) => s.repo)
  const loadRoles = useMissionStore((s) => s.loadRoles)
  const reloadPeople = useMissionStore((s) => s.reloadPeople)
  const toggleRole = useMissionStore((s) => s.toggleRole)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [edit, setEdit] = useState<{ id: string; name: string; position: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  // the list is read fresh on every visit: a user created after the module opened shows up
  useEffect(() => {
    loadRoles()
    reloadPeople()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const has = (userId: string, role: MissionRole) => roles.some((r) => r.userId === userId && r.role === role)
  const anyRole = (userId: string) => roles.some((r) => r.userId === userId)
  const count = (role: MissionRole) => new Set(roles.filter((r) => r.role === role).map((r) => r.userId)).size
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    return people
      .filter((p) => filter === 'all' || (filter === 'roles' ? anyRole(p.id) : p.noName))
      .filter((p) => !t || [p.name, p.position, p.email].some((v) => (v ?? '').toLowerCase().includes(t)))
      // people with a role first, then by name
      .sort((a, b) => Number(anyRole(b.id)) - Number(anyRole(a.id)) || a.name.localeCompare(b.name, 'fa'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [people, roles, q, filter])

  async function saveEdit() {
    if (!edit || !repo.updatePerson) return
    if (!edit.name.trim()) { setProblem('نام و نام خانوادگی لازم است.'); return }
    setBusy(true); setProblem('')
    try { await repo.updatePerson(edit.id, { name: edit.name, position: edit.position }); await reloadPeople(); setEdit(null) }
    catch (e) { setProblem(e instanceof Error ? e.message : String(e)) }
    finally { setBusy(false) }
  }
  async function removeFromWorkflow(id: string, name: string) {
    if (!confirm(`همهٔ نقش‌های «${name}» در گردش کار مأموریت برداشته شود؟ حساب کاربری او حذف نمی‌شود و همچنان می‌تواند به‌عنوان کارمند درخواست مأموریت بدهد.`)) return
    setBusy(true)
    for (const r of roles.filter((x) => x.userId === id)) await toggleRole(id, r.role, false)
    setBusy(false)
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <div>
        <p className="ms-eyebrow mb-1">نقش‌ها</p>
        <h1 className="text-[22px] font-black leading-9">نقش‌های گردش کار مأموریت</h1>
        <p className="ms-ink2 text-[12.5px] leading-7">چهار نقش وجود دارد: کارمند، مجری طرح، پشتیبانی و امور اداری. یک نفر می‌تواند چند نقش داشته باشد و یک نقش می‌تواند چند نفر داشته باشد.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {ROLE_INFO.map((r) => (
          <div key={r.role} className="ms-card-flat p-3.5">
            <p className="flex items-center gap-2 text-[12.5px] font-extrabold" style={{ color: 'var(--ms-accent)' }}><r.icon size={15} aria-hidden /> {r.label}{r.role !== 'employee' && <span className="ms-muted mr-auto text-[11px] font-bold">{faNum(count(r.role))} نفر</span>}</p>
            <p className="ms-ink2 mt-1 text-[12px] leading-7">{r.text}</p>
          </div>
        ))}
      </div>

      <div className="ms-card-flat p-4 text-[12.5px] leading-7">
        <p className="font-extrabold">وقتی چند نفر یک نقش دارند</p>
        <ul className="ms-ink2 mt-1 flex list-disc flex-col gap-0.5 pr-5">
          <li><b>امور اداری و پشتیبانی:</b> کار به همهٔ دارندگان نقش با هم می‌رسد؛ در کارتابل همه ظاهر می‌شود و نفر اولی که انجامش دهد، با نام خودش در تاریخچه ثبت می‌شود و کار از کارتابل بقیه برداشته می‌شود. تقسیم یا نوبت‌دهی خودکار وجود ندارد.</li>
          <li><b>امضای فرم بلیت:</b> هر فرم یک خانهٔ امضای «امور اداری» دارد؛ هر یک از کارکنان امور اداری امضا کند کافی است.</li>
          <li><b>مجری طرح:</b> متقاضی در فرم درخواست، مجری طرحِ همان مأموریت را انتخاب می‌کند و کارتابل اوست؛ سایر مجریان طرح هم دسترسی تأیید دارند؛ ولی هیچ‌کس درخواست یا گزارش خودش را تأیید نمی‌کند.</li>
        </ul>
      </div>

      <Card className="p-4">
        <SectionHead eyebrow="پیام‌رسان" title="ربات بله" sub="کارت سفر و اطلاعات بلیت پس از ثبت پشتیبانی در بلهٔ متقاضی فرستاده می‌شود؛ هر کاربر یک بار حساب بله خود را از دکمهٔ «بلهٔ من» بالای صفحه وصل می‌کند." />
        <BaleConnect />
      </Card>

      {user?.isAdmin && (
        <Card className="p-4">
          <SectionHead eyebrow="کارت سفر" title="لوگوی شرکت‌های حمل‌ونقل" sub="لوگوی هر شرکت روی کارت‌های سفر همان شرکت نمایش داده می‌شود. تصویر با زمینهٔ شفاف (PNG یا SVG) بهترین نتیجه را دارد." />
          <CarrierLogos />
        </Card>
      )}

      <Card className="p-4">
        <SectionHead eyebrow="کاربران" title="تعیین نقش" sub="فهرست همهٔ حساب‌های سامانه (همان «مدیریت کاربران»). مدیر سامانه همیشه همهٔ نقش‌ها را دارد. ساخت، تعلیق یا حذف حساب در «مدیریت کاربران» انجام می‌شود."
          action={<button className="ms-btn ms-btn-sm" disabled={busy} onClick={() => { void reloadPeople(); void loadRoles() }}><RefreshCw size={13} aria-hidden /> تازه‌سازی فهرست</button>} />
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <label className="relative min-w-[14rem] flex-1">
            <Search size={14} className="ms-muted absolute right-3 top-1/2 -translate-y-1/2" aria-hidden />
            <input className="ms-input" style={{ paddingRight: 34 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="جستجو: نام، سمت یا ایمیل" aria-label="جستجوی کاربر" />
          </label>
          {([['all', `همه (${faNum(people.length)})`], ['roles', 'دارای نقش'], ['noname', `بدون نام (${faNum(people.filter((p) => p.noName).length)})`]] as [Filter, string][]).map(([k, label]) => (
            <button key={k} className={`ms-chip ${filter === k ? 'is-on' : ''}`} aria-pressed={filter === k} onClick={() => setFilter(k)}>{label}</button>
          ))}
        </div>
        {problem && <p role="alert" className="mb-2 text-[12px]" style={{ color: 'var(--ms-bad)' }}>{problem}</p>}
        <ul className="flex flex-col gap-2">
          {shown.map((p) => (
            <li key={p.id} className="ms-card-flat flex flex-wrap items-center gap-3 p-3">
              <Avatar name={p.name} src={p.avatarUrl} />
              {edit?.id === p.id ? (
                <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                  <input className="ms-input min-w-[10rem] flex-1" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="نام و نام خانوادگی" aria-label="نام و نام خانوادگی" autoFocus />
                  <input className="ms-input min-w-[10rem] flex-1" value={edit.position} onChange={(e) => setEdit({ ...edit, position: e.target.value })} placeholder="سمت (مثلاً رئیس امور اداری)" aria-label="سمت" />
                  <button className="ms-btn ms-btn-primary ms-btn-sm" disabled={busy} onClick={saveEdit}><Check size={13} aria-hidden /> ذخیره</button>
                  <button className="ms-btn ms-btn-ghost ms-btn-sm" onClick={() => { setEdit(null); setProblem('') }}><X size={13} aria-hidden /> انصراف</button>
                </span>
              ) : (
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5 text-[13px] font-bold">
                    <span className="truncate">{p.name}{p.id === user?.id ? ' (شما)' : ''}</span>
                    {p.noName && <Pill tone="warn">نام ثبت نشده</Pill>}
                    {p.status && p.status !== 'active' && <Pill tone="bad">حساب غیرفعال</Pill>}
                  </span>
                  <span className="ms-muted block truncate text-[11px]">{[p.position, p.email].filter(Boolean).join(' · ') || '—'}</span>
                </span>
              )}
              {edit?.id !== p.id && (
                <span className="flex flex-wrap items-center gap-1.5" role="group" aria-label={`نقش‌های ${p.name}`}>
                  {ROLE_INFO.map((r) => (
                    <button key={r.role} className={`ms-chip ${has(p.id, r.role) ? 'is-on' : ''}`} aria-pressed={has(p.id, r.role)} disabled={busy} onClick={() => toggleRole(p.id, r.role, !has(p.id, r.role))}>
                      <r.icon size={12} aria-hidden /> {r.label}
                    </button>
                  ))}
                  {user?.isAdmin && repo.updatePerson && <button className="ms-btn ms-btn-ghost ms-btn-icon" aria-label={`ویرایش نام و سمت ${p.name}`} title="ویرایش نام و سمت" onClick={() => { setProblem(''); setEdit({ id: p.id, name: p.noName ? '' : p.name, position: p.position }) }}><Pencil size={14} aria-hidden /></button>}
                  {anyRole(p.id) && <button className="ms-btn ms-btn-ghost ms-btn-icon" aria-label={`برداشتن همهٔ نقش‌های ${p.name}`} title="حذف از گردش کار (همهٔ نقش‌ها)" disabled={busy} onClick={() => removeFromWorkflow(p.id, p.name)}><UserMinus size={14} aria-hidden /></button>}
                </span>
              )}
            </li>
          ))}
          {shown.length === 0 && <li className="ms-muted p-3 text-[12.5px]">کاربری با این جستجو پیدا نشد. اگر کاربر را تازه ساخته‌اید، «تازه‌سازی فهرست» را بزنید؛ اگر باز نبود، در «مدیریت کاربران» بررسی کنید که حساب ساخته و فعال شده باشد.</li>}
        </ul>
      </Card>
    </div>
  )
}
