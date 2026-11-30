import { useEffect, type ReactNode } from 'react'
import { useExecutionStore } from '../../store/useExecutionStore'
import { useEpcStore } from '../../store/useEpcStore'
import { epcSettings } from '../../lib/epcSettings'
import { EMPTY_PARTIES, type Parties } from '../../epcTypes'
import type { Report } from '../../types'
import { useMasterDataStore } from '../../../masterdata/store/useMasterDataStore'
import { projectParties } from '../../lib/projectParties'

const LABEL: Record<keyof Parties, string> = { employer: 'کارفرما', consultant: 'مشاور', contractor: 'پیمانکار' }
/** right to left on the page: the consultant, the employer in the middle, the contractor */
const ORDER: (keyof Parties)[] = ['consultant', 'employer', 'contractor']

/** Official letterhead (names + logos of the three parties) above and the fixed contractual-reservation text below every printed report. The letterhead frozen into the report at first submission is used when present, so old reports keep their historical header. */
export function PaperFrame({ projectId, letterhead, draft, children }: { projectId: string; letterhead?: Report['letterhead']; /** not fully signed yet: «draft — not valid» over the whole paper */ draft?: boolean; children: ReactNode }) {
  const parties = usePartyBrand(projectId, letterhead)
  const legal = useEpcStore((s) => s.legalByProject.get(projectId))
  const available = useEpcStore((s) => s.available)
  useEffect(() => { if (available) void useEpcStore.getState().loadLegal(projectId) }, [available, projectId])
  const show = ORDER.filter((k) => parties[k]?.name || parties[k]?.logo)
  return (
    <div className={`mt-printable ex-wrap${draft ? ' ex-is-draft' : ''}`}>
      {draft && <div className="ex-draft-mark" aria-hidden />}
      {draft && <p className="ex-draft-note">پیش‌نویس — فاقد اعتبار تا تکمیل امضاها</p>}
      {show.length > 0 && (
        <div className="ex-brand" dir="rtl" style={{ gridTemplateColumns: show.map((k) => (k === 'employer' ? '1.25fr' : '1fr')).join(' ') }}>
          {show.map((k) => <div key={k} className={`ex-brand-${k}`}>{parties[k].logo && <img src={parties[k].logo} alt={`لوگوی ${LABEL[k]}`} />}<b dir="auto">{parties[k].name}</b><small>{LABEL[k]}</small></div>)}
        </div>
      )}
      {children}
      {legal && <div className="ex-legal"><b>تحفظ قراردادی:</b> {legal.body}{legal.status !== 'legal_approved' && <i> (پیش‌نویس — در انتظار تأیید واحد حقوقی)</i>}</div>}
    </div>
  )
}

/** The three parties' names and logos for a report's header: the letterhead frozen into the report when it was first sent, else the live one (names from the base data, logos from the settings). */
export function usePartyBrand(projectId: string, letterhead?: Report['letterhead']): Parties {
  const settings = useExecutionStore((s) => s.settingsByProject.get(projectId))
  const project = useMasterDataStore((s) => s.projects.find((p) => p.id === projectId)), orgs = useMasterDataStore((s) => s.organizations)
  const base = projectParties(project, orgs), stored = epcSettings(settings as unknown as Record<string, unknown>).parties
  // names come from the base data (project + organizations); only the logos are kept in the settings. A letterhead frozen into a submitted report wins, so old reports keep their header.
  const live: Parties = { employer: { ...stored.employer, name: base.employer?.name ?? stored.employer.name }, consultant: { ...stored.consultant, name: base.consultant?.name ?? stored.consultant.name }, contractor: { ...stored.contractor, name: base.contractor?.name ?? stored.contractor.name } }
  return { ...EMPTY_PARTIES, ...(letterhead ?? live) } as Parties
}
