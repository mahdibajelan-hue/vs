import { EngineeringApp } from '../engineering/EngineeringApp'

/**
 * «مدیریت طراحی پایه» — the engineering progress module, over the basic-design register (stream 'basic'): the same
 * dashboard, tasks, register, links, readiness, reports and settings. An Approved document earns its full (100 %) weight
 * only once its electronic copy stamped AFD is uploaded; the AFD copies stay in the system for the life of the project
 * as the basis of detailed design.
 */
export function BasicDesignApp(p: { onExitToHub: () => void; onBackToRadar: () => void }) {
  return <EngineeringApp {...p} stream="basic" />
}
