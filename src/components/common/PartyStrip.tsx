import { usePaperParties } from '../../lib/paperParties'
import { PARTY_ROW_CSS } from '../../lib/partyHead'

/** the logos and names of the three parties at the top of a form printed from the screen; hidden on the screen itself */
export function PartyStrip({ projectId }: { projectId: string }) {
  const parties = usePaperParties(projectId)
  if (!parties.length) return null
  return (
    <div className="pt-print"><style>{`${PARTY_ROW_CSS} @media screen { .pt-print { display: none } } .pt-print { margin-bottom: 4mm }`}</style>
      <div className="pt">{parties.map((p) => <div key={p.role}>{p.logo && <span className="lg"><img src={p.logo} alt={p.name || p.role} /></span>}<b>{p.name}</b><small>{p.role}</small></div>)}</div></div>)
}
