import { useModuleStore } from '../../../store/useModuleStore'
import { RADIN_FIGURE } from './characters'
import { Companion } from './Companion'
import { RadinEmblem } from './marks'
import { industrialQuestions } from './questions'

/** Radin, on the projects' page and inside the modules of a computer: work on site, quality, goods and schedule. His corner is the same everywhere for now. */
export function RadinDock() {
  const module = useModuleStore((s) => s.activeModule)
  return <Companion id="radin" who={RADIN_FIGURE} emblem={<RadinEmblem size={48} />} hello="سلام، من رادین هستم. سؤال‌های کارگاه و پروژه را از من بپرسید." offers={industrialQuestions(module)} small />
}
