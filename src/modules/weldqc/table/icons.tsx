import type { SVGProps } from 'react'
/** the instruments of the light table: drawn as the things themselves, two tones, one line weight */
const I = ({ children, ...p }: SVGProps<SVGSVGElement>) => <svg viewBox="0 0 28 28" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden {...p}>{children}</svg>
const t = { fill: 'currentColor', fillOpacity: 0.16, stroke: 'none' }
export const Icons = {
  hand: () => <I><path {...t} d="M9 14V7.5a1.7 1.7 0 0 1 3.4 0V6a1.7 1.7 0 0 1 3.4 0v1.6a1.7 1.7 0 0 1 3.4 0v2a1.6 1.6 0 0 1 3.1.2V17c0 4-2.8 7-6.8 7-3.4 0-5-1.6-6.4-4.2L5.8 15.2a1.7 1.7 0 0 1 2.9-1.7Z" /><path d="M9 14V7.5a1.7 1.7 0 0 1 3.4 0V13m0-6.9a1.7 1.7 0 0 1 3.4 0V13m0-5.3a1.7 1.7 0 0 1 3.4 0V14m0-4a1.6 1.6 0 0 1 3.1 0V17c0 4-2.8 7-6.8 7-3.4 0-5-1.6-6.4-4.2L5.8 15.2A1.7 1.7 0 0 1 8.7 13.5L9 14" /></I>,
  loupe: () => <I><circle {...t} cx="12" cy="12" r="7.5" /><circle cx="12" cy="12" r="7.5" /><circle cx="12" cy="12" r="5.2" strokeOpacity=".45" /><path d="m17.5 17.5 6 6" strokeWidth="3" /><path d="M9.5 9.7A3.6 3.6 0 0 1 12 8.6" /></I>,
  ruler: () => <I><path {...t} d="M3 10h22v8H3z" /><path d="M3 10h22v8H3zM6.5 10v3.5M10 10v2.2M13.5 10v3.5M17 10v2.2M20.5 10v3.5" /></I>,
  caliper: () => <I><path {...t} d="M4 5h20v4H4z" /><path d="M4 5h20v4H4zM6 9v13l3-3V9M14 9v10l-3 3V9M18 5v4M21 5v4" /></I>,
  protractor: () => <I><path {...t} d="M3 20a11 11 0 0 1 22 0Z" /><path d="M3 20a11 11 0 0 1 22 0ZM14 20l6-7.5M10.5 20a3.5 3.5 0 0 1 7 0M5.5 14l1.7 1M14 9v2M22.5 14l-1.7 1" /></I>,
  square: () => <I><path {...t} d="M5 4v19h19Z" /><path d="M5 4v19h19ZM9 13.5V19h5.5ZM5 9h2M5 13h2M12 23v-2M16 23v-2" /></I>,
  profile: () => <I><path {...t} d="M3 22c4 0 4-14 7.5-14S13 17 16 17s3-7 5-7 2 12 4 12Z" /><path d="M3 22h22M3 20c4 0 4-12 7.5-12S13 17 16 17s3-7 5-7 2 9 4 10" /></I>,
  iqi: () => <I><rect {...t} x="4" y="4" width="20" height="20" rx="2" /><rect x="4" y="4" width="20" height="20" rx="2" /><path d="M8.5 11v9" strokeWidth="2.6" /><path d="M12.2 11v9" strokeWidth="2" /><path d="M15.7 11v9" strokeWidth="1.4" /><path d="M19 11v9" strokeWidth=".9" /><path d="M8 7.5h12" strokeOpacity=".5" /></I>,
  mark: () => <I><path {...t} d="M6 6h16v16H6z" /><path d="M6 10V6h4M18 6h4v4M22 18v4h-4M10 22H6v-4M11 14h6M14 11v6" /></I>,
  engine: () => <I><path {...t} d="M4 9h20v10H4z" /><path d="M4 12V9h3M21 9h3v3M24 16v3h-3M7 19H4v-3" /><path d="M14 5v18" strokeWidth="2" /><path d="M8.5 14h2M17.5 14h2" /></I>,
  compare: () => <I><path {...t} d="M4 6h10v16H4z" /><path d="M4 6h20v16H4zM14 3v22M8 12l-2 2 2 2M20 12l2 2-2 2" /></I>,
  calib: () => <I><circle {...t} cx="14" cy="14" r="4.5" /><circle cx="14" cy="14" r="4.5" /><path d="M14 3v6.5M14 18.5V25M3 14h6.5M18.5 14H25M3 10.5v7M25 10.5v7" /></I>,
  negative: () => <I><circle cx="14" cy="14" r="9" /><path fill="currentColor" stroke="none" d="M14 5a9 9 0 0 1 0 18Z" /></I>,
  flat: () => <I><path {...t} d="M3 17h22v5H3z" /><path d="M3 8c3 0 3-3 6-3s4 5 7 5 3-4 5-4 2 2 4 2" strokeOpacity=".45" /><path d="M3 17h22M7 17v-2M12 17v-3M17 17v-2M21 17v-3" /></I>,
  auto: () => <I><circle {...t} cx="14" cy="14" r="5" /><circle cx="14" cy="14" r="5" /><path d="M14 3v3M14 22v3M3 14h3M22 14h3M6.2 6.2l2.1 2.1M19.7 19.7l2.1 2.1M6.2 21.8l2.1-2.1M19.7 8.3l2.1-2.1" /></I>,
}
export type IconName = keyof typeof Icons
