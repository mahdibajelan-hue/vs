import { useCallback, useMemo, useState } from 'react'
import { useModuleStore } from '../../../store/useModuleStore'
import { RADIN_FIGURE } from './characters'
import { Companion } from './Companion'
import { industrialQuestions } from './questions'
import { useRadin } from './stand'

/** Radin, on the projects' page and inside the modules of a computer: work on site, quality, goods and schedule. He comes when the button in the bar calls him. */
export function RadinDock() {
  const module = useModuleStore((s) => s.activeModule), { open, from, close } = useRadin(), [alive, setAlive] = useState(open)
  if (open && !alive) setAlive(true)
  const gone = useCallback(() => setAlive(false), []), stand = useMemo(() => ({ open, from, close, gone }), [open, from, close, gone])
  return alive ? <Companion id="radin" who={RADIN_FIGURE} hello="رادین هستم؛ از کارگاه و پروژه بپرسید." offers={industrialQuestions(module)} stand={stand} /> : null
}
