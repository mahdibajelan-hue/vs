/** Compact app mark (icon only) — the فرین mark, used in tight spaces like the sidebar header and report title. */
export function Logo({ size = 36, className = '' }: { size?: number; className?: string }) {
  return (
    <img
      src={`${import.meta.env.BASE_URL}farin-mark.webp`}
      alt="لوگوی فرین"
      width={size}
      height={size}
      className={`object-contain ${className}`}
      style={{ width: size, height: size }}
    />
  )
}

/**
 * Full brand lockup on front-door screens (sign-in steps, «تکمیل مشخصات», about): the فرین mark with the name and
 * tagline as live text — the artwork's wordmark is black on transparent and would vanish on the dark theme.
 */
export function LogoFull({ width = 220, className = '' }: { width?: number; className?: string }) {
  const mark = Math.round(Math.max(40, Math.min(72, width * 0.3)))
  return (
    <div className={`flex flex-col items-center gap-1.5 ${className}`} style={{ width, maxWidth: '100%' }} role="img" aria-label={`${FARIN_NAME_FA} — ${FARIN_TAGLINE_FA}`}>
      <img src={`${import.meta.env.BASE_URL}farin-mark.webp`} alt="" style={{ height: mark, width: 'auto' }} className="object-contain" />
      <span className="text-[22px] font-black leading-none" style={{ color: 'var(--text-primary)' }}>{FARIN_NAME_FA}</span>
      <span className="text-center text-[10.5px] leading-5 text-muted">{FARIN_TAGLINE_FA}</span>
    </div>
  )
}

export const FARIN_NAME_FA = 'فرین'
export const FARIN_TAGLINE_FA = 'راهکار جامع مدیریت پروژه و توسعه نیروی انسانی'

/**
 * Platform-level brand mark for فرین (FARIN) itself — the whole platform, as opposed to a single module
 * or any other single module. The source artwork's wordmark is black-on-transparent, so on the
 * platform's dark surfaces only the teal/gold icon is used as an image and the name is set as live
 * text instead.
 */
export function FarinMark({ size = 40, className = '' }: { size?: number; className?: string }) {
  return (
    <img
      src={`${import.meta.env.BASE_URL}farin-mark.webp`}
      alt={`لوگوی ${FARIN_NAME_FA}`}
      className={`object-contain ${className}`}
      style={{ height: size, width: 'auto' }}
    />
  )
}

/**
 * «PMIS» beside the FARIN wordmark: the same face and metal gradient, ~40% of its size, set on a recessed plate
 * (engraved edges). `className` carries the wordmark's own font-size so the plate scales with it.
 */
export function PmisMark({ className = '' }: { className?: string }) {
  return <span className={`lp-pmis-plate ${className}`} aria-label="PMIS"><span className="lp-pmis-txt">PMIS</span></span>
}
