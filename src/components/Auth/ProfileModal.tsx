import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowRight, BadgeCheck, KeyRound, MessageCircle, UserCircle2, UserRound } from 'lucide-react'
import { ProfileForm } from './ProfileForm'
import { MyTwoStep } from './twostep/MyTwoStep'
import { MyEsign } from './account/MyEsign'
import { NedaLink } from './account/NedaLink'
import { MyIdentity } from './account/MyIdentity'
import { useProfileModal, type ProfileTab } from '../../store/useProfileModal'
import { useAuthStore } from '../../store/useAuthStore'
import { WithLevel } from '../common/LevelMark'
import { useIdentityLevels } from '../../store/useIdentityLevels'
import './account/profile-page.css'

const TABS: { key: ProfileTab; label: string; hint: string; icon: typeof UserRound }[] = [
  { key: 'info', label: 'مشخصات و رمز', hint: 'عکس، نام، کد ملی، نمونهٔ امضا و رمز عبور', icon: UserRound },
  { key: 'identity', label: 'احراز هویت من', hint: 'سطح شما و قدم‌های ارتقا', icon: BadgeCheck },
  { key: 'neda', label: 'بله (ندا)', hint: 'اتصال به ربات و تأیید شماره', icon: MessageCircle },
  { key: 'security', label: 'دومرحله‌ای و امضا', hint: 'ورود دومرحله‌ای و تعهدنامهٔ امضا', icon: KeyRound },
]
const LV = ['هنوز سطح ۱ کامل نشده', 'سطح ۱ — پایه', 'سطح ۲ — امضای عادی', 'سطح ۳ — امضای مالی']

/**
 * «پروفایل من», for everyone, as a full page over the app: the person at the top (photo with his identity level on its
 * corner), the sections on the side (on a phone, a row of tabs) and the chosen section beside them.
 */
export function ProfileModal({ onClose, initialTab = 'info' }: { onClose: () => void; initialTab?: ProfileTab }) {
  const [tab, setTab] = useState<ProfileTab>(initialTab)
  const user = useAuthStore((s) => s.currentUser())
  const level = useIdentityLevels((s) => (user ? s.levels.get(user.id) : undefined))
  const body = useRef<HTMLDivElement>(null)
  useEffect(() => { void useIdentityLevels.getState().refresh() }, [tab])
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = prev }
  }, [onClose])
  const go = (t: ProfileTab) => { setTab(t); body.current?.scrollTo({ top: 0 }) }
  const name = user?.fullName || 'کاربر'
  return createPortal(
    <div className="pfp" role="dialog" aria-modal="true" aria-label="پروفایل من" dir="rtl">
      <header className="pfp-top">
        <button type="button" className="pfp-close" onClick={onClose} aria-label="بازگشت"><ArrowRight size={18} /></button>
        <WithLevel userId={user?.id} size={52}>
          {user?.avatarUrl ? <img className="pfp-av" src={user.avatarUrl} alt="" /> : <span className="pfp-av"><UserCircle2 size={28} aria-hidden /></span>}
        </WithLevel>
        <div className="pfp-who">
          <b>{name}</b>
          <small dir="ltr">{user?.email}</small>
        </div>
        <button type="button" className={`pfp-lv is-l${level ?? 0}`} onClick={() => go('identity')}>
          <BadgeCheck size={15} aria-hidden /> {LV[level ?? 0]}
        </button>
      </header>
      <div className="pfp-main">
        <nav className="pfp-nav" role="tablist" aria-label="بخش‌های پروفایل">
          {TABS.map(({ key, label, hint, icon: I }) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'is-on' : ''} onClick={() => go(key)}>
              <span className="pfp-nav-ico"><I size={17} aria-hidden /></span>
              <span className="pfp-nav-t"><b>{label}</b><small>{hint}</small></span>
            </button>
          ))}
        </nav>
        <div className="pfp-body" ref={body}>
          <section className="pfp-sec" key={tab}>
            <h2>{TABS.find((t) => t.key === tab)?.label}</h2>
            {tab === 'info' ? <ProfileForm mode="edit" onSaved={onClose} />
              : tab === 'identity' ? <MyIdentity onGo={go} />
              : tab === 'neda' ? <NedaLink />
              : <><MyTwoStep /><MyEsign /></>}
          </section>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** the profile opened from anywhere (a module's «اتصال به ندا») */
export function ProfileModalHost() {
  const { open, tab, hide } = useProfileModal()
  return open ? <ProfileModal key={tab} initialTab={tab} onClose={hide} /> : null
}
