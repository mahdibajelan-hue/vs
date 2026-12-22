import type { CSSProperties } from 'react'

/* Twilight-blue engineering identity (lighter layered surfaces instead of near-black, re-validated
 * with the dataviz skill against SURFACE #1B2944: all checks pass). Originally: dark, engineering-report identity for the estimator — chosen and validated with the dataviz
 * skill's palette method rather than reusing the light "hazard stripe" look. Categorical series
 * colors are the skill's own reference 8-hue order (re-checked against these exact dark
 * surfaces): keeping that order is what keeps every adjacent pair colorblind-distinguishable —
 * re-sorting or hand-picking a 9th hue voids the guarantee. */

/* Every surface and ink colour is a CSS variable so the app's light/dark switch (html[data-theme])
 * reaches this module. Dark values are the validated twilight-blue set above; the light set is a
 * cool blue-tinted grey ramp (refactoring-ui: tinted greys, three text levels; oklch-skill: same
 * hue, lightness only), with text contrast >= 4.5:1 on white. Values live in THEME_VARS below. */
export const BG = 'var(--est-bg)'
export const SURFACE = 'var(--est-surface)'
export const SURFACE_2 = 'var(--est-surface-2)'
export const BORDER = 'var(--est-border)'
export const BORDER_STRONG = 'var(--est-border-strong)'
export const BORDER_SOFT = 'var(--est-border-soft)'
export const INK = 'var(--est-ink)'
export const INK_SOFT = 'var(--est-ink-soft)'
export const MUTED_FG = 'var(--est-muted)'
export const GRID = 'var(--est-grid)'
/** amber as a fill (buttons, active tabs, bars); text on it stays dark in both themes */
export const SAFETY = 'var(--est-safety)'
/** amber as text or an icon on a surface: darker in the light theme so it stays readable */
export const SAFETY_INK = 'var(--est-safety-ink)'
export const DANGER_INK = 'var(--est-danger-ink)'
export const GOOD_INK = 'var(--est-good-ink)'
export const WARN_INK = 'var(--est-warn-ink)'
/** translucent tint of a theme colour, e.g. tint(SAFETY, 12) */
export const tint = (c: string, pct: number) => `color-mix(in srgb, ${c} ${pct}%, transparent)`

export const THEME_VARS = `
  :root {
    --est-bg: #131E36; --est-surface: #1B2944; --est-surface-2: #233456; --est-border: #32486F; --est-border-strong: #46618F;
    --est-border-soft: rgba(170,195,240,0.14); --est-ink: #F5F8FD; --est-ink-soft: #C8D3E6; --est-muted: #95A5C2; --est-grid: #2C4066;
    --est-safety: #F5BC42; --est-safety-ink: #F5BC42; --est-danger-ink: #F08A8A; --est-good-ink: #34D399; --est-warn-ink: #F0B45A;
    --est-raise: #22345A; --est-shell-1: #182644; --est-shell-2: #111A30; --est-glass: rgba(20,32,58,.72); --est-shadow: rgba(4,10,24,.8);
    --est-sheen: rgba(255,255,255,.05);
  }
  :root[data-theme="light"] {
    --est-bg: #EEF2F8; --est-surface: #FFFFFF; --est-surface-2: #F3F6FB; --est-border: #D6DEEA; --est-border-strong: #AFBED4;
    --est-border-soft: rgba(30,50,90,0.10); --est-ink: #13203A; --est-ink-soft: #3B4B68; --est-muted: #5D6D89; --est-grid: #E2E8F1;
    --est-safety: #F2B12E; --est-safety-ink: #8F5F00; --est-danger-ink: #B42F2F; --est-good-ink: #0B7A55; --est-warn-ink: #8F5F00;
    --est-raise: #F7F9FD; --est-shell-1: #F4F7FC; --est-shell-2: #E7EDF6; --est-glass: rgba(255,255,255,.78); --est-shadow: rgba(30,50,90,.22);
    --est-sheen: rgba(255,255,255,.7);
  }
`

/** Reference categorical order — validated (all checks PASS) against `SURFACE` above via the
 * dataviz skill's validator. Order carries the CVD-safety guarantee; the first 8 are the skill's
 * own reference order (do not reorder them). The 9th (coating) was appended and re-validated
 * against the full set rather than picked by eye. */
export const CATEGORICAL = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#189818', '#9085e9', '#e66767', '#5b8fd6']

export const SECTION_COLOR: Record<string, string> = {
  onshore: CATEGORICAL[0],
  offshore: CATEGORICAL[1],
  compressor: CATEGORICAL[2],
  launcher: CATEGORICAL[3],
  receiver: CATEGORICAL[4],
  tieIn: CATEGORICAL[5],
  blockValve: CATEGORICAL[6],
  telecom: CATEGORICAL[7],
  coating: CATEGORICAL[8],
}

/** Reserved status/risk-band colors — never reused as a chart series, per the dataviz skill's
 * status-palette rule. Distinct from every categorical slot above at this surface. */
export const STATUS = {
  good: '#0ca30c',
  warning: '#fab219',
  serious: '#ec835a',
  critical: '#d03b3b',
}

export const TOOLTIP_STYLE: CSSProperties = {
  background: SURFACE_2,
  border: `1px solid ${BORDER}`,
  borderRadius: 8,
  color: INK,
  fontSize: 12,
  padding: '8px 12px',
  boxShadow: '0 8px 24px -8px var(--est-shadow)',
}
export const TOOLTIP_ITEM_STYLE: CSSProperties = { color: SAFETY_INK, fontWeight: 600 }
export const TOOLTIP_LABEL_STYLE: CSSProperties = { color: INK, marginBottom: 2 }

export const fmtUSD = (n: number) => '$' + Math.round(n).toLocaleString('en-US')
export const fmtUSDm = (n: number) => (n / 1_000_000).toLocaleString('en-US', { maximumFractionDigits: 1 }) + 'M'
export const fmtEUR = (n: number) => '€' + Math.round(n).toLocaleString('en-US')
export const fmtEURm = (n: number) => (n / 1_000_000).toLocaleString('en-US', { maximumFractionDigits: 1 }) + 'M'
export const fmtRial = (n: number) => Math.round(n).toLocaleString('en-US') + ' ریال'
export const fmtRialBn = (n: number) => (n / 1_000_000_000).toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' میلیارد ریال'
export const fmtPct = (n: number) => (n * 100).toLocaleString('en-US', { maximumFractionDigits: 1 }) + '%'
export const toFa = (s: number | string) => String(s).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)])

export const EST_FONT_IMPORT = `@import url('https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;600;700&display=swap');`
