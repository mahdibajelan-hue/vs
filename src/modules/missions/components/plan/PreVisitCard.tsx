import { useEffect, useState } from 'react'
import { AlertTriangle, CircleDot, History, ListPlus, MapPinned } from 'lucide-react'
import { supabase } from '../../platform'
import { faNum, shamsiLong } from '../../lib/fa'

/**
 * «موارد باز بازدیدهای قبلی» (missions 023 · ms_previsit): before a visit, what earlier visits to the same project left
 * open — issues still open in Issue management, serious problems never handed over, stations left undone. Each can be
 * put on this visit's plan as a follow-up station in one click, so nothing open is forgotten on the next trip.
 */
export interface PreVisitItem {
  kind: 'issue' | 'finding' | 'station'
  id: string
  title: string
  severity: 'low' | 'medium' | 'high' | 'critical' | null
  status: string
  mission: string
  missionId: string
  date: string
  note?: string
  templateKey?: string
  stationKey?: string
  minutes?: number
  guidance?: string
}

const KIND = {
  issue: { label: 'مسئلهٔ باز در «مدیریت موانع و اقدامات»', icon: AlertTriangle, tone: 'var(--ms-bad, #dc2626)' },
  finding: { label: 'مشکل جدی که هنوز به مسائل نرفته', icon: CircleDot, tone: 'var(--ms-warn, #d97706)' },
  station: { label: 'ایستگاه انجام‌نشده', icon: MapPinned, tone: 'var(--ms-accent, #2563eb)' },
} as const
const SEV: Record<string, string> = { critical: 'بحرانی', high: 'زیاد', medium: 'متوسط', low: 'کم' }

export async function loadPreVisit(missionId: string): Promise<PreVisitItem[]> {
  const { data, error } = await supabase.rpc('ms_previsit', { p_mission: missionId })
  if (error) return []
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    kind: r.kind as PreVisitItem['kind'], id: String(r.id), title: String(r.title ?? ''), severity: (r.severity as PreVisitItem['severity']) ?? null,
    status: String(r.status ?? ''), mission: String(r.mission ?? ''), missionId: String(r.mission_id ?? ''), date: String(r.date ?? ''),
    note: r.note ? String(r.note) : undefined, templateKey: r.template_key ? String(r.template_key) : undefined,
    stationKey: r.station_key ? String(r.station_key) : undefined, minutes: typeof r.minutes === 'number' ? r.minutes : undefined,
    guidance: r.guidance ? String(r.guidance) : undefined,
  }))
}

export function PreVisitCard({ missionId, editable, planned, onAdd }: {
  missionId: string; editable: boolean; planned: string[]; onAdd: (item: PreVisitItem) => void
}) {
  const [items, setItems] = useState<PreVisitItem[] | null>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => { let live = true; void loadPreVisit(missionId).then((x) => live && setItems(x)); return () => { live = false } }, [missionId])
  if (!items || items.length === 0) return null
  const onPlan = (it: PreVisitItem) => planned.some((t) => t.includes(it.title))
  const serious = items.filter((x) => x.kind !== 'station').length
  const shown = open ? items : items.slice(0, 4)
  return (
    <section className="ms-previsit" aria-label="موارد باز بازدیدهای قبلی">
      <header>
        <History size={16} aria-hidden />
        <div className="min-w-0 flex-1">
          <h3>موارد باز بازدیدهای قبلی همین پروژه</h3>
          <p>{faNum(items.length)} مورد{serious ? `، ${faNum(serious)} مورد مسئله یا مشکل جدی` : ''}. پیش از رفتن مرورشان کنید و آن‌هایی را که باید این بار پیگیری شوند به برنامه بیفزایید.</p>
        </div>
      </header>
      <ul>
        {shown.map((it) => {
          const k = KIND[it.kind]
          const done = onPlan(it)
          return (
            <li key={`${it.kind}:${it.id}`} style={{ ['--k' as string]: k.tone }}>
              <k.icon size={14} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="ms-previsit-title">{it.title}</p>
                <p className="ms-previsit-meta">{k.label}{it.severity ? ` · شدت ${SEV[it.severity] ?? it.severity}` : ''} · بازدید {it.mission || 'قبلی'}{it.date ? ` (${shamsiLong(it.date)})` : ''}{it.note ? ` · ${it.note}` : ''}</p>
              </div>
              {editable && (done
                ? <span className="ms-previsit-done">در برنامه است</span>
                : <button type="button" className="ms-btn ms-btn-sm" onClick={() => onAdd(it)}><ListPlus size={13} aria-hidden /> به برنامه</button>)}
            </li>
          )
        })}
      </ul>
      {items.length > 4 && <button type="button" className="ms-btn ms-btn-ghost ms-btn-sm" onClick={() => setOpen((v) => !v)}>{open ? 'نمایش کمتر' : `نمایش همه (${faNum(items.length)})`}</button>}
    </section>
  )
}
