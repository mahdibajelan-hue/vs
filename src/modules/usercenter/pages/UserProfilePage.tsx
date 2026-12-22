import { useEffect, useState, type CSSProperties } from 'react'
import { ArchiveRestore, ArrowRight, Ban, Briefcase, Eye, IdCard, KeyRound, MoreHorizontal, Pencil, Power, ScrollText, ShieldCheck, Trash2, UserRound } from 'lucide-react'
import { useAuthStore } from '../../../store/useAuthStore'
import { isBanMismatch, useUserCenterStore } from '../store/useUserCenterStore'
import { useAccessData, useUserAccess } from '../lib/useAccessModel'
import { displayName, faNum, hueOf, relTime } from '../lib/format'
import { Avatar, Badge, EmptyState, Popover, StatusBadge, TypeBadge } from '../components/ui'
import { AccessRing } from '../components/AccessRing'
import { useOpenModules } from '../lib/useOpenModules'
import { usePersonOverview } from '../lib/people'
import { StatusDialog } from '../components/StatusDialog'
import { PasswordDialog } from '../components/PasswordDialog'
import { DeleteUserDialog } from '../components/DeleteUserDialog'
import { useToast } from '../components/ui'
import { InfoTab } from '../tabs/InfoTab'
import { PositionsSection, SeenSection } from '../tabs/SummaryTab'
import { ExceptionsSection, TrustSection } from '../tabs/TrustSections'
import { RolesTab } from '../tabs/RolesTab'
import { ModulesTab } from '../tabs/ModulesTab'
import { AccessLevelTab } from '../tabs/AccessLevelTab'
import { ActivityTab } from '../tabs/ActivityTab'
import type { AccountStatus, UcUser } from '../types'

const COVERS = [
  'linear-gradient(115deg, #0a2358, #1d4ed8)',
  'linear-gradient(115deg, #0b3a4f, #0e7490)',
  'linear-gradient(115deg, #14312b, #15803d)',
  'linear-gradient(115deg, #2a1a5e, #4338ca)',
  'linear-gradient(115deg, #1e293b, #475569)',
  'linear-gradient(115deg, #0c2d57, #2563eb)',
]

/**
 * The person file has three tabs (usermgmt phase 3) plus the basic details opened from «ویرایش»:
 *   summary   «چه می‌بیند و چرا»     modules open to them and why, identity level, signing, office
 *   positions «سمت‌ها در پروژه‌ها»   one position per project (module roles follow it) and the projects they reach
 *   records   «استثناها و سوابق»     what departs from the positions, the rare per-permission settings, the history
 * Older addresses ('access', 'projects', 'modules', 'roles', 'advanced', 'activity') still open the right tab.
 */
export type ProfileTab = 'summary' | 'positions' | 'records' | 'info' | 'access' | 'advanced' | 'activity' | 'roles' | 'projects' | 'modules'
const normalizeTab = (t: ProfileTab): ProfileTab =>
  t === 'access' || t === 'projects' || t === 'modules' ? 'positions' : t === 'roles' || t === 'advanced' || t === 'activity' ? 'records' : t
const TABS: { id: ProfileTab; label: string; icon: typeof UserRound; color: string }[] = [
  { id: 'summary', label: 'چه می‌بیند و چرا', icon: Eye, color: '#0f766e' },
  { id: 'positions', label: 'سمت‌ها در پروژه‌ها', icon: Briefcase, color: '#0369a1' },
  { id: 'records', label: 'استثناها و سوابق', icon: ScrollText, color: '#b91c1c' },
]

export function UserProfilePage({ userId, tab: rawTab, edit, onTab, onBack }: { userId: string; tab: ProfileTab; edit: boolean; onTab: (t: ProfileTab, edit?: boolean) => void; onBack: () => void }) {
  const tab = normalizeTab(rawTab)
  const user = useUserCenterStore((s) => s.users.find((u) => u.id === userId))
  const authInfoAvailable = useUserCenterStore((s) => s.authInfoAvailable)
  const loadAudit = useUserCenterStore((s) => s.loadAudit)
  const myId = useAuthStore((s) => s.profile?.id)
  const { modules } = useAccessData()
  const access = useUserAccess(userId)
  const [statusDialog, setStatusDialog] = useState<AccountStatus | null>(null)
  const [passwordDialog, setPasswordDialog] = useState(false)
  const [deleteDialog, setDeleteDialog] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const deleteUser = useUserCenterStore((s) => s.deleteUser)
  const notify = useToast()
  const restore = async () => {
    setRestoring(true)
    const res = await deleteUser(userId, 'restore')
    setRestoring(false)
    notify(res.ok ? 'کاربر به فهرست بازگشت؛ حساب هنوز غیرفعال است و در صورت نیاز آن را فعال کنید' : res.error ?? 'بازگرداندن انجام نشد', res.ok ? 'ok' : 'bad')
  }

  useEffect(() => { loadAudit(userId) }, [loadAudit, userId])


  if (!user) {
    return (
      <div className="uc-card mx-auto max-w-xl">
        <EmptyState icon={<UserRound size={20} />} title="کاربر پیدا نشد" text="ممکن است این حساب حذف شده باشد." action={<button className="uc-btn uc-btn-sm" onClick={onBack}>بازگشت به فهرست</button>} />
      </div>
    )
  }

  const flags: { tone: 'warn' | 'bad' | 'info'; text: string }[] = []
  if (!user.isAdmin && access.accessibleProjects === 0) flags.push({ tone: 'warn', text: 'به هیچ پروژه‌ای دسترسی ندارد' })
  if (authInfoAvailable && !user.lastSignInAt) flags.push({ tone: 'info', text: 'هنوز وارد سامانه نشده است' })
  if (!user.profileCompleted) flags.push({ tone: 'info', text: 'پروفایل را تکمیل نکرده است' })
  if (user.accountStatus !== 'active') flags.push({ tone: user.accountStatus === 'blocked' ? 'bad' : 'warn', text: user.statusReason ? `${user.accountStatus === 'blocked' ? 'مسدود' : 'غیرفعال'}: ${user.statusReason}` : user.accountStatus === 'blocked' ? 'حساب مسدود است' : 'حساب غیرفعال است' })

  const tabCount: Partial<Record<ProfileTab, number>> = { positions: access.accessibleProjects }
  const moduleName = (key: string) => modules.find((m) => m.key === key)?.labelFa ?? key

  return (
    <div className="uc-rise mx-auto flex w-full max-w-[1280px] flex-col gap-4">
      <button className="uc-btn uc-btn-ghost uc-btn-sm self-start" onClick={onBack}><ArrowRight size={14} /> همهٔ افراد</button>

      {user.deletedAt && (
        <div className="uc-card flex flex-wrap items-center gap-3 p-3.5 text-[12.5px] leading-7" style={{ borderColor: 'color-mix(in srgb, var(--uc-bad) 35%, var(--uc-line))', background: 'color-mix(in srgb, var(--uc-bad) 7%, var(--uc-surface))' }}>
          <Trash2 size={16} style={{ color: 'var(--uc-bad)' }} aria-hidden />
          <span className="min-w-0 flex-1">این کاربر از فهرست کاربران حذف شده و نمی‌تواند وارد شود. مشخصاتش فقط برای سوابق او در سامانه نگه داشته شده است.</span>
          <button className="uc-btn uc-btn-sm" disabled={restoring} onClick={() => void restore()}><ArchiveRestore size={14} /> بازگرداندن به فهرست</button>
        </div>
      )}

      {/* ------------------------------------------------------------------ 360 header */}
      <header className="uc-card overflow-hidden">
        <div className="uc-cover" style={{ '--g': COVERS[hueOf(user.id) % COVERS.length] } as CSSProperties} aria-hidden>
          <i style={{ width: 90, height: 90, insetInlineEnd: 40, top: -30 }} />
          <i style={{ width: 46, height: 46, insetInlineEnd: 190, top: 40, animationDelay: '-2s' }} />
          <i style={{ width: 66, height: 66, insetInlineStart: '38%', top: 26, animationDelay: '-4s' }} />
        </div>
        <div className="flex flex-wrap items-start gap-5 p-5 pt-0">
          <span className="uc-avatar-ring" style={{ marginTop: -38 }}><Avatar user={user} size={84} /></span>
          <div className="min-w-0 flex-1 pt-3" style={{ minWidth: 240 }}>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="m-0 text-[21px] font-bold leading-9">{displayName(user)}{user.id === myId && <span className="uc-eyebrow"> (شما)</span>}</h1>
              <StatusBadge status={user.accountStatus} />
              {user.isAdmin ? <Badge tone="warn"><ShieldCheck size={11} /> مدیر سیستم</Badge> : <TypeBadge type={user.userType} />}
            </div>
            <p className="mt-0.5 text-[13px]" style={{ color: 'var(--uc-ink-2)' }}>{[user.positionTitle, user.organization].filter(Boolean).join(' · ') || 'سمت و سازمان ثبت نشده'}</p>
            <p className="uc-eyebrow mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5">
              <span dir="ltr">{user.email}</span>
              {user.phone && <span dir="ltr" className="uc-num">{user.phone}</span>}
              {authInfoAvailable && <span>آخرین ورود: {relTime(user.lastSignInAt)}</span>}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button className="uc-btn" onClick={() => onTab('info', true)}><Pencil size={14} /> ویرایش</button>
              <button className="uc-btn uc-btn-primary" onClick={() => onTab('positions')}><Briefcase size={14} /> سمت و دسترسی</button>
              <button className="uc-btn" aria-pressed={tab === 'info'} onClick={() => onTab('info')}><IdCard size={14} /> مشخصات پایه</button>
              <button className="uc-btn" onClick={() => setPasswordDialog(true)}><KeyRound size={14} style={{ opacity: 0.7 }} /> رمز عبور</button>
              {user.accountStatus === 'active' ? (
                <button className="uc-btn uc-btn-warn" onClick={() => setStatusDialog('disabled')}><Power size={14} /> غیرفعال‌سازی</button>
              ) : (
                <button className="uc-btn" style={{ color: 'var(--uc-ok)' }} onClick={() => setStatusDialog('active')}><Power size={14} /> فعال‌سازی</button>
              )}
              <Popover label="عملیات بیشتر" align="start" trigger={({ toggle }) => <button className="uc-btn uc-btn-icon" onClick={toggle} aria-label="عملیات بیشتر"><MoreHorizontal size={16} /></button>}>
                {(close) => (
                  <>
                    <button className="uc-pop-item" onClick={() => { close(); setStatusDialog(user.accountStatus === 'blocked' ? 'active' : 'blocked') }}><Ban size={14} style={{ color: 'var(--uc-bad)' }} /> {user.accountStatus === 'blocked' ? 'رفع مسدودیت' : 'مسدود کردن کاربر'}</button>
                    <button className="uc-pop-item" onClick={() => { close(); onTab('records') }}><ScrollText size={14} /> مشاهدهٔ تاریخچه</button>
                    {user.id !== myId && !user.deletedAt && <button className="uc-pop-item" style={{ color: 'var(--uc-bad)' }} onClick={() => { close(); setDeleteDialog(true) }}><Trash2 size={14} /> حذف کاربر</button>}
                  </>
                )}
              </Popover>
            </div>
          </div>

          <div className="flex items-center gap-5 pt-3 sm:ms-auto">
            <AccessRing user={user} size={124} />
            <HeaderStats user={user} projects={access.accessibleProjects} />
          </div>
        </div>
        {flags.length > 0 && (
          <div className="mx-5 mb-5 flex flex-wrap gap-2 border-t pt-3" style={{ borderColor: 'var(--uc-line)' }}>
            {flags.map((f) => <Badge key={f.text} tone={f.tone}>{f.text}</Badge>)}
          </div>
        )}
        {isBanMismatch(user) && <BanMismatch userId={user.id} />}
      </header>

      {/* ------------------------------------------------------------------ tabs */}
      <div className="uc-tabs" role="tablist" aria-label="بخش‌های پروفایل">
        {TABS.map(({ id, label, icon: Icon, color }) => (
          <button key={id} role="tab" id={`uc-tab-${id}`} aria-selected={tab === id} aria-controls="uc-tabpanel" className="uc-tab" style={{ '--t': color } as CSSProperties} onClick={() => onTab(id)}>
            <span className="uc-tab-ico"><Icon size={14} /></span> {label}
            {tabCount[id] != null && <span className="uc-tab-count uc-num">{faNum(tabCount[id]!)}</span>}
          </button>
        ))}
      </div>

      <div id="uc-tabpanel" role="tabpanel" aria-labelledby={tab === 'info' ? undefined : `uc-tab-${tab}`} aria-label={tab === 'info' ? 'مشخصات پایه' : undefined} key={tab} className="uc-rise">
        {tab === 'summary' && <div className="flex flex-col gap-4">
          <SeenSection user={user} onAccess={() => onTab('positions')} />
          <TrustSection userId={user.id} />
        </div>}
        {tab === 'positions' && <div className="flex flex-col gap-4">
          <PositionsSection user={user} />
          <AccessLevelTab user={user} />
        </div>}
        {tab === 'records' && <div className="flex flex-col gap-4">
          <ExceptionsSection userId={user.id} moduleName={moduleName} />
          <details className="uc-card uc-advanced">
            <summary>تنظیمات تکمیلی: نوع کاربر، مدیر سیستم، نقش‌های سامانه و مجوزهای تک‌تک ماژول‌ها</summary>
            <p className="text-[12.5px] leading-7" style={{ color: 'var(--uc-ink-2)' }}>برای موارد خاص است. برای کار روزمره سمت فرد را در «سمت‌ها در پروژه‌ها» تعیین کنید؛ هرچه اینجا تغییر کند، در «استثناها» بالای همین صفحه دیده می‌شود.</p>
            <div className="flex flex-col gap-4"><RolesTab user={user} /><ModulesTab user={user} /></div>
          </details>
          <ActivityTab user={user} />
        </div>}
        {tab === 'info' && <InfoTab user={user} editing={edit} setEditing={(v) => onTab('info', v)} onPassword={() => setPasswordDialog(true)} onStatus={() => setStatusDialog(user.accountStatus === 'active' ? 'disabled' : 'active')} />}
      </div>

      {statusDialog && <StatusDialog user={user} initial={statusDialog} onClose={() => setStatusDialog(null)} />}
      {passwordDialog && <PasswordDialog user={user} onClose={() => setPasswordDialog(false)} />}
      {deleteDialog && <DeleteUserDialog user={user} onClose={() => setDeleteDialog(false)} onDeleted={() => { setDeleteDialog(false); onBack() }} />}
    </div>
  )
}

/** the profile is active but the auth server still refuses the sign-in (an earlier unblock did not reach it) */
function BanMismatch({ userId }: { userId: string }) {
  const lift = useUserCenterStore((s) => s.liftLoginBan)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  return (
    <div className="mx-5 mb-5 flex flex-wrap items-center gap-3 rounded-xl p-3" style={{ background: 'color-mix(in srgb, var(--uc-bad) 10%, transparent)', border: '1px solid color-mix(in srgb, var(--uc-bad) 35%, transparent)' }} role="alert">
      <Ban size={16} style={{ color: 'var(--uc-bad)' }} aria-hidden />
      <span className="text-[12.5px]" style={{ flex: '1 1 260px' }}>این حساب فعال است، اما ورود آن هنوز در سطح احراز هویت بسته است؛ کاربر هنگام ورود پیام «حساب شما مسدود شده است» می‌بیند.</span>
      <button className="uc-btn uc-btn-sm" disabled={busy} onClick={async () => { setBusy(true); const r = await lift(userId); setBusy(false); setMsg(r.ok ? '' : r.error ?? '') }}>باز کردن ورود</button>
      {msg && <span className="w-full text-[12px]" style={{ color: 'var(--uc-bad)' }}>{msg}</span>}
    </div>
  )
}

/** the three numbers beside the ring: projects reached, modules really open (matrix or position), positions held */
function HeaderStats({ user, projects }: { user: UcUser; projects: number }) {
  const { modules } = useAccessData()
  const { open } = useOpenModules(user)
  const { data } = usePersonOverview(user.id)
  const total = modules.filter((m) => m.isActive).length
  return (
    <dl className="m-0 grid gap-3">
      {[
        ['پروژه در دسترس', user.isAdmin ? 'همه' : faNum(projects)],
        ['ماژول باز', `${faNum(open.size)} از ${faNum(total)}`],
        ['سمت در پروژه‌ها', data ? faNum(data.positions.length) : '…'],
      ].map(([k, v]) => (
        <div key={k}>
          <dt className="uc-eyebrow">{k}</dt>
          <dd className="m-0 text-[15px] font-bold uc-num">{v}</dd>
        </div>
      ))}
    </dl>
  )
}
