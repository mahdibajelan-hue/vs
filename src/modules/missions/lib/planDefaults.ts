import DEFAULTS from './planTemplates.json'
import type { PlanStation, PlanTemplate } from './visitPlan'

/** The visit-plan templates written with the system, one per field (the same rows are seeded by missions/012_visit_plan.sql).
 * Used while the database has none, and offered to an admin to save there. */
export const DEFAULT_TEMPLATES: PlanTemplate[] = (DEFAULTS as { key: string; discipline: string; visit_types: string[]; title: string; description: string; stations: PlanStation[]; sort: number }[])
  .map((t) => ({ key: t.key, discipline: t.discipline, visitTypes: t.visit_types, title: t.title, description: t.description, stations: t.stations, active: true, sort: t.sort, ownerIds: [] }))
