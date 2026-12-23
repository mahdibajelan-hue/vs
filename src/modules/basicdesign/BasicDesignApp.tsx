import { EngineeringApp } from '../engineering/EngineeringApp'

/**
 * «مدیریت طراحی پایه» — the engineering module over the basic-design register (stream 'basic'), between two parties: the
 * design consultant and the employer. The employer approves the document list with its weights; the consultant issues
 * documents by transmittal; the employer receives them and sets their status (with or without comments in the app).
 * Progress and the consultant's statements come from those statuses, the lifecycle's basic design phase shows the same
 * figure, and the contract sits on the project's budget apart from EPC. An Approved document earns its full weight only
 * once its AFD copy is uploaded; those copies stay in the system for the life of the project.
 */
export function BasicDesignApp(p: { onExitToHub: () => void; onBackToRadar: () => void }) {
  return <EngineeringApp {...p} stream="basic" />
}
