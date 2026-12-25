import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { useCorStore } from '../store/useCorStore'
import { GENERAL } from '../lib/model'

/** the people of a project: its team, and those on its letters' list */
export function useProjectPeople(projectId: string) {
  const names = useCorStore((s) => s.names), people = useCorStore((s) => s.people)
  const [team, setTeam] = useState<{ user_id: string; position_title: string }[]>([])
  useEffect(() => { if (projectId === GENERAL) return; let on = true; void supabase.from('master_project_team').select('user_id,position_title').eq('project_id', projectId).not('user_id', 'is', null).then(({ data }) => { if (on) setTeam((data ?? []) as typeof team) }); return () => { on = false } }, [projectId])
  /** who the server takes for this project (correspondence/015); null: an older server, the list below stands as it is */
  const [may, setMay] = useState<Set<string> | null>(null)
  useEffect(() => { let on = true; void supabase.rpc('cor_addressees', { p_project: projectId === GENERAL ? null : projectId }).then(({ data }) => { if (on) setMay(Array.isArray(data) && data.length ? new Set(data as string[]) : null) }); return () => { on = false } }, [projectId])
  return useMemo(() => {
    const out = new Map<string, { id: string; name: string; title: string }>()
    for (const t of team) out.set(t.user_id, { id: t.user_id, name: names.get(t.user_id)?.name ?? 'بدون نام', title: t.position_title || names.get(t.user_id)?.title || '' })
    for (const p of people) if ((p.projectId === null || p.projectId === projectId) && !out.has(p.userId)) out.set(p.userId, { id: p.userId, name: names.get(p.userId)?.name ?? 'بدون نام', title: p.signTitle || names.get(p.userId)?.title || '' })
    // a letter of no project may be referred to anyone
    if (projectId === GENERAL) for (const [id, x] of names) if (!out.has(id)) out.set(id, { id, name: x.name, title: x.title })
    if (may) { for (const id of out.keys()) if (!may.has(id)) out.delete(id); for (const id of may) if (!out.has(id) && names.has(id)) out.set(id, { id, name: names.get(id)!.name, title: names.get(id)!.title }) }
    return [...out.values()].sort((a, b) => a.name.localeCompare(b.name, 'fa'))
  }, [team, names, people, projectId, may])
}

export function PeoplePick({ list, value, onChange, single }: { list: { id: string; name: string; title: string }[]; value: string[]; onChange: (v: string[]) => void; single?: boolean }) {
  const [q, setQ] = useState('')
  const shown = list.filter((p) => !q.trim() || `${p.name} ${p.title}`.includes(q.trim()))
  return (
    <div className="cor-pick">
      <label className="cor-search"><Search size={14} aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="نام یا سمت" aria-label="جست‌وجوی شخص" /></label>
      <div className="cor-pick-list">{shown.slice(0, 80).map((p) => <label key={p.id}><input type={single ? 'radio' : 'checkbox'} name={single ? 'cor-person' : undefined} checked={value.includes(p.id)} onChange={(e) => onChange(single ? [p.id] : e.target.checked ? [...value, p.id] : value.filter((x) => x !== p.id))} /><span><b>{p.name}</b><small>{p.title}</small></span></label>)}{!shown.length && <p>کسی پیدا نشد.</p>}</div>
    </div>
  )
}
