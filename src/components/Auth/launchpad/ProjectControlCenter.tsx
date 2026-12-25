import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { useModuleStore, type ModuleKey } from '../../../store/useModuleStore'
import { useAuthStore } from '../../../store/useAuthStore'
import { LampContainer } from '@/components/ui/lamp'
import { Header } from './Header'
import { ModuleLaunchpad } from './ModuleLaunchpad'
import { AboutNote } from './AboutNote'
import { Footer } from './Footer'
import { LoginCard } from './LoginCard'
import { DesktopHome } from './home/DesktopHome'
import { useDesktop } from './home/useDesktop'
import { ProjectHeroArt } from './ProjectHeroArt'
import { FARIN_NAME_FA, FARIN_TAGLINE_FA, PmisMark } from '../../common/Logo'

/** FARIN wordmark + Persian name + tagline — the hero title that sits under the lamp. `children`
 * (the signed-out About note) follows the tagline directly. */
function BrandName({ className = '', compact }: { className?: string; compact?: boolean }) {
  if (compact) {
    // Signed in: the wordmark shrinks to one line so the modules sit above the fold.
    return (
      <div className={`flex items-center justify-center gap-3 ${className}`}>
        <span dir="ltr" className="flex items-center gap-2.5">
          <span className="lp-brand-farin text-4xl font-bold tracking-tight text-zinc-100 md:text-3xl">FARIN</span>
          <PmisMark className="text-4xl md:text-3xl" />
        </span>
        <span className="lp-brand-fa text-3xl font-extrabold leading-tight text-[#c9a227] md:text-2xl">{FARIN_NAME_FA}</span>
      </div>
    )
  }
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      <span dir="ltr" className="flex items-center gap-3">
        <span className="text-6xl font-bold tracking-tight text-zinc-100 drop-shadow-md md:text-5xl">FARIN</span>
        <PmisMark className="text-6xl md:text-5xl" />
      </span>
      <span className="text-5xl font-extrabold leading-tight text-[#c9a227] md:text-4xl">{FARIN_NAME_FA}</span>
    </div>
  )
}

/** `nameOnDesktopOnly`: on mobile the FARIN/فرین name is rendered above the login card instead
 * (see the signed-out layout), so here it only shows from md up. */
function BrandTitle({ centered, nameOnDesktopOnly, children }: { centered?: boolean; nameOnDesktopOnly?: boolean; children?: ReactNode }) {
  return (
    <div className={`hub-fade-in flex flex-col gap-2 ${centered ? 'items-center text-center' : 'items-center text-center md:items-end md:text-left'}`}>
      <BrandName compact={centered} className={`${centered ? 'items-center' : 'items-center md:items-end'} ${nameOnDesktopOnly ? 'hidden md:flex' : ''}`} />
      <p className={`lp-brand-tag ${centered ? 'text-xs' : 'mt-1 text-sm'} font-medium text-zinc-300`}>{FARIN_TAGLINE_FA}</p>
      {children}
    </div>
  )
}

/**
 * The Launchpad: the very first screen, sign-in included — a Command Center for entering the
 * platform's six top-level modules, not a project dashboard, and it shows no project data of its
 * own. Renders unconditionally whether or not the visitor is signed in; Header carries the inline
 * login form and ModuleLaunchpad locks its cards until isAuthed flips (both read the auth store
 * directly rather than taking it as a prop, since neither needs anything else from this level).
 * Project Radar is the one entry point that isn't RBAC-gated like the rest (see
 * ModuleLaunchpad's REGULAR_MODULES list); picking it opens ProjectRadarPage in its place.
 */
// The radar and its live-data loaders (execution, schedule, materials, finance, Stage-Gate) are only needed after
// sign-in, so they stay out of the sign-in page's download and are fetched in the background once signed in.
const loadRadar = () => import('../radar/ProjectRadarPage')
const ProjectRadarPage = lazy(() => loadRadar().then((m) => ({ default: m.ProjectRadarPage })))

export function ProjectControlCenter({ onEnterModule }: { onEnterModule: (key: ModuleKey) => void }) {
  const radarOpen = useModuleStore((s) => s.radarOpen)
  const openRadar = useModuleStore((s) => s.openRadar)
  const exitToHub = useModuleStore((s) => s.exitToHub)
  const isAuthed = useAuthStore((s) => s.isAuthed)
  const desktop = useDesktop()
  useEffect(() => {
    if (!isAuthed) return
    const idle = (window as unknown as { requestIdleCallback?: (f: () => void) => number }).requestIdleCallback
    const go = () => { void loadRadar().catch(() => undefined) }
    if (idle) idle(go); else setTimeout(go, 800)
  }, [isAuthed])

  if (radarOpen) {
    return (
      <Suspense fallback={<div className="flex h-screen w-screen items-center justify-center" style={{ background: 'var(--bg-app)' }}><Loader2 size={26} className="animate-spin text-brand-400" /></div>}>
        <ProjectRadarPage onBack={exitToHub} />
      </Suspense>
    )
  }

  const handleSelect = (key: 'radar' | ModuleKey) => {
    if (key === 'radar') {
      openRadar()
      return
    }
    onEnterModule(key)
  }

  if (isAuthed && desktop) return <DesktopHome onSelect={handleSelect} />

  return (
    <div className="launchpad-shell relative flex min-h-screen w-screen flex-col overflow-x-clip bg-black">
      <Header />
      <LampContainer className={`flex-1 [--lamp-bg:#000] ${isAuthed ? 'pb-16 md:pb-6 [&>div:last-child]:-mt-[18.25rem]' : 'pb-28 md:pb-8 [&>div:last-child]:-mt-[17.75rem]'}`} lightClassName="opacity-25 md:opacity-50">
        {/* The black showcase box the lamp shines onto: hairline cyan→gold border, drafting-sheet
            corner ticks, and the lamp's light reflected on the "floor" beneath it. */}
        <div className={`relative mx-auto w-full ${isAuthed ? 'max-w-5xl' : 'max-w-5xl md:max-w-3xl'}`}>
          <div className={`launchpad-frame relative rounded-[1.75rem] sm:rounded-[2.25rem] ${isAuthed ? 'is-authed' : ''} ${isAuthed ? 'px-3 py-5 sm:px-8 sm:py-7 md:py-5' : 'px-5 py-8 sm:px-10 sm:py-10 md:px-8 md:py-6'}`}>
            <span className="launchpad-frame-corner is-tr" aria-hidden="true" />
            <span className="launchpad-frame-corner is-tl" aria-hidden="true" />
            <span className="launchpad-frame-corner is-br" aria-hidden="true" />
            <span className="launchpad-frame-corner is-bl" aria-hidden="true" />
            {isAuthed ? (
              <div className="flex w-full flex-col items-center gap-1.5">
                <BrandTitle centered />
                <ModuleLaunchpad onSelect={handleSelect} />
              </div>
            ) : (
              // Signed out: the login card with the project-controls emblem beneath it on one side,
              // wordmark + tagline + the faint About note (with the signature) on the left. On
              // mobile the name moves above the login card and the rest follows below.
              <div className="grid w-full grid-cols-1 items-start gap-x-8 gap-y-8 md:grid-cols-2 md:items-center">
                <div className="flex flex-col items-center gap-6">
                  <BrandName className="hub-fade-in items-center text-center md:hidden" />
                  <div className="flex w-full flex-col items-center gap-2">
                    <LoginCard />
                    <ProjectHeroArt className="md:max-w-[13rem]" />
                  </div>
                </div>
                <BrandTitle nameOnDesktopOnly>
                  <AboutNote />
                </BrandTitle>
              </div>
            )}
          </div>
          <div className="launchpad-frame-reflection" aria-hidden="true" />
        </div>
      </LampContainer>
      <Footer />
    </div>
  )
}
