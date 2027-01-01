import { lazy, Suspense, useEffect } from 'react'
import { ToolbarButton } from '../../components/common/ToolbarButton'
import { TOOLBAR_ACCENTS } from '../../components/common/ToolbarGuide'
import { useAuthStore } from '../../store/useAuthStore'
import { AvidMark } from './avid/AvidMark'
import { useAssistant } from './store'

const Panel = lazy(() => import('./AssistantPanel').then((m) => ({ default: m.AssistantPanel })))

/** shown only to the members of the assistant (a system admin is no exception) */
export function AssistantButton() {
  const me = useAssistant((s) => s.me), open = useAssistant((s) => s.open), setOpen = useAssistant((s) => s.setOpen)
  if (!me) return null
  return <ToolbarButton label="آوید، دستیار فرین" caption="آوید" accent={TOOLBAR_ACCENTS.assistant} aria-expanded={open} onClick={() => setOpen(!open)}><AvidMark size={18} /></ToolbarButton>
}
/** one panel for the whole app: it stays open while the person moves between modules */
export function AssistantHost() {
  const user = useAuthStore((s) => s.profile?.id), open = useAssistant((s) => s.open)
  useEffect(() => { useAssistant.getState().reset(); if (user) void useAssistant.getState().whoAmI() }, [user])
  return open ? <Suspense fallback={null}><Panel /></Suspense> : null
}
