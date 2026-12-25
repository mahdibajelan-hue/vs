import { partiesOf } from '../../../lib/paperParties'
import type { PaperParty } from '../../../lib/partyHead'

/** the three parties of a meeting about exactly one project; a meeting of several projects or of the office keeps the company's letterhead */
export async function minutesParties(links: { minutes_id: string; project_id: string }[], minutesId: string): Promise<PaperParty[] | undefined> {
  const ids = links.filter((x) => x.minutes_id === minutesId).map((x) => x.project_id)
  return ids.length === 1 ? partiesOf(ids[0]) : undefined
}
