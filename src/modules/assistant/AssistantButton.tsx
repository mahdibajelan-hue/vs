import { lazy, Suspense, useEffect } from 'react'
import { ToolbarButton } from '../../components/common/ToolbarButton'
import { TOOLBAR_ACCENTS } from '../../components/common/ToolbarGuide'
import { useDesktop } from '../../components/Auth/launchpad/home/useDesktop'
import { useAuthStore } from '../../store/useAuthStore'
import { useModuleStore } from '../../store/useModuleStore'
import { AvidMark } from './figure/marks'
import { useAssistant } from './store'

const Panel = lazy(() => import('./AssistantPanel').then((m) => ({ default: m.AssistantPanel })))
const Radin = lazy(() => import('./figure/RadinDock').then((m) => ({ default: m.RadinDock })))

/** shown only to the members of the assistant (a system admin is no exception) */
export function AssistantButton() {
  const me = useAssistant((s) => s.me), open = useAssistant((s) => s.open), setOpen = useAssistant((s) => s.setOpen)
  if (!me) return null
  return <ToolbarButton label="دستیار فرین" caption="دستیار" accent={TOOLBAR_ACCENTS.assistant} aria-expanded={open} onClick={() => setOpen(!open)}><AvidMark size={18} /></ToolbarButton>
}
/** One panel for the whole app: it stays open while the person moves between modules. On a computer Radin stands on every page but the home page, where Avid is;
 * phones and tablets have the button in the bar only. */
export function AssistantHost() {
  const user = useAuthStore((s) => s.profile?.id), open = useAssistant((s) => s.open), member = useAssistant((s) => !!s.me), desktop = useDesktop(), home = useModuleStore((s) => !s.activeModule && !s.radarOpen)
  useEffect(() => { useAssistant.getState().reset(); if (user) void useAssistant.getState().whoAmI() }, [user])
  return <>{open && <Suspense fallback={null}><Panel /></Suspense>}{member && desktop && !home && <Suspense fallback={null}><Radin /></Suspense>}</>
}
