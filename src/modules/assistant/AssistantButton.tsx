import { lazy, Suspense, useEffect, useState } from 'react'
import { ToolbarButton } from '../../components/common/ToolbarButton'
import { TOOLBAR_ACCENTS } from '../../components/common/ToolbarGuide'
import { useDesktop } from '../../components/Auth/launchpad/home/useDesktop'
import { useAuthStore } from '../../store/useAuthStore'
import { useModuleStore } from '../../store/useModuleStore'
import { AvidMark } from './figure/marks'
import { useAvid, useRadin } from './figure/stand'
import { useAssistant } from './store'

const Panel = lazy(() => import('./AssistantPanel').then((m) => ({ default: m.AssistantPanel })))
const Radin = lazy(() => import('./figure/RadinDock').then((m) => ({ default: m.RadinDock })))

/** Shown only to the members of the assistant (a system admin is no exception). On a computer it carries the name of who answers on that page: Avid at home,
 * Radin everywhere else; each is called and sent back to his own place by it. On phones and tablets it opens the panel. */
export function AssistantButton() {
  const me = useAssistant((s) => s.me), open = useAssistant((s) => s.open), setOpen = useAssistant((s) => s.setOpen), radin = useRadin((s) => s.open), desktop = useDesktop(), home = useModuleStore((s) => !s.activeModule && !s.radarOpen), avid = useAvid((s) => s.here && s.open), avidHere = useAvid((s) => s.here)
  if (!me) return null
  const calls = desktop && (!home || avidHere), out = home ? avid : radin, name = desktop && !home ? 'رادین' : desktop ? 'آوید' : 'دستیار'
  return <ToolbarButton label={desktop ? `${name}، دستیار فرین` : 'دستیار فرین'} caption={name} accent={TOOLBAR_ACCENTS.assistant} aria-expanded={calls ? out : open} onClick={(e) => { if (!calls) return setOpen(!open); if (open) setOpen(false); if (open && out) return; if (home) useAvid.getState().toggle(); else useRadin.getState().toggle((e.currentTarget as HTMLElement).getBoundingClientRect()) }}><AvidMark size={18} /></ToolbarButton>
}
/** on a phone or tablet the panel has stepped aside for the page a command opened; what was done is said in one strip over it */
function Strip() {
  const t = useAssistant((s) => (s.moved && !s.open ? s.turns.find((x) => x.id === s.moved) : undefined)), [away, setAway] = useState(0), said = t?.error || t?.reply?.lead
  useEffect(() => { if (!t || !said) return; const id = window.setTimeout(() => setAway(t.id), 9000); return () => window.clearTimeout(id) }, [t, said])
  if (!t || away === t.id) return null
  return <div className="fa-strip" role="status" dir="rtl"><span>{said || 'در حال انجام'}</span><button type="button" onClick={() => { setAway(t.id); useAssistant.getState().setOpen(true) }}>دستیار</button></div>
}
/** the host is mounted anew between the projects' page and a module; the conversation is emptied only when the person changes */
let whose: string | undefined
/** One panel for the whole app: it stays open while the person moves between modules. On a computer Radin comes on every page but the home page, where Avid is;
 * phones and tablets have the panel only. */
export function AssistantHost() {
  const user = useAuthStore((s) => s.profile?.id), open = useAssistant((s) => s.open), member = useAssistant((s) => !!s.me), desktop = useDesktop(), home = useModuleStore((s) => !s.activeModule && !s.radarOpen)
  useEffect(() => { if (whose !== user) { whose = user; useAssistant.getState().reset(); useRadin.getState().close() } if (user) void useAssistant.getState().whoAmI() }, [user])
  return <>{open && <Suspense fallback={null}><Panel /></Suspense>}{member && !desktop && <Strip />}{member && desktop && !home && <Suspense fallback={null}><Radin /></Suspense>}</>
}
