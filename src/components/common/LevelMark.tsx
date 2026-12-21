import { useEffect, type ReactNode } from 'react'
import { useIdentityLevels } from '../../store/useIdentityLevels'
import './levelmark.css'

const FA = ['۰', '۱', '۲', '۳']
const NAME = ['', 'پایه', 'امضای عادی', 'امضای مالی']

/** the shield of an identity level (1 slate, 2 cobalt, 3 teal) — nothing for level 0 */
export function LevelShield({ level, size = 14 }: { level: number; size?: number }) {
  if (!level) return null
  return (
    <span className={`lvm is-l${level}`} style={{ width: size, height: size * 1.14, fontSize: size * 0.62 }} title={`احراز هویت سطح ${FA[level]} — ${NAME[level]}`} role="img" aria-label={`احراز هویت سطح ${FA[level]}`}>
      <svg viewBox="0 0 20 23" aria-hidden><path d="M10 1.2 18.4 4.4v6.2c0 5.3-3.5 9.6-8.4 11.2C5.1 20.2 1.6 15.9 1.6 10.6V4.4Z" /></svg>
      <b aria-hidden>{FA[level]}</b>
    </span>
  )
}

/** a profile photo with the person's identity level on its corner */
export function WithLevel({ userId, size, children, level }: { userId?: string | null; size: number; children: ReactNode; level?: number }) {
  const lv = useIdentityLevels((s) => (userId ? s.levels.get(userId) : undefined))
  const ensure = useIdentityLevels((s) => s.ensure)
  useEffect(() => { if (userId && level === undefined) ensure() }, [userId, level, ensure])
  const value = level ?? lv ?? 0
  return (
    <span className="lvm-wrap" style={{ width: size, height: size }}>
      {children}
      {value > 0 && <span className="lvm-at"><LevelShield level={value} size={Math.max(12, Math.round(size * 0.4))} /></span>}
    </span>
  )
}

/** just the shield of a person's level (for places that draw their own photo frame) */
export function LevelOf({ userId, size = 15 }: { userId?: string | null; size?: number }) {
  const lv = useIdentityLevels((s) => (userId ? s.levels.get(userId) : undefined))
  const ensure = useIdentityLevels((s) => s.ensure)
  useEffect(() => { if (userId) ensure() }, [userId, ensure])
  return <LevelShield level={lv ?? 0} size={size} />
}
