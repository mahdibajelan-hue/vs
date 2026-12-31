import { useOnline } from '../../../lib/useOnline'
import { WithLevel } from '../../common/LevelMark'
import { useState } from 'react'
import { UserCircle2 } from 'lucide-react'
import { useAuthStore } from '../../../store/useAuthStore'
import { SignOutButton } from '../SignOutButton'
import { ThemeSwitch } from '../../common/ThemeSwitch'
import { InboxButton } from '../../../modules/inbox/components/InboxButton'
import { AssistantButton } from '../../../modules/assistant/AssistantButton'
import { SearchButton } from '../../search/GlobalSearch'
import { ToolbarGuide, useToolbarGuide } from '../../common/ToolbarGuide'
import { ProfileModal } from '../ProfileModal'
import { FARIN_NAME_FA, FARIN_TAGLINE_FA, FarinMark } from '../../common/Logo'

/** Sign-in itself lives on the page as LoginCard, not here — the header just switches between a
 * quiet "signed out" state (brand only) and the full authed toolbar once isAuthed flips. */
/** `scene`: on the desktop's home page, which is always dark and has its own search bar */
export function Header({ scene }: { scene?: boolean } = {}) {
  const online = useOnline()
  const netColor = online ? 'var(--radar-green)' : 'var(--radar-amber)'
  const isAuthed = useAuthStore((s) => s.isAuthed)
  const currentUser = useAuthStore((s) => s.currentUser())
  const [profileOpen, setProfileOpen] = useState(false)
  const [profileModal, setProfileModal] = useState(false)
  // on phones the toolbar wraps, so the account menu is pinned under the button and spans the screen instead of overflowing it
  const [menuTop, setMenuTop] = useState(0)

  return (
    <header
      className="launchpad-header hub-fade-in relative z-20 flex flex-wrap items-center justify-between gap-3 border-b px-6 py-4 sm:px-10"
      style={{ borderColor: 'var(--border-soft)', animationDelay: '0ms' }}
    >
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/95 p-1.5 shadow-[0_6px_16px_-6px_rgba(201,162,39,0.35)]">
          <FarinMark size={30} />
        </div>
        <div className="leading-tight">
          <p className="flex items-baseline gap-2 text-base font-extrabold sm:text-lg">
            <span>{FARIN_NAME_FA}</span>
            <span className="text-xs font-black tracking-[0.25em] text-[#c9a227]" dir="ltr">
              FARIN
            </span>
          </p>
          <p className="mt-0.5 text-[11px] text-secondary">{FARIN_TAGLINE_FA}</p>
        </div>
      </div>

      {isAuthed && (
        <div className="tb-bar relative flex items-center gap-1 sm:gap-1.5" role="toolbar" aria-label="میانبرهای سامانه">
          <span
            className="mr-1 hidden items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-bold sm:flex"
            style={{ borderColor: `color-mix(in srgb, ${netColor} 35%, transparent)`, color: netColor, background: `color-mix(in srgb, ${netColor} 8%, transparent)` }}
            role="status"
          >
            <span className={`${online ? 'radar-live-dot ' : ''}h-1.5 w-1.5 rounded-full`} style={{ background: netColor }} />
            {online ? 'متصل' : 'بدون اتصال'}
          </span>

          <InboxButton />
          <AssistantButton />
          {!scene && <><SearchButton /><ThemeSwitch /></>}

          <div className="relative">
            <button
              onClick={(e) => { setMenuTop(e.currentTarget.getBoundingClientRect().bottom + 8); setProfileOpen((v) => !v) }}
              className="tb-user flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 py-1 pr-1 pl-2 transition-colors hover:bg-white/20"
              aria-label="حساب من"
            >
              <WithLevel userId={currentUser?.id} size={32}>{currentUser?.avatarUrl ? (
                <img src={currentUser.avatarUrl} alt="" className="h-8 w-8 shrink-0 rounded-full bg-white object-cover" />
              ) : (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-400 to-brand-600 text-white">
                  <UserCircle2 size={17} />
                </div>
              )}</WithLevel>
              <span className="hidden max-w-[9rem] truncate text-xs font-bold sm:block">{currentUser?.fullName || 'کاربر'}</span>
              <span className="tb-cap sm:hidden" aria-hidden>حساب من</span>
            </button>

            {profileOpen && (
              <>
                <button className="fixed inset-0 z-30 cursor-default" aria-hidden="true" onClick={() => setProfileOpen(false)} />
                <div
                  className="lp-menu hub-fade-in absolute left-0 top-full z-40 mt-2 w-60 rounded-xl border p-3 text-right"
                  style={{ animationDuration: '0.18s', ['--lp-menu-top' as string]: `${menuTop}px` }}
                >
                  <p className="truncate text-sm font-bold">{currentUser?.fullName || 'کاربر'}</p>
                  <p className="lp-menu-mail truncate text-[11px]" dir="ltr">
                    {currentUser?.email}
                  </p>
                  <button
                    onClick={() => { setProfileOpen(false); setProfileModal(true) }}
                    className="lp-menu-item mt-3 flex w-full items-center justify-center rounded-lg px-3 py-2.5 text-xs"
                  >
                    پروفایل و امضای من
                  </button>
                  <button
                    onClick={() => { setProfileOpen(false); useToolbarGuide.getState().show() }}
                    className="lp-menu-item mt-2 flex w-full items-center justify-center rounded-lg px-3 py-2.5 text-xs"
                  >
                    راهنمای نوار بالا
                  </button>
                  <div className="lp-menu-sep mt-3 border-t pt-3">
                    <SignOutButton className="lp-menu-out flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2.5 text-xs transition-colors" />
                  </div>
                </div>
              </>
            )}
          </div>
          <ToolbarGuide inModule={false} scene={scene} />
        </div>
      )}
      {profileModal && <ProfileModal onClose={() => setProfileModal(false)} />}
    </header>
  )
}
